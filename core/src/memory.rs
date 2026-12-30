//! 记忆档案的取舍规则：什么值得记、记多了怎么压。
//!
//! 档案是「关于用户本人」的可复用事实，它有两个天然约束：
//! - **不该无限长**：每条记忆都会被注入陪练对话，条数越多上下文越噪、
//!   越像在背设定，而不是在聊天；
//! - **不该什么都记**：一次性的寒暄、测试句记进去只会把档案灌满。
//!
//! 这两条都在这里定：提取前先过 [`is_worth_extracting`] 的闸门（不值得的轮次
//! 连一次模型请求都不发），提取后过 [`plan_compaction`] 的压缩计划
//! （去重 + 把超量的旧记忆合并回上限之内）。
//!
//! 「怎么合并」要问模型（哪些是同一条、哪些已经过时），「合并哪些、留多少」
//! 是这里的确定性规则——模型只负责改写，不负责决定留多少。

use crate::session::MemoryRecord;

/// AI 记忆条数上限：超过就压缩。
///
/// 40 条是「够用又不吵」的量级：目标是、习惯、弱点、称呼偏好这些真正会被
/// 反复用到的信息，几十条足够覆盖；再多就是同一件事被反复记了几遍。
pub const MEMORY_AI_LIMIT: usize = 40;

/// 一条记忆（也包括用户那句）最少要有多少个有效字符。
///
/// 少于三个字记不成档案：「hi」「好的」「忙」传下去只会占位置。
pub const MEMORY_MIN_CHARS: usize = 3;

/// 一次性寒暄：不值得进档案的句子。
///
/// 归一化后（去空白与标点、转小写）与整句比对；只列真正没有信息量的，
/// 「How are you」这种练得到的句子要记——它可能暴露用户的问候习惯。
const TRIVIAL_UTTERANCES: &[&str] = &[
    // 英文
    "hi",
    "hiya",
    "hey",
    "hello",
    "hellow",
    "yo",
    "sup",
    "morning",
    "evening",
    "night",
    "goodmorning",
    "goodafternoon",
    "goodnight",
    "hithere",
    "heythere",
    "whatsup",
    "howsyou",
    "ok",
    "okay",
    "k",
    "kk",
    "yes",
    "yeah",
    "yep",
    "yup",
    "no",
    "nope",
    "nah",
    "sure",
    "fine",
    "cool",
    "nice",
    "great",
    "good",
    "awesome",
    "perfect",
    "right",
    "alright",
    "wow",
    "oh",
    "thanks",
    "thankyou",
    "thx",
    "ty",
    "sorry",
    "bye",
    "goodbye",
    "see you",
    "cya",
    "later",
    "test",
    "testing",
    "asdf",
    "qwerty",
    "abc",
    "aaa",
    "hmm",
    // 中文
    "你好",
    "您好",
    "哈喽",
    "嗨",
    "早上好",
    "中午好",
    "下午好",
    "晚上好",
    "晚安",
    "谢谢",
    "谢了",
    "好的",
    "好吧",
    "行",
    "可以",
    "嗯",
    "嗯嗯",
    "哦",
    "啊",
    "喂",
    "测试",
    "再见",
    "拜拜",
    "辛苦了",
    "没事",
    "无所谓",
    "不用谢",
];

/// 一轮对话是否值得提炼成记忆。
///
/// `transcript` 形如「用户那句\n对方那句」，只看用户那半句：值得记的是
/// 用户自己透露的事，不是陪练回了什么。
///
/// 这道闸门放在模型之前：不值得的轮次直接跳过，一次模型请求都不发，
/// 既省钱，也避免「他说了 hello」这种条目混进档案。
pub fn is_worth_extracting(transcript: &str) -> bool {
    let user = transcript.lines().next().unwrap_or_default();
    let compact = normalize(user);
    if compact.chars().count() < MEMORY_MIN_CHARS {
        return false;
    }
    !TRIVIAL_UTTERANCES.contains(&compact.as_str())
}

/// 一条记忆草稿是否值得留下。
///
/// 两个条件：够长（太短没有信息量），且不是已有记忆的重复
/// （同一件事记两遍只会让档案变长，不让它变准）。
pub fn is_useful_memory(content: &str, existing: &[MemoryRecord]) -> bool {
    let key = normalize(content);
    if key.chars().count() < MEMORY_MIN_CHARS {
        return false;
    }
    !existing.iter().any(|m| normalize(&m.content) == key)
}

/// 归一化：去掉空白与标点、转小写。
///
/// 比较两条记忆是不是同一件事时用它——「他喜欢咖啡。」和「他喜欢咖啡」
/// 说的是同一件事，不该各占一行。
pub fn normalize(text: &str) -> String {
    text.chars()
        // is_alphanumeric 覆盖汉字与假名（Unicode 的 Alphabetic 属性），
        // 但不含标点：「他喜欢咖啡。」与「他喜欢咖啡」归一化后是同一个字符串。
        .filter(|c| c.is_alphanumeric())
        .flat_map(|c| c.to_lowercase())
        .collect()
}

/// 记忆压缩计划。
#[derive(Debug, Clone, Default, PartialEq)]
pub struct MemoryCompactionPlan {
    /// 保留的记忆：用户手写的全部，加上最新且不重复的 AI 记忆。
    pub keep: Vec<MemoryRecord>,
    /// 需要合并压缩的旧 AI 记忆（最旧的一批）。
    pub compress: Vec<MemoryRecord>,
    /// 重复的记忆：内容与别的条目一样，直接丢掉，不必浪费模型去合并。
    pub drop: Vec<MemoryRecord>,
    /// 合并后这一批最多保留几条。
    pub target: usize,
}

/// 规划一次记忆压缩。
///
/// 规则（都在这里定，模型只负责改写文本）：
/// 1. 用户手写的记忆全部保留，且优先——它是用户明确的表达；
/// 2. AI 记忆按更新时间从新到旧排；
/// 3. 与已有记忆重复的 AI 记忆直接丢掉；
/// 4. AI 记忆超过 `limit` 条时，最新的那些原样保留，其余交给模型合并，
///    合并后的条数与保留条数之和仍然不超过 `limit`。
pub fn plan_compaction(memories: &[MemoryRecord], limit: usize) -> MemoryCompactionPlan {
    let mut manual: Vec<MemoryRecord> = Vec::new();
    let mut ai: Vec<MemoryRecord> = Vec::new();
    for m in memories {
        if m.is_manual() {
            manual.push(m.clone());
        } else {
            ai.push(m.clone());
        }
    }
    // 新的在前：压缩要动的是最旧的那一批。
    ai.sort_by_key(|m| std::cmp::Reverse(m.updated_at));

    let mut seen: Vec<String> = manual.iter().map(|m| normalize(&m.content)).collect();
    let mut keep = manual;
    let mut drop: Vec<MemoryRecord> = Vec::new();
    let mut unique: Vec<MemoryRecord> = Vec::new();
    for m in ai {
        let key = normalize(&m.content);
        if seen.contains(&key) {
            drop.push(m);
            continue;
        }
        seen.push(key);
        unique.push(m);
    }

    // 超量的部分要合并回上限之内：留一半容量给合并结果，
    // 另一半留给最新的那些（原样保留，不让模型改写它们）。
    let overflow = unique.len().saturating_sub(limit);
    if overflow == 0 {
        keep.extend(unique);
        return MemoryCompactionPlan {
            keep,
            compress: Vec::new(),
            drop,
            target: 0,
        };
    }
    let target = compacted_target(overflow).min(limit);
    let untouched = limit.saturating_sub(target);
    let mut compress = unique.split_off(untouched);
    keep.extend(unique);
    MemoryCompactionPlan {
        keep,
        compress: std::mem::take(&mut compress),
        drop,
        target,
    }
}

/// 压缩后要保留的合并条目数上限。
///
/// 一批 `n` 条旧记忆压到大约一半：压得更狠会丢信息，压得太狠看不出区别。
/// 至少留一条——全删不是压缩。
pub fn compacted_target(n: usize) -> usize {
    if n <= 1 {
        return 1;
    }
    n.div_ceil(2)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mem(content: &str, source: &str, updated_at: i64) -> MemoryRecord {
        MemoryRecord {
            id: format!("m{updated_at}{content}"),
            content: content.to_string(),
            kind: "fact".to_string(),
            source: source.to_string(),
            updated_at,
        }
    }

    #[test]
    fn trivial_turns_are_not_worth_extracting() {
        assert!(!is_worth_extracting("hi\nHello! How are you today?"));
        assert!(!is_worth_extracting("hello\nSure, let's start."));
        assert!(!is_worth_extracting("你好\n好的，我们开始吧。"));
        assert!(!is_worth_extracting("测试\nThis is a test message."));
        assert!(!is_worth_extracting("ok\nGot it."));
    }

    #[test]
    fn meaningful_turns_are_worth_extracting() {
        assert!(is_worth_extracting(
            "I am preparing for the IELTS speaking test\nGood luck!"
        ));
        assert!(is_worth_extracting("我下周要去上海出差\n祝你顺利。"));
        assert!(is_worth_extracting(
            "Nice to meet you. My name is\nNice to meet you too!"
        ));
    }

    #[test]
    fn empty_transcript_is_not_worth_extracting() {
        assert!(!is_worth_extracting(""));
        assert!(!is_worth_extracting("\n\n"));
    }

    #[test]
    fn duplicate_memories_are_detected_by_normalized_content() {
        let existing = vec![mem("他喜欢咖啡", "ai", 1)];
        assert!(!is_useful_memory("他喜欢咖啡。", &existing));
        assert!(is_useful_memory("他在准备雅思口语", &existing));
    }

    #[test]
    fn too_short_memory_is_not_useful() {
        assert!(!is_useful_memory("忙", &[]));
        assert!(is_useful_memory("他很忙", &[]));
    }

    #[test]
    fn punctuation_does_not_make_two_memories_different() {
        let existing = vec![mem("他喜欢咖啡", "ai", 1)];
        assert!(!is_useful_memory("他喜欢咖啡！", &existing));
        assert!(!is_useful_memory("他喜欢咖啡。", &existing));
    }

    #[test]
    fn manual_memories_are_always_kept() {
        let memories = vec![
            mem("用户手写的目标", "manual", 10),
            mem("AI 记的一条", "ai", 20),
        ];
        let plan = plan_compaction(&memories, 40);
        assert!(plan.keep.iter().any(|m| m.content == "用户手写的目标"));
        assert!(plan.keep.iter().any(|m| m.content == "AI 记的一条"));
        assert!(plan.compress.is_empty());
        assert!(plan.drop.is_empty());
    }

    #[test]
    fn overflow_goes_to_compress_oldest_first() {
        let memories: Vec<MemoryRecord> = (1..=5)
            .map(|i| mem(&format!("AI 记忆 {i}"), "ai", i))
            .collect();
        let plan = plan_compaction(&memories, 3);
        // 超量 2 条 → 合并后留 1 条，最新的 2 条原样保留，
        // 最旧的 3 条交给模型合并。
        assert_eq!(plan.target, 1);
        assert_eq!(plan.keep.len(), 2);
        assert_eq!(plan.keep[0].content, "AI 记忆 5");
        assert_eq!(plan.keep[1].content, "AI 记忆 4");
        assert_eq!(plan.compress.len(), 3);
        // 压缩批次里最旧的那条也在里面。
        assert!(plan.compress.iter().any(|m| m.content == "AI 记忆 1"));
    }

    #[test]
    fn compaction_never_exceeds_the_limit() {
        // 5 条、上限 3：合并后是 2 条保留 + 1 条合并结果 = 3 条，仍在上限内。
        let memories: Vec<MemoryRecord> = (1..=5)
            .map(|i| mem(&format!("AI 记忆 {i}"), "ai", i))
            .collect();
        let plan = plan_compaction(&memories, 3);
        assert!(plan.keep.len() + plan.target <= 3);
    }

    #[test]
    fn duplicates_are_dropped_not_merged() {
        let memories = vec![mem("他喜欢咖啡", "ai", 2), mem("他喜欢咖啡。", "ai", 1)];
        let plan = plan_compaction(&memories, 40);
        assert_eq!(plan.keep.len(), 1);
        assert_eq!(plan.drop.len(), 1);
        assert!(plan.compress.is_empty());
    }

    #[test]
    fn compacted_target_halves_the_batch() {
        assert_eq!(compacted_target(1), 1);
        assert_eq!(compacted_target(2), 1);
        assert_eq!(compacted_target(4), 2);
        assert_eq!(compacted_target(5), 3);
    }
}
