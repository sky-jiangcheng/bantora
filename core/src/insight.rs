//! 复盘与水平评估：把「练完之后」该给的东西结构化。
//!
//! 打分解决的是「这一句怎么样」，这里解决的是另外两件事：
//! - [`SessionReview`]：一段对话结束后，把整段拆开看——哪里说得好、哪里卡壳、下一步练什么；
//! - [`LevelAssessment`]：用户现在大概什么水平（CET-4？雅思？），以及接下来该跟谁练、练什么。

use crate::json::extract_json;
use crate::roles::RoleId;
use serde::{Deserialize, Serialize};
use serde_json::Value;

/// 复盘里的一条问题。
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct ReviewIssue {
    /// 用户的原句片段。
    #[serde(default)]
    pub quote: String,
    /// 问题所在（中文）。
    #[serde(default)]
    pub problem: String,
    /// 更好的说法（英文，能直接照用）。
    #[serde(default)]
    pub better: String,
}

/// 一段对话的复盘。
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct SessionReview {
    /// 总体评价（中文）。
    #[serde(default)]
    pub summary: String,
    /// 做得好的地方。
    #[serde(default)]
    pub highlights: Vec<String>,
    /// 需要改的地方。
    #[serde(default)]
    pub issues: Vec<ReviewIssue>,
    /// 下一步练习建议。
    #[serde(default)]
    pub next_steps: Vec<String>,
    /// 下一阶段推荐话题。
    #[serde(default)]
    pub recommended_topics: Vec<String>,
}

/// 助力模式一次调用的返回：气泡下的更优表达 + 角色续聊的回复。
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct BoostReply {
    /// 把用户这句话升级成的更高级、更地道的表达。
    #[serde(default)]
    pub upgrade: String,
    /// 角色用目标语言直接续聊的回复。
    #[serde(default)]
    pub reply: String,
}

/// 翻译模式一次调用的返回：气泡下的译文 + 角色续聊的回复。
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct TranslateReply {
    /// 用户这句话翻成的目标语言译文。
    #[serde(default)]
    pub translation: String,
    /// 角色用目标语言直接续聊的回复。
    #[serde(default)]
    pub reply: String,
}

/// 水平评估结果。
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct LevelAssessment {
    /// 等级名，如「大学四级 CET-4」。
    #[serde(default)]
    pub level: String,
    /// 分数区间，如「65-75 分」。
    #[serde(default)]
    pub score_range: String,
    /// 判断依据。
    #[serde(default)]
    pub evidence: String,
    /// 优势。
    #[serde(default)]
    pub strengths: Vec<String>,
    /// 薄弱项。
    #[serde(default)]
    pub weaknesses: Vec<String>,
    /// 推荐的对话角色（模型可能给错名字，解析时只认产品里真实存在的角色）。
    #[serde(default)]
    pub recommended_role: Option<RoleId>,
    /// 推荐话题。
    #[serde(default)]
    pub recommended_topics: Vec<String>,
    /// 这次评估实际读到的单句条数。
    ///
    /// 由后端统计采样结果后回填，**不**让模型自己报数：模型报的「我看了 10 句」
    /// 只是它自己的说法，用户看到的依据应当是真正送进模型的东西。
    #[serde(default)]
    pub sampled_sentences: usize,
    /// 这次评估实际读到的整篇作文篇数（同上，后端统计）。
    #[serde(default)]
    pub sampled_articles: usize,
}

#[derive(Debug, thiserror::Error)]
pub enum InsightError {
    #[error("复盘解析失败: {0}")]
    Parse(#[from] serde_json::Error),
    #[error("没有可分析的内容")]
    Empty,
}

/// 解析复盘结果。
pub fn parse_session_review(raw: &str) -> Result<SessionReview, InsightError> {
    let value = parse_json(raw)?;
    let Some(obj) = value.as_object() else {
        return Err(InsightError::Empty);
    };
    let review = SessionReview {
        summary: pick_str(obj, &["summary", "overall", "comment"]).unwrap_or_default(),
        highlights: pick_strings(obj, &["highlights", "strengths", "good_points"]),
        issues: obj
            .get("issues")
            .or_else(|| obj.get("problems"))
            .and_then(Value::as_array)
            .map(|items| items.iter().filter_map(parse_issue).collect())
            .unwrap_or_default(),
        next_steps: pick_strings(obj, &["next_steps", "nextSteps", "suggestions", "advice"]),
        recommended_topics: pick_strings(
            obj,
            &["recommended_topics", "recommendedTopics", "topics"],
        ),
    };
    Ok(review)
}

/// 解析水平评估结果。
pub fn parse_level_assessment(raw: &str) -> Result<LevelAssessment, InsightError> {
    let value = parse_json(raw)?;
    let Some(obj) = value.as_object() else {
        return Err(InsightError::Empty);
    };
    let assessment = LevelAssessment {
        level: pick_str(obj, &["level", "level_name", "grade"]).unwrap_or_default(),
        score_range: pick_str(obj, &["score_range", "scoreRange", "score"]).unwrap_or_default(),
        evidence: pick_str(obj, &["evidence", "reason", "basis", "explanation"])
            .unwrap_or_default(),
        strengths: pick_strings(obj, &["strengths", "strength"]),
        weaknesses: pick_strings(obj, &["weaknesses", "weakness", "improvements"]),
        recommended_role: pick_str(obj, &["recommended_role", "recommendedRole", "role"])
            .and_then(|id| parse_role(&id)),
        recommended_topics: pick_strings(
            obj,
            &["recommended_topics", "recommendedTopics", "topics"],
        ),
        // 采样数由调用方回填，模型就算给了同名字段也不采信。
        sampled_sentences: 0,
        sampled_articles: 0,
    };
    Ok(assessment)
}

/// 解析助力模式的一次调用结果。
///
/// 模型可能把字段名写成 `upgrade`/`reply`，也可能写成 `better`/`response`；
/// 两个字段都容错，缺哪个就留空，由界面决定是否显示。
pub fn parse_boost_reply(raw: &str) -> Result<BoostReply, InsightError> {
    let value = parse_json(raw)?;
    let Some(obj) = value.as_object() else {
        return Err(InsightError::Empty);
    };
    Ok(BoostReply {
        upgrade: pick_str(obj, &["upgrade", "better", "improved", "polish"]).unwrap_or_default(),
        reply: pick_str(obj, &["reply", "response", "answer", "reply_text"]).unwrap_or_default(),
    })
}

/// 记忆提取结果里的一条草稿：分类 + 一句话事实。
#[derive(Debug, Clone, PartialEq)]
pub struct MemoryDraft {
    pub kind: String,
    pub content: String,
}

/// 记忆分类的合法取值。
const MEMORY_KINDS: [&str; 6] = [
    "goal",
    "habit",
    "interest",
    "preference",
    "weakness",
    "fact",
];

/// 解析记忆提取结果：JSON 数组，每条 {kind, content}。
///
/// 空数组是合法结果（没有值得记的）；非法条目跳过而不是整体失败——
/// 提取是后台静默任务，宁缺毋滥。
pub fn parse_memory_drafts(raw: &str) -> Result<Vec<MemoryDraft>, InsightError> {
    let value = parse_json(raw)?;
    let Some(arr) = value.as_array() else {
        return Err(InsightError::Empty);
    };
    Ok(arr.iter().filter_map(memory_draft_from).take(5).collect())
}

/// 解析记忆压缩结果：JSON 数组，每条 {kind, content}。
///
/// 与提取的解析同一套字段，区别只有两点：
/// - 条数按压缩目标截断（模型多给的不采纳，超额合并就等于没压）；
/// - 空数组是合法结果——「这批旧记忆一条都不值得留」正是压缩想要的答案。
pub fn parse_memory_compaction(
    raw: &str,
    max_items: usize,
) -> Result<Vec<MemoryDraft>, InsightError> {
    let value = parse_json(raw)?;
    let Some(arr) = value.as_array() else {
        return Err(InsightError::Empty);
    };
    Ok(arr
        .iter()
        .filter_map(memory_draft_from)
        .take(max_items.max(1))
        .collect())
}

/// 从一个 JSON 条目里取记忆草稿；字段缺失或内容过长的条目直接跳过。
fn memory_draft_from(item: &Value) -> Option<MemoryDraft> {
    let obj = item.as_object()?;
    let kind = pick_str(obj, &["kind", "type", "category"])?
        .trim()
        .to_lowercase();
    let content = pick_str(obj, &["content", "fact", "memory", "text"])?
        .trim()
        .to_string();
    if content.is_empty() || content.chars().count() > 120 {
        return None;
    }
    let kind = if MEMORY_KINDS.contains(&kind.as_str()) {
        kind
    } else {
        "fact".into()
    };
    Some(MemoryDraft { kind, content })
}

/// 解析话题推荐：模型返回 JSON 字符串数组，每条是一个开场问题。
///
/// 少于期望条数不报错——推荐是锦上添花，有三条能用的就不要让用户等重试；
/// 全空才算失败，交给上层决定是否提示。
pub fn parse_suggested_topics(raw: &str) -> Result<Vec<String>, InsightError> {
    let value = parse_json(raw)?;
    let Some(arr) = value.as_array() else {
        return Err(InsightError::Empty);
    };
    Ok(arr
        .iter()
        .filter_map(|item| item.as_str())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty() && s.chars().count() <= 80)
        .take(5)
        .collect())
}

/// 解析翻译模式的一次调用结果。
pub fn parse_translate_reply(raw: &str) -> Result<TranslateReply, InsightError> {
    let value = parse_json(raw)?;
    let Some(obj) = value.as_object() else {
        return Err(InsightError::Empty);
    };
    Ok(TranslateReply {
        translation: pick_str(obj, &["translation", "translated", "target", "target_text"])
            .unwrap_or_default(),
        reply: pick_str(obj, &["reply", "response", "answer", "reply_text"]).unwrap_or_default(),
    })
}

/// 解析 JSON：先整段，失败再从正文里抠出片段。
fn parse_json(raw: &str) -> Result<Value, InsightError> {
    match serde_json::from_str(raw.trim()) {
        Ok(value) => Ok(value),
        Err(first) => {
            let Some(found) = extract_json(raw) else {
                return Err(first.into());
            };
            Ok(serde_json::from_str(found)?)
        }
    }
}

fn parse_issue(value: &Value) -> Option<ReviewIssue> {
    let obj = value.as_object()?;
    Some(ReviewIssue {
        quote: pick_str(obj, &["quote", "original", "sentence", "text"]).unwrap_or_default(),
        problem: pick_str(obj, &["problem", "issue", "comment", "why"]).unwrap_or_default(),
        better: pick_str(
            obj,
            &[
                "better",
                "better_version",
                "improvement",
                "fix",
                "suggestion",
            ],
        )
        .unwrap_or_default(),
    })
}

/// 角色名认不出来就返回 None：宁可不给推荐，也不给一个界面里不存在的角色。
fn parse_role(id: &str) -> Option<RoleId> {
    let key = id.trim().to_ascii_lowercase();
    match key.as_str() {
        "tutor" | "coach" | "导师" => Some(RoleId::Tutor),
        "teacher" | "老师" => Some(RoleId::Teacher),
        "colleague" | "coworker" | "同事" => Some(RoleId::Colleague),
        "boss" | "manager" | "上司" | "老板" | "领导" => Some(RoleId::Boss),
        "client" | "customer" | "客户" => Some(RoleId::Client),
        "classmate" | "同学" | "同桌" => Some(RoleId::Classmate),
        "mum" | "mom" | "mother" | "妈妈" => Some(RoleId::Mum),
        "dad" | "father" | "爸爸" => Some(RoleId::Dad),
        "friend" | "bird" | "parrot" | "朋友" | "鹦鹉" => Some(RoleId::Friend),
        _ => None,
    }
}

fn pick_str(obj: &serde_json::Map<String, Value>, keys: &[&str]) -> Option<String> {
    for key in keys {
        if let Some(text) = obj.get(*key).and_then(Value::as_str) {
            let trimmed = text.trim();
            if !trimmed.is_empty() {
                return Some(trimmed.to_string());
            }
        }
    }
    None
}

fn pick_strings(obj: &serde_json::Map<String, Value>, keys: &[&str]) -> Vec<String> {
    for key in keys {
        let Some(raw) = obj.get(*key) else { continue };
        let items: Vec<String> = match raw {
            Value::Array(arr) => arr
                .iter()
                .filter_map(|v| v.as_str().map(str::trim).filter(|s| !s.is_empty()))
                .map(str::to_string)
                .collect(),
            Value::String(s) => s
                .split(['\n', ';', '；'])
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(str::to_string)
                .collect(),
            _ => Vec::new(),
        };
        if !items.is_empty() {
            return items;
        }
    }
    Vec::new()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_review() {
        let raw = r#"{"summary":"整体不错","highlights":["敢开口"],
            "issues":[{"quote":"I like apple","problem":"单复数","better":"I like apples"}],
            "next_steps":["练复数"],"recommended_topics":["Describe your weekend"]}"#;
        let review = parse_session_review(raw).unwrap();
        assert_eq!(review.summary, "整体不错");
        assert_eq!(review.highlights, vec!["敢开口"]);
        assert_eq!(review.issues[0].better, "I like apples");
        assert_eq!(review.next_steps, vec!["练复数"]);
        assert_eq!(review.recommended_topics.len(), 1);
    }

    #[test]
    fn parses_review_wrapped_in_prose() {
        let raw = "好的，这是复盘：\n{\"summary\":\"还行\",\"issues\":[]}";
        let review = parse_session_review(raw).unwrap();
        assert_eq!(review.summary, "还行");
    }

    #[test]
    fn parses_assessment() {
        let raw = r#"{"level":"大学四级 CET-4","score_range":"65-75 分",
            "evidence":"能说完整句，但单复数常错","strengths":["敢开口"],
            "weaknesses":["冠词"],"recommended_role":"classmate",
            "recommended_topics":["Small talk","Job interview","Travel"]}"#;
        let assessment = parse_level_assessment(raw).unwrap();
        assert_eq!(assessment.level, "大学四级 CET-4");
        assert_eq!(assessment.recommended_role, Some(RoleId::Classmate));
        assert_eq!(assessment.recommended_topics.len(), 3);
    }

    #[test]
    fn unknown_role_is_dropped() {
        let raw = r#"{"level":"高中","recommended_role":"psychologist"}"#;
        let assessment = parse_level_assessment(raw).unwrap();
        assert_eq!(assessment.recommended_role, None);
    }

    #[test]
    fn sample_counts_are_never_taken_from_the_model() {
        // 采样数是后端统计的事实：模型即使编一组数字也不采信。
        let raw = r#"{"level":"高中","sampled_sentences":99,"sampled_articles":9}"#;
        let assessment = parse_level_assessment(raw).unwrap();
        assert_eq!(assessment.sampled_sentences, 0);
        assert_eq!(assessment.sampled_articles, 0);
    }

    #[test]
    fn chinese_role_name_is_accepted() {
        let raw = r#"{"level":"初中","recommended_role":"妈妈"}"#;
        let assessment = parse_level_assessment(raw).unwrap();
        assert_eq!(assessment.recommended_role, Some(RoleId::Mum));
    }

    #[test]
    fn non_json_is_parse_error() {
        assert!(matches!(
            parse_session_review("看不懂").unwrap_err(),
            InsightError::Parse(_)
        ));
    }

    #[test]
    fn parses_boost_reply() {
        let raw = r#"{"upgrade":"I wound up staying home instead.","reply":"That sounds restful. What did you do to relax?"}"#;
        let reply = parse_boost_reply(raw).unwrap();
        assert_eq!(reply.upgrade, "I wound up staying home instead.");
        assert_eq!(
            reply.reply,
            "That sounds restful. What did you do to relax?"
        );
    }

    #[test]
    fn boost_reply_accepts_alternate_field_names() {
        let raw = r#"{"better":"Sounds like a great plan.","response":"Tell me more about it."}"#;
        let reply = parse_boost_reply(raw).unwrap();
        assert_eq!(reply.upgrade, "Sounds like a great plan.");
        assert_eq!(reply.reply, "Tell me more about it.");
    }

    #[test]
    fn parses_translate_reply() {
        let raw = r#"{"translation":"I went to the park last weekend.","reply":"Nice! What did you do there?"}"#;
        let reply = parse_translate_reply(raw).unwrap();
        assert_eq!(reply.translation, "I went to the park last weekend.");
        assert_eq!(reply.reply, "Nice! What did you do there?");
    }

    #[test]
    fn translate_reply_accepts_alternate_field_names() {
        let raw = r#"{"translated":"It was really fun.","answer":"I'm glad you enjoyed it."}"#;
        let reply = parse_translate_reply(raw).unwrap();
        assert_eq!(reply.translation, "It was really fun.");
        assert_eq!(reply.reply, "I'm glad you enjoyed it.");
    }

    #[test]
    fn paired_reply_wrapped_in_prose_still_parses() {
        let raw = "好的：\n{\"upgrade\":\"Better sentence.\",\"reply\":\"Great.\"}";
        let reply = parse_boost_reply(raw).unwrap();
        assert_eq!(reply.upgrade, "Better sentence.");
        assert_eq!(reply.reply, "Great.");
    }
}
