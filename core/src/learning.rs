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

#[cfg(test)]
mod tests {
    use super::LearningUnitInput;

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
}
