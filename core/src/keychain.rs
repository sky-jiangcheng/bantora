//! 系统钥匙串：主密钥的首选存放位置。
//!
//! - macOS：`security`（登录钥匙串）。
//! - Windows：直连凭据管理器 API（`CredReadW` / `CredWriteW` / `CredDeleteW`）。
//! - Linux：`secret-tool`（Secret Service）。
//!
//! Windows 早先的实现是外挂 `powershell.exe` 读、`cmdkey.exe` 写删。
//! 桌面端 release 是 GUI 子系统进程（`windows_subsystem = "windows"`），进程本身
//! 没有控制台，Windows 就会给每个控制台子进程**新开一个窗口**——用户看到的就是
//! 「一打开软件就弹 PowerShell 窗口，保存设置又弹一次」。
//! 那份脚本还要现场 `Add-Type` 编译 C#（受限语言模式下这一步直接失败，
//! 于是读不回密钥 → 静默换一把新密钥 → 已存的 API Key 密文永久失效），
//! 单次耗时也在 0.5~2 秒。
//!
//! 直连 API 之后既没有子进程也就没有窗口，读写都是毫秒级，
//! 密钥也不再经过命令行（`cmdkey /pass:` 会明文出现在进程列表里）。
//!
//! 任何失败都按「不可用」处理，由 `config` 层回退到 `master.key` 文件。
//! 设置 `SOLOLEXIS_NO_KEYCHAIN=1` 可显式禁用（CI / 无桌面会话环境）。
//!
//! 已知限制：macOS 的密钥通过命令行参数传入，短时可见于进程列表；
//! Windows 与 Linux 不再有这个问题（前者走 API，后者走 stdin）。

#[cfg(any(target_os = "macos", target_os = "linux"))]
use std::process::{Command, Stdio};

const SERVICE: &str = "sololexis-master-key";
const ACCOUNT: &str = "sololexis";
/// 旧品牌时代的钥匙串条目。只读：读到就写进新条目，老条目不删。
const LEGACY: [(&str, &str); 1] = [("zantela-master-key", "zantela")];
pub const DISABLE_ENV: &str = "SOLOLEXIS_NO_KEYCHAIN";
/// 旧开关名，仍生效，免得老 CI 脚本静默失败。
const LEGACY_DISABLE_ENV: &str = "ZANTELA_NO_KEYCHAIN";

#[derive(Clone, Copy)]
enum Op {
    Load,
    Save,
    Delete,
}

/// 从系统钥匙串读取主密钥。不存在或不可用时返回 `None`。
///
/// 新条目读不到时按品牌沿革回读旧条目，读到即迁到新条目——改名不该让
/// 已存的 API Key 密文变成解不开的乱码。
pub fn load() -> Option<String> {
    if let Some(key) = call(Op::Load, None, SERVICE, ACCOUNT).filter(|s| !s.is_empty()) {
        return Some(key);
    }
    for (service, account) in LEGACY {
        if let Some(key) = call(Op::Load, None, service, account).filter(|s| !s.is_empty()) {
            let _ = call(Op::Save, Some(&key), SERVICE, ACCOUNT);
            return Some(key);
        }
    }
    None
}

/// 写入主密钥。失败返回 `false`，调用方仍应保留文件回退。
pub fn save(key: &str) -> bool {
    call(Op::Save, Some(key), SERVICE, ACCOUNT).is_some()
}

/// 删除主密钥条目。失败返回 `false`。
pub fn delete() -> bool {
    call(Op::Delete, None, SERVICE, ACCOUNT).is_some()
}

fn disabled() -> bool {
    [DISABLE_ENV, LEGACY_DISABLE_ENV]
        .iter()
        .any(|name| match std::env::var(name) {
            Ok(v) => v == "1" || v.eq_ignore_ascii_case("true"),
            Err(_) => false,
        })
}

fn call(op: Op, value: Option<&str>, service: &str, account: &str) -> Option<String> {
    if disabled() {
        return None;
    }

    #[cfg(target_os = "macos")]
    {
        let mut cmd = Command::new("security");
        match op {
            Op::Load => {
                cmd.args(["find-generic-password", "-s", service, "-a", account, "-w"]);
            }
            Op::Save => {
                cmd.args([
                    "add-generic-password",
                    "-s",
                    service,
                    "-a",
                    account,
                    "-w",
                    value?,
                    "-U",
                ]);
            }
            Op::Delete => {
                cmd.args(["delete-generic-password", "-s", service, "-a", account]);
            }
        }
        run(cmd, None)
    }

    #[cfg(target_os = "windows")]
    {
        match op {
            Op::Load => wincred::read(service),
            Op::Save => {
                let key = value?;
                wincred::write(key).then_some(String::new())
            }
            Op::Delete => wincred::delete().then_some(String::new()),
        }
    }

    #[cfg(target_os = "linux")]
    {
        let mut cmd = Command::new("secret-tool");
        match op {
            Op::Load => {
                cmd.args(["lookup", "service", service, "account", account]);
            }
            Op::Save => {
                cmd.args([
                    "store",
                    "--label=SoloLexis master key",
                    "service",
                    service,
                    "account",
                    account,
                ]);
                return run(cmd, value);
            }
            Op::Delete => {
                cmd.args(["clear", "service", service, "account", account]);
            }
        }
        run(cmd, None)
    }

    #[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
    {
        let _ = (op, value, service, account);
        None
    }
}

/// UTF-16LE 字节序列：Windows 凭据的密码字段就是这个编码。
///
/// 单独抽出来是为了让这段编码在所有平台上都能被单测覆盖——
/// 编码错了的典型症状是「读回来的密钥是乱码」，而这在 Windows 上很难现场复现。
#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
fn utf16le_bytes(s: &str) -> Vec<u8> {
    s.encode_utf16().flat_map(|u| u.to_le_bytes()).collect()
}

/// UTF-16LE 字节还原成字符串。字节数是奇数（不是合法 UTF-16）时返回 `None`。
#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
fn utf16le_string(bytes: &[u8]) -> Option<String> {
    if !bytes.len().is_multiple_of(2) {
        return None;
    }
    let units: Vec<u16> = bytes
        .as_chunks::<2>()
        .0
        .iter()
        .map(|pair| u16::from_le_bytes(*pair))
        .collect();
    String::from_utf16(&units).ok()
}

/// 宽字符串（UTF-16LE + 结尾 NUL）。
#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

/// Windows 凭据管理器直连。
///
/// 目标名与旧实现保持一致（`cmdkey /generic:sololexis-master-key`），
/// 所以升级前写入的凭据照旧读得到，用户不需要重新配置。
#[cfg(target_os = "windows")]
mod wincred {
    use windows_sys::Win32::Security::Credentials::{
        CredDeleteW, CredFree, CredReadW, CredWriteW, CREDENTIALW, CRED_PERSIST_LOCAL_MACHINE,
        CRED_TYPE_GENERIC,
    };

    use super::{utf16le_bytes, utf16le_string, wide, ACCOUNT, SERVICE};

    /// 读凭据。不存在或无权访问时返回 `None`（调用方按「不可用」回退到文件）。
    pub fn read(service: &str) -> Option<String> {
        let target = wide(service);
        let mut cred: *mut CREDENTIALW = std::ptr::null_mut();
        // SAFETY: target 是 NUL 结尾的宽字符串；cred 由 CredReadW 写入、由 CredFree 释放。
        let ok = unsafe { CredReadW(target.as_ptr(), CRED_TYPE_GENERIC, 0, &mut cred) };
        if ok == 0 || cred.is_null() {
            return None;
        }
        let size = unsafe { (*cred).CredentialBlobSize } as usize / 2;
        // blob 为空时不构造切片：长度 0 的切片也不能来自空指针。
        let bytes: Vec<u8> = if size == 0 {
            Vec::new()
        } else {
            // SAFETY: blob 由系统分配，长度取自 CredentialBlobSize，读完立刻 CredFree。
            let blob =
                unsafe { std::slice::from_raw_parts((*cred).CredentialBlob as *const u16, size) };
            blob.iter().flat_map(|unit| unit.to_le_bytes()).collect()
        };
        unsafe { CredFree(cred as *const std::ffi::c_void) };
        utf16le_string(&bytes)
    }

    /// 写凭据。成功返回 `true`。
    ///
    /// 密码字段是 UTF-16LE 字节，与 `cmdkey` 写入的格式一致，
    /// 两种方式写出的凭据可以互相读到。
    pub fn write(key: &str) -> bool {
        let target = wide(SERVICE);
        let user = wide(ACCOUNT);
        let blob = utf16le_bytes(key);
        // SAFETY: 结构体是 POD，先清零再逐字段赋值。
        let mut cred: CREDENTIALW = unsafe { std::mem::zeroed() };
        cred.Type = CRED_TYPE_GENERIC;
        cred.TargetName = target.as_ptr() as *mut u16;
        cred.UserName = user.as_ptr() as *mut u16;
        cred.CredentialBlobSize = blob.len() as u32;
        cred.CredentialBlob = blob.as_ptr() as *mut u8;
        // 与 cmdkey 一致：随系统持久化，重启后仍可读。
        cred.Persist = CRED_PERSIST_LOCAL_MACHINE;
        // SAFETY: target / user / blob 在调用期间都保持存活，cred 各字段指向它们。
        unsafe { CredWriteW(&cred, 0) != 0 }
    }

    /// 删凭据。成功返回 `true`（本来就不存在也算成功）。
    pub fn delete() -> bool {
        let target = wide(SERVICE);
        // SAFETY: target 是 NUL 结尾的宽字符串。
        unsafe { CredDeleteW(target.as_ptr(), CRED_TYPE_GENERIC, 0) != 0 }
    }
}

/// 跑一个子进程并取它的标准输出。Windows 不再走这里（见模块文档）。
#[cfg(any(target_os = "macos", target_os = "linux"))]
fn run(mut cmd: Command, stdin_value: Option<&str>) -> Option<String> {
    cmd.stdin(if stdin_value.is_some() {
        Stdio::piped()
    } else {
        Stdio::null()
    })
    .stdout(Stdio::piped())
    .stderr(Stdio::null());

    let mut child = cmd.spawn().ok()?;
    if let (Some(secret), Some(mut sink)) = (stdin_value, child.stdin.take()) {
        use std::io::Write;
        let _ = sink.write_all(secret.as_bytes());
    }
    let out = child.wait_with_output().ok()?;
    if !out.status.success() {
        return None;
    }
    Some(String::from_utf8_lossy(&out.stdout).trim().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn disabled_env_blocks_all_operations() {
        // 全局 env：本模块是 core 中唯一读写该变量的测试。
        std::env::set_var(DISABLE_ENV, "1");
        assert!(load().is_none());
        assert!(!save("probe"));
        assert!(!delete());
        std::env::remove_var(DISABLE_ENV);
    }

    #[test]
    fn utf16le_encoding_matches_credential_blob_layout() {
        // "sk" → 's' 0x0073 → 小端 73 00；'k' 0x006B → 6B 00。
        assert_eq!(utf16le_bytes("sk"), vec![0x73, 0x00, 0x6b, 0x00]);
        // 非 BMP 之外的字符也要按 UTF-16 码元拆两字节（'密' = U+5BC6 → C6 5B）。
        assert_eq!(utf16le_bytes("密"), vec![0xc6, 0x5b]);
        // 代理对占两个码元。
        assert_eq!(utf16le_bytes("😀").len(), 4);
    }

    #[test]
    fn utf16le_decoding_round_trips() {
        assert_eq!(
            utf16le_string(&utf16le_bytes("sololexis-abc")).as_deref(),
            Some("sololexis-abc")
        );
        assert_eq!(
            utf16le_string(&utf16le_bytes("密钥🔑")).as_deref(),
            Some("密钥🔑")
        );
        // 字节数是奇数：不是合法 UTF-16，直接拒绝而不是解出半个字符。
        assert_eq!(utf16le_string(&[0x61]), None);
        // 非法码元（孤立代理项）也要拒绝。
        assert_eq!(utf16le_string(&[0x00, 0xd8]), None);
    }

    #[test]
    fn wide_strings_are_nul_terminated() {
        let w = wide(SERVICE);
        assert_eq!(*w.last().unwrap(), 0);
        assert_eq!(w.len(), SERVICE.encode_utf16().count() + 1);
    }
}
