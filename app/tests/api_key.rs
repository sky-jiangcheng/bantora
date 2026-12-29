//! 密钥往返的回归测试。
//!
//! 背景：主密钥曾出现「文件已创建、但进程内拿不到」的错配
//! （解密只认环境变量，而新生成的密钥没注入环境变量），
//! 表现是解出乱码 → 请求不带 Authorization 头 → 服务端返回 HTTP 401。
//! 这里锁死两条路径：同进程内解密、重启后靠 master.key 文件解密。

use sololexis_app::CoachService;
use sololexis_core::{
    build_provider_config, ensure_master_key, ensure_master_key_checked, master_key_path,
    save_config_file, Config, ProviderConfigRequest, ProviderId,
};
use std::path::PathBuf;
use std::sync::Mutex;

/// 环境变量是进程级的，测试之间串行执行避免互相干扰。
static ENV_LOCK: Mutex<()> = Mutex::new(());

/// 把配置目录指向临时路径并清掉主密钥环境变量，制造「首次运行」场景。
fn fresh_env(tag: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("sololexis-keytest-{}-{tag}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::env::set_var("XDG_CONFIG_HOME", &dir);
    std::env::remove_var("SOLOLEXIS_MASTER_KEY");
    // 测试走文件回退，不污染系统钥匙串。
    std::env::set_var("SOLOLEXIS_NO_KEYCHAIN", "1");
    dir
}

fn custom_config(master: &str, key: Option<&str>) -> Config {
    build_provider_config(
        &Config::default(),
        ProviderConfigRequest {
            provider: ProviderId::Custom,
            model_id: "test-model",
            api_key: key,
            base_url: Some("http://127.0.0.1:9/v1".to_string()),
            temperature: 0.3,
            chat: None,
        },
        master,
    )
    .expect("构造配置")
}

#[test]
fn api_key_decrypts_with_master_key_created_in_same_process() {
    let _guard = ENV_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let dir = fresh_env("create");

    // 首次运行：master.key 不存在，由 ensure_master_key 生成。
    let master = ensure_master_key();
    let config = custom_config(&master, Some("sk-test-123"));

    let plain = CoachService::api_key(&config.model.scoring_endpoint());
    assert_eq!(
        plain.as_deref(),
        Some("sk-test-123"),
        "同进程内应能解出明文密钥，否则请求会不带 Authorization 头"
    );

    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn api_key_survives_restart_using_master_key_file() {
    let _guard = ENV_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let dir = fresh_env("restart");

    let master = ensure_master_key();
    let config = custom_config(&master, Some("sk-test-456"));
    save_config_file(&config).expect("落盘配置");

    // 模拟重启：环境变量清空，只能靠 master.key 文件解密。
    std::env::remove_var("SOLOLEXIS_MASTER_KEY");
    let reloaded = Config::load(dir.join("sololexis").join("config.json")).expect("读取配置");

    let plain = CoachService::api_key(&reloaded.model.scoring_endpoint());
    assert_eq!(
        plain.as_deref(),
        Some("sk-test-456"),
        "重启后应能解出明文密钥"
    );

    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn blank_api_key_does_not_produce_empty_ciphertext() {
    let _guard = ENV_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let dir = fresh_env("blank");

    let master = ensure_master_key();
    let config = custom_config(&master, Some("   "));
    assert!(
        config.model.api_key.is_none(),
        "空白 Key 不应被加密成一个空密文"
    );

    let _ = std::fs::remove_dir_all(&dir);
}

/// 主密钥彻底丢失、而配置里还存着密文时，必须报错而不是静默换一把新密钥。
///
/// 静默换密钥的后果：密文是用旧密钥加密的，换完就再也解不开，
/// 用户看到的是「存进去了，但发请求没带鉴权 / 401」。
#[test]
fn checked_master_key_refuses_to_rotate_when_ciphertext_exists() {
    let _guard = ENV_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let dir = fresh_env("lost-key");

    let master = ensure_master_key();
    let config = custom_config(&master, Some("sk-test-lost"));
    save_config_file(&config).expect("落盘配置");

    // 模拟「主密钥彻底丢失」：环境变量清空、master.key 被删、钥匙串不可用。
    std::env::remove_var("SOLOLEXIS_MASTER_KEY");
    std::fs::remove_file(master_key_path()).ok();

    let err = ensure_master_key_checked(&config).expect_err("有密文却没密钥时应当报错");
    let msg = err.to_string();
    assert!(msg.contains("主密钥"), "错误信息要说明是主密钥丢了：{msg}");

    let _ = std::fs::remove_dir_all(&dir);
}

/// 首次运行（没有任何密文）仍然要正常生成主密钥。
#[test]
fn checked_master_key_creates_a_key_when_nothing_is_stored_yet() {
    let _guard = ENV_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let dir = fresh_env("fresh");

    let key = ensure_master_key_checked(&Config::default()).expect("首次运行应当生成密钥");
    assert!(!key.is_empty(), "生成的密钥不能为空");
    assert_eq!(
        std::env::var("SOLOLEXIS_MASTER_KEY").ok().as_deref(),
        Some(key.as_str()),
        "密钥必须同步进环境变量，否则同进程里解不开密文"
    );

    let _ = std::fs::remove_dir_all(&dir);
}

/// 配置落盘走「临时文件 + 原子替换」：不留临时文件，读回来必须是完整 JSON。
#[test]
fn config_file_is_written_atomically() {
    let _guard = ENV_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let dir = fresh_env("atomic");

    let master = ensure_master_key();
    let config = custom_config(&master, Some("sk-atomic"));
    let path = save_config_file(&config).expect("落盘配置");

    // 临时文件不能留下：留着就说明替换那一步没走完。
    let leftovers: Vec<String> = std::fs::read_dir(path.parent().expect("有父目录"))
        .expect("读配置目录")
        .filter_map(|entry| entry.ok())
        .map(|entry| entry.file_name().to_string_lossy().to_string())
        .filter(|name| name.ends_with(".tmp"))
        .collect();
    assert!(
        leftovers.is_empty(),
        "落盘后不该留下临时文件：{leftovers:?}"
    );

    let reloaded = Config::load(&path).expect("读回配置");
    assert!(
        reloaded.model.api_key.is_some(),
        "读回来的配置必须完整，密文不该丢"
    );

    let _ = std::fs::remove_dir_all(&dir);
}
