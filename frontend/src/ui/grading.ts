/**
 * 评分模块：对话之外的异步批量分析。
 *
 * 评分不属于任何一次对话请求。它的输入是**已经落库的聊天记录**：谁在什么
 * 话题下说了哪句英语。对话时用户只想尽快看到对方怎么接话，这时候算分数
 * 没有任何帮助，只会拖慢回复。
 *
 * 所以这里只做一件事：把「有原话、还没分数」的轮次，一批一批送去后端补算。
 * 补出来的分数照常进 scores 表，等级、皇冠、角色解锁都按同一份数据长。
 */
import { api } from '../bridge';
import { store } from '../state/store';
import { refreshAwards } from './family';
import { refreshGradePanel } from './review-panel';

/** 一次最多补几条：够快收工，也不会一口气占满并发与额度。 */
const BATCH = 6;
/** 连续跑几批就收手，剩下的等下一次对话结束后再说。 */
const MAX_BATCHES = 3;

/** 同一时刻只允许一个补分任务在跑，避免连说几句时互相叠加请求。 */
let running = false;
/** 启动时的补历史只做一次。 */
let caughtUp = false;

/**
 * 补评分：循环取批，直到没有剩余或达到批次上限。
 *
 * 全程静默——失败不打扰对话，用户唯一能感知到的是成长页的数字变多了。
 * **用户一开始说话就让路**：补分用的是同一个模型端点，和新一轮对话抢带宽
 * 会让回复变慢，那就本末倒置了。
 */
export async function backfillScores(): Promise<void> {
  if (running || !store.config || store.busy) return;
  running = true;
  try {
    for (let i = 0; i < MAX_BATCHES; i += 1) {
      // 每一批之前重新确认：用户可能刚好在上一批跑的时候发了消息。
      if (store.busy) return;
      const report = await api.backfillScores(BATCH).catch(() => null);
      // 后端不可用或这一批一条都没补上：继续空转只会白等，直接收手。
      if (!report || report.scored === 0) return;
      if (report.remaining === 0) break;
    }
    // 分数变了：等级、皇冠与角色解锁都可能跟着变。
    await refreshAwards();
    // 批改栏等的就是这批分数：它自己会重画，用户不用再点一次。
    await refreshGradePanel();
  } finally {
    running = false;
  }
}

/**
 * 启动后补一次历史。
 *
 * 旧版本的对话是「每轮都要等打分」才落库的，积压了不少只有原话、没有分数的
 * 轮次；新版本也可能因为退出太快留下未评的轮次。这些都在空闲时补上，
 * 且只做一次——之后的补分跟着每一轮对话走。
 */
export function catchUpScores(): void {
  if (caughtUp) return;
  caughtUp = true;
  // 让启动时的界面先渲染出来，不要和应用初始化抢带宽。
  window.setTimeout(() => void backfillScores(), 8000);
}
