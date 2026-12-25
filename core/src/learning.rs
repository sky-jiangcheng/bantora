//! 连续学习单元的持久化契约。
//!
//! 单元的状态机在 `frontend/src/lib/learning.ts` 里，Rust 侧不复制那套规则：
//! 库里只存「原样 payload + 可筛选的索引列 + 版本号」。
//!
//! - 索引列（语言 / 阶段 / 到期时间）让 SQL 能直接筛「该语言今天到期的单元」，
//!   不必把整库搬进内存再过滤；
//! - 版本号把「两个视图同时写同一单元」从静默覆盖变成可检测的冲突，
//!   取代原先用 `updated` 毫秒比对的做法——同毫秒两次写入不再有歧义。
//!
//! 字段演进只影响 payload，解析失败时按「损坏记录」处理，不静默丢弃。
//!
//! 除了存储，这里也放「任务条件逐项核对」的输出契约：模型只判「表达有没有覆盖
//! 这个条件」，不评语言分、不判独立性。判定和用户自评是两栏证据，谁也不覆盖谁，
//! 所以解析层只负责把模型的原始输出钉成固定条数的结构，不做任何加权或换算。

use crate::json::extract_json;
use crate::session::RepoError;
use serde::{Deserialize, Serialize};

/// 合法的学习阶段，与前端 `LearningStage` 一一对应。
pub const LEARNING_STAGES: [&str; 8] = [
    "attempt",
    "feedback",
    "retry",
    "compare",
    "scheduled",
    "recall",
    "transfer",
    "review",
];

/// 单个单元的 payload 上限：正文最长 6000 字，留足多轮草稿与参考。
pub const LEARNING_PAYLOAD_MAX: usize = 96 * 1024;

/// 一条学习单元的落库形态。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct LearningUnitRecord {
    pub id: String,
    pub language: String,
    pub stage: String,
    /// 到期复习时间（Unix 毫秒）；未排期为 0。
    pub due: i64,
    /// 最近更新时间（Unix 毫秒）。
    pub updated: i64,
    /// 写入版本，从 1 起，每次成功写入 +1。
    pub version: u64,
    /// 前端单元的完整 JSON，原样保存。
    pub payload: String,
}

/// 写入用的单元。索引字段从 payload 里核对，前后端不各写一份。
#[derive(Debug, Clone, PartialEq)]
pub struct LearningUnitInput {
    pub id: String,
    pub language: String,
    pub stage: String,
    pub due: i64,
    pub updated: i64,
    pub payload: String,
}

impl LearningUnitInput {
    /// 从单元 JSON 解析写入值：只取能用列核对的那几个字段，其余留在 payload 里。
    ///
    /// 缺 `due` 的旧记录按 0 处理（未排期），其余关键字段缺失一律判为无效：
    /// 宁可拒绝这次写入，也不能把一条读不出来的记录塞进库。
    pub fn from_payload(payload: &str) -> Result<Self, RepoError> {
        if payload.len() > LEARNING_PAYLOAD_MAX {
            return Err(RepoError::Invalid("学习单元超过体积上限".into()));
        }
        let value: serde_json::Value = serde_json::from_str(payload)
            .map_err(|err| RepoError::Invalid(format!("学习单元不是合法 JSON: {err}")))?;
        let object = value
            .as_object()
            .ok_or_else(|| RepoError::Invalid("学习单元必须是对象".into()))?;
        let pick = |key: &str| -> Result<String, RepoError> {
            object
                .get(key)
                .and_then(|v| v.as_str())
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(str::to_string)
                .ok_or_else(|| RepoError::Invalid(format!("学习单元缺少 {key}")))
        };
        let mut due = 0;
        let mut updated = 0;
        if let Some(value) = object.get("due") {
            due = value
                .as_i64()
                .filter(|v| *v >= 0)
                .ok_or_else(|| RepoError::Invalid("due 必须是非负整数".into()))?;
        }
        if let Some(value) = object.get("updated") {
            updated = value
                .as_i64()
                .filter(|v| *v >= 0)
                .ok_or_else(|| RepoError::Invalid("updated 必须是非负整数".into()))?;
        }
        if let Some(version) = object.get("version") {
            if !version.as_u64().is_some_and(|v| v >= 1) {
                return Err(RepoError::Invalid("version 必须是正整数".into()));
            }
        }
        let unit = LearningUnitInput {
            id: pick("id")?,
            language: pick("language")?,
            stage: pick("stage")?,
            due,
            updated,
            payload: payload.to_string(),
        };
        unit.validate()?;
        Ok(unit)
    }

    /// 校验索引列：阶段必须已知，id 不能过长（同时是主键）。
    pub fn validate(&self) -> Result<(), RepoError> {
        if self.id.len() > 200 {
            return Err(RepoError::Invalid("学习单元 id 过长".into()));
        }
        if !LEARNING_STAGES.contains(&self.stage.as_str()) {
            return Err(RepoError::Invalid(format!("未知学习阶段: {}", self.stage)));
        }
        if self.language.len() > 40 {
            return Err(RepoError::Invalid("language 过长".into()));
        }
        if self.payload.len() > LEARNING_PAYLOAD_MAX {
            return Err(RepoError::Invalid("学习单元超过体积上限".into()));
        }
        Ok(())
    }
}

/// 单个任务的完成条件上限：界面上一屏能核对完，模型也不至于数错条数。
pub const LEARNING_CRITERIA_MAX: usize = 8;

/// 单条证据的字数上限：证据是「引用原文哪个词」，不是第二篇点评。
pub const LEARNING_EVIDENCE_MAX: usize = 120;

/// 模型对一条任务条件的判定。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct CriterionVerdict {
    pub met: bool,
    /// 引用学习者原文里的词或短语；判「未满足」时写缺了什么。
    pub evidence: String,
}

/// 一次逐项核对的完整结果：条数与条件一一对应，顺序一致。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct CriteriaAssessment {
    pub verdicts: Vec<CriterionVerdict>,
    /// 一句话总结：最该补的一项；全部满足时是一句可选改进。
    pub note: String,
}

/// 解析模型的条件核对输出。
///
/// 条数**必须**与条件数一致：模型少写一条时按位置对齐会整体错位，
/// 把「缺下一步」判到「说清已完成的工作」头上，比不给结果更糟。
/// 所以宁可报错重试一次，也不做补位或截断。
pub fn parse_criteria_reply(raw: &str, expected: usize) -> Result<CriteriaAssessment, String> {
    if expected == 0 || expected > LEARNING_CRITERIA_MAX {
        return Err(format!("条件条数不合法：{expected}"));
    }
    let json = extract_json(raw).ok_or_else(|| "输出里没有 JSON 对象".to_string())?;
    let value: serde_json::Value =
        serde_json::from_str(json).map_err(|e| format!("JSON 解析失败：{e}"))?;
    let object = value
        .as_object()
        .ok_or_else(|| "结果必须是对象".to_string())?;
    let list = ["criteria", "checks", "results", "items"]
        .iter()
        .find_map(|key| object.get(*key))
        .ok_or_else(|| "缺少 criteria 列表".to_string())?;
    let list = list
        .as_array()
        .ok_or_else(|| "criteria 必须是数组".to_string())?;
    if list.len() != expected {
        return Err(format!(
            "条件条数不符：期望 {expected} 条，得到 {} 条",
            list.len()
        ));
    }

    let mut verdicts = Vec::with_capacity(expected);
    for (index, item) in list.iter().enumerate() {
        let position = index + 1;
        // 模型只给 true/false 数组时也能用：按位置对齐，证据留空由界面显示「未给证据」。
        if let Some(met) = item.as_bool() {
            verdicts.push(CriterionVerdict {
                met,
                evidence: String::new(),
            });
            continue;
        }
        let entry = item
            .as_object()
            .ok_or_else(|| format!("第 {position} 项不是对象"))?;
        let raw_met = entry
            .get("met")
            .ok_or_else(|| format!("第 {position} 项缺少 met"))?;
        let met = match raw_met {
            serde_json::Value::Bool(met) => *met,
            serde_json::Value::String(word) => parse_met_word(word)
                .ok_or_else(|| format!("第 {position} 项 met 无法判断：{word}"))?,
            serde_json::Value::Number(number) => match number.as_i64() {
                Some(0) => false,
                Some(1) => true,
                _ => return Err(format!("第 {position} 项 met 必须是 true/false")),
            },
            _ => return Err(format!("第 {position} 项 met 必须是 true/false")),
        };
        let evidence = entry
            .get("evidence")
            .or_else(|| entry.get("quote"))
            .and_then(|v| v.as_str())
            .map(|s| clamp_chars(s.trim(), LEARNING_EVIDENCE_MAX))
            .unwrap_or_default();
        verdicts.push(CriterionVerdict { met, evidence });
    }

    let note = object
        .get("note")
        .and_then(|v| v.as_str())
        .map(|s| clamp_chars(s.trim(), LEARNING_EVIDENCE_MAX * 2))
        .unwrap_or_default();
    Ok(CriteriaAssessment { verdicts, note })
}

/// 模型偶尔把 met 写成 yes / 满足 这类词；不认识就报错，不猜。
fn parse_met_word(word: &str) -> Option<bool> {
    match word.trim().to_lowercase().as_str() {
        "yes" | "true" | "met" | "covered" | "是" | "有" | "满足" | "已覆盖" => Some(true),
        "no" | "false" | "missing" | "not met" | "未满足" | "没" | "无" | "缺失" => {
            Some(false)
        }
        _ => None,
    }
}

fn clamp_chars(text: &str, max: usize) -> String {
    text.chars().take(max).collect()
}

#[cfg(test)]
mod tests {
    use super::{parse_criteria_reply, LearningUnitInput};

    fn payload(stage: &str) -> String {
        format!(
            r#"{{"id":"u1","language":"en","stage":"{stage}","due":100,"updated":200,"draft":""}}"#
        )
    }

    #[test]
    fn parses_index_fields_from_payload() {
        let unit = LearningUnitInput::from_payload(&payload("feedback")).expect("应能解析");
        assert_eq!(unit.id, "u1");
        assert_eq!(unit.language, "en");
        assert_eq!(unit.stage, "feedback");
        assert_eq!(unit.due, 100);
        assert_eq!(unit.updated, 200);
    }

    #[test]
    fn rejects_unknown_stage_and_missing_id() {
        assert!(LearningUnitInput::from_payload(&payload("mastered")).is_err());
        assert!(LearningUnitInput::from_payload(r#"{"language":"en","stage":"attempt"}"#).is_err());
    }

    #[test]
    fn missing_due_is_treated_as_unscheduled() {
        let unit = LearningUnitInput::from_payload(
            r#"{"id":"u1","language":"en","stage":"attempt","updated":1}"#,
        )
        .expect("应能解析");
        assert_eq!(unit.due, 0);
    }

    #[test]
    fn negative_timestamps_are_rejected() {
        assert!(LearningUnitInput::from_payload(
            r#"{"id":"u1","language":"en","stage":"attempt","due":-1,"updated":1}"#
        )
        .is_err());
    }

    #[test]
    fn parses_criteria_with_evidence() {
        let raw = "好的，核对如下：\n```json\n{\"criteria\":[{\"met\":true,\"evidence\":\"shipped the login page\"},{\"met\":false,\"evidence\":\"未见下一步\"}],\"note\":\"补一句下周计划\"}\n```";
        let result = parse_criteria_reply(raw, 2).expect("应能解析");
        assert!(result.verdicts[0].met);
        assert_eq!(result.verdicts[0].evidence, "shipped the login page");
        assert!(!result.verdicts[1].met);
        assert_eq!(result.note, "补一句下周计划");
    }

    #[test]
    fn rejects_misaligned_criteria_count() {
        let raw = r#"{"criteria":[{"met":true,"evidence":"a"}]}"#;
        assert!(parse_criteria_reply(raw, 3).is_err());
    }

    #[test]
    fn accepts_bare_boolean_list_and_met_words() {
        let list = parse_criteria_reply(r#"{"checks":[true,false]}"#, 2).expect("布尔数组可用");
        assert_eq!(list.verdicts.iter().filter(|v| v.met).count(), 1);
        assert!(list.verdicts[0].evidence.is_empty());

        let words = parse_criteria_reply(
            r#"{"results":[{"met":"满足","evidence":"给了日期"},{"met":"missing"}]}"#,
            2,
        )
        .expect("yes/no 也可判定");
        assert!(words.verdicts[0].met);
        assert!(!words.verdicts[1].met);
    }

    #[test]
    fn unknown_met_word_is_an_error_not_a_guess() {
        let raw = r#"{"criteria":[{"met":"maybe","evidence":"x"}]}"#;
        assert!(parse_criteria_reply(raw, 1).is_err());
    }

    #[test]
    fn rejects_reply_without_json() {
        assert!(parse_criteria_reply("条件都满足", 1).is_err());
    }
}
