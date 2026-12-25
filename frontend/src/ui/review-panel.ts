/**
 * 批改：抽屉内容 + 逐句内联反馈。
 *
 * 两处呈现的是**同一份数据**（`scores` 表）：
 * - 抽屉（默认收起）：本轮评分汇总 + 逐句批改全文 + 整篇批改；
 * - 对话流：每句话下面贴着它自己的那一条批改。
 *
 * 批改栏以前是右侧常驻一列，写第一句之前只有一句占位，白占两成屏宽。
 * 现在它默认收起，要看才从顶栏唤出来；而「这句话写得怎么样」这种就地信息
 * 直接贴在它批的那句话下面——反馈跟着句子走，不必另开一栏去找。
 *
 * 数据只从 `get_session_history` 取：那一份是落库的权威记录，和成长页里
 * 展开看到的是同一份，不存在「聊天窗里 88、成长页里 85」的错位。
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

/** 批改抽屉的内容容器；作文批改卡也挂在这里。 */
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
 * 重画批改抽屉，并把逐句批改贴回对话流里对应的那句话下面。
 *
 * 两种模式各读各的库：对话读 `scores`（一句一行），写作读 `article_scores`
 * （一篇一行）。同一抽屉、两套标尺，靠这里分开，界面上不会串味。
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
    clearInlineGrades();
    return;
  }

  if (!store.session) {
    body.replaceChildren(emptyState(t('grade.empty'), t('grade.emptyHint')));
    clearInlineGrades();
    return;
  }

  // 刚发完还没回来：先摆骨架，别让人对着空白等。
  if (store.busy) {
    body.replaceChildren(skeleton(t('grade.pending')));
    return;
  }

  // 先把已有的卡留在原地（刷新是后台换新，不是清空重来）；
  // 只有从来没内容时才摆加载占位。
  if (!body.firstElementChild) body.append(skeleton(t('grade.loading')));

  let history: SessionHistory | null = null;
  try {
    history = await api.sessionHistory(store.session.id);
  } catch {
    history = null;
  }
  if (mine !== seq) return;
  renderGradeFromHistory(history);
  renderInlineGrades(history);
}

/**
 * 按一份会话历史画批改抽屉（空态 / 骨架 / 到达三选一）。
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
  const scored = scoredTurns(history);
  if (scored.length === 0) {
    body.replaceChildren(emptyState(t('grade.empty'), t('grade.emptyHint')));
    return;
  }

  const wrap = el('div', 'drawer-stack');

  // 本轮评分汇总：这一段会话现在是什么水平。
  wrap.append(summaryBlock(scored));

  // 逐句批改全文：每一轮的原话与那张分数卡。
  const listTitle = el('div', 'drawer-section-title', t('drawer.list'));
  wrap.append(listTitle);
  const list = el('div', 'drawer-list');
  for (const { turn, score } of scored) {
    list.append(turnCard(turn, score));
  }
  wrap.append(list);

  body.replaceChildren(wrap);
}

/**
 * 把每一轮的批改贴回它批的那句话下面。
 *
 * 对话流里的用户气泡按内容对上历史里的那条用户消息：
 * 同一段会话里，批改的归它自己那句——反馈跟着句子走，
 * 不用另开一栏去找「刚才那句写得怎么样」。
 */
function renderInlineGrades(history: SessionHistory | null): void {
  clearInlineGrades();
  if (!history) return;
  const rows = Array.from(document.querySelectorAll<HTMLElement>('#messages .msg-user'));
  if (rows.length === 0) return;

  const claimed = new Set<HTMLElement>();
  for (const { turn, score } of scoredTurns(history)) {
    const answer = (
      history.messages.find((m) => m.turn_id === turn.id && m.role === 'user')?.content ?? ''
    ).trim();
    if (!answer) continue;
    const row = rows.find(
      (candidate) =>
        !claimed.has(candidate) &&
        (candidate.querySelector('.bubble')?.textContent ?? '').trim() === answer,
    );
    if (!row) continue;
    claimed.add(row);
    const body = row.querySelector<HTMLElement>('.msg-body');
    if (!body) continue;
    body.append(inlineCard(turn, score));
  }
}

/** 清掉对话流里的逐句批改：重画之前先擦一遍，别叠出两层。 */
function clearInlineGrades(): void {
  for (const node of Array.from(document.querySelectorAll('.inline-grade'))) node.remove();
}

/** 有分数的轮次，按轮次序号从早到晚排。 */
function scoredTurns(history: SessionHistory): Array<{ turn: TurnRecord; score: ScoreRecord }> {
  const out: Array<{ turn: TurnRecord; score: ScoreRecord }> = [];
  for (const turn of history.turns) {
    const score = latestScoreOf(history.scores, turn.id);
    if (score) out.push({ turn, score });
  }
  return out.sort((a, b) => a.turn.ordinal - b.turn.ordinal);
}

/** 本轮评分汇总：这一段会话的轮次、均分、达标线与已尝试次数。 */
function summaryBlock(scored: Array<{ turn: TurnRecord; score: ScoreRecord }>): HTMLElement {
  const limits = thresholds(store.config);
  const latest = scored[scored.length - 1];
  const box = el('div', 'drawer-summary');
  box.append(el('div', 'drawer-section-title', t('drawer.summary')));

  const row = el('div', 'drawer-summary-row');
  row.append(el('span', 'drawer-summary-round', t('grade.round', { n: latest.turn.ordinal })));
  row.append(
    el(
      'span',
      `drawer-summary-total ${latest.score.total >= limits.confirm ? 'pass' : 'needs'}`,
      String(latest.score.total),
    ),
  );
  row.append(el('span', 'drawer-summary-line', t('grade.line', { score: limits.confirm })));
  if (store.snapshot && store.snapshot.attempts > 0) {
    row.append(
      el(
        'span',
        'drawer-summary-line',
        t('goal.attempted', { n: store.snapshot.attempts, max: limits.max }),
      ),
    );
  }
  box.append(row);
  return box;
}

/** 抽屉里的一轮：原话 + 那张分数卡。 */
function turnCard(turn: TurnRecord, score: ScoreRecord): HTMLElement {
  const wrap = el('div', 'drawer-turn');
  const head = el('div', 'drawer-turn-head');
  head.append(el('span', 'drawer-turn-round', t('grade.round', { n: turn.ordinal })));
  head.append(
    el(
      'span',
      `drawer-turn-total ${score.total >= thresholds(store.config).confirm ? 'pass' : 'needs'}`,
      String(score.total),
    ),
  );
  wrap.append(head);
  if (turn.prompt.trim()) {
    const ask = el('div', 'grade-ask');
    ask.append(el('span', 'grade-ask-label', t('grade.asked')));
    ask.append(el('span', 'grade-ask-text', turn.prompt.trim()));
    wrap.append(ask);
  }
  wrap.append(scoreCard(score));
  return wrap;
}

/** 分数卡本体：维度、改哪儿、更好的说法。 */
function scoreCard(score: ScoreRecord): HTMLElement {
  const passed = score.total >= thresholds(store.config).confirm;
  return scoreDetails(
    {
      dimensions: score.dimensions,
      total: score.total,
      comments: [],
      upgrade: score.upgrade ?? null,
      alternatives: score.alternatives ?? [],
    },
    passed,
  );
}

/** 内联的那一条：贴在用户气泡正下方。 */
function inlineCard(turn: TurnRecord, score: ScoreRecord): HTMLElement {
  const passed = score.total >= thresholds(store.config).confirm;
  const wrap = el('div', 'inline-grade');
  const head = el('div', 'inline-grade-head');
  head.append(el('span', 'inline-grade-round', t('grade.round', { n: turn.ordinal })));
  head.append(
    el('span', `inline-grade-total ${passed ? 'pass' : 'needs'}`, String(score.total)),
  );
  wrap.append(head);
  wrap.append(scoreDetails(
    {
      dimensions: score.dimensions,
      total: score.total,
      comments: [],
      upgrade: score.upgrade ?? null,
      alternatives: score.alternatives ?? [],
    },
    passed,
    true,
  ));
  return wrap;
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

/** 空态：一句说明 + 一句「要做什么」的引导。 */
function emptyState(title: string, hint: string): HTMLElement {
  const box = el('div', 'grade-empty');
  box.append(el('div', 'grade-empty-title', title));
  if (hint) box.append(el('div', 'grade-empty-hint', hint));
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
