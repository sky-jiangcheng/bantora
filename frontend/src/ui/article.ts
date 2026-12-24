/**
 * 作文批改：整篇打分、分数卡、改完再批的增量。
 *
 * 与逐句评分的分工：聊天流里的分数胶囊只评「这一句」，作文看的是「整篇」——
 * 结构、内容与论点、衔接、语言。所以这里单开一张卡，把四个维度、最值得改的一点
 * 和逐段点评摆在同一块里，改完正文再点一次就能看到分差。
 *
 * 分数**落库**（`article_scores`，一篇一行，与一句一行的 `scores` 分开）。
 * 「第几次批改」和「比上次多了几分」都以库里的记录为准：
 * 次数在 actor 里按已有条数推，前端只管显示。这样关掉应用再进来，
 * 批改栏还是上次那张卡，而不是从「第 1 次」重新数。
 */
import { api } from '../bridge';
import { t } from '../i18n';
import { byId, el } from '../lib/dom';
import { dimensionLabel } from '../lib/labels';
import { store, thresholds } from '../state/store';
import type { ArticleScoreRecord } from '../types/desktop';
import { errorMessage } from './messages';
import { renderHeader, updateSendState } from './shell';

/** 每次刷新领一个号，落地时号变了就作废，避免旧响应盖掉新的一篇。 */
let seq = 0;

/** 换会话 / 换文章时把卡片收走：这张卡属于上一篇，不能跟着新文章继续显示。 */
export function resetArticleReview(): void {
  seq += 1;
  existingCard()?.remove();
}

/** 容器里已有的那张批改卡；没有就返回 null。 */
function existingCard(): HTMLElement | null {
  return document.getElementById('article-review');
}

/** 批改这篇：拿已采用的段落调 `score_article`，回来就地渲染。 */
export async function reviewArticle(): Promise<void> {
  const paragraphs = store.articleParagraphs.filter((p) => p.trim().length > 0);
  if (!store.session || paragraphs.length === 0 || store.busy) return;

  clearCard();
  renderPendingCard();
  store.busy = true;
  renderHeader();
  updateSendState();

  try {
    // 打分与落库在同一个后端调用里完成；回来再从库里读一遍，
    // 次数与分差以库为准——这样界面上的「第 N 次」不会和库里的记录打架。
    await api.scoreArticle(store.session.id, store.session.topic, paragraphs);
    await refreshArticleGrade();
  } catch (e) {
    clearCard();
    const failed = el('article', 'writing-card article-review');
    failed.append(
      el(
        'div',
        'article-review-note',
        t('score.failed') + '：' + errorMessage(e),
      ),
    );
    const again = el('button', 'act-btn', t('article.review'));
    again.type = 'button';
    again.addEventListener('click', () => void reviewArticle());
    const actions = el('div', 'writing-card-actions');
    const settings = el('button', 'act-btn', t('action.openSettings'));
    settings.type = 'button';
    settings.addEventListener('click', () => {
      void import('./settings').then((m) => m.openSettings());
    });
    actions.append(again, settings);
    failed.append(actions);
    appendCard(failed);
  } finally {
    store.busy = false;
    renderHeader();
    updateSendState();
  }
}

/**
 * 从库里读回这一篇的批改历史，把最新一次摆进批改栏。
 *
 * 三个入口共用：批改完（刚写了新记录）、重进会话（上次的记录还在）、
 * 换到写作模式（这一篇可能已经批过）。所以它唯一的数据源是 `articleScores`，
 * 不在内存里另存一份「当前分数」——两份状态一定会走散。
 */
export async function refreshArticleGrade(): Promise<void> {
  const host = document.getElementById('grade-body');
  if (!host) return;
  const mine = ++seq;
  const sessionId = store.session?.id;
  if (!sessionId) {
    renderEmpty(host);
    return;
  }
  if (!existingCard()) host.replaceChildren(pendingSkeleton());
  let records: ArticleScoreRecord[] = [];
  try {
    records = await api.articleScores(sessionId);
  } catch {
    records = [];
  }
  if (mine !== seq) return;
  const latest = records[records.length - 1];
  if (!latest) {
    renderEmpty(host);
    return;
  }
  const previous = records[records.length - 2];
  const delta = previous ? latest.total - previous.total : null;
  const cardNow = renderArticleReview(latest, delta);
  const mounted = existingCard();
  if (mounted) mounted.replaceWith(cardNow);
  else appendCard(cardNow);
}

/** 还没批过：引导一句就行，别摆空骨架让人等一个不会自己来的结果。 */
function renderEmpty(host: HTMLElement): void {
  const box = el('div', 'grade-empty');
  box.append(el('div', 'grade-empty-title', t('grade.writingEmpty')));
  box.append(el('div', 'grade-empty-hint', t('grade.writingEmptyHint')));
  host.replaceChildren(box);
}

/** 从库里读结果时的占位：一进来就给「在算」的反馈，不让人对着空栏。 */
function pendingSkeleton(): HTMLElement {
  const box = el('div', 'grade-skeleton');
  box.append(el('div', 'grade-skeleton-label', t('grade.loading')));
  const bars = el('div', 'grade-skeleton-bars');
  for (let i = 0; i < 3; i += 1) bars.append(el('span', 'grade-skeleton-bar'));
  box.append(bars);
  return box;
}

/** 正文改过之后，旧分数就不再对应当前这篇：标记过期，别让人拿旧分做判断。 */
export function markArticleReviewStale(): void {
  const card = existingCard();
  if (!card || card.classList.contains('stale')) return;
  card.classList.add('stale');
  card.append(el('div', 'article-review-stale', t('article.stale')));
}

function clearCard(): void {
  existingCard()?.remove();
}

/** 批改卡落点：优先右边的批改栏，栏位收起或没挂载时退回对话流，别把结果丢掉。 */
function reviewHost(): HTMLElement {
  const body = document.getElementById('grade-body');
  // 窄窗口下整列批改会收起来（见 styles.css 的 @container main 断点）：
  // 这时卡片必须落回稿纸列，否则算完了分数却看不见。
  if (body && body.offsetParent !== null) return body;
  return byId('messages');
}

/** 批改卡落在右边的批改栏里；那边还没挂载时退回对话流，至少别把结果丢掉。 */
function appendCard(card: HTMLElement): void {
  const host = reviewHost();
  // 批改栏里的空态引导让位给真结果：留着它，卡片下面会多一句「点批改这篇」。
  for (const stale of Array.from(host.querySelectorAll('.grade-empty'))) stale.remove();
  host.append(card);
  card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

/** 批改中：先把卡摆出来，别让用户点完像没反应。 */
function renderPendingCard(): HTMLElement {
  const card = el('article', 'writing-card article-review');
  card.id = 'article-review';
  card.append(el('div', 'article-review-head', t('article.reviewing')));
  const skeleton = el('div', 'article-review-skeleton');
  for (let i = 0; i < 4; i += 1) skeleton.append(el('span', 'article-review-bar'));
  card.append(skeleton);
  appendCard(card);
  return card;
}

/** 批改结果：总分 + 判定 + 四维 + 最值得改的一点 + 逐段点评。 */
export function renderArticleReview(
  record: ArticleScoreRecord,
  delta: number | null,
): HTMLElement {
  const report = record;
  const limits = thresholds(store.config);
  const passed = report.total >= limits.confirm;
  const card = el('article', 'writing-card article-review');
  card.id = 'article-review';

  const head = el('div', 'writing-card-head');
  const title = el('span', 'writing-card-title', t('article.title'));
  const meta = el('div', 'article-review-meta');
  meta.append(
    el('span', 'article-review-round', t('article.round', { n: record.attempt })),
  );
  if (delta !== null && delta !== 0) {
    meta.append(
      el('span', `article-review-delta ${delta > 0 ? 'up' : 'down'}`, `${delta > 0 ? '+' : ''}${delta}`),
    );
  }
  head.append(title, meta);
  card.append(head);

  const scoreRow = el('div', 'article-review-score');
  const total = el('span', 'article-review-total', String(report.total));
  // 与维度条同一把尺：达标绿、差一点黄、差很多红。总分是这张卡最扎眼的数字，
  // 只分「过/没过」会让 63 和 84 看起来一样糟。
  if (passed) total.classList.add('pass');
  else if (report.total < limits.confirm - 10) total.classList.add('bad');
  scoreRow.append(
    total,
    el('span', 'article-review-max', '/100'),
    el(
      'span',
      `article-review-verdict ${passed ? 'pass' : 'needs'}`,
      t(passed ? 'verdict.confirmed' : 'verdict.needs_correction'),
    ),
  );
  const gap = report.total - limits.confirm;
  scoreRow.append(
    el(
      'span',
      'article-review-gap',
      t(gap >= 0 ? 'score.above' : 'score.below', {
        gap: Math.abs(gap),
        n: report.dimensions.length,
      }),
    ),
  );
  card.append(scoreRow);

  const dims = el('div', 'article-review-dims');
  for (const d of report.dimensions) {
    const row = el('div', 'article-review-dim');
    const top = el('div', 'article-review-dim-top');
    top.append(el('span', 'article-review-dim-name', dimensionLabel(d.name)));
    top.append(el('span', 'article-review-dim-score', String(d.score)));
    row.append(top);
    const track = el('div', 'article-review-track');
    const fill = el('div', 'article-review-fill');
    if (d.score < limits.confirm - 10) fill.classList.add('bad');
    else if (d.score < limits.confirm) fill.classList.add('warn');
    fill.style.width = `${Math.max(0, Math.min(100, d.score))}%`;
    track.append(fill);
    row.append(track);
    if (d.comment) row.append(el('div', 'article-review-dim-note', d.comment));
    dims.append(row);
  }
  card.append(dims);

  if (report.comments.length) {
    card.append(el('div', 'article-review-sub', t('article.fixes')));
    const list = el('div', 'article-review-fixes');
    report.comments.forEach((text, i) => {
      // 提示词要求第一条以「最值得改的一点：」开头；栏目标题已经说明了这一点，
      // 再到卡片里念一遍就是重复。只在渲染时去掉，落库的原文不动。
      const body = text.replace(/^最值得改的一点[：:]\s*/, '');
      const item = el('div', 'article-review-fix', body);
      if (i === 0 && body !== text) item.classList.add('lead');
      list.append(item);
    });
    card.append(list);
  }

  const actions = el('div', 'writing-card-actions');
  const again = el('button', 'act-btn', t('article.again'));
  again.type = 'button';
  again.addEventListener('click', () => void reviewArticle());
  const copy = el('button', 'act-btn', t('action.copy'));
  copy.type = 'button';
  copy.addEventListener('click', () => {
    const lines = [
      `${t('article.title')} ${report.total}/100`,
      ...report.dimensions.map((d) => `${dimensionLabel(d.name)} ${d.score}${d.comment ? ' · ' + d.comment : ''}`),
      ...report.comments,
    ];
    void navigator.clipboard?.writeText(lines.join('\n'));
  });
  actions.append(again, copy);
  card.append(actions);

  return card;
}