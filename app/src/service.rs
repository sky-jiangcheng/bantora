//! 练习用例编排：把「配置 + 模型长 IO + Actor 状态」串成完整链路。
//!
//! 与 UI 无关，CLI 与 Tauri 共用同一份实现。Config 由调用方传入（Tauri 从锁里取，
//! CLI 直接读本地文件），避免本层持有锁；模型调用在 Actor 之外完成，长 IO 不占状态通道。
//! 流式输出统一走 token 回调，由调用方决定渲染方式（终端 stdout / Tauri 事件）。

use sololexis_core::{
    boost_paired_system_prompt, boost_paired_user_message, chat_system_prompt,
    coach_feedback_fallback, coach_feedback_prompt, coach_turn_system_prompt,
    coach_turn_user_message, define_word_prompt, define_word_user_message, deviates_from_target,
    hint_system_prompt, hint_user_message, is_useful_memory, is_worth_extracting,
    language_retry_hint, learning_criteria_system_prompt, learning_criteria_user_message,
    level_assessment_prompt, level_assessment_user_message, memory_block,
    memory_compact_system_prompt, memory_compact_user_message, memory_extract_system_prompt,
    memory_extract_user_message, parse_boost_reply, parse_coach_turn, parse_criteria_reply,
    parse_level_assessment, parse_memory_compaction, parse_memory_drafts, parse_report,
    parse_session_review, parse_suggested_topics, parse_translate_reply, parse_word_entry,
    passage_translation_prompt, passage_translation_user_message, plan_compaction,
    score_system_prompt, score_user_message, session_review_prompt, session_review_user_message,
    suggest_topics_system_prompt, suggest_topics_user_message, translate_chat_system_prompt,
    translate_paired_system_prompt, translate_paired_user_message, translation_prompt,
    translation_user_message, writing_polish_system_prompt, writing_polish_user_message,
    writing_score_system_prompt, writing_score_user_message, writing_translate_system_prompt,
    ArticleProgress, ArticleScoreRecord, BackfillMemoriesReport, BackfillReport, BoostReply,
    CoachError, CoachTurn, Config, CriteriaAssessment, Language, LearningUnitInput,
    LearningUnitRecord, LevelAssessment, MachineSnapshot, MemoryCompactionReport, MemoryDraft,
    MemoryRecord, ModelEndpoint, ProgressOverview, ProgressScore, ScoreRecord, ScoreReport, Secret,
    Session, SessionExport, SessionFilter, SessionHistory, SessionMode, SessionSort, Thresholds,
    TranslateReply, TurnRecord, UiLanguage, WordEntry, LEARNING_CRITERIA_MAX, MEMORY_AI_LIMIT,
};
use sololexis_model::{
    json_with_retry, json_with_retry_messages, score_with_retry, ChatMessage, OpenAiClient,
    RetryPolicy,
};
use std::collections::HashMap;

use crate::{CoachHandle, PersistMeta};

/// 对话流推给调用方的事件。
///
/// 除了增量文本，还有「作废」：模型偶尔把话说成中文，这时会重来一次，
/// 先前推给界面的那半句必须清掉，否则气泡里会留下中文残句。
#[derive(Debug, Clone, Copy)]
pub enum StreamEvent<'a> {
    /// 一段增量文本。
    Token(&'a str),
    /// 先前推送的内容作废，界面应清空当前气泡。
    Reset,
}

fn now_millis() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

pub struct CoachService {
    model: OpenAiClient,
    coach: CoachHandle,
}

impl CoachService {
    pub fn new(model: OpenAiClient, coach: CoachHandle) -> Self {
        CoachService { model, coach }
    }

    /// 用本地主密钥解密一个密文字段。开发期过渡，生产应换系统钥匙串。
    ///
    /// 主密钥以 `master.key` 文件为真相源（环境变量仅作兜底），
    /// 否则密钥与密文对不上时请求会不带 Authorization 头，服务端返回 401。
    fn decrypt(secret: &Secret) -> Option<String> {
        let master = sololexis_core::load_master_key()?;
        secret.expose(&master).ok()
    }

    /// 解析端点密钥；TTS 等非练习链路复用同一份解密逻辑。
    pub fn api_key(endpoint: &ModelEndpoint) -> Option<String> {
        endpoint.api_key.as_ref().and_then(Self::decrypt)
    }

    fn meta(
        topic: &str,
        answer: &str,
        model_id: &str,
        mode: SessionMode,
        config: &Config,
    ) -> PersistMeta {
        PersistMeta {
            topic: if topic.trim().is_empty() {
                "未命名话题".to_string()
            } else {
                topic.to_string()
            },
            answer: answer.to_string(),
            model_id: model_id.to_string(),
            config_version: config.version.clone(),
            role: config.app.role,
            mode,
            target_language: config.app.language,
            ui_language: config.app.ui_language,
        }
    }

    fn persona(config: &Config) -> sololexis_core::Persona {
        config.correction.persona.unwrap_or(config.app.persona)
    }

    /// 当前陪练角色：配置里选了谁就用谁，没选则是默认的老师。
    fn role(config: &Config) -> Option<sololexis_core::RoleId> {
        config.app.role
    }

    /// 复盘与水平评估用的端点：走对话端点，但给更大的输出预算。
    ///
    /// 复盘要塞下一整段对话的拆解，默认 1024 token 很容易写到一半被截断。
    fn insight_endpoint(config: &Config) -> ModelEndpoint {
        let mut endpoint = config.model.chat_endpoint();
        endpoint.max_tokens = endpoint.max_tokens.max(2048);
        endpoint
    }

    // -----------------------------------------------------------------------
    // 会话与状态（纯 Actor 转发）
    // -----------------------------------------------------------------------

    pub async fn start_session(
        &self,
        config: &Config,
        topic: String,
        role: Option<sololexis_core::RoleId>,
        mode: SessionMode,
    ) -> Result<Session, CoachError> {
        self.coach
            .start_session(
                topic,
                config.version.clone(),
                role,
                mode,
                config.app.language,
                config.app.ui_language,
            )
            .await
    }

    /// 换陪练对象：同步当前会话的角色记录。
    pub async fn set_role(&self, role: Option<sololexis_core::RoleId>) -> Result<(), CoachError> {
        self.coach.set_role(role).await
    }

    pub async fn restore(&self, session_id: String) -> Result<MachineSnapshot, CoachError> {
        self.coach.restore(session_id).await
    }

    pub async fn list_sessions(
        &self,
        limit: usize,
        sort: SessionSort,
        filter: SessionFilter,
    ) -> Result<Vec<Session>, CoachError> {
        self.coach.list_sessions(limit, sort, filter).await
    }

    pub async fn search_sessions(
        &self,
        query: String,
        limit: usize,
        sort: SessionSort,
        filter: SessionFilter,
    ) -> Result<Vec<Session>, CoachError> {
        self.coach.search_sessions(query, limit, sort, filter).await
    }

    // ----- AI 记录维护（用户档案记忆） -----

    /// 批量提取记忆：扫「有原话有接话、还没扫过」的轮次，用对话模型提炼
    /// 「关于用户」的可复用事实。全程静默：失败只是晚一点再试。
    ///
    /// 开关关闭时直接返回空报告——不提取，也不把已有记忆清掉（那是用户手动的决定）。
    pub async fn backfill_memories(
        &self,
        config: &Config,
        limit: usize,
    ) -> Result<BackfillMemoriesReport, CoachError> {
        let mut report = BackfillMemoriesReport::default();
        if !config.app.user_profile.memory_enabled {
            return Ok(report);
        }
        let limit = limit.clamp(1, 10);
        let pending = self.coach.list_unscanned_turns(limit + 1).await?;
        report.remaining = pending.len().saturating_sub(limit);
        // 已有档案整批带在上下文里：模型据此避免重复记账，
        // 新写入的条目也要立刻并进去，同一批里才不会写出两条一样的。
        let mut existing = self.coach.list_memories().await.unwrap_or_default();
        for item in pending.into_iter().take(limit) {
            // 不值得记的轮次直接跳过：连一次模型请求都不发，
            // 免得「他说了 hello」这种条目混进档案。
            if !is_worth_extracting(&item.transcript) {
                let _ = self.coach.mark_memory_scanned(item.turn_id).await;
                continue;
            }
            let extracted = self
                .extract_memories(config, &item.transcript, &existing)
                .await;
            match extracted {
                Ok(drafts) => {
                    for draft in drafts {
                        // 太短或与已有记忆重复的草稿不留：档案越短越准。
                        if !is_useful_memory(&draft.content, &existing) {
                            continue;
                        }
                        if let Ok(stored) = self
                            .coach
                            .put_memory(None, draft.content, draft.kind, "ai".to_string())
                            .await
                        {
                            report.updated += 1;
                            existing.push(stored);
                        }
                    }
                    // 提取成功就标记扫过：哪怕一条都没提炼出，也别反复嚼同一轮。
                    let _ = self.coach.mark_memory_scanned(item.turn_id).await;
                }
                Err(_) => report.failed += 1,
            }
        }
        // 记完顺手整理一次：去重 + 超量压缩。
        // 整理失败不影响提取结果——它是锦上添花的事。
        let _ = self.compact_memories(config).await;
        Ok(report)
    }

    /// 整理档案：去重 + 把超量的 AI 记忆合并回上限之内。
    ///
    /// 三步：先按 core 的规则算出「留哪些、合并哪些、丢哪些」，
    /// 再让模型把要合并的那批改写成更少的条目，最后落库。
    ///
    /// 合并失败（模型不可用）时**不动那批**：宁可档案暂时超量，
    /// 也不能因为一次网络故障把用户的事实删掉——下一次提取会再试一次。
    pub async fn compact_memories(
        &self,
        config: &Config,
    ) -> Result<MemoryCompactionReport, CoachError> {
        let limit = MEMORY_AI_LIMIT;
        let memories = self.coach.list_memories().await?;
        let before = memories.iter().filter(|m| !m.is_manual()).count();
        let mut report = MemoryCompactionReport {
            before,
            after: before,
            removed: 0,
            added: 0,
            compacted: false,
            limit,
        };

        let plan = plan_compaction(&memories, limit);

        // 重复条目直接删：它们不需要模型参与。
        let dup_ids: Vec<String> = plan.drop.iter().map(|m| m.id.clone()).collect();
        if !dup_ids.is_empty() {
            report.removed += self.coach.delete_memories(dup_ids).await?;
        }

        if plan.compress.is_empty() {
            report.after = self.count_ai_memories().await?;
            report.compacted = report.removed > 0;
            return Ok(report);
        }

        // 模型不可用时整批不动：等下一次再试。
        let merged = match self
            .merge_memories(config, &plan.compress, plan.target)
            .await
        {
            Ok(drafts) => drafts,
            Err(_) => {
                report.after = self.count_ai_memories().await?;
                return Ok(report);
            }
        };

        // 旧条目一律删掉：合并结果是新条目，旧的不留。
        let old_ids: Vec<String> = plan.compress.iter().map(|m| m.id.clone()).collect();
        report.removed += self.coach.delete_memories(old_ids).await?;
        for draft in &merged {
            if self
                .coach
                .put_memory(
                    None,
                    draft.content.clone(),
                    draft.kind.clone(),
                    "ai".to_string(),
                )
                .await
                .is_ok()
            {
                report.added += 1;
            }
        }
        report.after = self.count_ai_memories().await?;
        report.compacted = true;
        Ok(report)
    }

    /// 当前 AI 记忆条数（用户手写的不计入上限）。
    async fn count_ai_memories(&self) -> Result<usize, CoachError> {
        Ok(self
            .coach
            .list_memories()
            .await?
            .iter()
            .filter(|m| !m.is_manual())
            .count())
    }

    /// 调对话模型把一批旧记忆合并成更少的条目。
    async fn merge_memories(
        &self,
        config: &Config,
        batch: &[MemoryRecord],
        target: usize,
    ) -> Result<Vec<MemoryDraft>, CoachError> {
        let endpoint = config.model.chat_endpoint();
        let api_key = Self::api_key(&endpoint);
        let system = memory_compact_system_prompt(config.app.ui_language, target);
        let user = memory_compact_user_message(batch, target);
        json_with_retry(
            &self.model,
            &endpoint,
            api_key.as_deref(),
            &system,
            &user,
            RetryPolicy::default(),
            |raw| {
                parse_memory_compaction(raw, target).map_err(|e| {
                    sololexis_model::ModelError::Truncated {
                        detail: format!("记忆压缩结果解析失败：{e}"),
                        hint_max_tokens: None,
                    }
                })
            },
        )
        .await
        .map_err(CoachError::from)
    }

    /// 调对话模型提炼记忆草稿。
    async fn extract_memories(
        &self,
        config: &Config,
        transcript: &str,
        existing: &[MemoryRecord],
    ) -> Result<Vec<sololexis_core::insight::MemoryDraft>, CoachError> {
        let endpoint = config.model.chat_endpoint();
        let api_key = Self::api_key(&endpoint);
        let system = memory_extract_system_prompt(config.app.ui_language);
        let user = memory_extract_user_message(transcript, existing);
        json_with_retry(
            &self.model,
            &endpoint,
            api_key.as_deref(),
            &system,
            &user,
            RetryPolicy::default(),
            |raw| {
                parse_memory_drafts(raw).map_err(|e| sololexis_model::ModelError::Truncated {
                    detail: format!("记忆提取结果解析失败：{e}"),
                    hint_max_tokens: None,
                })
            },
        )
        .await
        .map_err(CoachError::from)
    }

    pub async fn list_memories(&self) -> Result<Vec<MemoryRecord>, CoachError> {
        self.coach.list_memories().await
    }

    /// 批量删除会话：返回真正删掉的条数。
    pub async fn delete_sessions(&self, ids: Vec<String>) -> Result<usize, CoachError> {
        self.coach.delete_sessions(ids).await
    }

    /// 一键清理会话：before 为空表示全部；keep_pinned 为真时保留置顶。
    pub async fn clear_sessions(
        &self,
        before: Option<i64>,
        keep_pinned: bool,
    ) -> Result<usize, CoachError> {
        self.coach.clear_sessions(before, keep_pinned).await
    }

    /// 批量删除记忆：返回真正删掉的条数。
    pub async fn delete_memories(&self, ids: Vec<String>) -> Result<usize, CoachError> {
        self.coach.delete_memories(ids).await
    }

    /// 写一条记忆：有 id 是编辑，没有 id 是新增（手动维护与自动提取共用）。
    /// `source` 由调用方声明：手动面板传 manual，AI 提取传 ai。
    pub async fn save_memory(
        &self,
        id: Option<String>,
        content: String,
        kind: String,
        source: String,
    ) -> Result<MemoryRecord, CoachError> {
        self.coach.put_memory(id, content, kind, source).await
    }

    /// 话题推荐：按学习者档案生成几个可以立刻开聊的开场问题。
    ///
    /// 档案为空时直接返回空——没有依据就不要白烧一次模型调用；
    /// 走对话端点（推荐要的是贴合与快，不占打分链路）。
    pub async fn suggest_topics(
        &self,
        config: &Config,
        n: usize,
    ) -> Result<Vec<String>, CoachError> {
        let memories = self.coach.list_memories().await.unwrap_or_default();
        let usable: Vec<&MemoryRecord> = memories
            .iter()
            .filter(|m| !m.content.trim().is_empty())
            .collect();
        if usable.is_empty() {
            return Ok(Vec::new());
        }
        let n = n.clamp(1, 5);
        let endpoint = config.model.chat_endpoint();
        let api_key = Self::api_key(&endpoint);
        let raw = json_with_retry(
            &self.model,
            &endpoint,
            api_key.as_deref(),
            &suggest_topics_system_prompt(config.app.language, n),
            &suggest_topics_user_message(&memories, n),
            RetryPolicy::default(),
            |text| {
                parse_suggested_topics(text).map_err(|e| sololexis_model::ModelError::Truncated {
                    detail: format!("话题推荐结果解析失败：{e}"),
                    hint_max_tokens: None,
                })
            },
        )
        .await?;
        Ok(raw)
    }

    pub async fn delete_memory(&self, id: String) -> Result<bool, CoachError> {
        self.coach.delete_memory(id).await
    }

    // ----- 连续学习单元（纯本机读写，不经过模型） -----

    pub async fn list_learning_units(
        &self,
        language: Option<String>,
    ) -> Result<Vec<LearningUnitRecord>, CoachError> {
        self.coach.list_learning_units(language).await
    }

    pub async fn upsert_learning_unit(
        &self,
        unit: LearningUnitInput,
        expected_version: Option<u64>,
    ) -> Result<LearningUnitRecord, CoachError> {
        self.coach
            .upsert_learning_unit(unit, expected_version)
            .await
    }

    pub async fn replace_learning_units(
        &self,
        units: Vec<LearningUnitInput>,
    ) -> Result<u64, CoachError> {
        self.coach.replace_learning_units(units).await
    }

    pub async fn clear_learning_units(&self) -> Result<u64, CoachError> {
        self.coach.clear_learning_units().await
    }

    pub async fn set_session_pinned(
        &self,
        session_id: String,
        pinned: bool,
    ) -> Result<Session, CoachError> {
        self.coach.set_session_pinned(session_id, pinned).await
    }

    pub async fn rename_session(
        &self,
        session_id: String,
        topic: String,
    ) -> Result<Session, CoachError> {
        self.coach.rename_session(session_id, topic).await
    }

    pub async fn delete_session(&self, session_id: String) -> Result<(), CoachError> {
        self.coach.delete_session(session_id).await
    }

    pub async fn export_session(
        &self,
        session_id: String,
        format: String,
    ) -> Result<SessionExport, CoachError> {
        self.coach.export_session(session_id, format).await
    }

    pub async fn low_score_turns(
        &self,
        below: u8,
        limit: usize,
    ) -> Result<Vec<TurnRecord>, CoachError> {
        self.coach.low_score_turns(below, limit).await
    }

    /// 跨会话的长期进步数据：按最近会话汇总打分，供进度视图做趋势与维度统计。
    ///
    /// 只返回展示必需字段，避免把全部消息/轮次推给前端；`limit_sessions` 限制扫描范围。
    pub async fn progress_overview(
        &self,
        limit_sessions: usize,
    ) -> Result<ProgressOverview, CoachError> {
        let sessions = self
            .coach
            .list_sessions(
                limit_sessions.max(1),
                SessionSort::Recent,
                SessionFilter::All,
            )
            .await?;
        let mut overview = ProgressOverview {
            sessions: sessions.len(),
            turns: 0,
            scores: Vec::new(),
            articles: Vec::new(),
        };
        for session in &sessions {
            let history = self.coach.session_history(session.id.clone()).await?;
            overview.turns += history.turns.len();
            // 分数只认 turn_id；「说了什么」要从消息里按轮次取最后一条用户原话。
            let answers: HashMap<String, String> = history
                .messages
                .iter()
                .filter(|m| m.role == "user")
                .fold(HashMap::new(), |mut acc, m| {
                    acc.insert(m.turn_id.clone(), m.content.trim().to_string());
                    acc
                });
            overview
                .scores
                .extend(history.scores.into_iter().map(|score| ProgressScore {
                    at: score.created_at,
                    total: score.total,
                    dimensions: score.dimensions,
                    verdict: score.verdict,
                    topic: session.topic.clone(),
                    answer: answers.get(&score.turn_id).cloned().unwrap_or_default(),
                    upgrade: score.upgrade,
                    alternatives: score.alternatives,
                }));
            // 篇级记录单独一条链路：混进 `scores` 会让「一篇」和「一句」在平均分里相遇。
            overview.articles.extend(
                self.coach
                    .article_scores(session.id.clone())
                    .await?
                    .into_iter()
                    .map(|article| ArticleProgress {
                        at: article.created_at,
                        topic: session.topic.clone(),
                        session_id: article.session_id,
                        attempt: article.attempt,
                        total: article.total,
                        dimensions: article.dimensions,
                        paragraphs: article.paragraphs,
                        chars: article.chars,
                    }),
            );
        }
        overview.scores.sort_by_key(|score| score.at);
        overview.articles.sort_by_key(|article| article.at);
        Ok(overview)
    }

    pub async fn snapshot(&self) -> Result<MachineSnapshot, CoachError> {
        self.coach.snapshot().await
    }

    pub async fn submit(&self) -> Result<MachineSnapshot, CoachError> {
        self.coach.submit().await
    }

    pub async fn cancel_submit(&self) -> Result<MachineSnapshot, CoachError> {
        self.coach.cancel_submit().await
    }

    /// 不打分直接结束本轮：评分由后台批量补写，不阻塞对话。
    pub async fn release(&self) -> Result<MachineSnapshot, CoachError> {
        self.coach.release().await
    }

    pub async fn record_message(&self, role: String, content: String) -> Result<(), CoachError> {
        self.coach.record_message(role, content).await
    }

    pub async fn session_history(&self, session_id: String) -> Result<SessionHistory, CoachError> {
        self.coach.session_history(session_id).await
    }

    pub async fn get_session(&self, session_id: String) -> Result<Session, CoachError> {
        self.coach.get_session(session_id).await
    }

    /// 进入下一轮；`prompt` 是本轮要回答的问题，通常取老师回复中的追问。
    pub async fn next_turn(&self, prompt: Option<String>) -> Result<MachineSnapshot, CoachError> {
        self.coach.next_turn(prompt).await
    }

    pub async fn reset(&self) -> Result<MachineSnapshot, CoachError> {
        self.coach.reset().await
    }

    pub async fn set_thresholds(&self, thresholds: Thresholds) -> Result<(), CoachError> {
        self.coach.set_thresholds(thresholds).await
    }

    // -----------------------------------------------------------------------
    // 打分（长 IO 在 Actor 之外）
    // -----------------------------------------------------------------------

    /// 直接应用结构化打分。`topic` / `answer` 给出则落库，用于回放。
    pub async fn apply_score(
        &self,
        config: &Config,
        report: ScoreReport,
        topic: Option<String>,
        answer: Option<String>,
        mode: SessionMode,
    ) -> Result<MachineSnapshot, CoachError> {
        let meta = Self::meta(
            topic.as_deref().unwrap_or(""),
            answer.as_deref().unwrap_or(""),
            &config.model.model_id,
            mode,
            config,
        );
        self.coach.apply_score(report, meta).await
    }

    /// 模型原始输出 → 按 rubric 解析 → 应用。
    pub async fn apply_raw_score(
        &self,
        config: &Config,
        raw: &str,
        topic: Option<String>,
        answer: Option<String>,
        mode: SessionMode,
    ) -> Result<MachineSnapshot, CoachError> {
        let report = parse_report(raw, &config.correction.rubric)?;
        self.apply_score(config, report, topic, answer, mode).await
    }

    /// 陪练模式的一次交互：**同一次调用**里拿到打分与对方角色接话。
    ///
    /// 原本是两次往返：先 `score_answer` 打分，再把分数交给对话模型
    /// （`coach_feedback_prompt` + `chat_stream`）生成老师反馈。两次网络 +
    /// 两次推理，用户体感就是「说完话要等半天」。合并成一次 JSON 调用后，
    /// 分数、评语、升级表达与接话同时返回，界面一次填充。
    ///
    /// 返回的 `CoachTurn.report` 由调用方走原有的 `apply_score` 落库，
    /// 状态机与历史记录与旧链路完全一致，只少了一次往返。
    pub async fn coach_turn(
        &self,
        config: &Config,
        topic: &str,
        answer: &str,
        recent: &str,
    ) -> Result<CoachTurn, CoachError> {
        let endpoint = config.model.chat_endpoint();
        let api_key = Self::api_key(&endpoint);
        let rubric = &config.correction.rubric;
        let memory = self.memory_context(config).await;
        let system = coach_turn_system_prompt(
            rubric,
            Self::persona(config),
            Self::role(config),
            config.app.language,
            config.app.ui_language,
            memory.as_deref(),
        );
        let user = coach_turn_user_message(topic, answer, recent);

        tracing::info!(topic = %topic, model = %endpoint.model_id, "开始打分+接话（单次交互）");

        let turn = json_with_retry(
            &self.model,
            &endpoint,
            api_key.as_deref(),
            &system,
            &user,
            RetryPolicy::default(),
            |raw| {
                parse_coach_turn(raw, rubric).map_err(|e| sololexis_model::ModelError::Truncated {
                    detail: format!("打分+接话结果解析失败：{e}"),
                    hint_max_tokens: None,
                })
            },
        )
        .await
        .map_err(|e| {
            tracing::warn!(error = %e, "打分+接话失败");
            CoachError::from(e)
        })?;

        Ok(turn)
    }

    /// 完整评分链路：组装 Prompt → 带重试调模型 → 投递 Actor 落库。
    pub async fn score_answer(
        &self,
        config: &Config,
        topic: String,
        answer: String,
        mode: SessionMode,
    ) -> Result<MachineSnapshot, CoachError> {
        let report = self
            .score_text(
                config,
                &topic,
                &answer,
                config.app.language,
                config.app.ui_language,
            )
            .await?;
        let endpoint = config.model.scoring_endpoint();
        let meta = Self::meta(&topic, &answer, &endpoint.model_id, mode, config);
        self.coach.apply_score(report, meta).await
    }

    /// 只算分，不碰状态机。批量补评分与单轮评分共用这一份口径。
    async fn score_text(
        &self,
        config: &Config,
        topic: &str,
        answer: &str,
        target_language: Language,
        ui_language: UiLanguage,
    ) -> Result<ScoreReport, CoachError> {
        let endpoint = config.model.scoring_endpoint();
        let api_key = Self::api_key(&endpoint);
        let rubric = &config.correction.rubric;
        let system =
            score_system_prompt(rubric, Self::persona(config), target_language, ui_language);
        let user = score_user_message(topic, answer);

        tracing::info!(model = %endpoint.model_id, "开始评分");

        score_with_retry(
            &self.model,
            &endpoint,
            api_key.as_deref(),
            &system,
            &user,
            rubric,
            RetryPolicy::default(),
        )
        .await
        .map_err(|e| {
            tracing::warn!(error = %e, retryable = e.is_retryable(), "评分失败");
            CoachError::from(e)
        })
    }

    /// 用聊天记录补算历史轮次的分数。
    ///
    /// 评分不在对话链路上：用户说完一句先看回复，分数由这个任务在后台按原话补算。
    /// 一次最多 `limit` 条，避免一上来把全部历史打一遍、瞬间占满并发与额度。
    /// 失败只记数不中断——一条评不了不该拖住其他轮次。
    pub async fn backfill_scores(
        &self,
        config: &Config,
        limit: usize,
    ) -> Result<BackfillReport, CoachError> {
        let limit = limit.clamp(1, 20);
        // 多取一条用来判断「还有剩下的」，不用再查一次库。
        let pending = self.coach.list_pending_scoring(limit + 1).await?;
        let endpoint = config.model.scoring_endpoint();
        let mut report = BackfillReport {
            remaining: pending.len().saturating_sub(limit),
            ..BackfillReport::default()
        };
        for item in pending.iter().take(limit) {
            let scored = self
                .score_text(
                    config,
                    &item.topic,
                    &item.answer,
                    item.target_language,
                    item.ui_language,
                )
                .await;
            let Ok(found) = scored else {
                report.failed += 1;
                continue;
            };
            let now = now_millis();
            let record = ScoreRecord {
                id: format!("scr_{}_{}", item.turn_id, now),
                turn_id: item.turn_id.clone(),
                attempt: item.attempt,
                total: found.total,
                verdict: found.verdict(&config.correction.thresholds),
                dimensions: found.dimensions,
                model_id: endpoint.model_id.clone(),
                created_at: now,
                upgrade: found.upgrade,
                alternatives: found.alternatives,
            };
            match self.coach.save_historical_score(record).await {
                Ok(()) => report.scored += 1,
                Err(e) => {
                    tracing::warn!(error = %e, turn = %item.turn_id, "历史分数落库失败");
                    report.failed += 1;
                }
            }
        }
        tracing::info!(
            scored = report.scored,
            failed = report.failed,
            remaining = report.remaining,
            "批量补评分完成"
        );
        Ok(report)
    }

    /// 查词：问一次模型，拿回一条词典条目。
    ///
    /// 走**对话**端点而不是打分端点：查词要的是「快」，不需要低温度的严苛口径，
    /// 也不该占用打分那条链路。模型返回的 JSON 由 core 负责容错解析。
    pub async fn define_word(&self, config: &Config, word: &str) -> Result<WordEntry, CoachError> {
        let word = word.trim();
        if word.is_empty() {
            return Err(CoachError::Internal("要查的词不能为空".to_string()));
        }
        let endpoint = config.model.chat_endpoint();
        let api_key = Self::api_key(&endpoint);
        let raw = json_with_retry(
            &self.model,
            &endpoint,
            api_key.as_deref(),
            &define_word_prompt(config.app.language, config.app.ui_language),
            &define_word_user_message(word),
            RetryPolicy::default(),
            |text| {
                parse_word_entry(text, word).map_err(|e| match e {
                    // JSON 写到一半断掉 = 输出被截断：按截断处理，好让重试把预算加大。
                    sololexis_core::DictionaryError::Parse(detail) => {
                        sololexis_model::ModelError::Truncated {
                            detail: format!("模型返回的 JSON 不完整：{detail}"),
                            hint_max_tokens: None,
                        }
                    }
                    other => sololexis_model::ModelError::Truncated {
                        detail: other.to_string(),
                        hint_max_tokens: None,
                    },
                })
            },
        )
        .await
        .map_err(CoachError::from)?;
        Ok(raw)
    }

    /// 流式对话：逐 token 回调，返回完整文本。调用方决定 token 的渲染方式。
    ///
    /// **语言兜底**：模型偶尔会滑回别的语言——那这一轮陪练就白费了。
    /// 判定口径由 core 按目标语言给（见 `deviates_from_target`）：偏离就作废这一段、
    /// 明确要求重来一次；只重试一次，再不行就照实返回，不无限打转。
    ///
    /// `mode` 决定「用户能不能说母语」：翻译模式里用户就该讲母语，
    /// 此时不能把中文当成跑偏，所以换一套 system prompt 且**跳过语言兜底**。
    pub async fn chat_stream<F>(
        &self,
        config: &Config,
        history: Vec<ChatMessage>,
        mode: SessionMode,
        mut on_event: F,
    ) -> Result<String, CoachError>
    where
        F: FnMut(StreamEvent),
    {
        let endpoint = config.model.chat_endpoint();
        let api_key = Self::api_key(&endpoint);

        let memory = self.memory_context(config).await;
        let mut messages = Vec::with_capacity(history.len() + 1);
        messages.push(ChatMessage::system(Self::chat_system(
            config,
            mode,
            memory.as_deref(),
        )));
        messages.extend(history);

        let first = self
            .model
            .chat_stream(&endpoint, api_key.as_deref(), messages.clone(), |delta| {
                on_event(StreamEvent::Token(delta))
            })
            .await
            .map_err(CoachError::from)?;

        // reasoning 模型可能把 max_tokens 全花在思考上，content 一段没吐。
        // 流式空回复对用户就是「对方没说话」——用非流式重发一次兜底。
        if first.trim().is_empty() {
            tracing::warn!("流式对话返回空文本，改用非流式重试一次");
            on_event(StreamEvent::Reset);
            let fallback = self
                .model
                .chat_messages(&endpoint, api_key.as_deref(), messages)
                .await
                .map_err(CoachError::from)?;
            if !fallback.is_empty() {
                on_event(StreamEvent::Token(&fallback));
            }
            return Ok(fallback);
        }

        // 翻译模式：用户写母语是设计意图，不是跑偏，别再要求模型重来。
        if mode.needs_translation() || !deviates_from_target(config.app.language, &first) {
            return Ok(first);
        }

        tracing::warn!(
            language = config.app.language.as_str(),
            "对话回复偏离目标语言，作废并重试一次"
        );
        on_event(StreamEvent::Reset);
        let mut retry = messages;
        retry.push(ChatMessage::user(language_retry_hint(config.app.language)));
        let second = self
            .model
            .chat_stream(&endpoint, api_key.as_deref(), retry.clone(), |delta| {
                on_event(StreamEvent::Token(delta))
            })
            .await
            .map_err(CoachError::from)?;
        if second.trim().is_empty() {
            tracing::warn!("语言重试仍返回空文本，改用非流式兜底");
            let fallback = self
                .model
                .chat_messages(&endpoint, api_key.as_deref(), retry)
                .await
                .map_err(CoachError::from)?;
            if !fallback.is_empty() {
                on_event(StreamEvent::Token(&fallback));
            }
            return Ok(fallback);
        }
        if deviates_from_target(config.app.language, &second) {
            tracing::warn!("重试后回复仍偏离目标语言，返回最后一次结果");
        }
        Ok(second)
    }

    /// 对话 system prompt：陪练/自由用「只说目标语言」，翻译用「用户说母语、你说目标语言」。
    ///
    /// 记忆只进对话链路：翻译是工具性任务，从里面提炼不出也用不上用户档案。
    fn chat_system(config: &Config, mode: SessionMode, memory: Option<&str>) -> String {
        if mode.needs_translation() {
            translate_chat_system_prompt(
                Self::persona(config),
                Self::role(config),
                config.app.language,
                config.app.ui_language,
            )
        } else {
            chat_system_prompt(
                Self::persona(config),
                Self::role(config),
                config.app.language,
                memory,
            )
        }
    }

    /// 用户档案记忆注入段：开关关闭或一条记忆都没有时返回 `None`。
    ///
    /// 只在对话链路调用（chat / coach_turn / boost）——打分、翻译、查词
    /// 一律不注入，评分公平性与工具任务的确定性不受档案影响。
    async fn memory_context(&self, config: &Config) -> Option<String> {
        if !config.app.user_profile.memory_enabled {
            return None;
        }
        let memories = self.coach.list_memories().await.ok()?;
        memory_block(&memories)
    }

    /// 把一句母语翻成目标语言（翻译模式里贴在用户气泡下的那一行）。
    ///
    /// 走**对话**端点而不是打分端点：这是「随手一句口译」，要快、要自然，
    /// 不该占用低温度的打分链路。输出由 core 负责收拾（去引号、去原文复述）。
    pub async fn translate_text(
        &self,
        config: &Config,
        text: &str,
        mode: SessionMode,
    ) -> Result<String, CoachError> {
        let text = text.trim();
        if text.is_empty() {
            return Err(CoachError::Internal("要翻译的内容不能为空".to_string()));
        }
        let endpoint = config.model.chat_endpoint();
        let api_key = Self::api_key(&endpoint);
        tracing::info!(chars = text.chars().count(), "开始翻译用户输入");

        let translated = self
            .model
            .chat(
                &endpoint,
                api_key.as_deref(),
                &translation_prompt(config.app.language, config.app.ui_language),
                &translation_user_message(text),
            )
            .await
            .map_err(CoachError::from)?;

        // 模型偶尔会把原文一起复述出来，或者包上引号；界面只放一行干净译文。
        Ok(normalize_translation(text, &translated, mode))
    }

    /// 整句 / 整段翻译：词典面板的「翻译」页用它。
    ///
    /// 和上面 `translate_text` 的分工：那个只管「用户说的这一句口语」，
    /// 输出一句话；这个要接住任意长度的正文，得保留分段与语域。
    /// 方向由调用方判定后传入，本层不猜。
    pub async fn translate_passage(
        &self,
        config: &Config,
        text: &str,
        into_native: bool,
    ) -> Result<String, CoachError> {
        let text = text.trim();
        if text.is_empty() {
            return Err(CoachError::Internal("要翻译的内容不能为空".to_string()));
        }
        let endpoint = config.model.chat_endpoint();
        let api_key = Self::api_key(&endpoint);
        tracing::info!(chars = text.chars().count(), into_native, "翻译整段文本");

        let translated = self
            .model
            .chat(
                &endpoint,
                api_key.as_deref(),
                &passage_translation_prompt(
                    config.app.language,
                    config.app.ui_language,
                    into_native,
                ),
                &passage_translation_user_message(text),
            )
            .await
            .map_err(CoachError::from)?;

        Ok(tidy_passage(&translated))
    }

    /// 翻译模式的一次调用：**同时**返回译文与角色续聊的回复。
    ///
    /// 译文与对话原本是两条独立请求，界面要等两次往返，容易出现
    /// 「对话内容先出来、译文反而更晚」的卡顿。合并成一次 JSON 调用后，
    /// 译文与回复同源同时返回，界面一次填充，对话更顺。
    ///
    /// 走**对话**端点：这是「随手一句口译 + 接话」，要快、要自然，
    /// 不该占用低温度的打分链路。历史上下文一并带上，译文才符合语境。
    pub async fn translate_chat(
        &self,
        config: &Config,
        history: Vec<ChatMessage>,
        text: &str,
        mode: SessionMode,
    ) -> Result<TranslateReply, CoachError> {
        let text = text.trim();
        if text.is_empty() {
            return Err(CoachError::Internal("要翻译的内容不能为空".to_string()));
        }
        let endpoint = config.model.chat_endpoint();
        let api_key = Self::api_key(&endpoint);
        tracing::info!(chars = text.chars().count(), "开始翻译并续聊");

        let mut messages = Vec::with_capacity(history.len() + 2);
        messages.push(ChatMessage::system(translate_paired_system_prompt(
            Self::persona(config),
            Self::role(config),
            config.app.language,
            config.app.ui_language,
        )));
        messages.extend(history);
        messages.push(ChatMessage::user(translate_paired_user_message(text)));

        let reply = json_with_retry_messages(
            &self.model,
            &endpoint,
            api_key.as_deref(),
            messages,
            RetryPolicy::default(),
            |raw| {
                parse_translate_reply(raw).map_err(|e| sololexis_model::ModelError::Truncated {
                    detail: format!("翻译+续聊结果解析失败：{e}"),
                    hint_max_tokens: None,
                })
            },
        )
        .await
        .map_err(CoachError::from)?;

        // 译文仍按翻译模式的老规矩收拾：去引号、去前缀、去原文复述。
        let translation = normalize_translation(text, &reply.translation, mode);
        Ok(TranslateReply {
            translation,
            reply: reply.reply.trim().to_string(),
        })
    }

    /// 助力模式的一次调用：**同时**返回气泡下的更优表达与角色续聊的回复。
    ///
    /// 用户每发一句，模型一次给出「更高级、更地道的表达」并直接接话，
    /// 两件事同源同时返回，界面一次填充；回复里会按语境提出问题引导对话。
    pub async fn boost_chat(
        &self,
        config: &Config,
        history: Vec<ChatMessage>,
        text: &str,
        mode: SessionMode,
    ) -> Result<BoostReply, CoachError> {
        let text = text.trim();
        if text.is_empty() {
            return Err(CoachError::Internal("要助力的内容不能为空".to_string()));
        }
        let endpoint = config.model.chat_endpoint();
        let api_key = Self::api_key(&endpoint);
        tracing::info!(
            mode = mode.as_str(),
            chars = text.chars().count(),
            "开始生成更优表达并续聊"
        );

        let memory = self.memory_context(config).await;
        let mut messages = Vec::with_capacity(history.len() + 2);
        messages.push(ChatMessage::system(boost_paired_system_prompt(
            Self::persona(config),
            Self::role(config),
            config.app.language,
            memory.as_deref(),
        )));
        messages.extend(history);
        messages.push(ChatMessage::user(boost_paired_user_message(text)));

        let reply = json_with_retry_messages(
            &self.model,
            &endpoint,
            api_key.as_deref(),
            messages,
            RetryPolicy::default(),
            |raw| {
                parse_boost_reply(raw).map_err(|e| sololexis_model::ModelError::Truncated {
                    detail: format!("更优表达+续聊结果解析失败：{e}"),
                    hint_max_tokens: None,
                })
            },
        )
        .await
        .map_err(CoachError::from)?;

        Ok(BoostReply {
            upgrade: reply.upgrade.trim().to_string(),
            reply: reply.reply.trim().to_string(),
        })
    }

    /// 批改整篇文章：按作文 rubric 打分并**落库**，返回带次数的记录。
    ///
    /// 与逐句评分的三个差别：
    /// 1. 用的是 `config.correction.writing_rubric`（结构 / 内容与论点 / 衔接 / 语言），
    ///    不是逐句那套语法 / 用词 / 句式；拿句子标尺评文章，句子全对的文章会虚高；
    /// 2. 输入是全部段落而不是一句话，所以上下文只受 token 预算限制，不分段裁剪；
    /// 3. 分数存在 `article_scores`（一篇一行），不进 `scores`（一句一行），
    ///    也不推动轮次状态机：文章不在「一轮一轮」的状态机里。
    pub async fn score_article(
        &self,
        config: &Config,
        session_id: &str,
        topic: &str,
        paragraphs: &[String],
    ) -> Result<ArticleScoreRecord, CoachError> {
        let body: Vec<String> = paragraphs
            .iter()
            .map(|p| p.trim().to_string())
            .filter(|p| !p.is_empty())
            .collect();
        if body.is_empty() {
            return Err(CoachError::Internal(
                "The article is empty: nothing to review.".to_string(),
            ));
        }
        let endpoint = config.model.scoring_endpoint();
        let api_key = Self::api_key(&endpoint);
        let rubric = &config.correction.writing_rubric;
        let system = writing_score_system_prompt(
            rubric,
            Self::persona(config),
            config.app.language,
            config.app.ui_language,
        );
        let user = writing_score_user_message(topic, &body);

        tracing::info!(
            paragraphs = body.len(),
            model = %endpoint.model_id,
            "开始批改整篇文章"
        );

        let report = score_with_retry(
            &self.model,
            &endpoint,
            api_key.as_deref(),
            &system,
            &user,
            rubric,
            RetryPolicy::default(),
        )
        .await
        .map_err(|e| {
            tracing::warn!(error = %e, retryable = e.is_retryable(), "批改文章失败");
            CoachError::from(e)
        })?;

        // 落库放在模型成功之后：批改失败不留半条记录，用户重批就是干净的下一次。
        let chars: u32 = body.iter().map(|p| p.chars().count() as u32).sum();
        let paragraphs = body.len() as u32;
        self.coach
            .save_article_score(
                session_id.to_string(),
                report,
                paragraphs,
                chars,
                endpoint.model_id.clone(),
            )
            .await
    }

    /// 某一篇（会话）的整篇批改历史，按时间升序。
    ///
    /// 重启或重进会话时，批改栏靠它把上次的分数与「第几次」重新摆回来。
    pub async fn article_scores(
        &self,
        session_id: &str,
    ) -> Result<Vec<ArticleScoreRecord>, CoachError> {
        self.coach.article_scores(session_id.to_string()).await
    }

    /// 处理一段文章草稿：`translate` 为 true 时把母语草稿译成目标语言，
    /// 否则把目标语言草稿润色为地道段落。两者共用话题 + 已有段落的上下文。
    pub async fn polish_paragraph(
        &self,
        config: &Config,
        topic: &str,
        draft: &str,
        previous: Vec<String>,
        translate: bool,
    ) -> Result<String, CoachError> {
        let draft = draft.trim();
        if draft.is_empty() {
            return Err(CoachError::Internal("The paragraph is empty.".to_string()));
        }
        let endpoint = config.model.chat_endpoint();
        let api_key = Self::api_key(&endpoint);
        let context = Self::recent_paragraphs(previous);
        let system = if translate {
            tracing::info!(chars = draft.chars().count(), "开始翻译文章段落");
            writing_translate_system_prompt(config.app.language, config.app.ui_language)
        } else {
            tracing::info!(chars = draft.chars().count(), "开始润色文章段落");
            writing_polish_system_prompt(config.app.language)
        };
        let polished = self
            .model
            .chat(
                &endpoint,
                api_key.as_deref(),
                &system,
                &writing_polish_user_message(topic, &context, draft),
            )
            .await
            .map_err(CoachError::from)?;
        Ok(polished.trim().to_string())
    }

    /// 逐项核对一个学习任务的完成条件。
    ///
    /// 与打分、润色的分工：打分回答「说得好不好」，润色回答「更地道怎么说」，
    /// 这里只回答「任务要求的几件事说了没有」。不评语言水平、不给分，也不判断
    /// 用户是否独立完成——独立性由用户自评，模型看不到当时的提示环境。
    ///
    /// 只由用户点按钮时调用，没有后台自动请求；条件条数必须与返回条数一致，
    /// 少一条就判解析失败重试，不做补位——错位的判定比没有判定更误导。
    pub async fn assess_learning_answer(
        &self,
        config: &Config,
        goal: &str,
        recipient: &str,
        criteria: Vec<String>,
        answer: &str,
    ) -> Result<CriteriaAssessment, CoachError> {
        let answer = answer.trim();
        if answer.is_empty() {
            return Err(CoachError::Internal("要核对的表达不能为空".to_string()));
        }
        if answer.chars().count() > 6000 {
            return Err(CoachError::Internal("表达过长，请精简后再核对".to_string()));
        }
        let criteria: Vec<String> = criteria
            .into_iter()
            .map(|check| check.trim().to_string())
            .filter(|check| !check.is_empty())
            .collect();
        if criteria.is_empty() || criteria.len() > LEARNING_CRITERIA_MAX {
            return Err(CoachError::Internal(format!(
                "完成条件条数不合法（1-{LEARNING_CRITERIA_MAX}）"
            )));
        }
        let expected = criteria.len();
        let endpoint = config.model.chat_endpoint();
        let api_key = Self::api_key(&endpoint);
        tracing::info!(
            criteria = expected,
            chars = answer.chars().count(),
            "开始逐项核对任务条件"
        );

        let assessment = json_with_retry(
            &self.model,
            &endpoint,
            api_key.as_deref(),
            &learning_criteria_system_prompt(config.app.language, config.app.ui_language),
            &learning_criteria_user_message(goal, recipient, &criteria, answer),
            RetryPolicy::default(),
            |text| {
                parse_criteria_reply(text, expected).map_err(|e| {
                    sololexis_model::ModelError::Truncated {
                        detail: format!("条件核对结果解析失败：{e}"),
                        hint_max_tokens: None,
                    }
                })
            },
        )
        .await
        .map_err(|e| {
            tracing::warn!(error = %e, "条件核对失败");
            CoachError::from(e)
        })?;
        Ok(assessment)
    }

    /// Keep the article context bounded to the newest paragraphs.
    fn recent_paragraphs(paragraphs: Vec<String>) -> Vec<String> {
        const BUDGET: usize = 4000;
        let mut kept = Vec::new();
        let mut used = 0usize;
        for paragraph in paragraphs.into_iter().rev() {
            let len = paragraph.chars().count();
            if used + len > BUDGET {
                break;
            }
            used += len;
            kept.push(paragraph);
        }
        kept.reverse();
        kept
    }

    /// 生成一条中文提示：陪练里那个说中文的角色（小译）的话。
    ///
    /// 素材来自刚落库的那一轮打分——**不**由调用方转手传进来，
    /// 免得界面上的分数和提示说的不是同一件事。
    pub async fn coach_hint(
        &self,
        config: &Config,
        topic: &str,
        answer: &str,
    ) -> Result<String, CoachError> {
        let Some(report) = self.coach.current_report().await? else {
            return Err(CoachError::Internal(
                "这一轮还没有打分，暂时给不出中文提示".to_string(),
            ));
        };
        let endpoint = config.model.chat_endpoint();
        let api_key = Self::api_key(&endpoint);
        tracing::info!(topic = %topic, "开始生成中文提示");
        let hint = self
            .model
            .chat(
                &endpoint,
                api_key.as_deref(),
                &hint_system_prompt(config.app.language, config.app.ui_language),
                &hint_user_message(topic, answer, &report),
            )
            .await
            .map_err(CoachError::from)?;
        Ok(hint.trim().to_string())
    }

    /// 给老师的反馈消息（英语）。
    ///
    /// 措辞由 core 统一（前端不再自己拼一份），素材取刚落库的那一轮打分，
    /// 免得老师说的和界面上的分数对不上。
    pub async fn coach_feedback_message(
        &self,
        config: &Config,
        topic: &str,
        answer: &str,
    ) -> Result<String, CoachError> {
        match self.coach.current_report().await? {
            Some(report) => Ok(coach_feedback_prompt(
                topic,
                answer,
                &report,
                config.app.language,
                config.app.ui_language,
            )),
            None => Ok(coach_feedback_fallback(topic, answer, config.app.language)),
        }
    }

    // -----------------------------------------------------------------------
    // 复盘与水平评估（长 IO 在 Actor 之外）
    // -----------------------------------------------------------------------

    /// 复盘一段历史对话：把整段拆开看，给出亮点、问题与下一步。
    ///
    /// 打分看的是「这一句」，复盘看的是「整段对话」——所以这里喂给模型的是
    /// 完整记录（每句话 + 那一轮的分数），而不是单句。
    pub async fn analyze_session(
        &self,
        config: &Config,
        session_id: String,
    ) -> Result<sololexis_core::SessionReview, CoachError> {
        let session = self.get_session(session_id.clone()).await?;
        let history = self.session_history(session_id).await?;
        if history.messages.is_empty() {
            return Err(CoachError::Internal(
                "这段对话还没有内容，先聊几句再来复盘".to_string(),
            ));
        }

        let transcript = build_transcript(&history);
        let endpoint = Self::insight_endpoint(config);
        let api_key = Self::api_key(&endpoint);
        tracing::info!(topic = %session.topic, "开始复盘对话");

        let review = json_with_retry(
            &self.model,
            &endpoint,
            api_key.as_deref(),
            &session_review_prompt(config.app.language, config.app.ui_language),
            &session_review_user_message(&session.topic, &transcript),
            RetryPolicy::default(),
            |text| {
                parse_session_review(text).map_err(|e| sololexis_model::ModelError::Truncated {
                    detail: format!("复盘结果解析失败：{e}"),
                    hint_max_tokens: None,
                })
            },
        )
        .await
        .map_err(|e| {
            tracing::warn!(error = %e, "复盘失败");
            CoachError::from(e)
        })?;
        Ok(review)
    }

    /// 评估当前水平，并给出该跟谁练、练什么的建议。
    ///
    /// 素材来自最近的真实练习记录：模型没见过的句子不算数。
    /// `previous` 是上一次的等级判定，作为锚点传给模型：同一批素材重算一次就换档，
    /// 用户只会觉得这张卡不可信，所以「没有明显新证据就别改口」。
    pub async fn assess_level(
        &self,
        config: &Config,
        previous: Option<String>,
    ) -> Result<LevelAssessment, CoachError> {
        let samples = self.collect_level_samples(12).await?;
        if samples.is_empty() {
            return Err(CoachError::Internal(
                "还没有可评估的练习记录，先练一轮再来评估".to_string(),
            ));
        }

        let endpoint = Self::insight_endpoint(config);
        let api_key = Self::api_key(&endpoint);
        tracing::info!(
            sentences = samples.sentences,
            articles = samples.articles,
            "开始评估水平"
        );

        let mut assessment = json_with_retry(
            &self.model,
            &endpoint,
            api_key.as_deref(),
            &level_assessment_prompt(config.app.language, config.app.ui_language),
            &level_assessment_user_message(&samples.text, previous.as_deref()),
            RetryPolicy::default(),
            |text| {
                parse_level_assessment(text).map_err(|e| sololexis_model::ModelError::Truncated {
                    detail: format!("评估结果解析失败：{e}"),
                    hint_max_tokens: None,
                })
            },
        )
        .await
        .map_err(|e| {
            tracing::warn!(error = %e, "水平评估失败");
            CoachError::from(e)
        })?;
        // 「这次读了什么」是后端的事实，不是模型的自我陈述：解析完再回填，
        // 免得模型自己编一句「我看了 12 条记录」写进卡片。
        assessment.sampled_sentences = samples.sentences;
        assessment.sampled_articles = samples.articles;
        Ok(assessment)
    }

    /// 收集最近的练习素材：单句一条一行，整篇作文一篇一块。
    ///
    /// 两种体裁必须分开摆。混成一串「我：…」时，模型会把一篇作文的几段当成
    /// 互不相干的短句，于是「能撑起三段、写了六百字」这件事在评估里彻底消失——
    /// 而这正是打字练习最该被看见的能力。
    ///
    /// 作文正文优先用**学习者自己的原稿**（`user` 消息）：成稿是模型润色过的，
    /// 拿它判水平等于替学习者加分。原稿不是目标语言时（母语草稿 + 翻译模式），
    /// 退回成稿并显式标注，宁可让模型知道「这篇不算独立产出」。
    async fn collect_level_samples(
        &self,
        limit_sessions: usize,
    ) -> Result<LevelSamples, CoachError> {
        /// 作文正文长，最多采几篇：再多会把单句素材挤出上下文。
        const MAX_ARTICLES: usize = 3;
        /// 单篇截断长度：够看结构与用词，又不至于一篇吃掉整段上下文。
        const MAX_ARTICLE_CHARS: usize = 1200;

        let sessions = self
            .coach
            .list_sessions(
                limit_sessions.max(1),
                SessionSort::Recent,
                SessionFilter::All,
            )
            .await?;
        let mut blocks: Vec<String> = Vec::new();
        let mut sentences = 0usize;
        let mut articles = 0usize;

        for session in sessions {
            let history = self.session_history(session.id.clone()).await?;
            if history.messages.is_empty() {
                continue;
            }

            if session.mode == SessionMode::Writing {
                if articles >= MAX_ARTICLES {
                    continue;
                }
                let mut paragraphs: Vec<String> = history
                    .messages
                    .iter()
                    .filter(|message| message.role == "user")
                    .map(|message| message.content.trim().to_string())
                    .filter(|text| !text.is_empty())
                    .collect();
                // 母语草稿：直接拿去做等级判断会得出「这人目标语言很差」，
                // 而那段文字压根不是目标语言，所以换成成稿并注明出处。
                let mut translated = false;
                if paragraphs
                    .iter()
                    .any(|text| deviates_from_target(session.target_language, text))
                {
                    paragraphs = history
                        .messages
                        .iter()
                        .filter(|message| message.role == "polished")
                        .map(|message| message.content.trim().to_string())
                        .filter(|text| !text.is_empty())
                        .collect();
                    translated = true;
                }
                let body = paragraphs.join("\n\n");
                if body.is_empty() {
                    continue;
                }
                let chars = body.chars().count();
                let body = clip_chars(&body, MAX_ARTICLE_CHARS);
                let mut head = clip_chars(&body, 24);
                if body.chars().count() > 24 {
                    head.push('…');
                }
                let mut meta = format!("共 {} 段 / {} 字", paragraphs.len(), chars);
                if translated {
                    meta.push_str("；由母语草稿译成，不代表独立产出");
                }
                if let Some(record) = self.article_scores(&session.id).await?.last() {
                    meta.push_str(&format!(
                        "；最近一次批改 {} 分（{}）",
                        record.total,
                        record
                            .dimensions
                            .iter()
                            .map(|dimension| format!("{} {}", dimension.name, dimension.score))
                            .collect::<Vec<_>>()
                            .join(" / ")
                    ));
                }
                blocks.push(format!("【作文】{head}\n（{meta}）\n{body}"));
                articles += 1;
                continue;
            }

            let mut lines: Vec<String> = Vec::new();
            for message in &history.messages {
                if message.role != "user" {
                    continue;
                }
                let score = history
                    .scores
                    .iter()
                    .filter(|score| score.turn_id == message.turn_id)
                    .max_by_key(|score| score.created_at)
                    .map(|score| score.total);
                let text = message.content.trim();
                if text.is_empty() {
                    continue;
                }
                lines.push(match score {
                    Some(total) => format!("我：{text}（该轮得分 {total}）"),
                    None => format!("我：{text}"),
                });
            }
            if lines.is_empty() {
                continue;
            }
            sentences += lines.len();
            blocks.push(format!("【会话：{}】\n{}", session.topic, lines.join("\n")));
        }
        Ok(LevelSamples {
            text: blocks.join("\n\n"),
            sentences,
            articles,
        })
    }
}

/// 水平评估的素材：送进模型的文本，以及里面各有多少单句、多少篇作文。
///
/// 计数与文本一起返回，是为了让界面能说「这次读了 9 句、2 篇」——
/// 由后端统计，而不是让模型自己报一个数。
struct LevelSamples {
    text: String,
    sentences: usize,
    articles: usize,
}

impl LevelSamples {
    fn is_empty(&self) -> bool {
        self.text.trim().is_empty()
    }
}

/// 按字符（不是字节）截断：中文与日文按字算，截在字节中间会出乱码。
fn clip_chars(text: &str, max: usize) -> String {
    text.chars().take(max).collect()
}

/// 收拾整段译文：去掉代码块栅栏与整体包裹的引号，段落换行原样保留。
///
/// 和 `normalize_translation` 的区别在「保留什么」：那一行译文要压成一句，
/// 这里必须保住模型给的换行，否则多段正文会被粘成一坨。
fn tidy_passage(raw: &str) -> String {
    let trimmed = raw.trim();
    let body = if trimmed.starts_with("```") {
        trimmed
            .lines()
            .filter(|line| !line.trim_start().starts_with("```"))
            .collect::<Vec<_>>()
            .join("\n")
    } else {
        trimmed.to_string()
    };
    body.trim()
        .trim_matches(|c| matches!(c, '"' | '\'' | '“' | '”' | '‘' | '’' | '「' | '」'))
        .trim()
        .to_string()
}

/// 收拾模型给的译文：去掉包裹引号、去掉「原文：… / 译文：…」这类前缀与复述。
///
/// 界面把译文放在用户气泡下面，当作「这句话用目标语言怎么说」。
/// 模型爱加一句“Sure, here's the translation”或者把原文抄一遍再翻——
/// 那会让气泡下方多出一段比原文还长的噪声，所以在这里统一削掉。
fn normalize_translation(source: &str, raw: &str, mode: SessionMode) -> String {
    if !mode.needs_translation() {
        return raw.trim().to_string();
    }
    let mut text = raw.trim().to_string();

    // 模型常见的整段包裹：代码块、引号、书名号。
    if text.starts_with("```") {
        text = text
            .lines()
            .filter(|line| !line.trim_start().starts_with("```"))
            .collect::<Vec<_>>()
            .join("\n")
            .trim()
            .to_string();
    }
    text = text
        .trim_matches(|c| matches!(c, '"' | '\'' | '“' | '”' | '‘' | '’' | '「' | '」' | '`'))
        .trim()
        .to_string();

    // 「Translation: xxx」「译文：xxx」这类前缀：只留冒号后面的那一句。
    for prefix in [
        "Translation:",
        "translation:",
        "译文：",
        "译文:",
        "翻译：",
        "翻译:",
    ] {
        if let Some(rest) = text.strip_prefix(prefix) {
            text = rest.trim().to_string();
        }
    }

    // 把原文原样复述一遍（有时还带「原文」标签）——用户已经看见了，不必再抄一遍。
    let source = source.trim();
    if !source.is_empty() {
        text = text
            .lines()
            .filter(|line| {
                let line = line.trim();
                let stripped = line
                    .trim_start_matches("原文：")
                    .trim_start_matches("原文:")
                    .trim_start_matches("Original:")
                    .trim();
                stripped != source && line != source
            })
            .collect::<Vec<_>>()
            .join("\n")
            .trim()
            .to_string();
    }

    text
}

/// 把一段会话的记录整理成给模型看的文本。
///
/// 老师说的话标成「老师」，用户说的标成「我」；有分数的轮次附上分数，
/// 模型才知道哪一句说得不好。中文提示（小译）单独标名，
/// 免得复盘把它当成对方说的话。
fn build_transcript(history: &SessionHistory) -> String {
    let mut lines: Vec<String> = Vec::new();
    for message in &history.messages {
        let text = message.content.trim();
        if text.is_empty() {
            continue;
        }
        let who = match message.role.as_str() {
            "user" => "我",
            // 译文是「我说的这句话」的另一种语言版本，不是对方说的话。
            "translation" => "我的译文",
            role if role == sololexis_core::roles::HINT_ROLE => "小译",
            _ => "老师",
        };
        let score = history
            .scores
            .iter()
            .filter(|score| score.turn_id == message.turn_id)
            .max_by_key(|score| score.created_at)
            .map(|score| score.total);
        lines.push(match (who, score) {
            ("我", Some(total)) => format!("我：{text}（该轮得分 {total}）"),
            (who, _) => format!("{who}：{text}"),
        });
    }
    lines.join("\n")
}

#[cfg(test)]
mod tests {
    use super::{normalize_translation, CoachService};
    use sololexis_core::{
        DimensionScore, Language, ScoreReport, SessionMode, Thresholds, UiLanguage,
    };

    fn report(total: u8) -> ScoreReport {
        ScoreReport {
            dimensions: vec![DimensionScore {
                name: "结构".to_string(),
                score: total,
                weight: 0.25,
                comment: None,
            }],
            total,
            comments: vec![],
            ..Default::default()
        }
    }

    fn service() -> (crate::CoachHandle, CoachService) {
        let repo = sololexis_store::SqliteRepo::open(":memory:").expect("内存库");
        let coach = crate::CoachHandle::spawn(Box::new(repo), Thresholds::default());
        let service =
            CoachService::new(sololexis_model::OpenAiClient::new().unwrap(), coach.clone());
        (coach, service)
    }

    /// 评估素材：一篇作文是一块，不是几段互不相干的短句；正文用学习者原稿。
    #[tokio::test]
    async fn level_samples_keep_an_article_whole_and_use_the_learners_draft() {
        let (coach, service) = service();
        let writing = coach
            .start_session(
                "why I run".to_string(),
                "1.0.0".to_string(),
                None,
                SessionMode::Writing,
                Language::En,
                UiLanguage::ZhCn,
            )
            .await
            .unwrap();
        for (draft, polished) in [
            (
                "I like running because it is healthy.",
                "Running keeps me healthy, and I never regret a morning run.",
            ),
            (
                "But sometimes I am lazy.",
                "Still, laziness creeps in on rainy days.",
            ),
        ] {
            coach
                .record_message("user".to_string(), draft.to_string())
                .await
                .unwrap();
            coach
                .record_message("polished".to_string(), polished.to_string())
                .await
                .unwrap();
        }
        coach
            .save_article_score(writing.id.clone(), report(79), 2, 300, "m".into())
            .await
            .unwrap();

        let samples = service.collect_level_samples(12).await.unwrap();
        assert_eq!(samples.articles, 1, "一篇作文算一篇");
        assert_eq!(samples.sentences, 0, "作文的段落不能被当成单句");
        assert!(samples.text.contains("【作文】"));
        assert!(
            samples
                .text
                .contains("I like running because it is healthy."),
            "正文用学习者原稿"
        );
        assert!(
            !samples.text.contains("never regret a morning run"),
            "模型润色的成稿不能冒充学习者的产出"
        );
        assert!(samples.text.contains("共 2 段"));
        assert!(samples.text.contains("最近一次批改 79 分"));
    }

    /// 母语草稿 + 翻译模式：宁可退回成稿并标注，也不把译文当独立产出。
    #[tokio::test]
    async fn native_drafts_fall_back_to_the_polished_text_with_a_note() {
        let (coach, service) = service();
        let writing = coach
            .start_session(
                "why I run".to_string(),
                "1.0.0".to_string(),
                None,
                SessionMode::Writing,
                Language::En,
                UiLanguage::ZhCn,
            )
            .await
            .unwrap();
        coach
            .record_message("user".to_string(), "我喜欢跑步，因为对身体好。".to_string())
            .await
            .unwrap();
        coach
            .record_message(
                "polished".to_string(),
                "I like running because it keeps me healthy.".to_string(),
            )
            .await
            .unwrap();
        let _ = writing;

        let samples = service.collect_level_samples(12).await.unwrap();
        assert_eq!(samples.articles, 1);
        assert!(samples.text.contains("由母语草稿译成，不代表独立产出"));
        assert!(
            !samples.text.contains("我喜欢跑步"),
            "母语原文不能混进目标语言的评估素材"
        );
    }

    /// 单句会话照旧计数：评估素材两种体裁都要有。
    #[tokio::test]
    async fn sentence_sessions_are_counted_per_turn() {
        let (coach, service) = service();
        coach
            .start_session(
                "hometown".to_string(),
                "1.0.0".to_string(),
                None,
                SessionMode::Coach,
                Language::En,
                UiLanguage::ZhCn,
            )
            .await
            .unwrap();
        coach.submit().await.unwrap();
        coach
            .apply_score(
                report(88),
                crate::PersistMeta {
                    topic: "hometown".to_string(),
                    answer: "My hometown is small.".to_string(),
                    model_id: "m".to_string(),
                    config_version: "1.0.0".to_string(),
                    role: None,
                    mode: SessionMode::Coach,
                    target_language: Language::En,
                    ui_language: UiLanguage::ZhCn,
                },
            )
            .await
            .unwrap();

        let samples = service.collect_level_samples(12).await.unwrap();
        assert_eq!(samples.articles, 0);
        assert_eq!(samples.sentences, 1);
        assert!(samples.text.contains("我：My hometown is small."));
        assert!(samples.text.contains("该轮得分 88"));
    }

    #[test]
    fn plain_translation_is_kept_as_is() {
        let out = normalize_translation(
            "我上周末去公园了",
            "I went to the park last weekend.",
            SessionMode::Translate,
        );
        assert_eq!(out, "I went to the park last weekend.");
    }

    #[test]
    fn wrapping_quotes_and_code_fences_are_stripped() {
        for raw in [
            "\"I went to the park last weekend.\"",
            "“I went to the park last weekend.”",
            "`I went to the park last weekend.`",
            "```\nI went to the park last weekend.\n```",
        ] {
            let out = normalize_translation("我上周末去公园了", raw, SessionMode::Translate);
            assert_eq!(out, "I went to the park last weekend.", "原文：{raw}");
        }
    }

    #[test]
    fn translation_prefix_is_dropped() {
        let out = normalize_translation(
            "我上周末去公园了",
            "Translation: I went to the park last weekend.",
            SessionMode::Translate,
        );
        assert_eq!(out, "I went to the park last weekend.");
    }

    #[test]
    fn echoed_source_line_is_removed() {
        // 模型有时先抄一遍原文再翻；界面上原文已经在上面的气泡里了。
        let out = normalize_translation(
            "我上周末去公园了",
            "我上周末去公园了\nI went to the park last weekend.",
            SessionMode::Translate,
        );
        assert_eq!(out, "I went to the park last weekend.");
    }

    #[test]
    fn non_translate_modes_are_left_untouched() {
        // 这条清洗只服务于翻译气泡：别的模式传进来什么就返回什么。
        let raw = "Translation: whatever the model said.";
        assert_eq!(normalize_translation("原文", raw, SessionMode::Coach), raw);
    }

    #[test]
    fn empty_model_output_stays_empty() {
        // 空译文要让调用方判断成失败（显示「没翻出来」），不能凭空造一句。
        assert_eq!(
            normalize_translation("我上周末去公园了", "   ", SessionMode::Translate),
            ""
        );
    }

    #[test]
    fn article_context_keeps_newest_paragraphs() {
        let kept = CoachService::recent_paragraphs(vec![
            "A".repeat(3999),
            "B".to_string(),
            "C".to_string(),
        ]);
        assert_eq!(kept, vec!["B".to_string(), "C".to_string()]);
    }
}
