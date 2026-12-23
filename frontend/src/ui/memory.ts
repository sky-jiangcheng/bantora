/**
 * AI 记录维护：对话之外的异步批量提取。
 *
 * 与补评分（grading.ts）同一套节奏：输入是**已经落库的聊天记录**，一批一批
 * 送往后端提炼「关于用户」的可复用事实，写进本地记忆表，之后注入陪练对话
 * （不进打分）。提取走用户自己配置的对话模型，数据全存本地。
 *
 * 开关在设置 → 练习「AI 记住的关于你」；关闭时后端直接返回空报告，
 * 这里自然空转，不会发起任何模型请求。
 */
import { api } from '../bridge';
import { store } from '../state/store';
import { refreshMemoryCard } from './settings';

/** 一次最多扫几轮：提取比打分慢（要读完整段对话），批更小。 */
const BATCH = 4;
/** 连续跑几批就收手，剩下的等下一次对话结束后再说。 */
const MAX_BATCHES = 2;

/** 同一时刻只允许一个提取任务在跑，避免连说几句时互相叠加请求。 */
let running = false;
/** 启动时的补历史只做一次。 */
let caughtUp = false;

/**
 * 提取记忆：循环取批，直到没有剩余或达到批次上限。
 *
 * 全程静默——失败不打扰对话，用户唯一能感知到的是设置页的档案变多了。
 * **用户一开始说话就让路**：提取用对话端点，和新一轮对话抢带宽会让回复变慢。
 */
export async function backfillMemories(): Promise<void> {
  if (running || !store.config || store.busy) return;
  running = true;
  try {
    for (let i = 0; i < MAX_BATCHES; i += 1) {
      if (store.busy) return;
      const report = await api.backfillMemories(BATCH).catch(() => null);
      // 后端不可用或这一批一条都没提炼出：继续空转只会白等，直接收手。
      if (!report || report.updated === 0) return;
      if (report.remaining === 0) break;
    }
    // 档案变了：设置页的卡片若有显示就刷新。
    await refreshMemoryCard();
  } finally {
    running = false;
  }
}

/** 启动后补一次历史，只做一次；让启动时的界面先渲染出来。 */
export function catchUpMemories(): void {
  if (caughtUp) return;
  caughtUp = true;
  window.setTimeout(() => void backfillMemories(), 12000);
}
