//! 练习状态的唯一所有者。
//!
//! 为什么用 Actor 而不是 `Mutex<PracticeMachine>`：
//! - 状态转移顺序由消息队列天然串行化，不依赖锁的公平性；
//! - 模型调用这类长 IO **不进入** Actor（在调用方完成后再投递 `ApplyScore`），
//!   因此不会出现「拿着锁等网络」的情况；
//! - 仓储与状态机在同一个所有者里，不可能出现两者不一致。

use sololexis_core::{
    is_released, state_after_score, ArticleScoreRecord, CoachError, ExportFormat, Language,
    LearningUnitInput, LearningUnitRecord, MachineSnapshot, MemoryRecord, MessageRecord,
    PendingMemory, PendingTurn, PracticeAction, PracticeMachine, PracticeState, RoleId,
    ScoreRecord, ScoreReport, ScoreWrite, Session, SessionExport, SessionFilter, SessionHistory,
    SessionMode, SessionRepo, SessionSort, SessionSpec, Thresholds, Transition, TurnRecord,
    TurnSpec, TurnWrite, UiLanguage,
};
use std::sync::atomic::{AtomicU64, Ordering};
use tokio::sync::{mpsc, oneshot};

pub type Reply<T> = oneshot::Sender<Result<T, CoachError>>;

/// 同一毫秒内可能连续写多条消息/打分，追加计数器避免主键冲突。
static RECORD_SEQ: AtomicU64 = AtomicU64::new(0);

fn record_seq() -> u64 {
    RECORD_SEQ.fetch_add(1, Ordering::Relaxed)
}

/// 某一轮是不是翻译轮：用户说母语、系统在气泡下挂了译文。
///
/// 陪练与翻译合并为同一段会话后，两种轮次共存，会话模式已经分不开它们；
/// 译文消息（role = translation）是翻译轮唯一可靠的落库标记。补分靠它跳过
/// 母语轮，避免拿「英语水平」去评一句中文。
fn turn_has_translation(messages: &[MessageRecord], turn_id: &str) -> bool {
    messages
        .iter()
        .any(|m| m.turn_id == turn_id && m.role == "translation")
}

/// 落库所需、但领域层不该知道的上下文。
#[derive(Debug, Clone)]
pub struct PersistMeta {
    pub topic: String,
    pub answer: String,
    pub model_id: String,
    pub config_version: String,
    /// 本次会话的对话对象；留空表示用默认角色。
    pub role: Option<RoleId>,
    /// 本次会话的模式（陪练 / 助力 / 翻译）。
    pub mode: SessionMode,
    /// Language captured from config when a session is created lazily.
    pub target_language: Language,
    pub ui_language: UiLanguage,
}

#[derive(Debug, Clone, Default)]
pub struct CurrentContext {
    pub session_id: Option<String>,
    pub turn_id: Option<String>,
    pub ordinal: u32,
    /// 当前轮问题，与 turns.prompt 同步。
    pub prompt: String,
}

pub enum CoachCommand {
    Submit {
        reply: Reply<MachineSnapshot>,
    },
    /// 不打分直接结束本轮：评分已移出对话链路，由后台批量补写。
    Release {
        reply: Reply<MachineSnapshot>,
    },
    /// 列出待补评分的轮次：有用户原话、但还没有任何分数。
    ListPendingScoring {
        limit: usize,
        reply: Reply<Vec<PendingTurn>>,
    },
    /// 写入一条历史分数。只追加记录，不推动状态机——那一轮早已结束。
    SaveHistoricalScore {
        score: ScoreRecord,
        reply: Reply<()>,
    },
    /// 写入一次整篇批改的分数。同样只追加、不推动状态机——文章不在轮次状态机里。
    SaveArticleScore {
        session_id: String,
        report: ScoreReport,
        paragraphs: u32,
        chars: u32,
        model_id: String,
        reply: Reply<ArticleScoreRecord>,
    },
    /// 某一篇（会话）的全部整批分数，按时间升序。
    ArticleScores {
        session_id: String,
        reply: Reply<Vec<ArticleScoreRecord>>,
    },
    CancelSubmit {
        reply: Reply<MachineSnapshot>,
    },
    RecordMessage {
        role: String,
        content: String,
        reply: Reply<()>,
    },
    SessionHistory {
        session_id: String,
        reply: Reply<SessionHistory>,
    },
    /// 当前轮最近一次打分；中文提示助手据此拿到这一轮的素材。
    CurrentReport {
        reply: Reply<Option<ScoreReport>>,
    },
    GetSession {
        session_id: String,
        reply: Reply<Session>,
    },
    ApplyScore {
        report: ScoreReport,
        meta: PersistMeta,
        reply: Reply<MachineSnapshot>,
    },
    NextTurn {
        prompt: Option<String>,
        reply: Reply<MachineSnapshot>,
    },
    Reset {
        reply: Reply<MachineSnapshot>,
    },
    Snapshot {
        reply: Reply<MachineSnapshot>,
    },
    StartSession {
        topic: String,
        config_version: String,
        role: Option<RoleId>,
        mode: SessionMode,
        target_language: Language,
        ui_language: UiLanguage,
        reply: Reply<Session>,
    },
    /// 换陪练对象：当前会话的记录同步跟着换。
    SetRole {
        role: Option<RoleId>,
        reply: Reply<()>,
    },
    /// 全部用户档案记忆（AI 记录维护）。
    ListMemories {
        reply: Reply<Vec<MemoryRecord>>,
    },
    /// 写一条记忆：有 id 是编辑，没有 id 是新增。
    PutMemory {
        id: Option<String>,
        content: String,
        kind: String,
        source: String,
        reply: Reply<MemoryRecord>,
    },
    DeleteMemory {
        id: String,
        reply: Reply<bool>,
    },
    /// 批量删除记忆：返回真正删掉的条数。
    DeleteMemories {
        ids: Vec<String>,
        reply: Reply<usize>,
    },
    /// 还没被记忆提取扫过的轮次。
    ListUnscannedTurns {
        limit: usize,
        reply: Reply<Vec<PendingMemory>>,
    },
    MarkMemoryScanned {
        turn_id: String,
        reply: Reply<()>,
    },
    /// 学习单元列表；给语言时只取该语言。不碰模型，纯本机读取。
    ListLearningUnits {
        language: Option<String>,
        reply: Reply<Vec<LearningUnitRecord>>,
    },
    /// 写入一个学习单元，带期望版本（None = 只允许新建）。
    UpsertLearningUnit {
        unit: LearningUnitInput,
        expected_version: Option<u64>,
        reply: Reply<LearningUnitRecord>,
    },
    /// 整包替换学习单元（导入备份）：单事务。
    ReplaceLearningUnits {
        units: Vec<LearningUnitInput>,
        reply: Reply<u64>,
    },
    /// 清空全部语言的学习单元。
    ClearLearningUnits {
        reply: Reply<u64>,
    },
    Restore {
        session_id: String,
        reply: Reply<MachineSnapshot>,
    },
    ListSessions {
        limit: usize,
        sort: SessionSort,
        filter: SessionFilter,
        reply: Reply<Vec<Session>>,
    },
    SearchSessions {
        query: String,
        limit: usize,
        sort: SessionSort,
        filter: SessionFilter,
        reply: Reply<Vec<Session>>,
    },
    SetSessionPinned {
        session_id: String,
        pinned: bool,
        reply: Reply<Session>,
    },
    RenameSession {
        session_id: String,
        topic: String,
        reply: Reply<Session>,
    },
    DeleteSession {
        session_id: String,
        reply: Reply<()>,
    },
    /// 批量删除会话：返回真正删掉的条数。
    DeleteSessions {
        ids: Vec<String>,
        reply: Reply<usize>,
    },
    /// 一键清理会话：before 为空表示全部；keep_pinned 为真时保留置顶。
    ClearSessions {
        before: Option<i64>,
        keep_pinned: bool,
        reply: Reply<usize>,
    },
    ExportSession {
        session_id: String,
        format: String,
        reply: Reply<SessionExport>,
    },
    LowScoreTurns {
        below: u8,
        limit: usize,
        reply: Reply<Vec<TurnRecord>>,
    },
    SetThresholds {
        thresholds: Thresholds,
        reply: Reply<()>,
    },
}

pub struct CoachActor {
    machine: PracticeMachine,
    repo: Box<dyn SessionRepo + Send>,
    current: CurrentContext,
    thresholds: Thresholds,
}

fn now_millis() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

impl CoachActor {
    pub fn new(repo: Box<dyn SessionRepo + Send>, thresholds: Thresholds) -> Self {
        CoachActor {
            machine: PracticeMachine::new(thresholds),
            repo,
            current: CurrentContext::default(),
            thresholds,
        }
    }

    pub async fn run(mut self, mut rx: mpsc::Receiver<CoachCommand>) {
        while let Some(cmd) = rx.recv().await {
            self.handle(cmd);
        }
    }

    fn handle(&mut self, cmd: CoachCommand) {
        match cmd {
            CoachCommand::Submit { reply } => {
                let _ = reply.send(self.submit());
            }
            CoachCommand::Release { reply } => {
                let _ = reply.send(self.release_turn());
            }
            CoachCommand::ListPendingScoring { limit, reply } => {
                let _ = reply.send(self.list_pending_scoring(limit));
            }
            CoachCommand::SaveHistoricalScore { score, reply } => {
                let _ = reply.send(self.save_historical_score(score));
            }
            CoachCommand::SaveArticleScore {
                session_id,
                report,
                paragraphs,
                chars,
                model_id,
                reply,
            } => {
                let _ = reply.send(self.save_article_score(
                    &session_id,
                    report,
                    paragraphs,
                    chars,
                    model_id,
                ));
            }
            CoachCommand::ArticleScores { session_id, reply } => {
                let _ = reply.send(self.article_scores(&session_id));
            }
            CoachCommand::CancelSubmit { reply } => {
                let _ = reply.send(self.cancel_submit());
            }
            CoachCommand::RecordMessage {
                role,
                content,
                reply,
            } => {
                let _ = reply.send(self.record_message(&role, &content));
            }
            CoachCommand::SessionHistory { session_id, reply } => {
                let _ = reply.send(self.session_history(&session_id));
            }
            CoachCommand::CurrentReport { reply } => {
                let _ = reply.send(self.current_report());
            }
            CoachCommand::GetSession { session_id, reply } => {
                let _ = reply.send(self.get_session(&session_id));
            }
            CoachCommand::ApplyScore {
                report,
                meta,
                reply,
            } => {
                let _ = reply.send(self.apply_score(report, meta));
            }
            CoachCommand::NextTurn { prompt, reply } => {
                let _ = reply.send(self.next_turn(prompt));
            }
            CoachCommand::Reset { reply } => {
                let _ = reply.send(self.reset());
            }
            CoachCommand::Snapshot { reply } => {
                let _ = reply.send(Ok(self.snap()));
            }
            CoachCommand::StartSession {
                topic,
                config_version,
                role,
                mode,
                target_language,
                ui_language,
                reply,
            } => {
                let _ = reply.send(self.start_session(
                    &topic,
                    &config_version,
                    role,
                    mode,
                    target_language,
                    ui_language,
                ));
            }
            CoachCommand::SetRole { role, reply } => {
                let _ = reply.send(self.set_role(role));
            }
            CoachCommand::ListMemories { reply } => {
                let _ = reply.send(self.list_memories());
            }
            CoachCommand::PutMemory {
                id,
                content,
                kind,
                source,
                reply,
            } => {
                let _ = reply.send(self.put_memory(id.as_deref(), &content, &kind, &source));
            }
            CoachCommand::DeleteMemory { id, reply } => {
                let _ = reply.send(self.delete_memory(&id));
            }
            CoachCommand::DeleteMemories { ids, reply } => {
                let _ = reply.send(self.delete_memories(&ids));
            }
            CoachCommand::ListUnscannedTurns { limit, reply } => {
                let _ = reply.send(self.list_unscanned_turns(limit));
            }
            CoachCommand::MarkMemoryScanned { turn_id, reply } => {
                let _ = reply.send(self.mark_memory_scanned(&turn_id));
            }
            CoachCommand::ListLearningUnits { language, reply } => {
                let _ = reply.send(self.list_learning_units(language.as_deref()));
            }
            CoachCommand::UpsertLearningUnit {
                unit,
                expected_version,
                reply,
            } => {
                let _ = reply.send(self.upsert_learning_unit(&unit, expected_version));
            }
            CoachCommand::ReplaceLearningUnits { units, reply } => {
                let _ = reply.send(self.replace_learning_units(&units));
            }
            CoachCommand::ClearLearningUnits { reply } => {
                let _ = reply.send(self.clear_learning_units());
            }
            CoachCommand::Restore { session_id, reply } => {
                let _ = reply.send(self.restore(&session_id));
            }
            CoachCommand::ListSessions {
                limit,
                sort,
                filter,
                reply,
            } => {
                let _ = reply.send(
                    self.repo
                        .list_sessions(limit, sort, filter)
                        .map_err(CoachError::from),
                );
            }
            CoachCommand::SearchSessions {
                query,
                limit,
                sort,
                filter,
                reply,
            } => {
                let _ = reply.send(
                    self.repo
                        .search_sessions(&query, limit, sort, filter)
                        .map_err(CoachError::from),
                );
            }
            CoachCommand::SetSessionPinned {
                session_id,
                pinned,
                reply,
            } => {
                let _ = reply.send(
                    self.repo
                        .set_session_pinned(&session_id, pinned)
                        .map_err(CoachError::from),
                );
            }
            CoachCommand::RenameSession {
                session_id,
                topic,
                reply,
            } => {
                let _ = reply.send(self.rename_session(&session_id, &topic));
            }
            CoachCommand::DeleteSession { session_id, reply } => {
                let _ = reply.send(self.delete_session(&session_id));
            }
            CoachCommand::DeleteSessions { ids, reply } => {
                let _ = reply.send(self.delete_sessions(&ids));
            }
            CoachCommand::ClearSessions {
                before,
                keep_pinned,
                reply,
            } => {
                let _ = reply.send(self.clear_sessions(before, keep_pinned));
            }
            CoachCommand::ExportSession {
                session_id,
                format,
                reply,
            } => {
                let _ = reply.send(self.export_session(&session_id, &format));
            }
            CoachCommand::LowScoreTurns {
                below,
                limit,
                reply,
            } => {
                let _ = reply.send(
                    self.repo
                        .low_score_turns(below, limit)
                        .map_err(CoachError::from),
                );
            }
            CoachCommand::SetThresholds { thresholds, reply } => {
                self.thresholds = thresholds;
                // 状态机内部也持有阈值，必须同步，否则判定会用旧值。
                self.machine.set_thresholds(thresholds);
                let _ = reply.send(Ok(()));
            }
        }
    }

    /// 状态机快照 + 当前轮次（由 Actor 的持久化上下文补充）。
    fn snap(&self) -> MachineSnapshot {
        let mut snap = self.machine.snapshot();
        snap.round = if self.current.turn_id.is_some() {
            self.current.ordinal.max(1)
        } else {
            self.current.ordinal + 1
        };
        snap.prompt = self.current.prompt.clone();
        snap
    }

    fn submit(&mut self) -> Result<MachineSnapshot, CoachError> {
        self.machine.submit_answer()?;
        Ok(self.snap())
    }

    /// 不打分直接结束本轮。
    ///
    /// 对话链路提交后立即调用，让用户不必等模型打分就能继续聊；
    /// 这一轮的分数由后台批量任务基于聊天记录补写。
    fn release_turn(&mut self) -> Result<MachineSnapshot, CoachError> {
        self.machine.release()?;
        self.sync_turn_state()?;
        Ok(self.snap())
    }

    fn cancel_submit(&mut self) -> Result<MachineSnapshot, CoachError> {
        self.machine.cancel_submit()?;
        // 撤销提交也要落库：否则重启后 DB 里仍是「等待打分」，恢复时会退回可作答状态，
        // 与用户刚看到的界面不一致。
        self.sync_turn_state()?;
        Ok(self.snap())
    }

    /// 列出等待补评分的轮次。
    ///
    /// 判定只看两个事实：这一轮有用户原话、且还没有任何分数。**不看轮次状态**——
    /// 评分移出对话链路之前的历史记录停在 `idle`，但内容是真实的，照样该补。
    /// 翻译模式的输入是母语，评它不是「英语水平」，跳过。
    fn list_pending_scoring(&self, limit: usize) -> Result<Vec<PendingTurn>, CoachError> {
        if limit == 0 {
            return Ok(Vec::new());
        }
        let sessions = self
            .repo
            .list_sessions(50, SessionSort::Recent, SessionFilter::All)?;
        let mut pending = Vec::new();
        for session in sessions {
            // 旧的翻译会话（mode=translate）整段不打分：它的输入全是母语，评它没意义。
            // 陪练与翻译合并后新会话都是 coach 模式，一段会话里可能既有陪练轮也有翻译轮，
            // 所以下面还要按**轮次**再判一次：气泡下挂了译文消息的就是翻译轮，跳过。
            if session.mode.needs_translation() {
                continue;
            }
            // 写作会话由「整篇批改」（`score_article`，作文 rubric）负责，
            // 不走这条逐句补分：拿口语标尺评作文段落，会把句子都对、
            // 整篇却没有推进的文章评成高分，口径整个错位。
            if session.mode == SessionMode::Writing {
                continue;
            }
            let messages = self.repo.list_messages(&session.id)?;
            for turn in self.repo.list_turns(&session.id)? {
                if pending.len() >= limit {
                    return Ok(pending);
                }
                // 正在进行的这一轮还没说完，先不评。
                if self.current.turn_id.as_deref() == Some(turn.id.as_str()) {
                    continue;
                }
                // 翻译轮（用户说母语、气泡下给译文）不打分。用消息角色判断而不是会话模式，
                // 是因为两种轮次现在共存于同一段 coach 会话，会话级开关已经分不开了。
                if turn_has_translation(&messages, &turn.id) {
                    continue;
                }
                if self.repo.last_score(&turn.id)?.is_some() {
                    continue;
                }
                let answer = messages
                    .iter()
                    .rev()
                    .find(|m| m.turn_id == turn.id && m.role == "user")
                    .map(|m| m.content.trim().to_string());
                // 与话题一字不差的「用户消息」其实是话题本身（旧版本开场时误落库），
                // 评它等于给题目打分，没有意义。
                let topic = session.topic.trim();
                let Some(answer) = answer.filter(|a| !a.is_empty() && a.as_str() != topic) else {
                    continue;
                };
                pending.push(PendingTurn {
                    turn_id: turn.id,
                    topic: session.topic.clone(),
                    answer,
                    attempt: turn.attempts.max(1),
                    mode: session.mode,
                    role: session.role,
                    target_language: session.target_language,
                    ui_language: session.ui_language,
                });
            }
        }
        Ok(pending)
    }

    /// 追加一条历史分数：只写记录，不推动状态机——那一轮早已结束。
    fn save_historical_score(&mut self, score: ScoreRecord) -> Result<(), CoachError> {
        self.repo.append_score(&score)?;
        Ok(())
    }

    /// 追加一次整篇批改的分数：篇级记录挂在会话上，与逐句的 `scores` 分表。
    ///
    /// `attempt` 由库里已有的条数推出来，而不是由前端数——
    /// 重启、重进会话之后前端那份计数是零，交给它算会写出重复的「第 1 次」。
    fn save_article_score(
        &mut self,
        session_id: &str,
        report: ScoreReport,
        paragraphs: u32,
        chars: u32,
        model_id: String,
    ) -> Result<ArticleScoreRecord, CoachError> {
        let existing = self.repo.list_article_scores(session_id)?;
        let attempt = existing.last().map(|s| s.attempt).unwrap_or(0) + 1;
        let now = now_millis();
        let record = ArticleScoreRecord {
            id: format!("art_{}_{}_{}", session_id, now, record_seq()),
            session_id: session_id.to_string(),
            attempt,
            total: report.total,
            dimensions: report.dimensions,
            comments: report.comments,
            paragraphs,
            chars,
            model_id,
            created_at: now,
        };
        self.repo.append_article_score(&record)?;
        Ok(record)
    }

    fn article_scores(&self, session_id: &str) -> Result<Vec<ArticleScoreRecord>, CoachError> {
        Ok(self.repo.list_article_scores(session_id)?)
    }

    fn record_message(&mut self, role: &str, content: &str) -> Result<(), CoachError> {
        if content.trim().is_empty() {
            return Ok(());
        }
        let Some(session_id) = self.current.session_id.clone() else {
            return Ok(());
        };
        let turn_id = match &self.current.turn_id {
            Some(id) => id.clone(),
            None => {
                let ordinal = self.current.ordinal + 1;
                let prompt = self.current.prompt.clone();
                let turn = self
                    .repo
                    .create_turn(&session_id, ordinal, &prompt, now_millis())?;
                self.current.turn_id = Some(turn.id.clone());
                self.current.ordinal = ordinal;
                turn.id
            }
        };
        let now = now_millis();
        self.repo.append_message(&MessageRecord {
            id: format!("msg_{turn_id}_{role}_{now}_{}", record_seq()),
            turn_id,
            role: role.to_string(),
            content: content.to_string(),
            created_at: now,
        })?;
        Ok(())
    }

    fn session_history(&self, session_id: &str) -> Result<SessionHistory, CoachError> {
        Ok(SessionHistory {
            turns: self.repo.list_turns(session_id)?,
            messages: self.repo.list_messages(session_id)?,
            scores: self.repo.list_scores(session_id)?,
        })
    }

    /// 当前轮最近一次打分。
    ///
    /// 中文提示助手要拿到这一轮的评分与升级说法，
    /// 但它不该由调用方转手传进来——落库的那份才是权威。
    fn current_report(&self) -> Result<Option<ScoreReport>, CoachError> {
        let Some(turn_id) = self.current.turn_id.as_ref() else {
            return Ok(None);
        };
        let Some(score) = self.repo.last_score(turn_id)? else {
            return Ok(None);
        };
        Ok(Some(ScoreReport {
            dimensions: score.dimensions,
            total: score.total,
            comments: Vec::new(),
            upgrade: score.upgrade,
            alternatives: score.alternatives,
        }))
    }

    fn get_session(&self, session_id: &str) -> Result<Session, CoachError> {
        self.repo
            .get_session(session_id)?
            .ok_or_else(|| CoachError::Internal(format!("会话不存在: {session_id}")))
    }

    fn next_turn(&mut self, prompt: Option<String>) -> Result<MachineSnapshot, CoachError> {
        if self.machine.state() != PracticeState::TurnComplete {
            // 交给状态机返回原有的非法转移错误。
            self.machine.next_turn()?;
        }
        let prompt = prompt
            .as_deref()
            .map(str::trim)
            .filter(|p| !p.is_empty())
            .unwrap_or_default()
            .to_string();

        if let Some(session_id) = self.current.session_id.clone() {
            let ordinal = self.current.ordinal + 1;
            let turn = self
                .repo
                .create_turn(&session_id, ordinal, &prompt, now_millis())?;
            self.machine.next_turn()?;
            self.current.turn_id = Some(turn.id);
            self.current.ordinal = ordinal;
        } else {
            self.machine.next_turn()?;
            self.current.turn_id = None;
        }
        self.current.prompt = prompt;
        Ok(self.snap())
    }

    fn reset(&mut self) -> Result<MachineSnapshot, CoachError> {
        // 重新开始“本轮”：保留轮次与轮次记录，只把状态机退回待作答。
        self.machine.reset();
        // 重置必须落库：否则重启后从 DB 读回的仍是重置前的状态，用户会看到被“重置”掉的
        // 那一轮又回来了。
        self.sync_turn_state()?;
        Ok(self.snap())
    }

    /// 把状态机当前的状态与提交次数写回当前轮次。
    ///
    /// 没有进行中的轮次时什么都不做（新一轮还没落库）。
    fn sync_turn_state(&mut self) -> Result<(), CoachError> {
        if let Some(turn_id) = self.current.turn_id.clone() {
            self.repo
                .save_turn_state(&turn_id, self.machine.state(), self.machine.attempts())?;
        }
        Ok(())
    }

    fn apply_score(
        &mut self,
        report: ScoreReport,
        meta: PersistMeta,
    ) -> Result<MachineSnapshot, CoachError> {
        // 先记下转移前的上下文；落库失败时需要把它和状态机一起回滚，
        // 避免「状态机已前进、库里没记录」的不一致。
        let context_before = self.current.clone();
        self.machine.apply_score(report.clone())?;

        match self.persist(&report, &meta) {
            Ok(()) => Ok(self.snap()),
            Err(e) => {
                // 回滚：撤销这次 apply_score 的状态转移，并恢复转移前的上下文。
                self.machine.undo_last_apply_score();
                self.current = context_before;
                tracing::warn!(error = %e, "打分落库失败，已回滚状态机与上下文");
                Err(e)
            }
        }
    }

    fn persist(&mut self, report: &ScoreReport, meta: &PersistMeta) -> Result<(), CoachError> {
        let now = now_millis();

        // 消息与打分共用同一序号（本轮第几次提交），由状态机快照决定。
        let attempt = self.machine.attempts();
        let need_session = self.current.session_id.is_none();
        let need_turn = self.current.turn_id.is_none();
        let next_ordinal = self.current.ordinal + 1;

        let write = TurnWrite {
            session_id: self.current.session_id.as_deref(),
            new_session: need_session.then_some(SessionSpec {
                topic: &meta.topic,
                config_version: &meta.config_version,
                at: now,
                role: meta.role,
                mode: meta.mode,
                target_language: meta.target_language,
                ui_language: meta.ui_language,
            }),
            turn_id: self.current.turn_id.as_deref(),
            new_turn: need_turn.then_some(TurnSpec {
                ordinal: next_ordinal,
                prompt: &meta.topic,
                at: now,
            }),
            ordinal: self.current.ordinal,
            role: "user",
            content: &meta.answer,
            score: ScoreWrite {
                attempt,
                total: report.total,
                verdict: report.verdict(&self.thresholds),
                dimensions: &report.dimensions,
                model_id: &meta.model_id,
                upgrade: report.upgrade.as_deref(),
                alternatives: &report.alternatives,
            },
            state: self.machine.state(),
            attempts: attempt,
            at: now,
        };

        // 会话、轮次、消息、打分、轮次状态同进同退：失败时不留孤儿数据。
        let persisted = self.repo.persist_turn(write)?;

        tracing::debug!(
            turn_id = %persisted.turn_id,
            attempt,
            total = report.total,
            "评分已落库"
        );

        self.current.session_id = Some(persisted.session_id);
        self.current.turn_id = Some(persisted.turn_id);
        self.current.ordinal = persisted.ordinal;
        if need_turn {
            self.current.prompt = meta.topic.clone();
        }

        Ok(())
    }

    fn start_session(
        &mut self,
        topic: &str,
        config_version: &str,
        role: Option<RoleId>,
        mode: SessionMode,
        target_language: Language,
        ui_language: UiLanguage,
    ) -> Result<Session, CoachError> {
        let session = self.repo.create_session(
            topic,
            config_version,
            now_millis(),
            role,
            mode,
            target_language,
            ui_language,
        )?;
        self.machine = PracticeMachine::new(self.thresholds);
        // 会话一建立就落一条轮次，消息与打分才有稳定的归属。
        let turn = self.repo.create_turn(&session.id, 1, topic, now_millis())?;
        self.current = CurrentContext {
            session_id: Some(session.id.clone()),
            turn_id: Some(turn.id),
            ordinal: 1,
            prompt: topic.to_string(),
        };
        Ok(session)
    }

    /// 换陪练对象。当前会话的角色列跟着更新，历史才解释得通。
    fn set_role(&mut self, role: Option<RoleId>) -> Result<(), CoachError> {
        if let Some(session_id) = self.current.session_id.as_deref() {
            self.repo.set_session_role(session_id, role)?;
        }
        Ok(())
    }

    // ----- AI 记录维护（用户档案记忆） -----

    fn list_memories(&self) -> Result<Vec<MemoryRecord>, CoachError> {
        Ok(self.repo.list_memories()?)
    }

    /// 写一条记忆：有 id 是编辑，没有 id 是新增。内容与分类都 trim，空内容拒绝。
    /// `source` 标记来源：手动维护传 manual，AI 提取传 ai；未知值按 ai 处理。
    fn put_memory(
        &mut self,
        id: Option<&str>,
        content: &str,
        kind: &str,
        source: &str,
    ) -> Result<MemoryRecord, CoachError> {
        let content = content.trim();
        if content.is_empty() {
            return Err(CoachError::Internal("记忆内容不能为空".to_string()));
        }
        let kind = kind.trim();
        let kind = if kind.is_empty() { "fact" } else { kind };
        let source = match source.trim() {
            "manual" => "manual",
            _ => "ai",
        };
        let now = now_millis();
        Ok(match id {
            Some(id) => self.repo.put_memory(id, content, kind, source, now)?,
            None => self.repo.add_memory(content, kind, source, now)?,
        })
    }

    /// 批量删除记忆：记忆压缩用它替换旧条目。
    fn delete_memories(&mut self, ids: &[String]) -> Result<usize, CoachError> {
        Ok(self.repo.delete_memories(ids)?)
    }

    fn delete_memory(&mut self, id: &str) -> Result<bool, CoachError> {
        Ok(self.repo.delete_memory(id)?)
    }

    fn list_unscanned_turns(&self, limit: usize) -> Result<Vec<PendingMemory>, CoachError> {
        Ok(self.repo.list_unscanned_turns(limit)?)
    }

    fn mark_memory_scanned(&mut self, turn_id: &str) -> Result<(), CoachError> {
        Ok(self.repo.mark_memory_scanned(turn_id, now_millis())?)
    }

    // ----- 连续学习单元 -----

    fn list_learning_units(
        &self,
        language: Option<&str>,
    ) -> Result<Vec<LearningUnitRecord>, CoachError> {
        Ok(self.repo.list_learning_units(language)?)
    }

    fn upsert_learning_unit(
        &mut self,
        unit: &LearningUnitInput,
        expected_version: Option<u64>,
    ) -> Result<LearningUnitRecord, CoachError> {
        // 校验与版本比对都在仓储内完成，Actor 只负责串行化：
        // 同一进程的多窗口写同一单元时，后到的那个会拿到 Conflict 而不是覆盖。
        Ok(self.repo.upsert_learning_unit(unit, expected_version)?)
    }

    fn replace_learning_units(&mut self, units: &[LearningUnitInput]) -> Result<u64, CoachError> {
        Ok(self.repo.replace_learning_units(units)?)
    }

    fn clear_learning_units(&mut self) -> Result<u64, CoachError> {
        Ok(self.repo.clear_learning_units()?)
    }

    fn rename_session(&mut self, session_id: &str, topic: &str) -> Result<Session, CoachError> {
        let topic = topic.trim();
        if topic.is_empty() {
            return Err(CoachError::Internal("话题不能为空".to_string()));
        }
        Ok(self.repo.rename_session(session_id, topic)?)
    }

    /// 删除会话；若删的正是当前会话，同步清空状态机与上下文。
    fn delete_session(&mut self, session_id: &str) -> Result<(), CoachError> {
        self.repo.delete_session(session_id)?;
        if self.current.session_id.as_deref() == Some(session_id) {
            self.reset_context();
        }
        Ok(())
    }

    /// 批量删除会话；当前会话被删掉时同样清空状态机与上下文。
    fn delete_sessions(&mut self, ids: &[String]) -> Result<usize, CoachError> {
        let removed = self.repo.delete_sessions(ids)?;
        if let Some(current) = self.current.session_id.as_deref() {
            if ids.iter().any(|id| id == current) {
                self.reset_context();
            }
        }
        Ok(removed)
    }

    /// 一键清理会话；当前会话被清掉时同样清空状态机与上下文。
    fn clear_sessions(
        &mut self,
        before: Option<i64>,
        keep_pinned: bool,
    ) -> Result<usize, CoachError> {
        let removed = self.repo.clear_sessions(before, keep_pinned)?;
        if let Some(current) = self.current.session_id.as_deref() {
            let still_there = self.repo.get_session(current)?.is_some();
            if !still_there {
                self.reset_context();
            }
        }
        Ok(removed)
    }

    /// 当前会话不在了就把状态机与上下文清空。
    fn reset_context(&mut self) {
        self.machine = PracticeMachine::new(self.thresholds);
        self.current = CurrentContext::default();
    }

    fn export_session(&self, session_id: &str, format: &str) -> Result<SessionExport, CoachError> {
        let format = ExportFormat::parse(format)
            .ok_or_else(|| CoachError::Internal(format!("不支持的导出格式: {format}")))?;
        let session = self
            .repo
            .get_session(session_id)?
            .ok_or_else(|| CoachError::Internal(format!("会话不存在: {session_id}")))?;
        let history = self.session_history(session_id)?;
        sololexis_core::export_session(&session, &history, format).map_err(CoachError::Internal)
    }

    fn restore(&mut self, session_id: &str) -> Result<MachineSnapshot, CoachError> {
        // 会话可能已被删除：给出明确错误，避免恢复出空上下文。
        let session = self.repo.get_session(session_id)?.ok_or_else(|| {
            CoachError::Storage(sololexis_core::RepoError::NotFound(session_id.to_string()))
        })?;
        let mut turns = self.repo.list_turns(session_id)?;

        // 上一轮已完成但还没点“下一轮”（例如应用在打分后退出）：恢复时直接进入新一轮，
        // 否则用户会卡在 TurnComplete 无法提交。
        if turns
            .last()
            .map(|t| t.state == PracticeState::TurnComplete)
            .unwrap_or(false)
        {
            let ordinal = turns.last().map(|t| t.ordinal).unwrap_or(0) + 1;
            let turn = self
                .repo
                .create_turn(session_id, ordinal, &session.topic, now_millis())?;
            turns.push(turn);
        }

        let turn = turns.last().cloned();
        let last = match &turn {
            Some(t) => self.repo.last_score(&t.id)?,
            None => None,
        };

        // 评分请求本身不可跨进程恢复：停留在 AwaitingScore 时退回可作答状态。
        let (state, attempts) = match &turn {
            Some(t) if t.state == PracticeState::AwaitingScore => (PracticeState::Idle, 0),
            Some(t) => (t.state, t.attempts),
            None => (PracticeState::Idle, 0),
        };

        let report = last.map(|s| ScoreReport {
            dimensions: s.dimensions,
            total: s.total,
            comments: vec![],
            ..Default::default()
        });

        self.machine = PracticeMachine::restore(self.thresholds, state, attempts, report);
        let prompt = turn
            .as_ref()
            .map(|t| t.prompt.trim())
            .filter(|p| !p.is_empty())
            .unwrap_or(&session.topic)
            .to_string();
        self.current = CurrentContext {
            session_id: Some(session_id.to_string()),
            turn_id: turn.as_ref().map(|t| t.id.clone()),
            ordinal: turn.as_ref().map(|t| t.ordinal).unwrap_or(0),
            prompt,
        };

        let mut snap = self.snap();
        snap.history = self.rebuild_history(session_id, &turns)?;
        Ok(snap)
    }

    /// 从落库的轮次与打分重建轨迹，供重启后的「练习轨迹」视图展示。
    fn rebuild_history(
        &self,
        session_id: &str,
        turns: &[TurnRecord],
    ) -> Result<Vec<Transition>, CoachError> {
        if turns.is_empty() {
            return Ok(vec![]);
        }
        let scores = self.repo.list_scores(session_id)?;
        let mut out: Vec<Transition> = Vec::new();
        let mut seq = 0u64;
        let mut from = PracticeState::Idle;

        seq += 1;
        out.push(Transition {
            seq,
            from: PracticeState::Idle,
            action: PracticeAction::Reset,
            to: PracticeState::Idle,
            attempts: 0,
            total: None,
            verdict: None,
            note: format!("开始会话：{}", turns[0].prompt),
        });

        for (i, turn) in turns.iter().enumerate() {
            let turn_scores: Vec<_> = scores.iter().filter(|s| s.turn_id == turn.id).collect();
            for score in &turn_scores {
                seq += 1;
                out.push(Transition {
                    seq,
                    from,
                    action: PracticeAction::SubmitAnswer,
                    to: PracticeState::AwaitingScore,
                    attempts: score.attempt,
                    total: None,
                    verdict: None,
                    note: format!("提交第 {} 次回答", score.attempt),
                });
                // 回放的状态必须用 core 的权威规则推导：只看 verdict 会把
                // 「次数用尽强制放行」的轮次错放成「需修改」。
                let to = state_after_score(score.verdict, score.attempt, &self.thresholds);
                seq += 1;
                out.push(Transition {
                    seq,
                    from: PracticeState::AwaitingScore,
                    action: PracticeAction::ApplyScore,
                    to,
                    attempts: score.attempt,
                    total: Some(score.total),
                    verdict: Some(score.verdict),
                    note: if is_released(score.verdict, score.attempt, &self.thresholds) {
                        "达到最大修改次数，按最佳努力放行".to_string()
                    } else {
                        format!("模型打分 {}", score.total)
                    },
                });
                from = to;
            }

            if i + 1 < turns.len() && !turn_scores.is_empty() {
                seq += 1;
                out.push(Transition {
                    seq,
                    from,
                    action: PracticeAction::NextTurn,
                    to: PracticeState::Idle,
                    attempts: 0,
                    total: None,
                    verdict: None,
                    note: "进入下一轮".to_string(),
                });
                from = PracticeState::Idle;
            }
        }

        Ok(out)
    }
}

/// Actor 的远程句柄：发送命令并等待结果。
#[derive(Clone)]
pub struct CoachHandle {
    tx: mpsc::Sender<CoachCommand>,
}

impl CoachHandle {
    /// 启动 Actor。
    ///
    /// 优先复用当前 tokio runtime；若不在 runtime 上下文里（例如应用启动早期），
    /// 就开一个专用线程跑 runtime，避免 `tokio::spawn` panic。
    pub fn spawn(repo: Box<dyn SessionRepo + Send>, thresholds: Thresholds) -> Self {
        let (tx, rx) = mpsc::channel(64);
        let actor = CoachActor::new(repo, thresholds);

        match tokio::runtime::Handle::try_current() {
            Ok(handle) => {
                handle.spawn(actor.run(rx));
            }
            Err(_) => {
                std::thread::spawn(move || {
                    let rt = tokio::runtime::Builder::new_current_thread()
                        .build()
                        .expect("创建 tokio runtime 失败");
                    rt.block_on(actor.run(rx));
                });
            }
        }

        CoachHandle { tx }
    }

    async fn call<T>(&self, make: impl FnOnce(Reply<T>) -> CoachCommand) -> Result<T, CoachError> {
        let (tx, rx) = oneshot::channel();
        self.tx
            .send(make(tx))
            .await
            .map_err(|_| CoachError::Internal("练习服务已停止".to_string()))?;
        rx.await
            .map_err(|_| CoachError::Internal("练习服务无响应".to_string()))?
    }

    pub async fn submit(&self) -> Result<MachineSnapshot, CoachError> {
        self.call(|reply| CoachCommand::Submit { reply }).await
    }

    /// 不打分直接结束本轮；分数稍后由后台批量分析补写。
    pub async fn release(&self) -> Result<MachineSnapshot, CoachError> {
        self.call(|reply| CoachCommand::Release { reply }).await
    }

    /// 待补评分的轮次：有用户原话、还没有分数。
    pub async fn list_pending_scoring(&self, limit: usize) -> Result<Vec<PendingTurn>, CoachError> {
        self.call(|reply| CoachCommand::ListPendingScoring { limit, reply })
            .await
    }

    /// 追加一条历史分数，不推动状态机。
    pub async fn save_historical_score(&self, score: ScoreRecord) -> Result<(), CoachError> {
        self.call(|reply| CoachCommand::SaveHistoricalScore { score, reply })
            .await
    }

    /// 追加一次整篇批改的分数，返回落库后的记录（带第几次、时间戳）。
    pub async fn save_article_score(
        &self,
        session_id: String,
        report: ScoreReport,
        paragraphs: u32,
        chars: u32,
        model_id: String,
    ) -> Result<ArticleScoreRecord, CoachError> {
        self.call(|reply| CoachCommand::SaveArticleScore {
            session_id,
            report,
            paragraphs,
            chars,
            model_id,
            reply,
        })
        .await
    }

    /// 某一篇（会话）的全部整批分数。
    pub async fn article_scores(
        &self,
        session_id: String,
    ) -> Result<Vec<ArticleScoreRecord>, CoachError> {
        self.call(|reply| CoachCommand::ArticleScores { session_id, reply })
            .await
    }

    pub async fn cancel_submit(&self) -> Result<MachineSnapshot, CoachError> {
        self.call(|reply| CoachCommand::CancelSubmit { reply })
            .await
    }

    pub async fn record_message(&self, role: String, content: String) -> Result<(), CoachError> {
        self.call(|reply| CoachCommand::RecordMessage {
            role,
            content,
            reply,
        })
        .await
    }

    pub async fn session_history(&self, session_id: String) -> Result<SessionHistory, CoachError> {
        self.call(|reply| CoachCommand::SessionHistory { session_id, reply })
            .await
    }

    /// 当前轮最近一次打分；没有轮次或还没打分时返回 `None`。
    pub async fn current_report(&self) -> Result<Option<ScoreReport>, CoachError> {
        self.call(|reply| CoachCommand::CurrentReport { reply })
            .await
    }

    pub async fn get_session(&self, session_id: String) -> Result<Session, CoachError> {
        self.call(|reply| CoachCommand::GetSession { session_id, reply })
            .await
    }

    pub async fn apply_score(
        &self,
        report: ScoreReport,
        meta: PersistMeta,
    ) -> Result<MachineSnapshot, CoachError> {
        self.call(|reply| CoachCommand::ApplyScore {
            report,
            meta,
            reply,
        })
        .await
    }

    pub async fn next_turn(&self, prompt: Option<String>) -> Result<MachineSnapshot, CoachError> {
        self.call(|reply| CoachCommand::NextTurn { prompt, reply })
            .await
    }

    pub async fn reset(&self) -> Result<MachineSnapshot, CoachError> {
        self.call(|reply| CoachCommand::Reset { reply }).await
    }

    pub async fn snapshot(&self) -> Result<MachineSnapshot, CoachError> {
        self.call(|reply| CoachCommand::Snapshot { reply }).await
    }

    pub async fn start_session(
        &self,
        topic: String,
        config_version: String,
        role: Option<RoleId>,
        mode: SessionMode,
        target_language: Language,
        ui_language: UiLanguage,
    ) -> Result<Session, CoachError> {
        self.call(|reply| CoachCommand::StartSession {
            topic,
            config_version,
            role,
            mode,
            target_language,
            ui_language,
            reply,
        })
        .await
    }

    pub async fn set_role(&self, role: Option<RoleId>) -> Result<(), CoachError> {
        self.call(|reply| CoachCommand::SetRole { role, reply })
            .await
    }

    pub async fn list_memories(&self) -> Result<Vec<MemoryRecord>, CoachError> {
        self.call(|reply| CoachCommand::ListMemories { reply })
            .await
    }

    pub async fn put_memory(
        &self,
        id: Option<String>,
        content: String,
        kind: String,
        source: String,
    ) -> Result<MemoryRecord, CoachError> {
        self.call(|reply| CoachCommand::PutMemory {
            id,
            content,
            kind,
            source,
            reply,
        })
        .await
    }

    pub async fn delete_memory(&self, id: String) -> Result<bool, CoachError> {
        self.call(|reply| CoachCommand::DeleteMemory { id, reply })
            .await
    }

    pub async fn list_learning_units(
        &self,
        language: Option<String>,
    ) -> Result<Vec<LearningUnitRecord>, CoachError> {
        self.call(|reply| CoachCommand::ListLearningUnits { language, reply })
            .await
    }

    pub async fn upsert_learning_unit(
        &self,
        unit: LearningUnitInput,
        expected_version: Option<u64>,
    ) -> Result<LearningUnitRecord, CoachError> {
        self.call(|reply| CoachCommand::UpsertLearningUnit {
            unit,
            expected_version,
            reply,
        })
        .await
    }

    pub async fn replace_learning_units(
        &self,
        units: Vec<LearningUnitInput>,
    ) -> Result<u64, CoachError> {
        self.call(|reply| CoachCommand::ReplaceLearningUnits { units, reply })
            .await
    }

    pub async fn clear_learning_units(&self) -> Result<u64, CoachError> {
        self.call(|reply| CoachCommand::ClearLearningUnits { reply })
            .await
    }

    pub async fn list_unscanned_turns(
        &self,
        limit: usize,
    ) -> Result<Vec<PendingMemory>, CoachError> {
        self.call(|reply| CoachCommand::ListUnscannedTurns { limit, reply })
            .await
    }

    pub async fn mark_memory_scanned(&self, turn_id: String) -> Result<(), CoachError> {
        self.call(|reply| CoachCommand::MarkMemoryScanned { turn_id, reply })
            .await
    }

    pub async fn restore(&self, session_id: String) -> Result<MachineSnapshot, CoachError> {
        self.call(|reply| CoachCommand::Restore { session_id, reply })
            .await
    }

    pub async fn set_session_pinned(
        &self,
        session_id: String,
        pinned: bool,
    ) -> Result<Session, CoachError> {
        self.call(|reply| CoachCommand::SetSessionPinned {
            session_id,
            pinned,
            reply,
        })
        .await
    }

    pub async fn list_sessions(
        &self,
        limit: usize,
        sort: SessionSort,
        filter: SessionFilter,
    ) -> Result<Vec<Session>, CoachError> {
        self.call(|reply| CoachCommand::ListSessions {
            limit,
            sort,
            filter,
            reply,
        })
        .await
    }

    pub async fn search_sessions(
        &self,
        query: String,
        limit: usize,
        sort: SessionSort,
        filter: SessionFilter,
    ) -> Result<Vec<Session>, CoachError> {
        self.call(|reply| CoachCommand::SearchSessions {
            query,
            limit,
            sort,
            filter,
            reply,
        })
        .await
    }

    pub async fn rename_session(
        &self,
        session_id: String,
        topic: String,
    ) -> Result<Session, CoachError> {
        self.call(|reply| CoachCommand::RenameSession {
            session_id,
            topic,
            reply,
        })
        .await
    }

    pub async fn delete_session(&self, session_id: String) -> Result<(), CoachError> {
        self.call(|reply| CoachCommand::DeleteSession { session_id, reply })
            .await
    }

    /// 批量删除会话：返回真正删掉的条数。
    pub async fn delete_sessions(&self, ids: Vec<String>) -> Result<usize, CoachError> {
        self.call(|reply| CoachCommand::DeleteSessions { ids, reply })
            .await
    }

    /// 一键清理会话：before 为空表示全部；keep_pinned 为真时保留置顶。
    pub async fn clear_sessions(
        &self,
        before: Option<i64>,
        keep_pinned: bool,
    ) -> Result<usize, CoachError> {
        self.call(|reply| CoachCommand::ClearSessions {
            before,
            keep_pinned,
            reply,
        })
        .await
    }

    /// 批量删除记忆：返回真正删掉的条数。
    pub async fn delete_memories(&self, ids: Vec<String>) -> Result<usize, CoachError> {
        self.call(|reply| CoachCommand::DeleteMemories { ids, reply })
            .await
    }

    pub async fn export_session(
        &self,
        session_id: String,
        format: String,
    ) -> Result<SessionExport, CoachError> {
        self.call(|reply| CoachCommand::ExportSession {
            session_id,
            format,
            reply,
        })
        .await
    }

    pub async fn low_score_turns(
        &self,
        below: u8,
        limit: usize,
    ) -> Result<Vec<TurnRecord>, CoachError> {
        self.call(|reply| CoachCommand::LowScoreTurns {
            below,
            limit,
            reply,
        })
        .await
    }

    pub async fn set_thresholds(&self, thresholds: Thresholds) -> Result<(), CoachError> {
        self.call(|reply| CoachCommand::SetThresholds { thresholds, reply })
            .await
    }
}

#[cfg(test)]
mod tests {
    use super::turn_has_translation;
    use super::CoachHandle;
    use sololexis_core::{Language, MessageRecord, SessionMode, Thresholds, UiLanguage};

    /// 写作会话的段落不能被「逐句补分」扫到。
    ///
    /// 这段会话的每条消息都是一整段作文，拿口语标尺（语法 / 用词 / 句式）去评它，
    /// 会把「句子都对、整篇没有推进」的文章评成高分。写作走 `score_article`。
    #[tokio::test]
    async fn writing_sessions_are_not_picked_up_by_sentence_backfill() {
        let repo = sololexis_store::SqliteRepo::open(":memory:").expect("内存库");
        let coach = CoachHandle::spawn(Box::new(repo), Thresholds::default());

        coach
            .start_session(
                "My essay".into(),
                "1.0.0".into(),
                None,
                SessionMode::Writing,
                Language::En,
                UiLanguage::ZhCn,
            )
            .await
            .expect("建写作会话");
        coach
            .record_message("user".into(), "Online classes saved the semester.".into())
            .await
            .expect("记一段正文");

        // 换一段陪练会话：写作会话的那一轮因此不再是「正在进行的轮次」，
        // 如果模式判断漏了，它就会出现在待补分列表里。
        coach
            .start_session(
                "Small talk".into(),
                "1.0.0".into(),
                None,
                SessionMode::Coach,
                Language::En,
                UiLanguage::ZhCn,
            )
            .await
            .expect("建陪练会话");
        coach
            .record_message("user".into(), "I went to the park yesterday.".into())
            .await
            .expect("记一句陪练");

        // 再开一段空会话，把「正在进行的轮次」让出去：待补分列表只收已经结束的轮次。
        coach
            .start_session(
                "Fresh start".into(),
                "1.0.0".into(),
                None,
                SessionMode::Coach,
                Language::En,
                UiLanguage::ZhCn,
            )
            .await
            .expect("建空会话");

        let pending = coach.list_pending_scoring(10).await.expect("取待补分");
        assert_eq!(pending.len(), 1, "只有陪练那一轮该被补分：{pending:?}");
        assert_eq!(pending[0].mode, SessionMode::Coach);
    }

    fn msg(turn: &str, role: &str) -> MessageRecord {
        MessageRecord {
            id: format!("m_{turn}_{role}"),
            turn_id: turn.to_string(),
            role: role.to_string(),
            content: String::new(),
            created_at: 0,
        }
    }

    #[test]
    fn translation_message_marks_the_turn() {
        let messages = vec![msg("t1", "user"), msg("t1", "translation")];
        assert!(turn_has_translation(&messages, "t1"));
    }

    #[test]
    fn coach_turn_without_translation_is_not_skipped() {
        let messages = vec![
            msg("t1", "user"),
            msg("t1", "upgrade"),
            msg("t1", "assistant"),
        ];
        assert!(!turn_has_translation(&messages, "t1"));
    }

    #[test]
    fn translation_in_another_turn_does_not_leak() {
        // 合并后的同一段会话里，翻译轮与陪练轮共存：判据必须按轮次隔离，
        // 不能因为会话里出现过译文就把陪练轮也跳过。
        let messages = vec![
            msg("t1", "user"),
            msg("t1", "translation"),
            msg("t2", "user"),
            msg("t2", "upgrade"),
            msg("t2", "assistant"),
        ];
        assert!(turn_has_translation(&messages, "t1"));
        assert!(!turn_has_translation(&messages, "t2"));
    }
}
