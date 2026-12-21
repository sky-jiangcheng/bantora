/**
 * 情境短任务（路线图 P1-1：有引导的情境练习）。
 *
 * 自选话题对有目标的用户好，但新用户容易无从下手。这里按真实场景给一组
 * 现成的短任务，每个任务带一个「开放度」等级：
 *   1 = 照着说（一句示范），2 = 短答（一个问题），3 = 自由展开（一个场景目标）。
 * 用户水平越高，越该往开放度高的任务走——分级是产品建议，不是模型评分。
 *
 * 只放**数据结构与筛选逻辑**（纯函数，可测）；文案键交给 i18n，DOM 交给 UI 层。
 */

export type Openness = 1 | 2 | 3;

export interface Scenario {
  id: string;
  /** 场景名 i18n 键（求职面试 / 旅行 / 会议 / 日常寒暄）。 */
  sceneKey: string;
  /** 短任务 i18n 键。 */
  taskKey: string;
  /** 开放度：1 照说、2 短答、3 自由展开。 */
  openness: Openness;
}

/** 情境短任务表。顺序即界面推荐顺序：从贴近日常到更正式的场景。 */
export const SCENARIOS: Scenario[] = [
  { id: 'smalltalk', sceneKey: 'scene.smalltalk', taskKey: 'scene.smalltalk.task', openness: 1 },
  { id: 'travel', sceneKey: 'scene.travel', taskKey: 'scene.travel.task', openness: 2 },
  { id: 'interview', sceneKey: 'scene.interview', taskKey: 'scene.interview.task', openness: 2 },
  { id: 'meeting', sceneKey: 'scene.meeting', taskKey: 'scene.meeting.task', openness: 3 },
];

/** 按开放度上限筛选任务：等级越低，任务越具体、越好开口。 */
export function scenariosUpTo(maxOpenness: Openness): Scenario[] {
  return SCENARIOS.filter((s) => s.openness <= maxOpenness);
}

/**
 * 依据「通关次数」推断建议开放度（骨架规则，可后续替换为水平评估）。
 *
 * 刚起步给照说类，练出几次通关后逐步放开。这是引导用的建议上限，
 * 用户始终可以手动选更高开放度的任务。
 */
export function suggestedOpenness(crowns: number): Openness {
  if (crowns >= 6) return 3;
  if (crowns >= 2) return 2;
  return 1;
}
