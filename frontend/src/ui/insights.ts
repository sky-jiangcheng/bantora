/**
 * 洞察视图：三个独立模块的 Tab 工作台——智能评估 / 智能评分 / 长期进步。
 *
 * 三个模块各自是完整的一屏内容，堆在一页里时「智能评分」点一次「加载更多」
 * 就会把「长期进步」顶出视野；拆成互斥 Tab 后各看各的，互不干扰。
 * Tab 样式复用练习页的 .subtabs 分段控件，视觉上与「对话 / 轨迹」一致。
 *
 * 错题不再是独立模块：它和打分记录是同一份数据的两种看法（低于达标线的
 * 记录自动带上「错题」标记），分成两块只会让人看不出区别。
 *
 * 业务规则仍由后端给出，这里只做呈现与调用；评估逻辑复用 assessment.ts，
 * 不重复实现。备份会话属于数据管理，已挪到设置页，不在这里占位置。
 */
import { api, desktopReady } from '../bridge';
import { loadLearningUnits } from '../lib/learning-store';
import { learningPanel } from './learning';
import { getLang, t } from '../i18n';
import { byId, el } from '../lib/dom';
import { dimensionLabel } from '../lib/labels';
import { clockOf, monthDayLabel, monthDayShort } from '../lib/format';
import { dailyAverages, dimensionAverages } from '../lib/progress';
import { snapshot as telemetrySnapshot } from '../lib/telemetry';
import { awardsFrom } from '../lib/awards';
import { store, thresholds } from '../state/store';
import type {
  ArticleProgress,
  LevelAssessment,
  ProgressOverview,
  ProgressScore,
  ScoreReport,
  Session,
  SessionHistory,
} from '../types/desktop';
import { mascotEmpty } from '../mascots';
import { updateSendState } from './shell';
import {
  currentAssessment,
  mountAssessment,
  refreshAssessment,
  rerenderAssessment,
} from './assessment';
import { errorMessage } from './messages';
import { scoreDetails } from './score';

/** 洞察页的三个模块；顺序就是 Tab 的排列顺序，默认落在评估上。 */
type InsightsTab = 'learning' | 'assessment' | 'records' | 'progress';

/** 当前展示的模块。Tab 是互斥的：切走的面板只隐藏不销毁。 */
let activeTab: InsightsTab = 'learning';

/** 最近的小译提示（「长期进步」模块底部汇总区）。 */
interface HintRow {
  topic: string;
  round: number;
  text: string;
}
let recentHints: HintRow[] = [];

const TAB_DEFS: Array<{ id: InsightsTab; labelKey: string }> = [
  { id: 'learning', labelKey: 'insights.learning' },
  { id: 'assessment', labelKey: 'insights.sectionAssessment' },
  { id: 'records', labelKey: 'insights.sectionRecords' },
  { id: 'progress', labelKey: 'insights.sectionProgress' },
];

// ---------------------------------------------------------------------------
// 视图挂载
// ---------------------------------------------------------------------------

/** 把洞察视图挂到主区的 #insights 容器上。 */
export function mountInsights(): void {
  const host = byId('insights');
  host.replaceChildren();
  host.classList.add('insights-view');

  // 顶部：标题 + 刷新 + 模块 Tab。Tab 挂 data-i18n，切语言时随全局 applyI18n 一起重刷。
  const head = el('div', 'insights-head');
  const headRow = el('div', 'insights-head-row');
  const title = el('h2', 'insights-title', t('insights.title'));
  title.dataset.i18n = 'insights.title';
  headRow.append(title);
  const actions = el('div', 'insights-actions');
  const refreshBtn = el('button', 'btn btn--ghost btn--sm', t('progress.refresh'));
  refreshBtn.id = 'btn-refresh-insights';
  refreshBtn.type = 'button';
  refreshBtn.dataset.i18n = 'progress.refresh';
  refreshBtn.addEventListener('click', () => void refreshInsightsAll());
  actions.append(refreshBtn);
  headRow.append(actions);
  head.append(headRow);

  // 模块 Tab：互斥展示。复用练习页的 .subtabs 分段控件——同一个产品里
  // 「段内切换」长一个样子，用户不用重新学一遍。
  const tabs = el('nav', 'subtabs insights-tabs');
  tabs.setAttribute('aria-label', t('insights.navLabel'));
  tabs.setAttribute('role', 'tablist');
  for (const def of TAB_DEFS) {
    const tab = el('button', 'subtab');
    tab.type = 'button';
    tab.id = `insights-tab-${def.id}`;
    tab.dataset.tab = def.id;
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-selected', 'false');
    tab.setAttribute('aria-controls', `insights-panel-${def.id}`);
    tab.addEventListener('keydown', (event) => {
      const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
      if (!keys.includes(event.key)) return;
      event.preventDefault();
      const index = TAB_DEFS.findIndex((item) => item.id === def.id);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? TAB_DEFS.length - 1
        : (index + (event.key === 'ArrowRight' ? 1 : -1) + TAB_DEFS.length) % TAB_DEFS.length;
      switchInsightsTab(TAB_DEFS[next].id);
      byId(`insights-tab-${TAB_DEFS[next].id}`).focus();
    });
    tab.dataset.i18n = def.labelKey;
    tab.textContent = t(def.labelKey);
    tab.addEventListener('click', () => switchInsightsTab(def.id));
    tabs.append(tab);
  }
  head.append(tabs);

  // 评估面板：评估卡复用 assessment.ts 的渲染，它会把内容写进 #assessment-host。
  const assessmentPanel = el('section', 'insights-section');
  assessmentPanel.id = 'insights-panel-assessment';
  const assessHost = el('div', 'assessment');
  assessHost.id = 'assessment-host';
  assessmentPanel.append(assessHost);

  // 智能评分面板：每一轮的原话、分数与更好的说法，点开才展开；低于达标线的
  // 记录自动带「错题」标记（原错题本已并入这里，不再单独占一块）。
  const recordsPanel = el('section', 'insights-section');
  recordsPanel.id = 'insights-panel-records';
  const recordsWrap = el('div', 'insights-records');
  recordsWrap.id = 'insights-records-list';
  const recordsNote = el('div', 'note insights-note');
  recordsNote.id = 'insights-records-note';
  recordsWrap.append(recordsNote);
  recordsPanel.append(recordsWrap);

  // 长期进步面板：趋势与维度均分。
  const progressPanel = el('section', 'insights-section');
  progressPanel.id = 'insights-panel-progress';
  const progressBody = el('div', 'insights-progress-body');
  progressBody.id = 'insights-progress-body';
  const learning = el('div', 'entry-section');
  learning.id = 'insights-learning-summary';
  progressPanel.append(learning, progressBody);

  const learningSection = el('section', 'insights-section');
  learningSection.id = 'insights-panel-learning';
  learningSection.append(learningPanel());
  host.append(head, learningSection, assessmentPanel, recordsPanel, progressPanel);

  mountAssessment();
  refreshLearningSummary();
  applyActiveTab();
  void refreshInsightsAll();
}

/** 把 Tab 高亮与面板显隐对齐到当前 activeTab。 */
function applyActiveTab(): void {
  for (const def of TAB_DEFS) {
    const panel = byId(`insights-panel-${def.id}`);
    const tab = byId(`insights-tab-${def.id}`);
    if (!panel || !tab) continue;
    const on = def.id === activeTab;
    panel.classList.toggle('hidden', !on);
    panel.hidden = !on;
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', tab.id);
    tab.tabIndex = on ? 0 : -1;
    tab.classList.toggle('active', on);
    tab.setAttribute('aria-selected', String(on));
  }
}

/**
 * 切换洞察模块（Tab 点击与轨迹页「看全局」跳转共用）。
 *
 * 切走的面板只是隐藏不销毁：评分列表的「加载更多」进度、评估卡的展开状态
 * 都原样保留，切回来还是离开时的样子。容器滚回顶部，避免上一屏的滚动位置
 * 把新面板的开头顶出视野。
 */
export function switchInsightsTab(tab: InsightsTab): void {
  activeTab = tab;
  if (tab === 'learning') byId('insights-panel-learning').replaceChildren(learningPanel());
  refreshLearningSummary();
  applyActiveTab();
  byId('insights').scrollTo({ top: 0 });
}

// ---------------------------------------------------------------------------
// 智能评分
// ---------------------------------------------------------------------------

/** 记录默认显示多少条；点「加载更多」再往上加。 */
let recordLimit = 20;

/**
 * 打分记录：按时间倒序列出每一轮的原话与总分，点开才展开明细。
 *
 * 分数放在这里而不是聊天窗口，是因为两者的阅读目的不同：回看对话时想知道
 * 「当时聊了什么」，看成绩时想知道「这句差在哪、该怎么说」。混在一起两边都别扭。
 */
async function refreshInsightsRecords(
  pending: Promise<ProgressOverview | null>,
): Promise<void> {
  const list = byId('insights-records-list');
  const note = byId('insights-records-note');
  if (!list || !note) return;
  // 老内容先留着：刷新是「后台换新」，不该让列表先闪成一片空白。
  const hadContent = list.childElementCount > 1;
  note.textContent = hadContent ? t('common.updating') : t('common.loading');
  try {
    const overview = await pending;
    if (!overview) {
      if (hadContent) {
        note.textContent = t('common.updateFailed');
      } else {
        list.replaceChildren(note, el('div', 'side-empty', t('error.network')));
        note.textContent = '';
      }
      return;
    }
    // 一句话与一篇各是一类记录，按时间混排：用户关心的是「我练了什么」，
    // 不是「它存在哪张表」。但行上要标清楚类型，两套 rubric 的分数不能互相参照。
    const rows: RecordEntry[] = [
      ...overview.scores.map((score) => ({ at: score.at, score }) as RecordEntry),
      ...overview.articles.map((article) => ({ at: article.at, article }) as RecordEntry),
    ].sort((a, b) => b.at - a.at);
    if (rows.length === 0) {
      list.replaceChildren(note, mascotEmpty('ka-blank', t('family.empty.records'), 'sm'));
      note.textContent = '';
      return;
    }
    // 先在游离节点里拼好整列，就绪后一次性替换：老列表全程可见。
    const fragment = document.createDocumentFragment();
    for (const row of rows.slice(0, recordLimit)) {
      fragment.append('score' in row ? recordRow(row.score) : articleRow(row.article));
    }
    if (rows.length > recordLimit) {
      const more = el('button', 'btn btn--ghost btn--sm insights-more', t('common.loadMore'));
      more.type = 'button';
      more.addEventListener('click', () => {
        recordLimit += 20;
        // 数据已经拿过了，加载更多只是多渲染几行，不再打一次请求。
        void refreshInsightsRecords(Promise.resolve(store.progress));
      });
      fragment.append(more);
    }
    list.replaceChildren(note, fragment);
    note.textContent = t('records.note', { n: rows.length });
  } catch (e) {
    if (hadContent) {
      note.textContent = t('common.updateFailed');
    } else {
      list.replaceChildren(
        note,
        el('div', 'side-empty', t('common.loadFailed', { msg: errorMessage(e) })),
      );
      note.textContent = '';
    }
  }
}

/** 洞察记录列表的一行：一句话或一篇，靠字段区分，不靠额外标志位。 */
type RecordEntry = { at: number; score: ProgressScore } | { at: number; article: ArticleProgress };

/**
 * 一条作文记录：折叠时是话题 + 「作文」标记 + 第几次 + 段数字数，展开后是完整评分卡。
 *
 * 与一句话记录并排显示，但分数不能互相参照——所以行首就标出「作文」，
 * 展开的也是篇级四维（结构 / 内容与论点 / 衔接 / 语言）。
 */
function articleRow(article: ArticleProgress): HTMLElement {
  const wrap = el('div', 'record-item');
  const head = el('button', 'record-row');
  head.type = 'button';
  head.setAttribute('aria-expanded', 'false');

  const top = el('div', 'record-head');
  top.append(el('span', 'record-topic', article.topic || t('records.noTopic')));
  top.append(el('span', 'record-kind', t('records.articleLabel')));
  const passed = article.total >= thresholds(store.config).confirm;
  top.append(el('span', `badge badge--${passed ? 'good' : 'warn'}`, String(article.total)));
  // 一句话低于达标线标「错题」，整篇标「需修改」：错题本是轮次的概念，
  // 文章没有「一道题」可纠，混用一个词会让人以为自己的作文算错题。
  if (!passed) top.append(el('span', 'badge badge--warn', t('verdict.needs_correction')));
  head.append(top);

  const meta = el('div', 'record-meta');
  meta.append(
    el(
      'span',
      'record-time',
      `${monthDayLabel(new Date(article.at), getLang())} ${clockOf(article.at)}`,
    ),
  );
  meta.append(el('span', 'sep', '·'));
  meta.append(
    el(
      'span',
      'record-answer',
      t('records.articleMeta', {
        n: String(article.attempt),
        paragraphs: String(article.paragraphs),
        chars: String(article.chars),
      }),
    ),
  );
  head.append(meta);

  const panel = el('div', 'record-panel');
  panel.hidden = true;
  head.addEventListener('click', () => {
    const open = head.getAttribute('aria-expanded') === 'true';
    head.setAttribute('aria-expanded', String(!open));
    panel.hidden = open;
    wrap.classList.toggle('open', !open);
    if (!open && !panel.dataset.filled) {
      panel.dataset.filled = '1';
      panel.append(
        scoreDetails(
          {
            dimensions: article.dimensions,
            total: article.total,
            comments: [],
            upgrade: null,
            alternatives: [],
          },
          passed,
        ),
      );
    }
  });

  wrap.append(head, panel);
  return wrap;
}

/** 一条记录：折叠时是话题 + 时间 + 分数，展开后是完整评分卡；低分带「错题」标记。 */
function recordRow(score: ProgressScore): HTMLElement {
  const wrap = el('div', 'record-item');
  const head = el('button', 'record-row');
  head.type = 'button';
  head.setAttribute('aria-expanded', 'false');

  const top = el('div', 'record-head');
  top.append(el('span', 'record-topic', score.topic || t('records.noTopic')));
  const passed = score.total >= thresholds(store.config).confirm;
  top.append(el('span', `badge badge--${passed ? 'good' : 'warn'}`, String(score.total)));
  if (!passed) {
    top.append(el('span', 'badge badge--warn', t('mistakes.mistakeLabel')));
  }
  head.append(top);

  const meta = el('div', 'record-meta');
  meta.append(
    el('span', 'record-time', `${monthDayLabel(new Date(score.at), getLang())} ${clockOf(score.at)}`),
  );
  if (score.answer) {
    meta.append(el('span', 'sep', '·'));
    meta.append(el('span', 'record-answer', score.answer));
  }
  head.append(meta);

  const panel = el('div', 'record-panel');
  panel.hidden = true;
  head.addEventListener('click', () => {
    const open = head.getAttribute('aria-expanded') === 'true';
    head.setAttribute('aria-expanded', String(!open));
    panel.hidden = open;
    wrap.classList.toggle('open', !open);
    // 卡片内容按需构建：列表可能有上百条，一次性全渲染会明显拖慢分节。
    if (!open && !panel.dataset.filled) {
      panel.dataset.filled = '1';
      panel.append(scoreDetails(reportOf(score), passed));
    }
  });

  wrap.append(head, panel);
  return wrap;
}

/** 记录里的分数形状与评分卡要求的报告一致，直接映射，不再多造一层类型。 */
function reportOf(score: ProgressScore): ScoreReport {
  return {
    dimensions: score.dimensions,
    total: score.total,
    comments: [],
    upgrade: score.upgrade ?? null,
    alternatives: score.alternatives ?? [],
  };
}

// ---------------------------------------------------------------------------
// 长期进步
// ---------------------------------------------------------------------------

async function refreshInsightsProgress(
  pending: Promise<ProgressOverview | null>,
): Promise<void> {
  const body = byId('insights-progress-body');
  // 首练闭环指标来自本机埋点，与后端数据无关：无论有没有评分记录都先画出来。
  // 每次刷新重建这一张卡，保证数字跟着最新埋点走。
  body.querySelector('.loop-metrics')?.remove();
  body.prepend(loopMetricsCard());

  // 老内容先留着：刷新是「后台换新」。只有从来没有内容时才摆加载占位。
  const hadContent =
    body.childElementCount > 0 && !body.firstElementChild?.classList.contains('side-empty');
  if (!hadContent) body.append(el('div', 'side-empty', t('common.loading')));
  try {
    // 参数名与局部变量重名会遮蔽，取个明确的名字。
    const overview = await pending;
    if (!overview) {
      if (!hadContent) body.querySelector('.side-empty')?.remove();
      if (!hadContent) body.append(el('div', 'side-empty', desktopReady ? t('error.network') : t('progress.previewUnavailable')));
      return;
    }
    const data = overview;
    await loadRecentHints();

    if (data.scores.length === 0 && data.articles.length === 0) {
      body.querySelector('.side-empty')?.remove();
      body.append(mascotEmpty('ka-blank', t('family.empty.progress'), 'lg'));
      return;
    }

    const view = el('div');
    // 进步页顶部先给结论，再给曲线：只摆一堆均分，用户还得自己去对照「什么水平」。
    const level = currentAssessment();
    if (level) view.append(levelChip(level));
    view.append(writingBlock(data.articles));

    // 口语那一段：没练过一句话就整段换一句说明，不要把空统计摆成一排 0。
    if (data.scores.length === 0) {
      const block = el('section', 'progress-lane');
      block.append(el('h3', 'progress-track-title', t('progress.speakingTitle')));
      block.append(el('p', 'progress-track-hint', t('progress.speakingEmpty')));
      view.append(block);
    } else {
      view.append(speakingBlock(data.scores, data));
    }

    renderHintsSection(view);
    const progressNote = el('div', 'note progress-note', t('progress.note', { sessions: data.sessions, turns: data.turns }));
    view.append(progressNote);

    body.querySelector('.side-empty')?.remove();
    body.querySelector('.mascot-empty')?.remove();
    body.append(...Array.from(view.childNodes));
  } catch (e) {
    // 已有内容时静默保旧；失败提示只在首次加载时出现。
    if (!hadContent) {
      body.querySelector('.side-empty')?.remove();
      body.append(el('div', 'side-empty', t('common.loadFailed', { msg: errorMessage(e) })));
    }
  }
}

/**
 * 进步页顶部的一行结论：当前等级 + 分数区间 + 跳到评估。
 *
 * 数据来自评估卡自己的缓存，与「智能评估」那一 Tab 同源——
 * 两处各算一个「大概什么水平」，迟早会出现两个答案。
 */
function levelChip(current: { assessment: LevelAssessment; at: number }): HTMLElement {
  const box = el('div', 'progress-level');
  box.append(el('span', 'progress-level-label', t('progress.levelLabel')));
  box.append(el('span', 'progress-level-value', current.assessment.level || t('assessment.unknown')));
  if (current.assessment.score_range) {
    box.append(el('span', 'progress-level-range', current.assessment.score_range));
  }
  const open = el('button', 'progress-level-link', t('progress.levelOpen'));
  open.type = 'button';
  open.addEventListener('click', () => switchInsightsTab('assessment'));
  box.append(open);
  return box;
}

/**
 * 写作那一段：篇级记录自己的统计与曲线。
 *
 * 放在口语前面不是排版偏好：「用打字练表达」是这一版的主路径，
 * 洞察第一眼就该看到自己写了多少、写得比上篇好在哪。
 */
function writingBlock(articles: ArticleProgress[]): HTMLElement {
  const block = el('section', 'progress-lane');
  block.append(el('h3', 'progress-track-title', t('progress.writingTitle')));
  block.append(el('p', 'progress-track-hint', t('progress.writingHint')));

  if (articles.length === 0) {
    block.append(el('p', 'progress-track-empty', t('progress.writingEmpty')));
    block.append(el('p', 'note', t('progress.writingEmptyHint')));
    return block;
  }

  const confirm = thresholds(store.config).confirm;
  const total = articles.reduce((sum, a) => sum + a.total, 0);
  const words = articles.reduce((sum, a) => sum + a.chars, 0);
  const papers = new Set(articles.map((a) => a.session_id)).size;
  const stats = el('div', 'progress-stats');
  stats.append(
    progressStat(t('progress.papers'), String(papers)),
    progressStat(t('progress.reviews'), String(articles.length)),
    progressStat(t('progress.avgScore'), (total / articles.length).toFixed(1)),
    progressStat(
      t('progress.bestScore'),
      String(Math.max(...articles.map((a) => a.total))),
    ),
    progressStat(t('progress.words'), String(words)),
  );
  block.append(stats);

  // 每篇一根柱：时间序，纵轴是分数，悬停看话题、第几次、字数。
  block.append(el('h3', 'progress-h', t('progress.perArticle')));
  const bars = el('div', 'progress-bars');
  for (const article of articles.slice(-10)) {
    const col = el('div', 'progress-bar-col');
    col.title = t('progress.articleBarTitle', {
      topic: article.topic || t('records.noTopic'),
      n: String(article.attempt),
      total: String(article.total),
      chars: String(article.chars),
    });
    const bar = el('div', 'progress-bar');
    bar.style.height = `${Math.max(4, Math.round(article.total))}%`;
    bar.classList.toggle('low', article.total < confirm);
    col.append(bar, el('span', 'progress-bar-label', monthDayShort(new Date(article.at), getLang())));
    bars.append(col);
  }
  block.append(bars);

  block.append(el('h3', 'progress-h', t('progress.dimAvgWriting')));
  const dimBox = el('div', 'progress-dims');
  for (const dim of dimensionAverages(articles)) {
    const row = el('div', 'progress-dim');
    const head = el('div', 'progress-dim-head');
    head.append(el('span', undefined, dimensionLabel(dim.name)), el('b', undefined, dim.avg.toFixed(1)));
    const track = el('div', 'progress-track');
    const fill = el('div', 'progress-fill');
    fill.style.width = `${Math.round(dim.avg)}%`;
    track.append(fill);
    row.append(head, track);
    dimBox.append(row);
  }
  block.append(dimBox);
  return block;
}

/** 口语那一段：逐句打分的统计、趋势与维度均分（写进 `scores` 的那批）。 */
function speakingBlock(scores: ProgressScore[], data: ProgressOverview): HTMLElement {
  const block = el('section', 'progress-lane');
  block.append(el('h3', 'progress-track-title', t('progress.speakingTitle')));
  block.append(el('p', 'progress-track-hint', t('progress.speakingHint')));

  const confirm = thresholds(store.config).confirm;
  const average = scores.reduce((sum, s) => sum + s.total, 0) / scores.length;
  const best = Math.max(...scores.map((s) => s.total));
  // 通关按落库的判定数（达标确认与自动放行都算），和「我的成长」的皇冠同一口径。
  // 不拿当前阈值反推历史分数：达标线一改，早期记录就会被算错。
  const cleared = awardsFrom(scores, confirm).crowns;

  const stats = el('div', 'progress-stats');
  stats.append(
    progressStat(t('progress.sessions'), String(data.sessions)),
    progressStat(t('progress.scores'), String(scores.length)),
    progressStat(t('progress.average'), average.toFixed(1)),
    progressStat(t('progress.best'), String(best)),
    progressStat(
      t('progress.crowns'),
      String(cleared),
      t('progress.crownHint', { score: confirm }),
    ),
    progressStat(
      t('progress.passRate'),
      `${Math.round((cleared / scores.length) * 100)}%`,
      t('progress.passHint', { passed: cleared, total: scores.length }),
    ),
  );
  block.append(stats);
  // 统计里出现了「通关」这个词，就得在这儿把它说清：用户不必跳到设置才懂。
  block.append(el('p', 'progress-clear-note', t('progress.clearNote')));

  const recent = scores.slice(-10);
  const previous = scores.slice(-20, -10);
  if (previous.length > 0) {
    const avgOf = (list: ProgressScore[]): number =>
      list.reduce((sum, s) => sum + s.total, 0) / list.length;
    const delta = avgOf(recent) - avgOf(previous);
    const sign = delta >= 0 ? '+' : '';
    block.append(el('h3', 'progress-h', t('progress.delta', { sign, delta: delta.toFixed(1) })));
  }

  block.append(el('h3', 'progress-h', t('progress.recent')));
  const bars = el('div', 'progress-bars');
  for (const day of dailyAverages(scores, getLang())) {
    const col = el('div', 'progress-bar-col');
    col.title = t('progress.barTitle', { label: day.label, avg: day.avg.toFixed(1), count: day.count });
    const bar = el('div', 'progress-bar');
    bar.style.height = `${Math.max(4, Math.round(day.avg))}%`;
    bar.classList.toggle('low', day.avg < confirm);
    col.append(bar, el('span', 'progress-bar-label', day.short));
    bars.append(col);
  }
  block.append(bars);

  block.append(el('h3', 'progress-h', t('progress.dimAvg')));
  const dimBox = el('div', 'progress-dims');
  for (const dim of dimensionAverages(scores)) {
    const row = el('div', 'progress-dim');
    const head = el('div', 'progress-dim-head');
    head.append(el('span', undefined, dimensionLabel(dim.name)), el('b', undefined, dim.avg.toFixed(1)));
    const track = el('div', 'progress-track');
    const fill = el('div', 'progress-fill');
    fill.style.width = `${Math.round(dim.avg)}%`;
    track.append(fill);
    row.append(head, track);
    dimBox.append(row);
  }
  block.append(dimBox);
  return block;
}

/**
 * 首练闭环指标卡：把四个建议指标**如实**摆出来，数据只来自本机埋点。
 *
 * 这是验收口径，不是成绩：首句耗时、反馈后重说率、建议有用率、次日回练，
 * 都是「是否发生」的观测，不宣称模型评分准确。所有数字标注「只在本机记录」。
 */
function loopMetricsCard(): HTMLElement {
  const card = el('div', 'loop-metrics');
  card.append(el('h3', 'progress-h', t('metrics.title')));
  const m = telemetrySnapshot();

  if (!m.firstSentence.completed) {
    card.append(el('div', 'side-empty', t('metrics.empty')));
    card.append(el('div', 'note metrics-local-note', t('metrics.localOnly')));
    return card;
  }

  const stats = el('div', 'progress-stats');
  const elapsed = m.firstSentence.elapsedMs === null ? 0 : Math.round(m.firstSentence.elapsedMs / 1000);
  const first = progressStat(t('metrics.firstSentence'), t('metrics.yes'));
  first.append(el('span', 'progress-stat-hint', t('metrics.firstSentenceMs', { ms: elapsed })));
  stats.append(
    first,
    progressStat(t('metrics.resayRate'), `${Math.round(m.resayRate * 100)}%`),
    progressStat(t('metrics.helpfulRate'), `${Math.round(m.usefulRate * 100)}%`),
    progressStat(t('metrics.nextDay'), m.nextDay.returnedNextDay ? t('metrics.yes') : t('metrics.no')),
  );
  card.append(stats);
  card.append(el('div', 'note metrics-local-note', t('metrics.localOnly')));
  return card;
}

function progressStat(label: string, value: string, hint?: string): HTMLElement {
  const card = el('div', 'progress-stat');
  card.append(el('span', 'progress-stat-label', label), el('b', 'progress-stat-value', value));
  if (hint) card.append(el('span', 'progress-stat-hint', hint));
  return card;
}

/** 取最近 N 条 hint 消息：当前会话没有就退回会话列表第一条。 */
async function loadRecentHints(): Promise<void> {
  recentHints = [];
  const source: Session | undefined = store.session ?? store.sessions[0];
  if (!source) return;
  let history: SessionHistory | null = null;
  try {
    history = await api.sessionHistory(source.id);
  } catch {
    history = null;
  }
  if (!history) return;
  const ordinalByTurn = new Map(history.turns.map((turn) => [turn.id, turn.ordinal]));
  recentHints = history.messages
    .filter((m) => m.role === 'hint')
    .slice(-10)
    .map((m) => ({
      topic: source.topic,
      round: ordinalByTurn.get(m.turn_id) ?? 0,
      text: m.content,
    }));
}

function renderHintsSection(body: HTMLElement): void {
  if (recentHints.length === 0) return;
  body.append(el('h3', 'progress-h', t('insights.hintsTitle')));
  const box = el('div', 'hints-box');
  for (const hint of recentHints) {
    const row = el('div', 'hint-row');
    if (hint.round > 0) row.append(el('span', 'hint-round', t('mistake.round', { n: hint.round })));
    row.append(el('div', 'hint-text', hint.text));
    const useBtn = el('button', 'score-upgrade-use', t('score.upgradeUse'));
    useBtn.type = 'button';
    useBtn.title = t('score.upgradeUseTitle');
    useBtn.addEventListener('click', () => fillInput(hint.text));
    row.append(useBtn);
    box.append(row);
  }
  body.append(box);
}

/** 把一句话填进输入框，直接发送就能用上。 */
function fillInput(text: string): void {
  const input = byId<HTMLTextAreaElement>('input');
  input.value = text;
  input.style.height = 'auto';
  input.style.height = `${Math.min(input.scrollHeight, 160)}px`;
  input.focus();
  updateSendState();
}

// ---------------------------------------------------------------------------
// 对外 API：供 app.ts 调用
// ---------------------------------------------------------------------------

/** 打开洞察视图时刷新三个分节；容器的显隐由 app.ts 的 applyViewDom 统一处理。 */
export function openInsights(): void {
  void refreshInsightsAll();
}

/**
 * 当前那次刷新的进行态。
 *
 * 滚动定位必须等刷新落地：刷新会重建分节内容、改变页面高度，
 * 在内容还在变的时候滚，位置算出来是准的，滚完又被内容变化顶偏。
 */
let refreshPromise: Promise<void> = Promise.resolve();

/** 刷新洞察页三个模块的数据。评分与进步读同一份汇总，评估单独走模型。 */
export function refreshInsightsAll(): Promise<void> {
  // 记录与进步读的是同一份数据：只请求一次，两处共用，失败也只是两处一起报错。
  const progress: Promise<ProgressOverview | null> = api
    .progressOverview(200)
    .then((overview) => {
      // 成长页也从这里读，保持三处口径一致。
      store.progress = overview;
      return overview;
    })
    .catch(() => null);
  refreshPromise = Promise.all([
    refreshInsightsRecords(progress),
    refreshInsightsProgress(progress),
    // 评估复用同一份汇总算素材指纹：不重复查询，也不会因为它先到/后到而算出不同的指纹。
    progress.then((overview) => refreshAssessment({ silent: true, overview })),
  ]).then(() => undefined);
  return refreshPromise;
}

/**
 * 语言切换后重绘洞察页。
 *
 * 先无条件重刷静态文案：洞察视图在切语言时通常是隐藏的，若先判可见性再返回，
 * 标题与导航会停在旧语言，等用户切过去才看到没翻译的字。
 * 数据刷新才按可见性跳过——隐藏时没必要重新拉请求。
 */
export function refreshInsights(): void {
  document.querySelectorAll<HTMLElement>('#insights [data-i18n]').forEach((node) => {
    const key = node.dataset.i18n;
    if (key) node.textContent = t(key);
  });
  const nav = document.querySelector<HTMLElement>('.insights-tabs');
  if (nav) nav.setAttribute('aria-label', t('insights.navLabel'));

  if (byId('view-insights').classList.contains('hidden')) return;
  rerenderAssessment();
  void refreshInsightsAll();
}

/** 独立练习证据不混入聊天均分，切页时重新读取，避免显示旧计数。 */
function refreshLearningSummary(): void {
  const host = document.getElementById('insights-learning-summary');
  if (!host) return;
  const zh = getLang().startsWith('zh');
  host.replaceChildren(el('h3', '', zh ? '连续学习证据' : 'Continuous learning evidence'));
  void (async () => {
    try {
      // 桌面端读本机 SQLite（带缓存），浏览器预览退回 localStorage，见 lib/learning-store。
      const all = await loadLearningUnits();
      const units = all.filter((u) => u.language === (store.config?.app.language ?? 'en'));
      const reviews = units.flatMap((u) => u.reviews);
      const due = units.filter((u) => u.stage === 'scheduled' && u.due <= Date.now()).length;
      const delayed = reviews.filter((r) => r.transfer && r.independent).length;
      host.append(el('p', '', zh ? `学习单元 ${units.length} · 到期复习 ${due} · 延迟回忆及迁移自评成功 ${delayed} 次` : `${units.length} units · ${due} due · ${delayed} self-reported delayed recall/transfer successes`));
      host.append(el('p', 'entry-note', zh ? '这些是本机独立学习单元的记录，不是语言等级认证，也不与聊天评分混算。回到新对话欢迎页可继续当前步骤。' : 'Local learning evidence, not a proficiency certification. Continue from the new-chat welcome page.'));
    } catch {
      host.append(el('p', 'entry-note', zh ? '无法读取学习记录；未修改原始数据。' : 'Learning records unavailable; no data was modified.'));
    }
  })();
}

/** 学习面板推进后刷新摘要：两个视图共用一份数据，计数不能各算各的。 */
window.addEventListener('opensay-learning-change', () => refreshLearningSummary());
