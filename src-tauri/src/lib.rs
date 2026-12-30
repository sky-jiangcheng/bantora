mod commands;
pub mod lan_server;

use sololexis_app::App;
use std::sync::{Arc, Mutex};
use tracing_subscriber::EnvFilter;

/// Tauri 托管状态：可变配置 + 编排层句柄 + 局域网服务。
///
/// 配置用 `Arc<Mutex<_>>` 是为了让局域网线程按需读取最新配置快照，
/// 保存配置后无需重启服务即可同步给 iOS。
pub struct AppState {
    pub config: Arc<Mutex<sololexis_core::Config>>,
    pub service: sololexis_app::CoachService,
    pub lan: lan_server::LanServer,
    /// 启动降级警告；前端启动后必须主动展示。
    pub startup_warnings: Vec<String>,
}

/// 初始化日志。`RUST_LOG` 优先，默认只输出 sololexis 自己的 info 及以上。
fn init_tracing() {
    let filter =
        EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("sololexis=info,warn"));
    let _ = tracing_subscriber::fmt()
        .with_env_filter(filter)
        .with_target(true)
        .try_init();
}

// iOS/Android 通过 mobile_entry_point 宏导出 `start_app` 符号，
// Tauri's iOS 打包在归档前会校验该符号是否存在，缺失则直接报错中断构建。
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    init_tracing();
    sololexis_core::load_master_into_env();

    // 启动时加载本地配置（CLI 与桌面端共用同一份）；首次运行没有配置不算异常。
    let config_path = sololexis_core::config_path();
    let mut startup_warnings = Vec::new();
    let config = if config_path.exists() {
        match sololexis_core::Config::load(&config_path) {
            Ok(c) => c,
            Err(e) => {
                let warning = format!(
                    "配置 {} 加载失败：{e}。当前使用默认配置，请重新保存模型配置。",
                    config_path.display()
                );
                tracing::warn!("{warning}");
                startup_warnings.push(warning);
                sololexis_core::Config::default()
            }
        }
    } else {
        sololexis_core::Config::default()
    };

    let app = App::from_config(config);
    startup_warnings.extend(app.startup_warnings);
    let state = AppState {
        config: Arc::new(Mutex::new(app.config)),
        service: app.service,
        lan: lan_server::LanServer::default(),
        startup_warnings,
    };

    tauri::Builder::default()
        .manage(state)
        .invoke_handler(tauri::generate_handler![
            commands::get_config,
            commands::startup_warnings,
            commands::list_providers,
            commands::list_roles,
            commands::set_role,
            commands::save_ui_language,
            commands::save_user_profile,
            commands::backfill_memories,
            commands::list_memories,
            commands::save_memory,
            commands::suggest_topics,
            commands::delete_memory,
            commands::delete_memories,
            commands::compact_memories,
            commands::set_memory_enabled,
            commands::list_learning_units,
            commands::upsert_learning_unit,
            commands::replace_learning_units,
            commands::clear_learning_units,
            commands::set_avatar,
            commands::save_target_language,
            commands::list_models,
            commands::probe_endpoint,
            commands::save_preferences,
            commands::save_settings,
            commands::progress_overview,
            commands::configure_provider,
            commands::get_snapshot,
            commands::submit_answer,
            commands::cancel_submit,
            commands::release_turn,
            commands::backfill_scores,
            commands::record_message,
            commands::apply_score,
            commands::score_answer,
            commands::coach_turn,
            commands::analyze_session,
            commands::assess_level,
            commands::define_word,
            commands::chat_stream,
            commands::translate_text,
            commands::translate_passage,
            commands::translate_chat,
            commands::boost_chat,
            commands::polish_paragraph,
            commands::assess_learning_answer,
            commands::score_article,
            commands::article_scores,
            commands::chat_opening,
            commands::coach_hint,
            commands::coach_feedback_message,
            commands::tts_speak,
            commands::asr_transcribe,
            commands::lan_start,
            commands::lan_stop,
            commands::lan_status,
            commands::next_turn,
            commands::reset_practice,
            commands::start_session,
            commands::restore_session,
            commands::get_session_history,
            commands::list_sessions,
            commands::search_sessions,
            commands::set_session_pinned,
            commands::rename_session,
            commands::delete_session,
            commands::delete_sessions,
            commands::clear_sessions,
            commands::export_session,
            commands::get_session,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
