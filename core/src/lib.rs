//! sololexis-core —— SoloLexis 的核心逻辑（无 GUI、无网络依赖，可独立测试）。
//!
//! - [`config`]：配置契约、校验、密钥混淆、端点解析。
//! - [`asr`] / [`tts`]：语音输入与朗读的框架与端口。
//! - [`scoring`]：解析模型打分结果并判定通过与否。
//! - [`state`]：练习状态机。
//! - [`prompt`]：打分与对话的提示词构建。
//!
//! Tauri 层只负责把这几块接到 UI 与命令上，不重复实现业务规则。

pub mod asr;
pub mod config;
pub mod dictionary;
pub mod error;
pub mod export;
pub mod insight;
pub mod json;
pub mod keychain;
pub mod language;
pub mod learning;
pub mod memory;
pub mod prompt;
pub mod providers;
pub mod roles;
pub mod scoring;
pub mod session;
pub mod state;
pub mod tts;

pub use asr::{AsrError, AsrResult, AsrTranscriber};
pub use config::{
    adopt_legacy_db, build_provider_config, config_path, decrypt_secret, encrypt_secret,
    ensure_master_key, ensure_master_key_checked, expand_tilde, load_master_into_env,
    load_master_key, master_key_path, pairing_code, rotate_master_key, save_config_file,
    save_master_key, AppConfig, AsrConfig, AsrEngine, ChatOverride, Config, ConfigError,
    CorrectionConfig, Language, ModelConfig, ModelEndpoint, ModelSource, PersistenceConfig,
    Persona, ProviderConfigRequest, Rubric, RubricDimension, Secret, Thresholds, TtsConfig,
    TtsEngine, UiLanguage, APP_SLUG, CONFIG_VERSION, LEGACY_SLUGS, MASTER_ENV,
};
pub use dictionary::{parse_word_entry, DictionaryError, WordEntry};
pub use error::{CoachError, ErrorPayload, Retryable};
pub use export::{export_session, session_json, session_markdown, ExportFormat, SessionExport};
pub use insight::{
    parse_boost_reply, parse_level_assessment, parse_memory_compaction, parse_memory_drafts,
    parse_session_review, parse_suggested_topics, parse_translate_reply, BoostReply, InsightError,
    LevelAssessment, MemoryDraft, ReviewIssue, SessionReview, TranslateReply,
};
pub use json::extract_json;
pub use language::{
    cjk_count, cjk_ratio, deviates_from_target, is_cjk, is_kana, kana_count, looks_chinese,
};
pub use learning::{
    parse_criteria_reply, CriteriaAssessment, CriterionVerdict, LearningUnitInput,
    LearningUnitRecord, LEARNING_CRITERIA_MAX, LEARNING_STAGES,
};
pub use memory::{
    compacted_target, is_useful_memory, is_worth_extracting, normalize as normalize_memory,
    plan_compaction, MemoryCompactionPlan, MEMORY_AI_LIMIT, MEMORY_MIN_CHARS,
};
pub use prompt::{
    boost_paired_system_prompt, boost_paired_user_message, chat_system_prompt,
    coach_feedback_fallback, coach_feedback_prompt, coach_turn_system_prompt,
    coach_turn_user_message, define_word_prompt, define_word_user_message, follow_up_question,
    hint_system_prompt, hint_user_message, language_retry_hint, language_rule,
    learning_criteria_system_prompt, learning_criteria_user_message, level_assessment_prompt,
    level_assessment_user_message, memory_block, memory_compact_system_prompt,
    memory_compact_user_message, memory_extract_system_prompt, memory_extract_user_message,
    passage_translation_prompt, passage_translation_user_message, score_system_prompt,
    score_user_message, session_review_prompt, session_review_user_message,
    suggest_topics_system_prompt, suggest_topics_user_message, translate_chat_rule,
    translate_chat_system_prompt, translate_paired_system_prompt, translate_paired_user_message,
    translation_prompt, translation_user_message, writing_polish_system_prompt,
    writing_polish_user_message, writing_score_system_prompt, writing_score_user_message,
    writing_translate_system_prompt, PROMPT_VERSION,
};
pub use providers::{
    lookup, lookup_str, provider_infos, ProviderId, ProviderInfo, ProviderOverride, ProviderSpec,
};
pub use roles::{
    default_role, hint_companion, opening_line, persona_for, role_infos, HintCompanion, RoleId,
    RoleInfo, HINT_ROLE,
};
pub use scoring::{
    parse_coach_turn, parse_report, CoachTurn, DimensionScore, ScoreReport, ScoringError, Verdict,
};
pub use session::{
    ArticleProgress, ArticleScoreRecord, BackfillMemoriesReport, BackfillReport, Id,
    MemoryCompactionReport, MemoryRecord, MessageRecord, MistakeItem, PendingMemory, PendingTurn,
    PersistedTurn, ProgressOverview, ProgressScore, RepoError, ScoreRecord, ScoreWrite, Session,
    SessionFilter, SessionHistory, SessionMode, SessionRepo, SessionSort, SessionSpec, TurnRecord,
    TurnSpec, TurnWrite,
};
pub use state::{
    is_released, state_after_score, MachineSnapshot, PracticeAction, PracticeMachine,
    PracticeState, StateError, Transition,
};
pub use tts::{TtsError, TtsRequest, TtsSynthesizer};
