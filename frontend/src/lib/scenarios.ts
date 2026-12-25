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
  /** 场景语境（英文，喂给模型）：让教练开场知道这是什么场景。 */
  sceneSeed: string;
  /** 开放度：1 照说、2 短答、3 自由展开。 */
  openness: Openness;
}

/** 情境短任务表。顺序即界面推荐顺序：职场碎片化任务在前，生活场景在后。 */
export const SCENARIOS: Scenario[] = [
  { id: 'standup', sceneKey: 'scene.standup', taskKey: 'scene.standup.task', sceneSeed: 'Daily standup update', openness: 1 },
  { id: 'email-followup', sceneKey: 'scene.emailFollowup', taskKey: 'scene.emailFollowup.task', sceneSeed: 'Client email follow-up', openness: 2 },
  { id: 'client-apology', sceneKey: 'scene.clientApology', taskKey: 'scene.clientApology.task', sceneSeed: 'Apologizing for a delayed delivery', openness: 2 },
  { id: 'interview', sceneKey: 'scene.interview', taskKey: 'scene.interview.task', sceneSeed: 'Job interview', openness: 2 },
  { id: 'meeting', sceneKey: 'scene.meeting', taskKey: 'scene.meeting.task', sceneSeed: 'Business meeting', openness: 3 },
  { id: 'weekly-report', sceneKey: 'scene.weeklyReport', taskKey: 'scene.weeklyReport.task', sceneSeed: 'Weekly progress report to your manager', openness: 3 },
  { id: 'smalltalk', sceneKey: 'scene.smalltalk', taskKey: 'scene.smalltalk.task', sceneSeed: 'Everyday small talk', openness: 1 },
  { id: 'travel', sceneKey: 'scene.travel', taskKey: 'scene.travel.task', sceneSeed: 'Travel planning', openness: 2 },
];

/** 任务目标独立于语言分数；用于作答前定向、练后逐项自检，不冒充模型判定。 */
export const WORKPLACE_CRITERIA: Record<string, { recipient: string; checks: readonly string[] }> = {
  standup: { recipient: 'Team colleagues', checks: ['Completed work', 'Next step', 'Blocker or explicit no blocker'] },
  'email-followup': { recipient: 'Client', checks: ['Reason for following up', 'One clear request', 'Polite next step or date'] },
  'client-apology': { recipient: 'Client', checks: ['Acknowledge the delay', 'State a revised date', 'Offer a concrete next step'] },
  interview: { recipient: 'Interviewer', checks: ['Relevant experience', 'One concrete example', 'Connection to the role'] },
  meeting: { recipient: 'Cross-functional colleague', checks: ['State your position', 'Give a reason', 'Propose an action'] },
  'weekly-report': { recipient: 'Manager', checks: ['Outcome this week', 'Risk or blocker', 'Plan for next week'] },
};

/** 按开放度上限筛选任务：等级越低，任务越具体、越好开口。 */
export function scenariosUpTo(maxOpenness: Openness): Scenario[] {
  return SCENARIOS.filter((s) => s.openness <= maxOpenness);
}

/**
 * 把场景语境与任务拼成要填进输入框的开场话。
 * 前缀用英文（喂给模型），用户看到的是一句带场景的英文任务，
 * 教练开场便知道「这是求职面试」，而不是把它当成普通闲聊。
 */
export function scenarioPrompt(s: Scenario, task: string): string {
  const t = task.trim();
  return t ? `${s.sceneSeed} — ${t}` : s.sceneSeed;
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
