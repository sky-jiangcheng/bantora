/**
 * 洞察页的智能评估：不时告诉用户「你现在大概什么水平、该跟谁练、练什么」。
 *
 * 评估结果由模型根据**真实练习记录**给出，后端只负责取材与容错解析；
 * 推荐的角色与话题必须真实存在，否则一键设置会落到一个不存在的对象上。
 *
 * 这张卡的三条设计约束，都是被体验教训出来的：
 * 1. **不按时间节流，按素材指纹**：每次进洞察都真打一次模型，等两秒、看「更新中」
 *    叠在旧卡上，是这张卡最烦人的地方。练习记录没变就复用缓存，变了才重算。
 * 2. **一定要说清「什么时候、凭什么」**：等级下面常驻一行「3 小时前 · 读了 12 句、3 篇」，
 *    否则写完三篇回来看到老等级，用户只会认为它不准。
 * 3. **结论要能落地**：只换角色、只填话题、按这个练（直接开一篇新文章）是三个动作，
 *    不再绑成一个「一键应用」——点了之后会发生什么，得让人预先知道。
 */
import { api } from '../bridge';
import { t } from '../i18n';
import { el, byId } from '../lib/dom';
import { setIcon } from '../icons';
import {
  fingerprintOf,
  isStale,
  readAssessmentCache,
  writeAssessmentCache,
} from '../lib/assessment-cache';
import type { AssessmentCache } from '../lib/assessment-cache';
import { errorMessage } from './messages';
import { coachLabel } from './roles';
import { store } from '../state/store';
import type { LevelAssessment, ProgressOverview } from '../types/desktop';

/** 折叠状态记在本地：**默认展开**。它独占洞察一个 Tab，默认收起只剩一行字。 */
const EXPAND_KEY = 'sololexis.assessmentExpanded';

let expanded = localStorage.getItem(EXPAND_KEY) !== '0';
let loading = false;
let cache: AssessmentCache | null = readAssessmentCache();
let assessment: LevelAssessment | null = cache?.assessment ?? null;
/** 最近一次拿到的练习汇总：卡片上「最近的分数」要跟进步页对得上，就用同一份数据。 */
let lastOverview: ProgressOverview | null = null;

/** 评估卡的宿主：洞察视图里的那块（mountInsights 创建）。缺失时安全返回 null。 */
function host(): HTMLElement | null {
  const node = document.getElementById('assessment-host');
  return node ? (node as HTMLElement) : null;
}

/** 首次挂载：有缓存就先画缓存（带「多久前」），没有才给一条骨架占位。 */
export function mountAssessment(): void {
  const hostEl = host();
  if (!hostEl) return;
  if (assessment) {
    renderAssessment(hostEl, assessment, cache?.at ?? Date.now());
  } else {
    hostEl.replaceChildren(skeleton());
  }
}

/** 加载中的骨架：给「正在评估」一个可视的中间态，而不是一块突然空掉的面板。 */
function skeleton(): HTMLElement {
  const box = el('div', 'assessment-skeleton');
  box.append(
    el('div', 'assessment-skeleton-line'),
    el('div', 'assessment-skeleton-line assessment-skeleton-line--short'),
  );
  return box;
}

interface RefreshOptions {
  /** 手动刷新：不看指纹与缓存，直接问模型。 */
  force?: boolean;
  /** 静默：失败不出声（启动时还没练过、后台顺手刷新都属于这种）。 */
  silent?: boolean;
  /** 调用方已经取到练习汇总时传进来，省一次本地查询；不传就自己取。 */
  overview?: ProgressOverview | null;
}

/**
 * 评估当前水平。
 *
 * 判定顺序：素材指纹 → 缓存是否还能用 → 要重算才调模型。
 * 「能不能用」由 [`isStale`] 决定：素材变了或超过 7 天就重算。
 */
export async function refreshAssessment(options: RefreshOptions = {}): Promise<void> {
  const hostEl = host();
  if (!hostEl || loading) return;
  loading = true;
  try {
    const overview =
      options.overview !== undefined ? options.overview : await loadOverview();
    // 本地汇总都读不到时别拿一次模型调用去赌：有旧卡就照旧显示。
    if (!overview) {
      if (assessment) renderAssessment(hostEl, assessment, cache?.at ?? Date.now());
      return;
    }
    lastOverview = overview;
    const fingerprint = fingerprintOf(overview);
    if (!options.force && cache && !isStale(cache, fingerprint)) {
      assessment = cache.assessment;
      renderAssessment(hostEl, assessment, cache.at);
      return;
    }

    // 刷新期间旧卡片原地保留：评估要等模型跑完，先清空再等只会让人以为丢数据。
    // 有旧结果时在其上叠一条「更新中」细提示；首访没有缓存才给骨架。
    const hasOld = !!assessment;
    if (!hasOld) hostEl.replaceChildren(skeleton());
    else hostEl.append(el('div', 'assessment-hint', t('common.updating')));
    try {
      // 上次等级作为锚点传给模型：同一批素材重算就换档，用户会觉得这卡不可信。
      const result = await api.assessLevel(assessment?.level ?? null);
      assessment = result;
      cache = writeAssessmentCache(result, fingerprint);
      renderAssessment(hostEl, result, cache.at);
    } catch (e) {
      if (!options.silent) {
        const hint = el('div', 'assessment-hint', t('assessment.failed', { msg: errorMessage(e) }));
        if (assessment) {
          // 上一次的结果还在，就别把它抹掉，只补一条提示。
          hostEl.append(hint);
        } else {
          hostEl.replaceChildren(hint);
        }
      } else if (hasOld) {
        // 静默失败：撤掉「更新中」提示，旧卡片保持原样。
        hostEl.querySelector('.assessment-hint')?.remove();
      }
    }
  } finally {
    loading = false;
  }
}

/** 自己取一份练习汇总（只读本地库，不调模型）。失败返回 null。 */
async function loadOverview(): Promise<ProgressOverview | null> {
  try {
    return await api.progressOverview(200);
  } catch {
    return null;
  }
}

/**
 * 当前生效的评估（含时间戳）。
 *
 * 进步页要在顶部写一句「当前等级」，只能引用同一份结论——两边各算一个
 * 「大概什么水平」，用户迟早会看到两个不同的答案。
 */
export function currentAssessment(): { assessment: LevelAssessment; at: number } | null {
  if (!assessment) return null;
  return { assessment, at: cache?.at ?? Date.now() };
}

/** 语言切换后重绘卡片：用缓存的结果，不重新调模型。 */
export function rerenderAssessment(): void {
  const hostEl = host();
  if (!hostEl || !assessment) return;
  renderAssessment(hostEl, assessment, cache?.at ?? Date.now());
}

/** 「多久之前评的」：只到「天」，再久也没必要精确。 */
function ageText(at: number): string {
  const minutes = Math.max(0, Math.floor((Date.now() - at) / 60_000));
  if (minutes < 1) return t('assessment.agoJustNow');
  if (minutes < 60) return t('assessment.agoMinutes', { n: minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return t('assessment.agoHours', { n: hours });
  return t('assessment.agoDays', { n: Math.floor(hours / 24) });
}

/**
 * 「最近的分数」：把这张卡和另外两个 Tab 的数字对上。
 *
 * 评估说「CET-4」，进步页说「篇均 77 / 单句 82.3」，评分列表又是一堆 78、83——
 * 三个数互不引用，用户拼不出「我到底什么水平」。这里直接引用最新一篇作文分
 * 与单句均分，读的是同一份 `progressOverview`，不可能对不上。
 */
function anchorsText(): string | null {
  const overview = lastOverview ?? store.progress;
  if (!overview) return null;
  const parts: string[] = [];
  const latest = overview.articles[overview.articles.length - 1];
  if (latest) parts.push(t('assessment.anchorArticle', { score: latest.total }));
  if (overview.scores.length) {
    const sum = overview.scores.reduce((total, score) => total + score.total, 0);
    parts.push(t('assessment.anchorSentence', { score: (sum / overview.scores.length).toFixed(1) }));
  }
  if (!parts.length) return null;
  return `${t('assessment.anchorsLabel')}${parts.join(' · ')}`;
}

/** 「读了什么」：单句与整篇分开说；只练过一种时就不提另一种。 */
function samplesText(result: LevelAssessment): string | null {
  const sentences = result.sampled_sentences ?? 0;
  const articles = result.sampled_articles ?? 0;
  if (!sentences && !articles) return null;
  const key =
    sentences && articles
      ? 'assessment.samples'
      : articles
        ? 'assessment.samplesArticles'
        : 'assessment.samplesSentences';
  return t(key, { sentences, articles });
}

/**
 * 画评估卡片。
 *
 * 一行标题 + 等级 + 区间；下面一行常驻「多久前 · 读了什么」，
 * 再往下才是依据、优劣与动作。折叠只收细节，不收起新鲜度——
 * 用户最需要知道的「这张卡是什么时候的」不能藏在折叠里。
 */
function renderAssessment(host: HTMLElement, result: LevelAssessment, assessedAt: number): void {
  host.replaceChildren();
  host.classList.remove('hidden');

  const head = el('button', 'assessment-head');
  head.type = 'button';
  head.setAttribute('aria-expanded', String(expanded));
  head.append(el('span', 'assessment-title', t('assessment.title')));
  head.append(el('span', 'assessment-level', result.level || t('assessment.unknown')));
  // 等级是一个档，不是一个词：区间紧挨着它，省得用户再往下找。
  if (result.score_range) head.append(el('span', 'assessment-range', result.score_range));
  const chevron = el('span', 'assessment-chevron');
  setIcon(chevron, expanded ? 'chevron-down' : 'chevron-right');
  head.append(chevron);
  head.addEventListener('click', () => {
    expanded = !expanded;
    localStorage.setItem(EXPAND_KEY, expanded ? '1' : '0');
    renderAssessment(host, result, assessedAt);
  });

  const refresh = el('button', 'assessment-refresh');
  refresh.type = 'button';
  refresh.textContent = '↻';
  refresh.title = t('assessment.refresh');
  refresh.setAttribute('aria-label', t('assessment.refresh'));
  refresh.addEventListener('click', (event) => {
    event.stopPropagation();
    void refreshAssessment({ force: true });
  });

  // 标题与刷新键**并排**排在一行里：早先把刷新键绝对定位在标题右上角，
  // 结果它盖住了标题里的折叠箭头——点箭头变成了点刷新。
  const row = el('div', 'assessment-row');
  row.append(head, refresh);
  host.append(row);

  // 常驻的一行：这张卡有多新、读的是什么。
  const meta = el('div', 'assessment-meta');
  meta.append(el('span', 'assessment-age', ageText(assessedAt)));
  const samples = samplesText(result);
  if (samples) {
    meta.append(el('span', 'assessment-meta-dot', '·'));
    meta.append(el('span', 'assessment-samples', samples));
  }
  host.append(meta);

  const body = el('div', 'assessment-body');
  if (!expanded) {
    body.classList.add('hidden');
    host.append(body);
    return;
  }

  if (result.evidence) {
    body.append(el('div', 'assessment-evidence', result.evidence));
  }

  const anchors = anchorsText();
  if (anchors) body.append(el('div', 'assessment-anchors', anchors));

  if (result.strengths.length || result.weaknesses.length) {
    const list = el('div', 'assessment-points');
    for (const item of result.strengths) {
      list.append(el('div', 'assessment-point assessment-point--good', `+ ${item}`));
    }
    for (const item of result.weaknesses) {
      list.append(el('div', 'assessment-point assessment-point--weak', `− ${item}`));
    }
    body.append(list);
  }

  const rec = el('div', 'assessment-rec');
  if (result.recommended_role) {
    rec.append(el('span', 'assessment-rec-role', t('assessment.role', { name: coachLabel(result.recommended_role) })));
  }
  if (result.recommended_topics.length) {
    rec.append(el('span', 'assessment-rec-topics', result.recommended_topics.join(' · ')));
  }
  if (rec.childElementCount > 0) body.append(rec);

  // 三个动作分开给：以前只有一个「一键应用」，点了既换角色又填话题，
  // 用户根本不知道会发生什么。想只做一半的人也就没有出路。
  const actions = el('div', 'assessment-actions');
  const role = result.recommended_role;
  const topic = result.recommended_topics[0];

  const roleBtn = el('button', 'act-btn', t('assessment.roleOnly'));
  roleBtn.type = 'button';
  roleBtn.disabled = !role;
  roleBtn.addEventListener('click', () => void applyRole(result));
  actions.append(roleBtn);

  const topicBtn = el('button', 'act-btn', t('assessment.topicOnly'));
  topicBtn.type = 'button';
  topicBtn.disabled = !topic;
  topicBtn.addEventListener('click', () => void applyTopic(result));
  actions.append(topicBtn);
  body.append(actions);

  // 主路径：按这个练 = 直接开一篇新文章，话题就是推荐话题。
  const practice = el('button', 'assessment-apply', t('assessment.apply'));
  practice.type = 'button';
  practice.disabled = !topic;
  practice.addEventListener('click', () => void startPractice(result));
  body.append(practice);
  host.append(body);
}

/** 只换陪练对象，不动输入框。 */
async function applyRole(result: LevelAssessment): Promise<void> {
  const role = result.recommended_role;
  if (!role) return;
  try {
    store.config = await api.setRole(role);
  } catch (e) {
    const note = byId('review-note');
    note.textContent = t('assessment.applyFailed', { msg: errorMessage(e) });
    return;
  }
  document.dispatchEvent(new CustomEvent('sololexis:role-change'));
  flash(t('assessment.roleApplied', { name: coachLabel(role) }));
}

/** 只把推荐话题填进输入框，不换人、不开新会话。 */
function applyTopic(result: LevelAssessment): void {
  const topic = result.recommended_topics[0];
  if (!topic) return;
  const input = document.getElementById('input') as HTMLTextAreaElement | null;
  if (input) {
    input.value = topic;
    input.focus();
  }
  flash(t('assessment.topicFilled'));
}

/**
 * 按这个练：交给 app.ts 去切模式并开一段新文章。
 *
 * 这里不直接调开关：模式切换牵涉会话恢复、批改栏、输入区，都由 app.ts 统一管；
 * 评估卡只发一条意图事件，免得两处各写一份切换逻辑。
 */
function startPractice(result: LevelAssessment): void {
  const topic = result.recommended_topics[0];
  if (!topic) return;
  document.dispatchEvent(
    new CustomEvent('sololexis:practice-writing', { detail: { topic } }),
  );
  flash(t('assessment.practiceOpened'));
}

/** 卡片底部的短提示：4 秒后自己消失。 */
function flash(message: string): void {
  const hostEl = host();
  if (!hostEl) return;
  hostEl.querySelector('.assessment-applied')?.remove();
  const hint = el('div', 'assessment-applied', message);
  hostEl.append(hint);
  window.setTimeout(() => hint.remove(), 4000);
}
