/**
 * 会话列表：渲染、搜索、重命名、导出、删除、置顶，以及会话恢复。
 */
import { api } from '../bridge';
import { getLang, t } from '../i18n';
import { mascotEmpty } from '../mascots';
import { el, byId, downloadFile, scrollBottom } from '../lib/dom';
import { clockOf, isSameDay, monthDayLabel, shortTopic } from '../lib/format';
import { scenarioByTopic } from '../lib/scenarios';
import { setIcon } from '../icons';
import { isSnapshot, store, thresholds } from '../state/store';
import type { Language } from '../types/config';
import type { MessageRecord, Session, SessionExport, SessionFilter, SessionSort } from '../types/desktop';
import {
  announce,
  currentPromptCard,
  errorMessage,
  renderRestoredHistory,
  renderWritingHistory,
  showWelcome,
  system,
} from './messages';
import {
  renderGoal,
  renderHeader,
  updateSendState,
  applyMode,
  applyInputLang,
  showChatView,
} from './shell';
import { renderTimeline } from './timeline';
import { coachLabel, setRoleInfos } from './roles';
import { renderMic } from './voice';
import { openReview } from './review';
import { refreshGradePanel } from './review-panel';
import { confirmAction } from './confirm';

export const ACTIVE_KEY = 'sololexis.activeSession';
export const SORT_KEY = 'sololexis.sessionSort';

/** 一键清理「旧会话」时保留的天数。 */
const CLEANUP_OLD_DAYS = 30;

/** 多选模式下勾选的会话 id。 */
const selected = new Set<string>();
/** 是否处于多选模式。 */
let selecting = false;

/**
 * 进入 / 退出多选模式。
 *
 * 多选是「批量删会话」的前半段：进多选后每行前面出现勾选框，
 * 点整行就是勾上/取消，不再是打开那段会话。
 */
export function setSelectMode(on: boolean): void {
  selecting = on;
  if (!on) selected.clear();
  document.querySelector('.sidebar')?.classList.toggle('selecting', on);
  byId('btn-session-select')?.setAttribute('aria-pressed', String(on));
  renderSessions();
  renderBulkBar();
}

/** 多选工具条：已选几项、全选、删除、退出。 */
function renderBulkBar(): void {
  const bar = byId('session-bulk');
  if (!bar) return;
  bar.classList.toggle('hidden', !selecting);
  if (!selecting) return;
  const count = byId('session-bulk-count');
  if (count) count.textContent = t('session.selectedCount', { count: selected.size });
  const all = byId('btn-session-select-all');
  if (all) {
    const every = store.sessions.length > 0 && selected.size === store.sessions.length;
    all.textContent = t(every ? 'session.deselectAll' : 'session.selectAll');
  }
  const del = byId<HTMLButtonElement>('btn-session-delete-selected');
  if (del) del.disabled = selected.size === 0;
}

/** 勾上 / 取消一个会话。 */
function toggleSelected(id: string): void {
  if (selected.has(id)) selected.delete(id);
  else selected.add(id);
  const row = byId('session-list').querySelector<HTMLElement>(`.session-row[data-id="${id}"]`);
  const check = row?.querySelector<HTMLInputElement>('.session-check');
  if (check) check.checked = selected.has(id);
  renderBulkBar();
}

/**
 * 批量删除选中的会话。
 *
 * 一次事务删完（后端保证要么全删要么不动），所以不会留下「列表里没了、
 * 内容还在」的半删状态。
 */
async function deleteSelected(): Promise<void> {
  const ids = Array.from(selected);
  if (ids.length === 0) return;
  const ok = await confirmAction({
    title: t('session.deleteSelectedTitle'),
    message: t('session.deleteSelectedConfirm', { count: ids.length }),
    confirmLabel: t('session.delete'),
    danger: true,
  });
  if (!ok) return;
  try {
    const removed = await api.deleteSessions(ids);
    selected.clear();
    resetIfCurrentGone(ids);
    await refreshSessions();
    renderBulkBar();
    announce(t('session.deleteSelectedDone', { count: removed }));
  } catch (e) {
    system(t('session.deleteFailed', { msg: errorMessage(e) }));
  }
}

/**
 * 一键清理历史会话。
 *
 * - `old`：清掉 30 天前的，置顶的保留（用户显式标记过的不该被自动清走）；
 * - `all`：全清，置顶也清——用户点了两次确认，是真的要清。
 */
async function cleanupSessions(kind: 'old' | 'all'): Promise<void> {
  const old = kind === 'old';
  const before = old ? Date.now() - CLEANUP_OLD_DAYS * 86400000 : null;
  const question = old
    ? t('session.cleanupOldConfirm', { days: CLEANUP_OLD_DAYS })
    : t('session.cleanupAllConfirm');
  const ok = await confirmAction({
    title: old ? t('session.cleanupOldTitle') : t('session.cleanupAllTitle'),
    message: question,
    danger: true,
  });
  if (!ok) return;
  try {
    const removed = await api.clearSessions(before, old);
    selected.clear();
    await refreshSessions();
    resetIfCurrentGone([]);
    renderBulkBar();
    announce(t('session.cleanupDone', { count: removed }));
  } catch (e) {
    system(t('session.cleanupFailed', { msg: errorMessage(e) }));
  }
}

/**
 * 当前会话被删掉时把界面带回欢迎页。
 *
 * `ids` 为空表示「刚清了一批，自己看列表还剩谁」——清理时后端不返回删了哪些。
 */
function resetIfCurrentGone(ids: string[]): void {
  const current = store.session?.id;
  if (!current) return;
  const gone =
    ids.length > 0
      ? ids.includes(current)
      : !store.sessions.some((s) => s.id === current);
  if (!gone) return;
  store.session = null;
  store.snapshot = null;
  store.chatHistory = [];
  localStorage.removeItem(ACTIVE_KEY);
  showWelcome();
  renderHeader();
  renderGoal();
  renderTimeline();
  updateSendState();
}

/** 多选相关的按钮绑定：多选开关、全选、删除所选、退出。 */
export function bindSessionBulkActions(): void {
  byId('btn-session-select')?.addEventListener('click', () => setSelectMode(!selecting));
  byId('btn-session-select-all')?.addEventListener('click', () => {
    const every = selected.size === store.sessions.length && store.sessions.length > 0;
    if (every) selected.clear();
    else for (const s of store.sessions) selected.add(s.id);
    renderSessions();
    renderBulkBar();
  });
  byId('btn-session-delete-selected')?.addEventListener('click', () => void deleteSelected());
  byId('btn-session-select-exit')?.addEventListener('click', () => setSelectMode(false));
}

/**
 * 侧栏的「筛选」按钮 + 弹出菜单。
 *
 * 排序与筛选原本是两个原生下拉，并排贴在搜索框下面：侧栏顶上一排六个控件，
 * 挤得跟正文抢地方。现在收成一颗按钮 + 一张菜单，
 * 五个筛选项与三个排序项一个不少，行为也不变。
 */
export function bindSessionFilterMenu(): void {
  const btn = byId('btn-session-filter');
  const menu = byId('session-filter-menu');
  if (!btn || !menu) return;

  btn.addEventListener('click', (event) => {
    event.stopPropagation();
    const open = menu.classList.contains('hidden');
    menu.classList.toggle('hidden', !open);
    btn.setAttribute('aria-expanded', String(open));
    syncFilterMenuState();
  });

  // 点菜单外面就收起。
  document.addEventListener('mousedown', (event) => {
    if (menu.classList.contains('hidden')) return;
    if (menu.contains(event.target as Node) || btn.contains(event.target as Node)) return;
    closeFilterMenu(btn, menu);
  });

  menu.addEventListener('click', (event) => {
    const item = (event.target as HTMLElement).closest<HTMLElement>('.side-filter-item');
    if (!item) return;
    if (item.dataset.filter) {
      store.sessionFilter = item.dataset.filter as SessionFilter;
      store.sessionLimit = 50;
      void refreshSessions();
    } else if (item.dataset.sort) {
      store.sortMode = item.dataset.sort as SessionSort;
      localStorage.setItem(SORT_KEY, store.sortMode);
      store.sessionLimit = 50;
      void refreshSessions();
    } else if (item.dataset.cleanup) {
      // 清理是菜单里唯一会「离开当前页面状态」的动作：菜单先收起，
      // 否则清理完菜单还盖在侧栏上，下一项（清空全部）点不到。
      closeFilterMenu(btn, menu);
      void cleanupSessions(item.dataset.cleanup === 'all' ? 'all' : 'old');
    }
    syncFilterMenuState();
  });

  syncFilterMenuState();
  refreshCleanupLabels();
}

/** 收起筛选菜单。菜单开着的时候，底下的会话列表点不到。 */
function closeFilterMenu(btn: HTMLElement, menu: HTMLElement): void {
  menu.classList.add('hidden');
  btn.setAttribute('aria-expanded', 'false');
}

/**
 * 「清理 N 天前的会话」这条菜单的文案。
 *
 * 天数要插值，静态的 data-i18n 写不了，所以这里单独写一遍；
 * 切界面语言时也要重写（app.ts 的 switchLang 会调它）。
 */
export function refreshCleanupLabels(): void {
  const label = document.getElementById('session-cleanup-old');
  if (label) label.textContent = t('session.cleanupOld', { days: CLEANUP_OLD_DAYS });
}

/** 把菜单里的选中态对齐到当前筛选与排序。 */
function syncFilterMenuState(): void {
  for (const item of Array.from(document.querySelectorAll<HTMLElement>('.side-filter-item'))) {
    const filter = item.dataset.filter;
    const sort = item.dataset.sort;
    const on = filter ? filter === store.sessionFilter : sort === store.sortMode;
    item.setAttribute('aria-checked', String(on));
  }
}


/** 会话分组的日期标题：今天 / 昨天 / 具体日期。 */
export function dayLabel(ts: number): string {
  const d = new Date(ts);
  const now = new Date();
  const yesterday = new Date(now.getTime() - 86400000);
  if (isSameDay(d, now)) return t('date.today');
  if (isSameDay(d, yesterday)) return t('date.yesterday');
  return monthDayLabel(d, getLang());
}

export function renderSessions(): void {
  const list = byId('session-list');
  list.replaceChildren();
  // 批量条跟着列表走：会话数变了（「全选 / 取消全选」的措辞），
  // 计数和按钮可用状态都得跟上，不能等用户点一下才更新。
  renderBulkBar();
  const query =
    (document.getElementById('session-search') as HTMLInputElement | null)?.value.trim() ?? '';
  if (store.sessions.length === 0) {
    // 搜索/筛选无结果不是"还没开始"，别把小卡端上来误导用户。
    const filtered = Boolean(query) || store.sessionFilter !== 'all';
    if (filtered) {
      const empty = query
        ? t('sessions.emptySearch', { query })
        : t('sessions.emptyFilter');
      list.append(el('div', 'side-empty', empty));
      return;
    }
    list.append(mascotEmpty('ka-blank', t('family.empty.sessions'), 'sm'));
    return;
  }

  // 后端已把置顶排在最前；这里单独成组，避免按日期分组把它们拆散。
  const pinned = store.sessions.filter((s) => s.pinned);
  const rest = store.sessions.filter((s) => !s.pinned);
  if (pinned.length > 0) {
    const head = el('div', 'group-label pinned-label');
    const caret = el('span', 'caret');
    setIcon(caret, 'chevron-down');
    head.append(caret);
    head.append(el('span', undefined, t('sessions.pinned')));
    list.append(head);
    for (const s of pinned) list.append(sessionRow(s));
  }

  let group = '';
  for (const s of rest) {
    const label = dayLabel(s.started_at);
    if (label !== group) {
      group = label;
      const head = el('div', 'group-label');
      const caret = el('span', 'caret');
      setIcon(caret, 'chevron-down');
      head.append(caret);
      head.append(el('span', undefined, label));
      list.append(head);
    }
    list.append(sessionRow(s));
  }

  if (store.sessions.length >= store.sessionLimit) {
    const more = el('button', 'side-more', t('sessions.loadMore', { count: store.sessions.length }));
    more.type = 'button';
    more.addEventListener('click', () => {
      store.sessionLimit += 50;
      void refreshSessions();
    });
    list.append(more);
  }
}

function sessionRow(s: Session): HTMLElement {
  const row = el('div', 'session-row');
  row.dataset.id = s.id;
  if (store.session?.id === s.id) row.classList.add('active');
  if (s.pinned) row.classList.add('pinned');

  // 多选模式下每行前面加一颗勾选框：批量删会话的总开关在这里。
  if (selecting) {
    const check = el('input', 'session-check');
    check.type = 'checkbox';
    check.checked = selected.has(s.id);
    check.setAttribute('aria-label', s.topic);
    check.addEventListener('click', (e) => e.stopPropagation());
    check.addEventListener('change', () => toggleSelected(s.id));
    row.append(check);
  }

  const main = el('button', 'session-main');
  main.title = s.topic;
  main.append(el('span', 'session-topic', s.topic));

  // 第二行放「练得怎么样」：分数、跟谁练、什么时候。
  // 只看一行话题标题是看不出好坏的，而分数才是练习App里最该被看见的信息。
  const meta = el('span', 'session-meta-line');
  const total = s.last_score;
  if (typeof total === 'number') {
    const limits = thresholds(store.config);
    const tone = total >= limits.confirm ? 'score-good' : 'score-bad';
    const badge = el('span', `session-score ${tone}`, String(total));
    badge.title = t('session.scoreTitle', { score: total });
    meta.append(badge);
  }
  const mode = s.mode ?? 'coach';
  if (mode === 'writing') {
    meta.append(el('span', 'session-mode session-mode--writing', t('mode.writing')));
  } else if (mode === 'boost') {
    meta.append(el('span', 'session-mode session-mode--boost', t('mode.boost')));
  } else if (mode === 'translate') {
    // 翻译会话也不打分：徽标说明它是什么，比标一个角色名有用。
    meta.append(el('span', 'session-mode session-mode--translate', t('mode.translate')));
  } else if (s.role) {
    meta.append(el('span', 'session-role', coachLabel(s.role)));
  }
  meta.append(el('span', 'session-time', clockOf(s.started_at)));
  main.append(meta);

  main.addEventListener('click', () => {
    // 多选模式下点整行是勾选，不是打开那段会话。
    if (selecting) {
      toggleSelected(s.id);
      return;
    }
    void openSession(s);
  });
  row.append(main, sessionActions(s));
  return row;
}

/** 每行的更多操作菜单：重命名 / 导出 / 删除。 */
function sessionActions(s: Session): HTMLElement {
  const wrap = el('div', 'row-actions');
  const more = el('button', 'row-more');
  setIcon(more, 'more');
  more.type = 'button';
  more.title = t('session.actions');
  more.setAttribute('aria-label', t('session.actionsFor', { topic: s.topic }));
  more.setAttribute('aria-haspopup', 'true');
  more.setAttribute('aria-expanded', 'false');

  const menu = el('div', 'row-menu hidden');
  const close = (): void => {
    menu.classList.add('hidden');
    more.setAttribute('aria-expanded', 'false');
  };

  const item = (label: string, onClick: () => void, danger = false): HTMLElement => {
    const btn = el('button', danger ? 'row-menu-item danger' : 'row-menu-item', label);
    btn.type = 'button';
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      close();
      onClick();
    });
    return btn;
  };

  more.addEventListener('click', (e) => {
    e.stopPropagation();
    document.querySelectorAll('.row-menu:not(.hidden)').forEach((n) => n.classList.add('hidden'));
    document
      .querySelectorAll('.row-more[aria-expanded="true"]')
      .forEach((n) => n.setAttribute('aria-expanded', 'false'));
    const willOpen = menu.classList.contains('hidden');
    menu.classList.toggle('hidden', !willOpen);
    more.setAttribute('aria-expanded', String(willOpen));
    if (willOpen) placeMenu(menu, more);
  });

  menu.append(item(s.pinned ? t('session.unpin') : t('session.pin'), () => void togglePin(s)));
  menu.append(item(t('session.review'), () => void openReview(s)));
  menu.append(item(t('session.rename'), () => startRename(s)));
  menu.append(item(t('session.exportMarkdown'), () => void exportSession(s, 'markdown')));
  menu.append(item(t('session.exportJson'), () => void exportSession(s, 'json')));
  menu.append(item(t('session.delete'), () => void removeSession(s), true));

  wrap.append(more, menu);
  return wrap;
}

/**
 * 菜单该往哪儿开。
 *
 * 菜单是绝对定位在列表里的，会被侧栏的滚动容器裁掉：
 * 列表底部那几行的菜单有 180 多 px 在容器外，六个菜单项一个都点不着。
 * 所以先量一量——下面放不下就往上翻，两边都不够就限高让它自己滚。
 */
function placeMenu(menu: HTMLElement, anchor: HTMLElement): void {
  const scroller = menu.closest('.side-scroll') as HTMLElement | null;
  const box = scroller ?? document.body;
  const bounds = box.getBoundingClientRect();
  const anchorRect = anchor.getBoundingClientRect();

  menu.style.top = 'auto';
  menu.style.bottom = 'auto';
  menu.style.maxHeight = '';

  // 先按「向下开」摆一次，量出真实高度。
  menu.style.top = '28px';
  const below = bounds.bottom - anchorRect.top - 28;
  const above = anchorRect.bottom - bounds.top - 28;
  const needed = menu.scrollHeight;

  if (needed > below && above > below) {
    // 往上翻：top 要显式写成 auto，否则样式表里的 top:28px 还在，
    // 上下同时被钉住，菜单会被压扁成一条。
    menu.style.top = 'auto';
    menu.style.bottom = '28px';
    menu.style.maxHeight = `${Math.max(120, Math.floor(above))}px`;
  } else {
    menu.style.maxHeight = `${Math.max(120, Math.floor(Math.min(below, needed)))}px`;
  }
}

/** 按搜索框内容与当前排序刷新列表；空串回到最近会话。 */
export async function refreshSessions(): Promise<void> {
  const input = document.getElementById('session-search') as HTMLInputElement | null;
  const query = input?.value.trim() ?? '';
  try {
    store.sessions = query
      ? await api.searchSessions(query, store.sessionLimit, store.sortMode, store.sessionFilter)
      : await api.listSessions(store.sessionLimit, store.sortMode, store.sessionFilter);
    renderSessions();
  } catch (e) {
    system(t('sessions.loadFailed', { msg: errorMessage(e) }));
  }
}

export function loadSortMode(): SessionSort {
  const raw = localStorage.getItem(SORT_KEY);
  return raw === 'oldest' || raw === 'topic' ? raw : 'recent';
}

function startRename(s: Session): void {
  const row = Array.from(byId('session-list').querySelectorAll<HTMLElement>('.session-row')).find(
    (r) => r.dataset.id === s.id,
  );
  const main = row?.querySelector<HTMLElement>('.session-main');
  if (!main) return;

  const input = el('input', 'rename-input');
  input.value = s.topic;
  input.setAttribute('aria-label', t('rename.label'));
  main.replaceChildren(input);
  input.focus();
  input.select();

  let done = false;
  const commit = async (): Promise<void> => {
    if (done) return;
    done = true;
    const topic = input.value.trim();
    if (!topic || topic === s.topic) {
      renderSessions();
      return;
    }
    try {
      const updated = await api.renameSession(s.id, topic);
      if (store.session?.id === s.id) store.session = updated;
      renderHeader();
      announce(t('rename.done', { topic: updated.topic }));
    } catch (e) {
      system(t('rename.failed', { msg: errorMessage(e) }));
    }
    await refreshSessions();
  };

  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') {
      e.preventDefault();
      void commit();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      done = true;
      renderSessions();
    }
  });
  input.addEventListener('click', (e) => e.stopPropagation());
  input.addEventListener('blur', () => void commit());
}

async function exportSession(s: Session, format: 'markdown' | 'json'): Promise<void> {
  let data: SessionExport;
  try {
    data = await api.exportSession(s.id, format);
  } catch (e) {
    system(t('export.failed', { msg: errorMessage(e) }));
    return;
  }
  const type = format === 'json' ? 'application/json;charset=utf-8' : 'text/markdown;charset=utf-8';
  try {
    downloadFile(data.filename, data.content, type);
    announce(t('export.done', { topic: s.topic }));
  } catch {
    try {
      await navigator.clipboard.writeText(data.content);
      system(t('export.copied'));
    } catch (e) {
      system(t('export.failed', { msg: errorMessage(e) }));
    }
  }
}

async function removeSession(s: Session): Promise<void> {
  const ok = await confirmAction({
    title: t('session.deleteOneTitle'),
    message: t('delete.confirm', { topic: s.topic }),
    confirmLabel: t('session.delete'),
    danger: true,
  });
  if (!ok) return;
  try {
    await api.deleteSession(s.id);
    store.sessions = store.sessions.filter((x) => x.id !== s.id);
    resetIfCurrentGone([s.id]);
    selected.delete(s.id);
    renderSessions();
    renderBulkBar();
    announce(t('delete.done', { topic: s.topic }));
  } catch (e) {
    system(t('delete.failed', { msg: errorMessage(e) }));
  }
}

async function togglePin(s: Session): Promise<void> {
  const next = !s.pinned;
  try {
    await api.setSessionPinned(s.id, next);
    await refreshSessions();
    announce(next ? t('pin.done', { topic: s.topic }) : t('unpin.done', { topic: s.topic }));
  } catch (e) {
    system(t('pin.failed', { msg: errorMessage(e) }));
  }
}

/** 语种在界面上的名字（英语 / 日本語 / Deutsch…），按当前界面语言取。 */
function languageName(code: string): string {
  return t(`lang.${code}`);
}

/**
 * 会话的语言和当前设置不一致时的提示。
 *
 * 恢复出来的历史是日语，但接着聊会用当前设置的语言回复——不说明白，
 * 用户只会觉得「它怎么突然换语言了」。能给一键对齐就别让人自己去设置里翻。
 */
function warnLanguageMismatch(sessionLanguage: Language, current: Language): void {
  const lang = languageName(sessionLanguage);
  const now = languageName(current);
  system(t('restore.languageMismatch', { lang, current: now }), {
    label: t('restore.switchLanguage', { lang }),
    onClick: () => {
      void switchTargetLanguage(sessionLanguage);
    },
  });
}

/** 把目标语言对齐到会话的语言：预设评分维度、音色 locale、角色话题一起跟着换。 */
async function switchTargetLanguage(language: Language): Promise<void> {
  try {
    store.config = await api.saveTargetLanguage(language);
    setRoleInfos(await api.listRoles());
    renderHeader();
    renderGoal();
    renderMic();
    system(t('restore.switched', { lang: languageName(language) }));
  } catch (e) {
    system(t('restore.switchFailed', { msg: errorMessage(e) }));
  }
}

/** 恢复会话：拉回状态机快照并重放历史对话。 */
export async function openSession(s: Session): Promise<void> {
  if (store.busy) return;
  store.busy = true;
  // 从侧栏 / 洞察页的错题行跳回来时，先把主视图切回对话：
  // 否则会话内容渲染进了 #messages，人却还停在轨迹 / 洞察页，看不到。
  showChatView();
  renderHeader();
  try {
    store.session = s;
    store.chatHistory = [];
    store.articleParagraphs = [];
    store.lastAnswerRow = null;
    // 情境会话重新打开时仍认得出是哪个情境：情境条据此写场景名，
    // 而不是留上一段会话的情境（那是另一件事，用户看着会以为搞错了）。
    store.activeScenario = scenarioByTopic(s.topic)?.id ?? null;
    localStorage.setItem(ACTIVE_KEY, s.id);
    // 会话自带模式决定恢复到哪种界面：
    // - writing 会话 → 写作模式；
    // - 旧的 translate 会话 → 对话 + 母语输入（翻译就是母语输入）；
    // - 旧的 boost 与 coach 会话 → 对话 + 目标语言输入（交互完全相同）。
    // 翻译/助力已并入对话，SessionMode 只用于识别历史会话，不再各占一个模式。
    const restoredMode = s.mode ?? 'coach';
    applyMode(restoredMode === 'writing' ? 'writing' : 'coach');
    if (restoredMode !== 'writing') {
      applyInputLang(restoredMode === 'translate' ? 'native' : 'target', false);
    }
    store.snapshot = await api.restoreSession(s.id);

    let history = null;
    try {
      history = await api.sessionHistory(s.id);
    } catch {
      history = null;
    }
    if (history) {
      if (store.mode === 'writing') {
        renderWritingHistory(history);
        store.chatHistory = [];
      } else {
        renderRestoredHistory(history);
        store.chatHistory = history.messages
          // 只把用户与对方的英文回复放回上下文：
          // 中文提示（小译）是插在旁边的话，不进英语对话。
          .filter(
            (m): m is MessageRecord & { role: 'user' | 'assistant' } =>
              m.role === 'user' || m.role === 'assistant',
          )
          .map((m) => ({ role: m.role, content: m.content }));
      }
    } else {
      showWelcome();
      // 历史消息不可用时不补画分数：聊天窗口只承载对话，
      // 分数统一去洞察的「打分记录」里看。
    }

    renderSessions();
    renderHeader();
    renderGoal();
    renderTimeline();
    const restored = store.snapshot;
    if (!restored || !isSnapshot(restored)) {
      system(t('restore.failed', { msg: t('restore.noSnapshot') }));
      return;
    }
    system(t('restore.done', { topic: shortTopic(s.topic), round: restored.round }));
    // 切了会话就换一批批改：右边那一栏必须跟着这段历史走，不能留着上一段的分数。
    // **必须放在 busy 解除之后**：refreshGradePanel 看到 busy=true 会直接摆「正在批改」
    // 骨架然后返回，等于把这一轮的分数卡永远卡在骨架上，内联批改也永远不会画出来。
    if (store.mode === 'coach' && restored.state !== 'turn_complete') {
      const prompt = restored.prompt.trim() || s.topic.trim();
      if (prompt) currentPromptCard(prompt);
    }
    // 语言不一致要说在明处：新回复跟的是当前设置，不是这段历史。
    const current = store.config?.app?.language ?? 'en';
    if (s.target_language && s.target_language !== current) {
      warnLanguageMismatch(s.target_language, current);
    }
    scrollBottom();
  } catch (e) {
    system(t('restore.failed', { msg: errorMessage(e) }));
  } finally {
    store.busy = false;
    renderHeader();
    updateSendState();
    // busy 解除后再刷批改：抽屉与内联批改这时才拿得到历史。
    void refreshGradePanel();
  }
}
