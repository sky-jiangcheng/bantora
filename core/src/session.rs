//! 会话领域模型与持久化端口。
//!
//! 这里只定义「有什么」和「能做什么」，不关心底层是 SQLite、内存还是文件。
//! 具体实现放在 `sololexis-store`，测试时可用内存实现。

use crate::config::{Language, UiLanguage};
use crate::learning::{LearningUnitInput, LearningUnitRecord};
use crate::roles::RoleId;
use crate::scoring::{DimensionScore, Verdict};
use crate::state::PracticeState;
use serde::{Deserialize, Serialize};

pub type Id = String;

/// 一次连续的练习会话。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Session {
    pub id: Id,
    pub topic: String,
    /// 创建时的配置版本，保证旧记录可解释。
    pub config_version: String,
    pub started_at: i64,
    /// 置顶：始终排在列表最前。
    pub pinned: bool,
    /// 这段对话的对象（妈妈 / 爸爸 / 老师 / 同学 / 鹦鹉）。
    ///
    /// 记在会话上而不是只记在配置里：换人之后回头看旧记录，
    /// 仍然知道当时是在跟谁说话。
    pub role: Option<RoleId>,
    /// 这段对话是陪练、助力还是翻译。
    pub mode: SessionMode,
    /// Target language fixed at creation; restoring must not rewrite it.
    pub target_language: Language,
    /// UI / coach-note language fixed at creation.
    pub ui_language: UiLanguage,
    /// 这段练习最后一次拿到的总分（没有打分时为 None）。
    ///
    /// 记在会话上，会话列表就能直接显示「这段练得怎么样」——
    /// 只看话题标题是看不出好坏的，而分数才是练习App里最该被看见的信息。
    pub last_score: Option<u8>,
}

/// 会话类型：陪练（打分、单次提交即反馈）、助力（只聊天，气泡下给更优表达）、
/// 翻译（母语进、目标语言出）与写作（一篇文章）。
///
/// 陪练与翻译已合并为同一段会话里的两种输入语言：新会话一律以 `Coach` 创建，
/// 每轮按输入语言走陪练或翻译链路，翻译轮靠气泡下的译文消息标记、跳过打分。
/// `Boost` 与 `Translate` 保留仅为识别历史会话（老数据恢复、模式筛选）；
/// `Writing` 是独立会话类型。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum SessionMode {
    /// 陪练模式：打分、改写、单次提交后直接续聊。
    #[default]
    Coach,
    /// 助力模式：只做语言交流，不打分；用户每发一句，气泡下给出更高级、
    /// 更地道的表达，对方直接续聊并可能提问引导。
    Boost,
    /// 翻译模式：用户用母语说话，系统在气泡下给出目标语言译文，
    /// 对方角色直接用目标语言接着聊。不打分、不改写。
    Translate,
    /// Writing mode: one session is one article, each accepted paragraph is a message pair.
    Writing,
}

impl SessionMode {
    pub fn as_str(self) -> &'static str {
        match self {
            SessionMode::Coach => "coach",
            SessionMode::Boost => "boost",
            SessionMode::Translate => "translate",
            SessionMode::Writing => "writing",
        }
    }

    pub fn parse(s: &str) -> Option<Self> {
        match s {
            "coach" => Some(SessionMode::Coach),
            // 旧数据里存的是「free」；保留别名，老会话恢复时不会掉回陪练。
            "boost" | "free" => Some(SessionMode::Boost),
            "translate" => Some(SessionMode::Translate),
            "writing" => Some(SessionMode::Writing),
            _ => None,
        }
    }

    /// 这个模式是否走练习状态机（只有陪练打分）。
    pub fn is_scored(self) -> bool {
        matches!(self, SessionMode::Coach)
    }

    /// 这个模式是否要为用户的话生成目标语言译文。
    pub fn needs_translation(self) -> bool {
        matches!(self, SessionMode::Translate)
    }
}

/// 会话列表排序方式。置顶会话始终优先于排序规则。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SessionSort {
    /// 最近创建优先（默认）。
    Recent,
    /// 最早创建优先。
    Oldest,
    /// 按话题名称字典序。
    Topic,
}

impl SessionSort {
    /// 解析前端 / CLI 传入的排序串；空串回退到最近优先。
    pub fn parse(value: &str) -> Option<Self> {
        match value.trim().to_ascii_lowercase().as_str() {
            "" | "recent" => Some(SessionSort::Recent),
            "oldest" => Some(SessionSort::Oldest),
            "topic" => Some(SessionSort::Topic),
            _ => None,
        }
    }
}

/// 会话列表筛选条件，可与关键词搜索组合。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SessionFilter {
    /// 不筛选。
    All,
    /// 只看置顶。
    Pinned,
    /// 存在低于该分数的轮次。
    LowScore(u8),
    /// 开始时间不早于该 Unix 毫秒。
    Since(i64),
    /// 只看某种类型的会话（陪练 / 助力 / 翻译 / 写作）。
    ///
    /// 新会话统一为陪练；boost / translate 用于找出老会话，写作是独立会话类型。
    Mode(SessionMode),
}

/// 一轮练习：用户说一句 → 打分 → 修改 → 达标。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct TurnRecord {
    pub id: Id,
    pub session_id: Id,
    pub ordinal: u32,
    /// 本轮题目 / 提示语。
    pub prompt: String,
    pub state: PracticeState,
    pub attempts: u32,
    pub created_at: i64,
}

/// 一条等待补评分的轮次。
///
/// 评分已经移出对话链路：对话只负责聊，分数由后台按聊天记录批量补算。
/// 这里把补算需要的最小事实打包好，让批量任务不必再关心会话 / 轮次 / 消息的层次。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PendingTurn {
    pub turn_id: Id,
    /// 会话话题：评分的语境，比 `turn.prompt` 可靠（历史数据的 prompt 曾误存老师回复）。
    pub topic: String,
    /// 用户在这一轮说的那句原话。
    pub answer: String,
    /// 这一轮是第几次提交，写进分数记录用于回溯。
    pub attempt: u32,
    /// 会话的模式：助力模式与陪练一样要评分，翻译模式不评。
    pub mode: SessionMode,
    pub role: Option<RoleId>,
    pub target_language: Language,
    pub ui_language: UiLanguage,
}

/// 批量补评分的结果。
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct BackfillReport {
    /// 本次补上的轮次数。
    pub scored: usize,
    /// 打分失败、下一轮再试的轮次数。
    pub failed: usize,
    /// 受批量上限限制还没轮到的轮次数。
    pub remaining: usize,
}

/// 一条用户档案记忆：「关于你」的可复用事实。
///
/// 来源有两种：AI 从聊天记录里提炼（`source = "ai"`），用户在档案面板
/// 自己写下的（`source = "manual"`，角色、兴趣、目标都以它为准）。
/// 两路汇成同一份档案：注入范围只限陪练对话（接话更懂你）与话题推荐，
/// 不进打分链路，免得“熟悉了就放水”，破坏「未经验证不宣称评分准确」的边界。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct MemoryRecord {
    pub id: Id,
    /// 一句话事实：学习目标、常犯错误、兴趣话题、称呼偏好……
    pub content: String,
    /// 记忆分类：`goal` / `habit` / `interest` / `preference` / `weakness` / `fact`。
    pub kind: String,
    /// 记忆来源：`ai`（从对话提炼）或 `manual`（用户自己填写）。未知值按 ai 处理。
    #[serde(default = "default_memory_source")]
    pub source: String,
    /// 最后一次修改时间（手动编辑或重建）。
    pub updated_at: i64,
}

fn default_memory_source() -> String {
    "ai".to_string()
}

impl MemoryRecord {
    /// 来源是否为用户手写；未知值一律当作 AI 来源。
    pub fn is_manual(&self) -> bool {
        self.source == "manual"
    }
}

/// 一段还没被记忆提取扫过的对话：一个轮次的用户原话 + 对方接话。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PendingMemory {
    pub turn_id: Id,
    /// 该轮的对话文本，按 user → assistant 顺序拼好。
    pub transcript: String,
}

/// 批量提取记忆的结果。
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct BackfillMemoriesReport {
    /// 本次新写入的记忆条数。
    pub updated: usize,
    /// 提取失败、下一轮再试的轮次数。
    pub failed: usize,
    /// 受批量上限限制还没轮到的轮次数。
    pub remaining: usize,
}

/// 记忆压缩（整理档案）的结果。
///
/// 压缩做三件事：去掉重复条目、把超量的旧记忆合并成更少的条目、
/// 保证 AI 记忆条数不超过上限。用户手写的记忆不参与合并。
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct MemoryCompactionReport {
    /// 压缩前的 AI 记忆条数。
    pub before: usize,
    /// 压缩后的 AI 记忆条数。
    pub after: usize,
    /// 被删掉的条数（重复条目 + 被合并掉的旧条目）。
    pub removed: usize,
    /// 合并后新写入的条数。
    pub added: usize,
    /// 是否真的做了压缩：没超限、也没重复时为假。
    pub compacted: bool,
    /// 本次生效的 AI 记忆条数上限。
    pub limit: usize,
}

/// 一条对话消息。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct MessageRecord {
    pub id: Id,
    pub turn_id: Id,
    /// `user` / `assistant` / `hint`。
    ///
    /// `hint` 是陪练里那个说中文的提示助手：它落库、能在历史里回看，
    /// 但不属于英语对话上下文（恢复会话时只取 `user` / `assistant`）。
    pub role: String,
    pub content: String,
    pub created_at: i64,
}

/// 恢复会话所需的完整历史：轮次、消息与打分。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SessionHistory {
    pub turns: Vec<TurnRecord>,
    pub messages: Vec<MessageRecord>,
    pub scores: Vec<ScoreRecord>,
}

/// 长期进步视图里的单次打分；只带展示需要的字段，避免把整份历史推给前端。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ProgressScore {
    /// 打分时间（Unix 毫秒），由前端按本地时区分日聚合。
    pub at: i64,
    pub total: u8,
    pub dimensions: Vec<DimensionScore>,
    /// 判定：决定这一轮算不算「通关」。
    ///
    /// 达标线会随配置变动，所以历史皇冠数不能靠分数反推，
    /// 必须带上当时落库的权威判定。
    pub verdict: Verdict,
    /// 这段练习的话题，洞察里按记录展示时要知道「练的是什么」。
    #[serde(default)]
    pub topic: String,
    /// 用户当时说的那句原话，展开明细时回看「我说了什么」。
    #[serde(default)]
    pub answer: String,
    /// 当时给出的升级表达：回头看旧记录也能照抄。
    #[serde(default)]
    pub upgrade: Option<String>,
    /// 当时的备选说法。
    #[serde(default)]
    pub alternatives: Vec<String>,
}

/// 进步视图里的一次整篇批改：只带展示需要的字段。
///
/// 与 [`ProgressScore`] 分开摆，而不是把两者塞进一个列表：一句话与一篇文章
/// 用的是两套 rubric，混在一个数组里，平均分算出来既不是口语水平也不是写作水平。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ArticleProgress {
    /// 批改时间（Unix 毫秒）。
    pub at: i64,
    /// 这篇的话题：洞察里按记录展示时要知道「写的是什么」。
    pub topic: String,
    /// 这篇属于哪个会话；同一篇批过多次时靠它归并。
    pub session_id: String,
    /// 这篇的第几次批改。
    pub attempt: u32,
    pub total: u8,
    pub dimensions: Vec<DimensionScore>,
    /// 那次批改时这篇的段数与字数：长度增长比分数更能说明「写得动了」。
    pub paragraphs: u32,
    pub chars: u32,
}

/// 跨会话的长期进步数据。`scores` 与 `articles` 都按时间升序。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ProgressOverview {
    pub sessions: usize,
    pub turns: usize,
    pub scores: Vec<ProgressScore>,
    /// 整篇批改记录；老调用方不认识这个字段也照常工作。
    #[serde(default)]
    pub articles: Vec<ArticleProgress>,
}

/// 一次打分。**不可变**：只追加，不覆盖。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ScoreRecord {
    pub id: Id,
    pub turn_id: Id,
    /// 本轮第几次提交。
    pub attempt: u32,
    pub total: u8,
    pub verdict: Verdict,
    pub dimensions: Vec<DimensionScore>,
    /// 产生该分数的模型，用于 A/B 与归因。
    pub model_id: String,
    pub created_at: i64,
    /// 当时给出的「升级表达」：回头看旧记录也能照抄。
    #[serde(default)]
    pub upgrade: Option<String>,
    /// 当时给出的备选说法。
    #[serde(default)]
    pub alternatives: Vec<String>,
}

/// 错题本条目：低分轮次 + 该轮最近一次打分 + 所属话题。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct MistakeItem {
    pub turn: TurnRecord,
    pub score: Option<ScoreRecord>,
    pub topic: String,
}

/// 一次整篇批改的打分。**不可变**：只追加，不覆盖。
///
/// 为什么单开一张表而不是塞进 `scores`：`scores` 一行对应**一个轮次**，
/// 也就是一句话；文章是**一个会话**里的若干段合起来的一篇。
/// 硬塞进 `scores` 会让「一段」和「一篇」变成同一种记录，
/// 洞察里算平均分时两种标尺会被混着平均。
///
/// 也不存判定（达标 / 需修改）：达标线随配置变动，
/// 历史记录不能靠分数反推当时的判定，所以判定一律在渲染时按当前阈值现算。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ArticleScoreRecord {
    pub id: Id,
    pub session_id: String,
    /// 这篇的第几次批改，从 1 开始。
    pub attempt: u32,
    pub total: u8,
    pub dimensions: Vec<DimensionScore>,
    /// 逐段点评与「最值得改的一点」，存原文，渲染时再决定去掉哪层前缀。
    #[serde(default)]
    pub comments: Vec<String>,
    /// 这篇当时有几段。
    pub paragraphs: u32,
    /// 这篇当时多少字（字符数）：进步曲线看长度比看分数更诚实。
    pub chars: u32,
    pub model_id: String,
    pub created_at: i64,
}

#[derive(Debug, thiserror::Error)]
pub enum RepoError {
    #[error("记录不存在: {0}")]
    NotFound(String),
    #[error("存储后端错误: {0}")]
    Backend(String),
    /// 乐观并发冲突：另一个视图先写过这一条，本次写入必须让用户看到而不是覆盖。
    #[error("记录已被其他视图修改: {0}")]
    Conflict(String),
    /// 待写入的数据本身不合法（损坏记录、未知阶段、超体积）。
    #[error("记录不合法: {0}")]
    Invalid(String),
}

/// 新建会话所需的参数。
#[derive(Debug, Clone, Copy)]
pub struct SessionSpec<'a> {
    pub topic: &'a str,
    pub config_version: &'a str,
    pub at: i64,
    /// 本次会话的对话对象；留空表示用默认角色。
    pub role: Option<RoleId>,
    /// 本次会话的模式（陪练 / 助力 / 翻译）。
    pub mode: SessionMode,
    /// Target language taken from config at creation time.
    pub target_language: Language,
    /// UI / coach-note language taken from config at creation time.
    pub ui_language: UiLanguage,
}

/// 新建轮次所需的参数。
#[derive(Debug, Clone, Copy)]
pub struct TurnSpec<'a> {
    pub ordinal: u32,
    pub prompt: &'a str,
    pub at: i64,
}

/// 一次打分的落库内容。主键与时间戳由仓储生成，调用方不必关心。
#[derive(Debug, Clone)]
pub struct ScoreWrite<'a> {
    pub attempt: u32,
    pub total: u8,
    pub verdict: Verdict,
    pub dimensions: &'a [DimensionScore],
    pub model_id: &'a str,
    /// 这一轮的「升级表达」；没有就留空。
    pub upgrade: Option<&'a str>,
    /// 这一轮的备选说法。
    pub alternatives: &'a [String],
}

/// 一轮练习的落库请求。
///
/// `session_id` / `turn_id` 为 `None` 表示需要新建，对应的 `new_session` /
/// `new_turn` 必须给出参数。
#[derive(Debug, Clone)]
pub struct TurnWrite<'a> {
    /// 沿用已有会话时的 id。
    pub session_id: Option<&'a str>,
    /// 需要新建会话时的参数。
    pub new_session: Option<SessionSpec<'a>>,
    /// 沿用已有轮次时的 id。
    pub turn_id: Option<&'a str>,
    /// 需要新建轮次时的参数。
    pub new_turn: Option<TurnSpec<'a>>,
    /// 沿用已有轮次时的轮次序号。
    pub ordinal: u32,
    /// 用户消息的角色与内容。
    pub role: &'a str,
    pub content: &'a str,
    /// 打分内容。
    pub score: ScoreWrite<'a>,
    /// 轮次结束后的状态与提交次数。
    pub state: PracticeState,
    pub attempts: u32,
    /// 消息与打分的落库时间。
    pub at: i64,
}

/// 一次事务落库后实际使用的会话与轮次。
#[derive(Debug, Clone)]
pub struct PersistedTurn {
    pub session_id: Id,
    pub turn_id: Id,
    pub ordinal: u32,
}

/// 持久化端口。同步接口——本地 SQLite 足够快，无需 async。
pub trait SessionRepo {
    /// 参数是会话创建时的一次性快照，拆成参数对象只会多一层搬运。
    #[allow(clippy::too_many_arguments)]
    fn create_session(
        &mut self,
        topic: &str,
        config_version: &str,
        at: i64,
        role: Option<RoleId>,
        mode: SessionMode,
        target_language: Language,
        ui_language: UiLanguage,
    ) -> Result<Session, RepoError>;

    /// 换陪练对象时同步更新当前会话的记录。
    fn set_session_role(&mut self, session_id: &str, role: Option<RoleId>)
        -> Result<(), RepoError>;

    fn create_turn(
        &mut self,
        session_id: &str,
        ordinal: u32,
        prompt: &str,
        at: i64,
    ) -> Result<TurnRecord, RepoError>;

    fn save_turn_state(
        &mut self,
        turn_id: &str,
        state: PracticeState,
        attempts: u32,
    ) -> Result<(), RepoError>;

    fn append_score(&mut self, score: &ScoreRecord) -> Result<(), RepoError>;

    /// 追加一次整篇批改的打分；与逐句打分分表存，两种标尺不混。
    fn append_article_score(&mut self, score: &ArticleScoreRecord) -> Result<(), RepoError>;

    /// 某个会话（= 某一篇）的全部整篇批改，按时间升序。
    fn list_article_scores(&self, session_id: &str) -> Result<Vec<ArticleScoreRecord>, RepoError>;

    fn append_message(&mut self, message: &MessageRecord) -> Result<(), RepoError>;

    /// 原子写入一轮练习：按需新建会话与轮次，再写入用户消息、打分与轮次状态。
    ///
    /// 四步写入必须同进同退：分开写时中途失败会留下「有消息没分数」的孤儿记录，
    /// 也会在会话列表里出现没有内容的幽灵会话。
    fn persist_turn(&mut self, write: TurnWrite<'_>) -> Result<PersistedTurn, RepoError>;

    /// 会话下最新的一轮，用于恢复。
    fn latest_turn(&self, session_id: &str) -> Result<Option<TurnRecord>, RepoError>;

    /// 会话的全部轮次，按 ordinal 升序。
    fn list_turns(&self, session_id: &str) -> Result<Vec<TurnRecord>, RepoError>;

    /// 会话的全部消息，按时间升序。
    fn list_messages(&self, session_id: &str) -> Result<Vec<MessageRecord>, RepoError>;

    /// 会话的全部打分，按时间升序。
    fn list_scores(&self, session_id: &str) -> Result<Vec<ScoreRecord>, RepoError>;

    /// 某轮最新一次打分。
    fn last_score(&self, turn_id: &str) -> Result<Option<ScoreRecord>, RepoError>;

    fn score_count(&self, turn_id: &str) -> Result<u32, RepoError>;

    /// 错题本：总分低于阈值的轮次，按最近打分倒序。
    fn low_score_turns(&self, below: u8, limit: usize) -> Result<Vec<TurnRecord>, RepoError>;

    // ----- AI 记录维护（用户档案记忆） -----

    /// 全部记忆，按更新时间倒序（新的在前）。
    fn list_memories(&self) -> Result<Vec<MemoryRecord>, RepoError>;

    /// 新增一条记忆。
    fn add_memory(
        &mut self,
        content: &str,
        kind: &str,
        source: &str,
        at: i64,
    ) -> Result<MemoryRecord, RepoError>;

    /// 按 id 写入记忆：存在则改，不存在则建（手动编辑与自动提取共用）。
    fn put_memory(
        &mut self,
        id: &str,
        content: &str,
        kind: &str,
        source: &str,
        at: i64,
    ) -> Result<MemoryRecord, RepoError>;

    /// 删除一条记忆；返回是否真的删了。
    fn delete_memory(&mut self, id: &str) -> Result<bool, RepoError>;

    /// 还没被记忆提取扫过的对话轮次，按时间正序（老的先扫）。
    fn list_unscanned_turns(&self, limit: usize) -> Result<Vec<PendingMemory>, RepoError>;

    /// 标记一个轮次已被提取过；轮次删除时级联清理。
    fn mark_memory_scanned(&mut self, turn_id: &str, at: i64) -> Result<(), RepoError>;

    fn list_sessions(
        &self,
        limit: usize,
        sort: SessionSort,
        filter: SessionFilter,
    ) -> Result<Vec<Session>, RepoError>;

    /// 按 id 读取会话；不存在返回 `None`。
    fn get_session(&self, session_id: &str) -> Result<Option<Session>, RepoError>;

    /// 按话题子串搜索会话（大小写不敏感），置顶优先，再按 `sort` 排序。
    fn search_sessions(
        &self,
        query: &str,
        limit: usize,
        sort: SessionSort,
        filter: SessionFilter,
    ) -> Result<Vec<Session>, RepoError>;

    /// 重命名话题，返回更新后的记录；不存在返回 [`RepoError::NotFound`]。
    fn rename_session(&mut self, session_id: &str, topic: &str) -> Result<Session, RepoError>;

    /// 置顶 / 取消置顶，返回更新后的记录；不存在返回 [`RepoError::NotFound`]。
    fn set_session_pinned(&mut self, session_id: &str, pinned: bool) -> Result<Session, RepoError>;

    /// 删除会话及其全部轮次、消息与打分；不存在返回 [`RepoError::NotFound`]。
    fn delete_session(&mut self, session_id: &str) -> Result<(), RepoError>;

    /// 批量删除会话（按 id）：返回真正删掉的条数。
    ///
    /// 单事务：要么全删要么一条不动——删一半的会话列表比删不动更让人困惑。
    /// 不存在的 id 直接跳过，不算失败。
    fn delete_sessions(&mut self, _ids: &[Id]) -> Result<usize, RepoError> {
        Err(RepoError::Backend("批量删除会话未实现".into()))
    }

    /// 一键清理会话：删掉开始时间早于 `before` 的会话；`before` 为 `None` 表示全部。
    ///
    /// `keep_pinned` 为真时置顶的会话一律保留——用户显式标记过的东西
    /// 不该被自动清走。返回删掉的条数。
    fn clear_sessions(
        &mut self,
        _before: Option<i64>,
        _keep_pinned: bool,
    ) -> Result<usize, RepoError> {
        Err(RepoError::Backend("一键清理会话未实现".into()))
    }

    /// 批量删除记忆（按 id）：返回真正删掉的条数。
    ///
    /// 记忆压缩用它替换旧条目：先删掉被合并掉的，再写进合并后的新条目。
    fn delete_memories(&mut self, _ids: &[Id]) -> Result<usize, RepoError> {
        Err(RepoError::Backend("批量删除记忆未实现".into()))
    }

    // ----- 连续学习（本机学习单元） -----
    //
    // 默认实现报错而不是空返回：学习仓储没实现时，界面应该看到失败并提示，
    // 而不是安静地当作「没有学习记录」再把用户草稿覆盖掉。

    /// 全部学习单元，按更新时间倒序；给 `language` 时只返回该语言的单元。
    fn list_learning_units(
        &self,
        _language: Option<&str>,
    ) -> Result<Vec<LearningUnitRecord>, RepoError> {
        Err(RepoError::Backend("学习仓储未实现".into()))
    }

    /// 写入一个单元，返回落库后的版本。
    ///
    /// `expected_version` 为 `Some(v)` 表示「只有当前版本是 v 才允许写」，
    /// `None` 表示只允许新建。版本对不上时返回 [`RepoError::Conflict`]。
    fn upsert_learning_unit(
        &mut self,
        _unit: &LearningUnitInput,
        _expected_version: Option<u64>,
    ) -> Result<LearningUnitRecord, RepoError> {
        Err(RepoError::Backend("学习仓储未实现".into()))
    }

    /// 整包替换（导入备份）：单事务，要么全换要么一条都不动。返回写入条数。
    fn replace_learning_units(&mut self, _units: &[LearningUnitInput]) -> Result<u64, RepoError> {
        Err(RepoError::Backend("学习仓储未实现".into()))
    }

    /// 清空全部语言的学习单元（确认后的重置）；返回删除条数。
    fn clear_learning_units(&mut self) -> Result<u64, RepoError> {
        Err(RepoError::Backend("学习仓储未实现".into()))
    }
}

#[cfg(test)]
mod tests {
    use super::{SessionMode, SessionSort};

    #[test]
    fn sort_parse_accepts_known_values_and_defaults_empty() {
        assert_eq!(SessionSort::parse(""), Some(SessionSort::Recent));
        assert_eq!(SessionSort::parse("recent"), Some(SessionSort::Recent));
        assert_eq!(SessionSort::parse("OLDEST"), Some(SessionSort::Oldest));
        assert_eq!(SessionSort::parse(" topic "), Some(SessionSort::Topic));
        assert_eq!(SessionSort::parse("unknown"), None);
    }

    /// 模式默认是陪练：旧库里没有 mode 列的记录都按陪练算。
    #[test]
    fn mode_defaults_to_coach() {
        assert_eq!(SessionMode::default(), SessionMode::Coach);
    }

    #[test]
    fn mode_round_trips_through_its_text_form() {
        for mode in [
            SessionMode::Coach,
            SessionMode::Boost,
            SessionMode::Translate,
            SessionMode::Writing,
        ] {
            assert_eq!(SessionMode::parse(mode.as_str()), Some(mode));
        }
    }

    /// 只有陪练打分；助力、翻译与写作都不进状态机。
    #[test]
    fn only_coach_is_scored() {
        assert!(SessionMode::Coach.is_scored());
        assert!(!SessionMode::Boost.is_scored());
        assert!(!SessionMode::Translate.is_scored());
        assert!(!SessionMode::Writing.is_scored());
        // 翻译模式要为用户气泡生成译文，其余模式不要。
        assert!(SessionMode::Translate.needs_translation());
        assert!(!SessionMode::Coach.needs_translation());
        assert!(!SessionMode::Boost.needs_translation());
        assert!(!SessionMode::Writing.needs_translation());
    }

    /// 旧库里的 `free` 是助力模式的前身：恢复老会话时不能掉回陪练。
    #[test]
    fn legacy_free_text_maps_to_boost() {
        assert_eq!(SessionMode::parse("free"), Some(SessionMode::Boost));
        assert_ne!(SessionMode::parse("free"), Some(SessionMode::Coach));
    }

    #[test]
    fn unknown_mode_text_is_rejected() {
        assert_eq!(SessionMode::parse("chatting"), None);
        assert_eq!(SessionMode::parse(""), None);
    }
}
