/**
 * 复盘视图：这一段会话的得分轨迹、维度短板与逐轮回看。
 *
 * 它讲的是**这一段会话**；全部历史的学习计划、能力评估、错题本与练习趋势
 * 在「成长」页，两者不同层级，所以复盘是一级导航而不是练习里的子标签。
 *
 * 三块内容，一块比一块往下：
 * 1. 概览：练了多少轮、平均多少、最高多少落在第几轮、现在多少、达标率多少；
 * 2. 得分轨迹：折线图（达标线 + 均分线 + 面积），点亮点能跳到对应的轮次卡；
 * 3. 维度短板与逐轮回看：每个维度的平均分（哪一块最短），
 *    以及每一轮的原话、得分、四个维度的分与「更好的说法」。
 *
 * 分工照旧：判定（verdict）是后端落库的权威值，前端不重算；
 * 前端只做展示用的聚合（均分、维度均分、达标率），业务规则仍在 Rust core。
 *
 * 数据来源分两路：状态机快照（store.snapshot.history）给轨迹与状态转移明细，
 * 会话历史（api.sessionHistory）给逐轮的原话与维度分。
 */
import { api } from '../bridge';
import { t } from '../i18n';
import { mascotEmpty } from '../mascots';
import { el, byId } from '../lib/dom';
import { actionLabel, dimensionLabel, stateLabel, verdictLabel } from '../lib/labels';
import { dimensionAverages } from '../lib/progress';
import { thresholds, store } from '../state/store';
import type { ScoreRecord, SessionHistory, Transition } from '../types/desktop';
import { setIcon } from '../icons';
import { errorMessage } from './messages';
import { fillComposer } from './shell';

/** 有得分的点：折线上的每个顶点。 */
interface ScorePoint {
  seq: number;
  total: number;
  /** 后端给出的权威判定；旧记录可能没有。 */
  verdict?: Transition['verdict'];
}

/** 一轮的回看素材：这一轮问什么、用户原话、这一轮最后一次打分。 */
interface RoundItem {
  ordinal: number;
  prompt: string;
  answer: string;
  score: ScoreRecord;
}

/** 逐轮回看一屏最多先摆几轮，剩下的点「加载更多」。 */
const ROUND_PAGE = 8;

/**
 * 渲染令牌：迟到的响应不许盖掉新一屏。
 *
 * 切视图、切界面语言都会重画复盘；两次请求回来的顺序不一定，
 * 不设令牌的话，先发后到的旧数据会覆盖新数据。
 */
let renderToken = 0;

/** 从转移历史里抽出有 total 的轮次，保持顺序。 */
function scorePoints(rows: Transition[]): ScorePoint[] {
  return rows.filter((r): r is Transition & { total: number } => typeof r.total === 'number');
}

/**
 * 把会话历史整理成「一轮一条」的回看素材。
 *
 * 一轮可能提交过多次（改一次交一次），所以同一个 turn 只留 attempt 最大的
 * 那次打分；没打分的轮次不进回看——没有分数的轮次没什么可看的。
 */
function roundItems(history: SessionHistory): RoundItem[] {
  const scoreByTurn = new Map<string, ScoreRecord>();
  for (const score of history.scores) {
    const prev = scoreByTurn.get(score.turn_id);
    if (!prev || score.attempt > prev.attempt) scoreByTurn.set(score.turn_id, score);
  }
  const answerByTurn = new Map<string, string>();
  for (const message of history.messages) {
    if (message.role !== 'user') continue;
    if (!answerByTurn.has(message.turn_id)) answerByTurn.set(message.turn_id, message.content);
  }
  const items: RoundItem[] = [];
  for (const turn of history.turns) {
    const score = scoreByTurn.get(turn.id);
    if (!score) continue;
    items.push({
      ordinal: turn.ordinal,
      prompt: turn.prompt,
      answer: answerByTurn.get(turn.id) ?? '',
      score,
    });
  }
  return items.sort((a, b) => a.ordinal - b.ordinal);
}

/**
 * SVG 折线图：X 轴轮次、Y 轴总分、达标虚线、均分虚线、面积填充、按判定着色的点。
 *
 * 纯静态呈现——交互走「点亮点跳到对应轮次卡」，不在这层做 tooltip。
 */
function scoreChart(points: ScorePoint[], confirm: number): SVGSVGElement {
  const width = 760;
  const height = 250;
  const pad = { left: 44, right: 18, top: 24, bottom: 52 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const totals = points.map((p) => p.total);
  const avg = totals.reduce((a, b) => a + b, 0) / totals.length;
  // Y 轴上限取「达标线上方一档」与「实际最高分」的较大者，折线不贴顶。
  const maxTotal = Math.max(confirm + 10, ...totals);
  const yMin = 0;
  const yMax = Math.ceil((maxTotal + 5) / 10) * 10;
  const x = (index: number): number =>
    points.length === 1
      ? pad.left + plotW / 2
      : pad.left + (index * plotW) / (points.length - 1);
  const y = (total: number): number =>
    pad.top + plotH - ((total - yMin) / (yMax - yMin)) * plotH;

  const parts: string[] = [];

  // 面积渐变：折线下垫一层淡色，走势一眼能看出来，不用盯着线读数。
  parts.push(
    `<defs><linearGradient id="tl-area" x1="0" y1="0" x2="0" y2="1">` +
      `<stop offset="0%" style="stop-color: var(--accent); stop-opacity: 0.28"/>` +
      `<stop offset="100%" style="stop-color: var(--accent); stop-opacity: 0"/>` +
      `</linearGradient></defs>`,
  );

  // 达标虚线：标签放绘图区左端顶部，不跟右端最后一个分数标签抢同一位置
  // （两者原先叠在一起，读出来变成「Pass line 854」）。
  parts.push(
    `<line x1="${pad.left}" y1="${y(confirm)}" x2="${width - pad.right}" y2="${y(confirm)}" ` +
      `stroke="var(--warn)" stroke-width="1" stroke-dasharray="5 4" vector-effect="non-scaling-stroke"/>`,
    `<text x="${pad.left + 4}" y="${pad.top - 8}" text-anchor="start" class="tl-chart-label">` +
      `${t('timeline.passLine', { score: confirm })}</text>`,
  );

  // 均分虚线：比达标线更浅，但它是这一段的「水平线」，该有。
  // 标签贴在线的右端下方：放左端会跟第一个数据点的分数标签叠在一起。
  parts.push(
    `<line x1="${pad.left}" y1="${y(avg)}" x2="${width - pad.right}" y2="${y(avg)}" ` +
      `stroke="var(--text-faint)" stroke-width="1" stroke-dasharray="2 4" vector-effect="non-scaling-stroke"/>`,
    `<text x="${width - pad.right}" y="${(y(avg) + 13).toFixed(1)}" text-anchor="end" class="tl-chart-avglabel">` +
      `${t('timeline.avgLine', { score: avg.toFixed(1) })}</text>`,
  );

  // 折线（没有相邻点可连就只画点）
  const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${x(i).toFixed(1)} ${y(p.total).toFixed(1)}`).join(' ');
  if (points.length > 1) {
    const area = `${line} L ${x(points.length - 1).toFixed(1)} ${(pad.top + plotH).toFixed(1)} L ${x(0).toFixed(1)} ${(pad.top + plotH).toFixed(1)} Z`;
    parts.push(`<path d="${area}" fill="url(#tl-area)" stroke="none"/>`);
    parts.push(`<path d="${line}" fill="none" stroke="var(--accent)" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round"/>`);
  }

  // 数据点：按达标着色，点击跳到对应轮次卡
  points.forEach((p, i) => {
    const cls = p.total >= confirm ? 'score-good' : 'score-bad';
    parts.push(
      `<circle cx="${x(i).toFixed(1)}" cy="${y(p.total).toFixed(1)}" r="4.5"
        class="tl-chart-dot ${cls}" data-seq="${p.seq}" data-index="${i}"
        ${p.verdict ? `data-verdict="${p.verdict}"` : ''}/>` +
        `<text x="${x(i).toFixed(1)}" y="${(y(p.total) - 9).toFixed(1)}" text-anchor="middle" class="tl-chart-dotlabel">${p.total}</text>` +
        // X 轴是「第几轮」，不是后端的状态转移序号（seq 会跳成 2/4/6，
        // 让人误以为练了六轮）。seq 只留在 data-seq 上供点击定位明细行。
        `<text x="${x(i).toFixed(1)}" y="${height - pad.bottom + 18}" text-anchor="middle" class="tl-chart-axis">${i + 1}</text>`,
    );
  });

  // Y 轴刻度：0 / 达标线 / 顶
  for (const tick of new Set([yMin, confirm, yMax])) {
    parts.push(
      `<line x1="${pad.left}" y1="${y(tick)}" x2="${width - pad.right}" y2="${y(tick)}"
        stroke="var(--line-soft)" stroke-width="1" vector-effect="non-scaling-stroke"/>` +
        `<text x="${pad.left - 8}" y="${(y(tick) + 3.5).toFixed(1)}" text-anchor="end" class="tl-chart-axis">${tick}</text>`,
    );
  }
  // Y 轴标题
  parts.push(
    `<text x="${pad.left}" y="${height - pad.bottom + 38}" class="tl-chart-axis">${t('timeline.axisScore')}</text>`,
    `<text x="${width - pad.right}" y="${height - pad.bottom + 38}" text-anchor="end" class="tl-chart-axis">${t('timeline.axisRound')}</text>`,
  );

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', t('timeline.chartTitle'));
  svg.classList.add('tl-chart-svg');
  svg.innerHTML = parts.join('\n');
  return svg;
}

/**
 * 概览卡行：轮次 / 均分 / 最高 / 最新 / 达标率。
 *
 * 「最高」不只给分数，还给它是第几轮拿到的；「最新」给的是这一段此刻的水平，
 * 并且说清比上一轮高还是低——孤零零一个数字看不出趋势。
 */
function overviewRow(points: ScorePoint[], confirm: number): HTMLElement {
  const totals = points.map((p) => p.total);
  const avg = totals.reduce((a, b) => a + b, 0) / totals.length;
  const best = Math.max(...totals);
  const bestIndex = totals.indexOf(best);
  const last = totals[totals.length - 1];
  const prev = totals.length > 1 ? totals[totals.length - 2] : null;
  // 达标率按后端落库的判定算：没判定记录的老数据不硬凑一个比例出来。
  const judged = points.filter((p) => p.verdict !== undefined && p.verdict !== null);
  const passed = judged.filter((p) => p.verdict === 'confirmed' || p.verdict === 'auto_passed').length;
  const rate = judged.length > 0 ? Math.round((passed / judged.length) * 100) : null;

  const stats: Array<[label: string, value: string, tone?: 'good' | 'bad', note?: string]> = [
    [t('timeline.rounds'), String(totals.length), undefined, t('timeline.scopeSession')],
    [t('timeline.avgScore'), avg.toFixed(1), avg >= confirm ? 'good' : 'bad', t('timeline.passLine', { score: confirm })],
    [t('timeline.bestScore'), String(best), best >= confirm ? 'good' : 'bad', t('mistake.round', { n: bestIndex + 1 })],
    [
      t('timeline.latestScore'),
      String(last),
      last >= confirm ? 'good' : 'bad',
      prev === null ? undefined : t('timeline.vsLast', { delta: signed(last - prev) }),
    ],
    [t('timeline.passRate'), rate === null ? '—' : `${rate}%`, undefined, judged.length > 0 ? `${passed} / ${judged.length}` : undefined],
  ];

  const container = el('div', 'tl-stats');
  for (const [label, value, tone, note] of stats) {
    const card = el('div', 'tl-stat');
    card.append(el('span', 'tl-stat-label', label));
    const valClass = tone ? `tl-stat-value ${tone === 'good' ? 'score-good' : 'score-bad'}` : 'tl-stat-value';
    card.append(el('b', valClass, value));
    if (note) card.append(el('span', 'tl-stat-note', note));
    container.append(card);
  }
  return container;
}

/** 分数差带上正负号：+8 / −3 / 0。 */
function signed(delta: number): string {
  const rounded = Math.round(delta);
  if (rounded === 0) return '±0';
  return rounded > 0 ? `+${rounded}` : `−${Math.abs(rounded)}`;
}

/** 得分轨迹卡：标题 + 口径 + 折线图 + 跳全局的入口。 */
function chartCard(points: ScorePoint[], confirm: number): HTMLElement {
  const card = el('section', 'tl-card');
  const head = el('div', 'tl-card-head');
  head.append(el('h3', 'tl-card-title', t('timeline.chartTitle')));
  // 明确这一段统计的口径：复盘只讲当前这一段会话，全局趋势在成长页。
  head.append(el('span', 'tl-scope', t('timeline.scopeSession')));
  // 一键跳到成长的练习趋势：复盘与成长各说各的，但要能互通。
  const globalLink = el('button', 'tl-global-link');
  globalLink.type = 'button';
  globalLink.append(el('span', undefined, t('timeline.viewGlobal')));
  globalLink.addEventListener('click', () => {
    document.dispatchEvent(new CustomEvent('sololexis:growth-progress'));
  });
  head.append(globalLink);
  card.append(head);
  card.append(scoreChart(points, confirm));
  return card;
}

/** 一条维度分：名称 + 条 + 分数。 */
function dimBar(name: string, score: number, confirm: number): HTMLElement {
  const row = el('div', 'tl-dim');
  row.append(el('span', 'tl-dim-name', dimensionLabel(name)));
  const track = el('span', 'tl-dim-track');
  const fill = el('span', 'tl-dim-fill');
  if (score < confirm - 10) fill.classList.add('bad');
  else if (score < confirm) fill.classList.add('warn');
  fill.style.width = `${Math.max(0, Math.min(100, score))}%`;
  track.append(fill);
  row.append(track);
  row.append(el('span', `tl-dim-score ${score >= confirm ? 'score-good' : 'score-bad'}`, String(Math.round(score))));
  return row;
}

/**
 * 维度短板卡：这一段每个维度的平均分。
 *
 * 均分只是总分，总分高也可能是四个维度都还行、没长板；反过来，
 * 总分一般但某一维特别低，才是下一段真正要补的地方。所以这里给的是
 * 每一条维度的平均分，并把最短的那条点出来。
 */
function dimensionBlock(scores: ScoreRecord[], confirm: number): HTMLElement {
  const averages = dimensionAverages(scores);
  const card = el('section', 'tl-card');
  const head = el('div', 'tl-card-head');
  head.append(el('h3', 'tl-card-title', t('timeline.dimensionsTitle')));
  card.append(head);
  card.append(el('p', 'tl-card-hint', t('timeline.dimensionsHint')));
  if (averages.length === 0) {
    card.append(el('div', 'tl-empty', t('timeline.dimensionsEmpty')));
    return card;
  }
  const list = el('div', 'tl-dims');
  let weakest = averages[0];
  for (const avg of averages) {
    list.append(dimBar(avg.name, avg.avg, confirm));
    if (avg.avg < weakest.avg) weakest = avg;
  }
  card.append(list);
  card.append(el('p', 'tl-weakest', t('timeline.weakest', { name: dimensionLabel(weakest.name) })));
  return card;
}

/**
 * 逐轮回看卡：每一轮的原话、得分、维度分与「更好的说法」。
 *
 * 这是复盘真正的用处所在：光看一条折线知道自己几分，没用；
 * 看到自己当时写的是哪一句、那一句差在哪、下次可以怎么写，才有得改。
 */
function roundsBlock(rounds: RoundItem[], confirm: number): HTMLElement {
  const card = el('section', 'tl-card');
  const head = el('div', 'tl-card-head');
  head.append(el('h3', 'tl-card-title', t('timeline.roundsTitle')));
  card.append(head);
  card.append(el('p', 'tl-card-hint', t('timeline.roundsHint')));
  if (rounds.length === 0) {
    card.append(el('div', 'tl-empty', t('timeline.roundsEmpty')));
    return card;
  }
  const list = el('div', 'tl-rounds');
  let shown = Math.min(rounds.length, ROUND_PAGE);
  const paint = (): void => {
    list.replaceChildren();
    for (const item of rounds.slice(0, shown)) {
      list.append(roundCard(item, confirm, rounds.indexOf(item)));
    }
    if (shown < rounds.length) {
      const more = el('button', 'btn btn--ghost btn--sm tl-more', t('common.loadMore'));
      more.type = 'button';
      more.addEventListener('click', () => {
        shown = Math.min(rounds.length, shown + ROUND_PAGE);
        paint();
      });
      list.append(more);
    }
  };
  paint();
  card.append(list);
  return card;
}

/** 一轮的卡片：轮次 + 分数 + 判定 + 问的是什么 + 原话 + 维度分 + 更好的说法。 */
function roundCard(item: RoundItem, confirm: number, index: number): HTMLElement {
  const card = el('div', 'tl-round');
  card.id = `tl-round-${index}`;
  card.dataset.index = String(index);

  const head = el('div', 'tl-round-head');
  head.append(el('span', 'tl-round-no', t('mistake.round', { n: item.ordinal })));
  head.append(
    el(
      'span',
      `tl-round-score ${item.score.total >= confirm ? 'score-good' : 'score-bad'}`,
      String(item.score.total),
    ),
  );
  const verdict = verdictLabel(item.score.verdict);
  head.append(el('span', `badge badge--${verdict.tone}`, verdict.text));
  card.append(head);

  if (item.prompt.trim()) {
    const asked = el('div', 'tl-round-asked');
    asked.append(el('span', 'tl-round-tag', t('timeline.askedLabel')));
    asked.append(el('span', 'tl-round-asked-text', item.prompt.trim()));
    card.append(asked);
  }

  const answer = el('div', 'tl-round-answer');
  answer.append(el('span', 'tl-round-tag', t('timeline.answerLabel')));
  answer.append(el('p', 'tl-round-quote', item.answer.trim() || t('timeline.noAnswer')));
  card.append(answer);

  if (item.score.dimensions.length > 0) {
    const dims = el('div', 'tl-round-dims');
    for (const d of item.score.dimensions) {
      dims.append(dimBar(d.name, d.score, confirm));
    }
    card.append(dims);
  }

  const upgrade = item.score.upgrade?.trim() ?? '';
  if (upgrade) {
    const better = el('div', 'tl-round-better');
    better.append(el('span', 'tl-round-tag', t('timeline.betterLabel')));
    const line = el('div', 'tl-round-better-line');
    line.append(el('span', 'tl-round-better-text', upgrade));
    const use = el('button', 'score-upgrade-use', t('score.upgradeUse'));
    use.type = 'button';
    use.title = t('score.upgradeUseTitle');
    use.addEventListener('click', () => fillComposer(upgrade));
    line.append(use);
    better.append(line);
    card.append(better);
  }
  return card;
}

/**
 * 状态机明细：原始转移记录，默认收起。
 *
 * 这是给想看「机器内部怎么走的」的人准备的，所以留在最后、默认不展开。
 */
function detailBlock(rows: Transition[], confirm: number): HTMLElement {
  const wrap = el('div', 'tl-detail-wrap');

  // 明细区：默认收起，按钮切换。图标与文案分两个子节点，改图标不会清掉文案。
  const toggle = el('button', 'tl-detail-toggle');
  toggle.type = 'button';
  toggle.setAttribute('aria-expanded', 'false');
  const toggleIcon = el('span', 'tl-detail-toggle-icon');
  const toggleLabel = el('span', 'tl-detail-toggle-label', t('timeline.showDetails'));
  toggle.append(toggleIcon, toggleLabel);
  setIcon(toggleIcon, 'chevron-right');
  const detail = el('div', 'tl-detail hidden');
  detail.id = 'tl-detail';

  const detailHead = el('div', 'tl-head');
  for (const label of [t('timeline.seq'), t('timeline.action'), t('timeline.state'), t('timeline.score')]) {
    detailHead.append(el('div', undefined, label));
  }
  detail.append(detailHead);

  for (const r of rows) {
    const row = el('div', 'tl-row');
    row.dataset.seq = String(r.seq);
    row.append(el('div', 'tl-seq', `#${r.seq}`));
    row.append(el('div', 'tl-note', r.note || actionLabel(r.action)));
    row.append(el('div', 'tl-state', stateLabel(r.to)));
    const total = el('div', 'tl-total');
    if (typeof r.total === 'number') {
      const v = r.total;
      total.textContent = `${v}`;
      total.classList.add(v >= confirm ? 'score-good' : 'score-bad');
    } else {
      total.textContent = '—';
      total.style.color = 'var(--text-faint)';
    }
    row.append(total);
    detail.append(row);
  }

  /** 把明细区切到目标开合态，并同步开关按钮的图标、文案与 aria。 */
  const syncToggle = (open: boolean): void => {
    detail.classList.toggle('hidden', !open);
    toggle.classList.toggle('open', open);
    toggleLabel.textContent = open ? t('timeline.hideDetails') : t('timeline.showDetails');
    toggle.setAttribute('aria-expanded', String(open));
    setIcon(toggleIcon, open ? 'chevron-down' : 'chevron-right');
  };
  toggle.addEventListener('click', () => syncToggle(detail.classList.contains('hidden')));

  wrap.append(toggle, detail);
  return wrap;
}

/**
 * 取会话历史，补上「维度短板」与「逐轮回看」两块。
 *
 * 这两块要多打一次本地数据库，等它回来再画；期间摆「加载中」，
 * 不让页面看着是空的。
 */
async function loadDetails(
  host: HTMLElement,
  token: number,
  confirm: number,
): Promise<void> {
  const sessionId = store.session?.id;
  if (!sessionId) {
    host.replaceChildren(el('div', 'tl-empty', t('timeline.roundsEmpty')));
    return;
  }
  host.append(el('div', 'tl-empty', t('common.loading')));
  try {
    const history = await api.sessionHistory(sessionId);
    // 迟到的响应：不许盖掉新一屏。
    if (token !== renderToken) return;
    const rounds = roundItems(history);
    host.replaceChildren(dimensionBlock(history.scores, confirm), roundsBlock(rounds, confirm));
  } catch (e) {
    if (token !== renderToken) return;
    host.replaceChildren(el('div', 'tl-empty', t('common.loadFailed', { msg: errorMessage(e) })));
  }
}

export function renderTimeline(): void {
  const box = byId('review-view');
  if (!box) return;
  const token = ++renderToken;
  box.replaceChildren();

  // 页头：这一屏在讲什么、讲到哪一层。一级导航里「复盘」与「成长」的区别
  // 就写在这一行——一个看这一段，一个看全部。
  const head = el('header', 'page-head page-head--review');
  const title = el('h2', 'page-title', t('review.pageTitle'));
  title.dataset.i18n = 'review.pageTitle';
  head.append(title);
  const scope = el('p', 'page-desc', t('review.scope'));
  scope.dataset.i18n = 'review.scope';
  head.append(scope);
  box.append(head);

  const rows = store.snapshot?.history ?? [];
  if (rows.length === 0) {
    box.append(mascotEmpty('ka-blank', t('family.empty.timeline'), 'lg'));
    return;
  }

  const points = scorePoints(rows);
  const confirm = thresholds(store.config).confirm;

  if (points.length > 0) {
    box.append(overviewRow(points, confirm));
    const chart = chartCard(points, confirm);
    box.append(chart);
    // 点亮点 → 跳到对应轮次卡；没有轮次卡时退回「展开状态机明细」，
    // 这条路不能因为改了交互就断掉。
    chart.querySelectorAll<SVGElement>('.tl-chart-dot').forEach((dot) => {
      dot.addEventListener('click', () => {
        const index = Number(dot.dataset.index);
        const target = box.querySelector<HTMLElement>(`#tl-round-${index}`);
        if (target) {
          target.classList.add('tl-round-flash');
          target.scrollIntoView({ behavior: 'smooth', block: 'center' });
          window.setTimeout(() => target.classList.remove('tl-round-flash'), 1200);
          return;
        }
        const seq = dot.dataset.seq;
        if (!seq) return;
        const toggle = box.querySelector<HTMLButtonElement>('.tl-detail-toggle');
        toggle?.click();
        const row = byId('tl-detail').querySelector<HTMLElement>(`.tl-row[data-seq="${seq}"]`);
        if (row) {
          row.classList.add('tl-row-flash');
          row.scrollIntoView({ behavior: 'smooth', block: 'center' });
          window.setTimeout(() => row.classList.remove('tl-row-flash'), 1200);
        }
      });
    });
  }

  // 维度短板与逐轮回看：要多取一次会话历史，回来再补上。
  const details = el('div', 'tl-details');
  box.append(details);
  void loadDetails(details, token, confirm);

  box.append(detailBlock(rows, confirm));
}
