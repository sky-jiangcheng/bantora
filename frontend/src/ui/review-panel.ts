/**
 * 批改：抽屉内容 + 逐句内联反馈。
 *
 * 两处呈现的是**同一份数据**（`scores` 表），但**同一时刻只摆一处**：
 * - 对话模式：每句话下面贴着它自己的那一条批改（`renderInlineGrades`），
 *   右边不再开一栏摆同一批分数卡——同一份数据摆两遍，用户只会当成两回事；
 * - 写作模式：整篇作文的批改没有逐句内联的地方，它的落点是批改抽屉
 *   （`refreshArticleGrade`），抽屉入口也只在写作模式出现。
 *
 * 批改栏以前是右侧常驻一列，写第一句之前只有一句占位，白占两成屏宽；
 * 现在它在对话模式干脆不存在，只有写作模式才唤得出来。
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
 * 重画批改内容，并把逐句批改贴回对话流里对应的那句话下面。
 *
 * 两种模式各读各的库：对话读 `scores`（一句一行），写作读 `article_scores`
 * （一篇一行）。两套标尺靠这里分开，界面上不会串味。
 */
export async function refreshGradePanel(): Promise<void> {
  refreshGradeLine();
  const mine = ++seq;

  if (store.mode === 'writing') {
    // 作文卡从 `article_scores` 读回来：重进会话、重启之后，
    // 「第几次批改」和上次的分差都还在，不在前端另存一份计数。
    const body = gradeHost();
    if (!body) return;
    await refreshArticleGrade();
    clearInlineGrades();
    return;
  }

  // 对话模式：抽屉不出现，里面也不留旧内容——
  // 留着的话，哪天抽屉又被唤出来，用户会看到一份和对话流重复的批改。
  const body = gradeHost();
  if (body) body.replaceChildren();
  clearInlineGrades();

  if (!store.session) return;
  let history: SessionHistory | null = null;
  try {
    history = await api.sessionHistory(store.session.id);
  } catch {
    history = null;
  }
  if (mine !== seq) return;
  renderInlineGrades(history);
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
