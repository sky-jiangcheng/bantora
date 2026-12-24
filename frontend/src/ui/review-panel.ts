/**
 * 批改栏：主屏右侧那一列。
 *
 * 这一列回答的是一个固定问题——「我刚才那句，到底行不行」。所以它只放批改，
 * 不放对话、不放设置；对话留在中间的稿纸上，两边各说各的，谁都不挤谁。
 *
 * 三种状态必须分得清，否则用户会把「还没算完」当成「给了 0 分」：
 * - 空：还没说够一句，或这一段会话还没有可批的内容；
 * - 骨架：正在算（用户刚发完，或后台补分还没轮到这一轮）；
 * - 到达：分数卡 + 原话，按 `scores` 表里最新的一条渲染。
 *
 * 数据只从 `get_session_history` 取：那一份是落库的权威记录，和洞察里
 * 展开看到的是同一份，不存在「聊天窗里 88、洞察里 85」的错位。
 */
import { api } from '../bridge';
import { t } from '../i18n';
import { el } from '../lib/dom';
import { store, thresholds } from '../state/store';
import type { ScoreRecord, SessionHistory, TurnRecord } from '../types/desktop';
import { refreshArticleGrade } from './article';
import { scoreDetails } from './score';

/** 每次刷新领一个号；回来时号变了说明期间又刷新过，这一份就作废，避免旧数据盖新数据。 */
let seq = 0;

/** 补评分失败的原因；带上会话 id，切换会话后不把上一段的错误带过来。 */
let scoringFailure: { sessionId: string; message: string } | null = null;

/** 记下（或清空）补分失败原因；只影响「这一轮还没有分」时显示什么。 */
export function setScoringFailure(message: string | null): void {
  const sessionId = store.session?.id;
  scoringFailure = message && sessionId ? { sessionId, message } : null;
}

/** 批改栏的容器；作文批改卡也挂在这里。 */
export function gradeHost(): HTMLElement | null {
  return document.getElementById('grade-body');
}

/** 正文改过之后重画一次：让「第 N 段」这类计数跟着走。 */
export function refreshGradeLine(): void {
  const line = document.getElementById('grade-line');
  if (!line) return;
  line.textContent =
    store.mode === 'writing'
      ? t('grade.writingLine', { n: store.articleParagraphs.length })
      : t('grade.line', { score: thresholds(store.config).confirm });
}

/**
 * 重画批改栏。
 *
 * 两种模式各读各的库：对话读 `scores`（一句一行），写作读 `article_scores`
 * （一篇一行）。同一栏、两套标尺，靠这里分开，界面上不会串味。
 */
export async function refreshGradePanel(): Promise<void> {
  const body = gradeHost();
  if (!body) return;
  refreshGradeLine();
  const mine = ++seq;

  if (store.mode === 'writing') {
    // 作文卡从 `article_scores` 读回来：重进会话、重启之后，
    // 「第几次批改」和上次的分差都还在，不在前端另存一份计数。
    await refreshArticleGrade();
    return;
  }

  if (!store.session) {
    body.replaceChildren(emptyState(t('grade.empty'), t('grade.emptyHint')));
    return;
  }

  // 先把已有的卡留在原地（刷新是后台换新，不是清空重来）；
  // 只有从来没内容时才摆加载占位。
  if (!body.firstElementChild) body.append(skeleton(t('grade.loading')));

  let history: SessionHistory | null = null;
  try {
    history = await api.sessionHistory(store.session.id);
  } catch (e) {
    // 面板只给一句人话，具体原因留在控制台，便于定位是后端还是数据问题。
    console.warn('批改栏读取会话历史失败', e);
    history = null;
  }
  if (mine !== seq) return;
  renderGradeFromHistory(history);
}

/**
 * 按一份会话历史画批改栏（空态 / 骨架 / 到达三选一）。
 *
 * 单独抽出来是因为它必须是**纯渲染**：数据从哪来（IPC、还是自检页面里的假数据）
 * 不归它管。三态的判断规则只有这一处，界面自检才有意义。
 */
export function renderGradeFromHistory(history: SessionHistory | null): void {
  const body = gradeHost();
  if (!body) return;
  if (!history) {
    body.replaceChildren(emptyState(t('grade.failed'), ''));
    return;
  }
  const turn = latestTurn(history.turns);
  if (!turn) {
    body.replaceChildren(emptyState(t('grade.empty'), t('grade.emptyHint')));
    return;
  }
  const score = latestScoreOf(history.scores, turn.id);
  if (!score) {
    // 补分已经明确失败：给出原因和出口，别让骨架一直转。
    if (scoringFailure && scoringFailure.sessionId === store.session?.id) {
      body.replaceChildren(failureCard(scoringFailure.message));
      return;
    }
    // 这一轮还没分：后台补分随时会写回来，等它自己到，别催用户重发。
    body.replaceChildren(skeleton(t('grade.waiting')));
    return;
  }
  scoringFailure = null;
  const answer = (
    history.messages.find((m) => m.turn_id === turn.id && m.role === 'user')?.content ?? ''
  ).trim();
  body.replaceChildren(gradeCard(turn, score, answer));
}

/** 最新一轮：轮次序号最大的那一个。 */
function latestTurn(turns: TurnRecord[]): TurnRecord | null {
  let best: TurnRecord | null = null;
  for (const turn of turns) if (!best || turn.ordinal > best.ordinal) best = turn;
  return best;
}

/** 某一轮的最后一次打分（同一轮可以改几次，取最新的那次）。 */
function latestScoreOf(scores: ScoreRecord[], turnId: string): ScoreRecord | null {
  let best: ScoreRecord | null = null;
  for (const score of scores) {
    if (score.turn_id !== turnId) continue;
    if (!best || score.created_at >= best.created_at) best = score;
  }
  return best;
}

/** 到达态：这一轮的第几句 + 原话 + 分数卡。 */
function gradeCard(turn: TurnRecord, score: ScoreRecord, answer: string): HTMLElement {
  const limits = thresholds(store.config);
  const wrap = el('div', 'grade-result');

  const head = el('div', 'grade-result-head');
  head.append(el('span', 'grade-round', t('grade.round', { n: turn.ordinal })));
  head.append(
    el('span', `grade-total ${score.total >= limits.confirm ? 'pass' : 'needs'}`, String(score.total)),
  );
  wrap.append(head);

  if (turn.prompt.trim()) {
    const ask = el('div', 'grade-ask');
    ask.append(el('span', 'grade-ask-label', t('grade.asked')));
    ask.append(el('span', 'grade-ask-text', turn.prompt.trim()));
    wrap.append(ask);
  }
  if (answer) {
    const mine = el('div', 'grade-answer');
    mine.append(el('span', 'grade-answer-label', t('grade.answer')));
    mine.append(el('span', 'grade-answer-text', answer));
    wrap.append(mine);
  }

  const passed = score.total >= limits.confirm;
  wrap.append(
    scoreDetails(
      {
        dimensions: score.dimensions,
        total: score.total,
        comments: [],
        upgrade: score.upgrade ?? null,
        alternatives: score.alternatives ?? [],
      },
      passed,
    ),
  );
  return wrap;
}

/** 空态：一句说明 + 一句「要做什么」的引导。 */
function emptyState(title: string, hint: string): HTMLElement {
  const box = el('div', 'grade-empty');
  box.append(el('div', 'grade-empty-title', title));
  if (hint) box.append(el('div', 'grade-empty-hint', hint));
  return box;
}

/** 失败态：说明原因，并给出「重试 / 打开设置」两个出口。 */
function failureCard(message: string): HTMLElement {
  const box = el('div', 'grade-empty grade-failed');
  box.append(el('div', 'grade-empty-title', t('score.failed')));
  if (message) box.append(el('div', 'grade-empty-hint', message));
  const actions = el('div', 'grade-failed-actions');
  const retry = el('button', 'act-btn', t('action.retryScore'));
  retry.type = 'button';
  retry.addEventListener('click', () => {
    setScoringFailure(null);
    void refreshGradePanel();
    // 动态引入：grading 静态依赖本模块，这里再静态引它会形成循环。
    void import('./grading').then((m) => m.backfillScores());
  });
  const settings = el('button', 'act-btn', t('action.openSettings'));
  settings.type = 'button';
  settings.addEventListener('click', () => {
    void import('./settings').then((m) => m.openSettings());
  });
  actions.append(retry, settings);
  box.append(actions);
  return box;
}

/** 骨架：标题 + 三条占位条，用同一支脉冲动画表示「在算」。 */
function skeleton(label: string): HTMLElement {
  const box = el('div', 'grade-skeleton');
  box.append(el('div', 'grade-skeleton-label', label));
  const bars = el('div', 'grade-skeleton-bars');
  for (let i = 0; i < 3; i += 1) bars.append(el('span', 'grade-skeleton-bar'));
  box.append(bars);
  return box;
}