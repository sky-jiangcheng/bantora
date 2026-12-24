/**
 * 静态外壳：DOM 骨架模板 + 顶栏/目标条的渲染。
 * 只负责呈现，不含业务规则。
 *
 * 刘海里**不写产品名**：macOS 菜单栏左上角已经常驻着应用名（来自 bundle 的 productName），
 * 窗口里再写一遍就是同一个品牌在屏幕上叠着出现两次。
 * 产品名由系统那一处负责，窗口只负责「这一屏在讲什么」。
 */
import { desktopReady } from '../bridge';
import { el, byId } from '../lib/dom';
import { dimensionLabel, providerLabel, stateLabel } from '../lib/labels';
import { clampSideWidth, parseSideWidth, SIDE_WIDTH_DEFAULT, SIDE_WIDTH_MAX, SIDE_WIDTH_MIN } from '../lib/sidebar';
import { thresholds, store } from '../state/store';
import { t, languageName, uiLanguageName } from '../i18n';
import { icon, setIcon } from '../icons';
import { mascotImg } from '../mascots';
import type { InputLang, Mode, PracticeTab, Theme, View } from '../lib/types';
import { bindNameEdit, profileBlock, renderAwards } from './family';
import { coachLabel, currentRole, roleAvatar, rolePicker } from './roles';

export const THEME_KEY = 'opensay.theme';

/** 侧栏宽度的存储键。 */
export const SIDE_WIDTH_KEY = 'opensay.sidebarWidth';

/** 侧栏折叠状态的存储键。 */
export const SIDE_COLLAPSED_KEY = 'opensay.sidebarCollapsed';

const systemThemeQuery = window.matchMedia('(prefers-color-scheme: dark)');

export function loadTheme(): Theme {
  const raw = localStorage.getItem(THEME_KEY);
  return raw === 'light' || raw === 'dark' || raw === 'system' ? raw : 'system';
}

export function resolveTheme(): 'light' | 'dark' {
  if (store.theme === 'light' || store.theme === 'dark') return store.theme;
  return systemThemeQuery.matches ? 'dark' : 'light';
}

/** 主题只作用于本机界面，立即生效并持久化。 */
export function applyTheme(): void {
  const resolved = resolveTheme();
  const root = document.documentElement;
  root.dataset.theme = resolved;
  root.style.colorScheme = resolved;

  // 设置页的主题是分段控件，不是下拉：同步高亮当前项。
  for (const item of document.querySelectorAll<HTMLElement>('#f-theme .segmented-item')) {
    const on = item.dataset.value === store.theme;
    item.classList.toggle('active', on);
    item.setAttribute('aria-checked', String(on));
  }
}

export function setTheme(next: Theme): void {
  store.theme = next;
  localStorage.setItem(THEME_KEY, next);
  applyTheme();
}

/** 展开或收起输入区的「更多工具」分组。 */
export function setToolsOpen(open: boolean): void {
  byId('composer-extra').classList.toggle('open', open);
  const btn = byId('btn-tools');
  btn.classList.toggle('on', open);
  btn.setAttribute('aria-expanded', String(open));
}

/**
 * 折叠 / 展开侧栏，并记住用户的选择。
 *
 * 折叠就是**整个藏起来**，不留图标窄条：窄条里那几个图标既点不准，
 * 又和分隔线上的按钮重复。
 *
 * 折叠键只有一个节点，跟着状态换位置：展开时它是侧栏头部的最后一个按钮，
 * 收起后侧栏没了，它搬进顶栏左槽。位置由布局决定，不再用 --side-w 算坐标——
 * 算坐标那版会正好压在顶栏的角色胶囊上。
 *
 * `persist` 只在**用户自己点了那颗按钮**时才是 true：
 * 「窗口太窄所以先自动折叠」是当下的适配，不是用户的偏好，
 * 写回 localStorage 会让侧栏被永久藏起来（下次宽窗口启动也回不来）。
 */
export function setCollapsed(next: boolean, persist = true): void {
  store.collapsed = next;
  document.querySelector('.shell')?.classList.toggle('collapsed', next);
  const btn = byId('btn-collapse');
  placeCollapseButton(next);
  setIcon(btn, next ? 'panel-right' : 'panel');
  btn.title = next ? t('side.expand') : t('side.collapse');
  btn.setAttribute('aria-label', btn.title);
  btn.setAttribute('aria-expanded', String(!next));
  if (persist) localStorage.setItem(SIDE_COLLAPSED_KEY, next ? '1' : '0');
}

/** 折叠键在两处之间搬家：侧栏头部 ↔ 顶栏左槽。 */
function placeCollapseButton(collapsed: boolean): void {
  const btn = byId('btn-collapse');
  const host = byId(collapsed ? 'topbar-left' : 'side-top');
  if (btn.parentElement === host) return;
  if (collapsed) host.prepend(btn);
  else host.append(btn);
}

/**
 * 窗口宽度变了就重新决定要不要自动折叠侧栏。
 *
 * 只有用户**没有手动折叠过**时才自动决定：手动过一次就是明确的偏好，
 * 后面不该被宽度规则推翻。
 */
export function bindAutoCollapse(): void {
  window.addEventListener('resize', () => {
    if (localStorage.getItem(SIDE_COLLAPSED_KEY) !== null) return;
    setCollapsed(window.innerWidth < 900, false);
  });
}

/**
 * 用户拖出来的侧栏宽度偏好。
 *
 * 它只是「偏好」，实际宽度还要再过一道**视口上限**（`--side-cap`）：
 * 窄屏时上限由 CSS 断点压低，所以用户拖过的宽度不会把主区挤没。
 */
let sideWidthPref = SIDE_WIDTH_DEFAULT;

/** 读取保存过的侧栏宽度；没有或越界就回落到默认值。 */
export function loadSideWidth(): number {
  sideWidthPref = parseSideWidth(localStorage.getItem(SIDE_WIDTH_KEY));
  applySideWidth();
  return sideWidthPref;
}

/** 把宽度夹到可用范围内：拖得太狠不能把界面拖崩。 */
export { clampSideWidth } from '../lib/sidebar';

/** 当前窗口宽度下侧栏的上限（由 CSS 断点决定）。 */
function sideCap(): number {
  const sidebar = document.querySelector('.sidebar') as HTMLElement | null;
  if (!sidebar) return SIDE_WIDTH_MAX;
  const raw = Number.parseFloat(getComputedStyle(sidebar).getPropertyValue('--side-cap'));
  return Number.isFinite(raw) && raw > 0 ? raw : SIDE_WIDTH_MAX;
}

/** 把偏好落到实际宽度：偏好与视口上限取小。 */
function applySideWidth(): void {
  const shell = document.querySelector('.shell') as HTMLElement | null;
  if (!shell) return;
  const effective = Math.round(Math.min(sideWidthPref, sideCap()));
  shell.style.setProperty('--side-w', `${effective}px`);
}

/** 应用侧栏宽度：写到 CSS 变量上，主区自己让位。 */
export function setSideWidth(width: number, persist = true): void {
  sideWidthPref = clampSideWidth(width);
  if (persist) localStorage.setItem(SIDE_WIDTH_KEY, String(sideWidthPref));
  applySideWidth();
}

/**
 * 拖动侧栏边缘改宽度。
 *
 * 限位有两道：用户偏好夹在 [220, 440]，实际宽度再受视口上限约束——
 * 窗口窄的时候侧栏不会把主区挤没，界面不会崩。
 * 键盘方向键也能调，不给鼠标用的人留死角。
 */
export function bindSideResize(): void {
  const handle = byId('side-resize');
  const sidebar = document.querySelector('.sidebar') as HTMLElement | null;
  if (!handle || !sidebar) return;

  let startX = 0;
  let startWidth = 264;
  let dragging = false;

  const currentWidth = (): number => sidebar.getBoundingClientRect().width;

  handle.addEventListener('pointerdown', (event) => {
    dragging = true;
    startX = event.clientX;
    startWidth = currentWidth();
    handle.classList.add('dragging');
    handle.setPointerCapture(event.pointerId);
    document.body.classList.add('resizing');
    event.preventDefault();
  });

  handle.addEventListener('pointermove', (event) => {
    if (!dragging) return;
    const limit = sideCap();
    const lower = Math.min(SIDE_WIDTH_MIN, limit);
    const next = Math.min(limit, Math.max(lower, startWidth + (event.clientX - startX)));
    const shell = document.querySelector('.shell') as HTMLElement | null;
    shell?.style.setProperty('--side-w', `${Math.round(next)}px`);
  });

  const stop = (event: PointerEvent): void => {
    if (!dragging) return;
    dragging = false;
    handle.classList.remove('dragging');
    document.body.classList.remove('resizing');
    if (handle.hasPointerCapture(event.pointerId)) {
      handle.releasePointerCapture(event.pointerId);
    }
    setSideWidth(currentWidth());
  };
  handle.addEventListener('pointerup', stop);
  handle.addEventListener('pointercancel', stop);

  handle.addEventListener('keydown', (event) => {
    const step = event.shiftKey ? 32 : 8;
    if (event.key === 'ArrowLeft') {
      setSideWidth(currentWidth() - step);
      event.preventDefault();
    } else if (event.key === 'ArrowRight') {
      setSideWidth(currentWidth() + step);
      event.preventDefault();
    }
  });

  // 窗口变了，视口上限也变了：重新算一次实际宽度。
  window.addEventListener('resize', () => applySideWidth());
}

export function mountShell(): void {
  byId('app').innerHTML = `
    <div class="shell">
      <header class="titlebar" data-tauri-drag-region="deep">
        <h1 class="title-topic" id="topic-title" data-i18n="top.defaultTitle">新的练习</h1>
      </header>

      <div class="shell-body">
      <aside class="sidebar">
        <div class="side-top" id="side-top">
          <button class="new-chat" id="btn-new" data-i18n-title="nav.newTitle" data-i18n-aria-label="nav.new">
            ${icon('plus')}
            <span class="new-label" data-i18n="nav.newLabel">新对话</span>
            <span class="kbd">⌘T</span>
          </button>
          <button class="tb-btn" id="btn-collapse" type="button" data-i18n-title="side.collapse" data-i18n-aria-label="side.collapse" aria-expanded="true">
            ${icon('panel')}
          </button>
        </div>

        <div class="side-section-title" data-i18n="side.history">会话</div>
        <div class="side-tools">
          <div class="search-field">
            ${icon('search', 'search-icon')}
            <input id="session-search" type="search" data-i18n-placeholder="session.search" data-i18n-aria-label="session.searchLabel" autocomplete="off" />
          </div>
          <div class="side-selects">
            <select id="session-sort" data-i18n-aria-label="session.sortLabel">
              <option value="recent" data-i18n="session.sortRecent">最近</option>
              <option value="oldest" data-i18n="session.sortOldest">最早</option>
              <option value="topic" data-i18n="session.sortTopic">名称</option>
            </select>
            <select id="session-filter" data-i18n-aria-label="session.filterLabel">
              <option value="all" data-i18n="session.filterAll">全部</option>
              <option value="pinned" data-i18n="session.filterPinned">置顶</option>
              <option value="low_score" data-i18n="session.filterLow">有低分</option>
              <option value="recent" data-i18n="session.filterRecent">最近7天</option>
              <option value="translate" data-i18n="session.filterTranslate">翻译会话</option>
            </select>
          </div>
        </div>

        <div class="side-scroll" id="session-list"></div>

        <div class="side-foot">
          <button class="side-foot-profile" id="side-profile"></button>
        </div>

        <div class="side-resize" id="side-resize" role="separator" aria-orientation="vertical" tabindex="0" data-i18n-aria-label="side.resize" data-i18n-title="side.resize"></div>
      </aside>

      <main class="main">
        <header class="topbar">
          <div class="topbar-left" id="topbar-left">
            <div class="role-switch" id="role-switch">
              <button class="role-switch-btn" id="btn-role" type="button" aria-haspopup="true" aria-expanded="false" data-i18n-title="role.switchTitle" data-i18n-aria-label="role.switchLabel">
                <span class="role-switch-art" id="role-switch-art"></span>
                <span class="role-switch-name" id="role-switch-name"></span>
                <span class="role-switch-caret" id="role-switch-caret"></span>
              </button>
              <div class="role-popover hidden" id="role-popover" role="menu"></div>
            </div>
          </div>
          <nav class="viewtabs" role="tablist" data-i18n-aria-label="view.switcher">
            <button class="viewtab active" id="tab-practice" role="tab" aria-selected="true">${icon('chat')}<span data-i18n="nav.practice">练习</span></button>
            <button class="viewtab" id="tab-insights" role="tab" aria-selected="false">${icon('chart')}<span data-i18n="view.insights">洞察</span></button>
            <button class="viewtab" id="tab-settings" role="tab" aria-selected="false">${icon('settings')}<span data-i18n="nav.settings">设置</span></button>
          </nav>
          <div class="run-status">
            <span class="model-chip" id="model-chip" data-i18n="model.loading">模型加载中…</span>
            <span class="pill" id="state-pill" aria-live="polite" data-i18n="state.ready">就绪</span>
          </div>
        </header>

        <div class="startup-banner hidden" id="startup-banner" role="alert"></div>

        <div class="views">
          <section class="view view--practice" id="view-practice">
            <!-- 主屏三块：情境（这一轮在问什么）/ 稿纸（你写的）/ 批改（写得怎么样）。
                 情境与稿纸同在一列——问题紧挨着答案才读得顺；批改单独一列，
                 因为它要一直留在视野里，改一句就能回头看分数动没动。 -->
            <div class="practice">
              <section class="work">
                <header class="practice-head">
                  <div class="task-card" id="task-card">
                    <div class="task-kicker" id="task-kicker"></div>
                    <h2 class="task-title" id="task-title"></h2>
                    <div class="top-sub" id="topic-sub" data-i18n="top.defaultSub">设定一个话题，开始开口练习</div>
                  </div>
                  <div class="subtabs" role="tablist" data-i18n-aria-label="practice.tabs">
                    <button class="subtab active" id="tab-chat" role="tab" aria-selected="true">${icon('chat')}<span data-i18n="view.chat">对话</span></button>
                    <button class="subtab" id="tab-timeline" role="tab" aria-selected="false">${icon('history')}<span data-i18n="view.trail">轨迹</span></button>
                  </div>
                </header>

                <div class="goal-bar" id="goal-bar"></div>

                <div class="messages" id="messages" data-mode="sheet"></div>
                <div class="timeline hidden" id="timeline"></div>

                <div class="composer-wrap" id="composer-wrap">
                  <div class="composer">
                <!-- 模式是这一屏的「我在干什么」，独占一行放在文本框上方：
                     跟工具行挤在一起时，多语言下会折行并压住工具按钮。 -->
                <div class="composer-head">
                  <div class="mode-switch" id="mode-switch" role="radiogroup" data-i18n-aria-label="mode.label">
                    <button id="mode-coach" class="active" type="button" role="radio" aria-checked="true" data-i18n="mode.coach" data-i18n-title="mode.coachTip">陪练</button>
                    <button id="mode-writing" type="button" role="radio" aria-checked="false" data-i18n="mode.writing" data-i18n-title="mode.writingTip">写作</button>
                  </div>
                  <!-- 陪练与翻译已合并：只用目标语言还是母语输入之别，用一组轻量开关表达，
                       不再占一个模式位。写作模式下这一组隐藏（写作不分输入语言）。 -->
                  <div class="input-lang-switch" id="input-lang-switch" role="radiogroup" data-i18n-aria-label="inputlang.label">
                    <button id="inputlang-target" class="active" type="button" role="radio" aria-checked="true" data-i18n="inputlang.target" data-i18n-title="inputlang.targetTip">目标语言</button>
                    <button id="inputlang-native" type="button" role="radio" aria-checked="false" data-i18n="inputlang.native" data-i18n-title="inputlang.nativeTip">母语</button>
                  </div>
                  <span class="mode-hint" id="mode-hint"></span>
                </div>
                <textarea id="input" rows="1" data-i18n-placeholder="input.topicPlaceholder"></textarea>
                <div class="composer-tools">
                  <button class="tool-btn tools-toggle" id="btn-tools" data-i18n-title="tools.label" data-i18n-aria-label="tools.label" aria-expanded="false">${icon('more')}</button>
                  <div class="composer-extra" id="composer-extra">
                    <button class="tool-btn" id="btn-templates" data-i18n-title="tools.templates" data-i18n-aria-label="tools.templates">${icon('template')}<span data-i18n="tools.templates">模板</span></button>
                    <button class="tool-btn hidden" id="btn-mic" data-i18n-title="tools.micTitle" data-i18n-aria-label="tools.micTitle" aria-pressed="false">${icon('mic')}<span data-i18n="tools.mic">语音</span></button>
                    <button class="tool-btn" id="btn-speak" data-i18n-title="tools.speakTitle" data-i18n-aria-label="tools.speakTitle" aria-pressed="false">${icon('volume')}<span data-i18n="tools.speak">朗读</span></button>
                    <button class="tool-btn" id="btn-dict" data-i18n-title="dict.open" data-i18n-aria-label="dict.open">${icon('book')}<span data-i18n="tools.dict">查词</span></button>
                  </div>
                  <!-- 写作模式专属：整篇批改。只在有已采用的正文时出现，
                       与「发送」（继续写下一段）是两件事，所以单独一个按钮。 -->
                  <button class="tool-btn hidden" id="btn-article" data-i18n-title="article.reviewTip" data-i18n-aria-label="article.review">${icon('check')}<span data-i18n="article.review">批改这篇</span></button>
                  <button class="send" id="btn-send" data-i18n-title="send.title" data-i18n-aria-label="send.label">${icon('send')}</button>
                </div>
              </div>
            </div>
              </section>

              <aside class="grade" id="grade" aria-live="polite">
                <div class="grade-head">
                  <h3 class="grade-title" data-i18n="grade.title">批改</h3>
                  <span class="grade-line" id="grade-line"></span>
                </div>
                <div class="grade-body" id="grade-body"></div>
              </aside>
            </div>
          </section>

          <section class="view view--insights hidden" id="view-insights">
            <div class="insights" id="insights"></div>
          </section>

          <section class="view view--settings hidden" id="view-settings">
            <div class="settings-root" id="settings-root"></div>
          </section>
        </div>
      </main>

      <aside class="dict-panel hidden" id="dict-panel" aria-label="dictionary"></aside>
      </div>
    </div>

    <div class="modal-mask hidden" id="review-mask">
      <div class="panel panel--wide" role="dialog" aria-modal="true" aria-labelledby="review-title">
        <div class="panel-head">
          <div class="panel-head-text">
            <h2 class="panel-title" id="review-title" data-i18n="review.title">对话复盘</h2>
            <div class="panel-sub" id="review-sub"></div>
          </div>
          <button class="icon-btn" id="btn-close-review" data-i18n-aria-label="review.close">${icon('close')}</button>
        </div>
        <div class="panel-body review-body" id="review-body"></div>
        <div class="panel-foot">
          <span class="note" id="review-note"></span>
          <div class="panel-foot-actions">
            <button class="btn btn--ghost" id="btn-refresh-review" data-i18n="review.refresh">重新复盘</button>
          </div>
        </div>
      </div>
    </div>
    <div class="sr-only" id="live" aria-live="polite" aria-atomic="true"></div>
  `;

  mountProfile();
  mountRoleSwitch();
}

/**
 * 顶栏常驻的角色切换器。
 *
 * 换角色是高频操作（换人=换语气+话题），不能只在欢迎页出现。
 * 这里用「当前角色的脸 + 名」做按钮，点开弹出整排选择器，
 * 与欢迎页、设置面板共用同一个 `rolePicker()`。
 */
export function mountRoleSwitch(): void {
  const pop = byId('role-popover');
  if (pop) pop.replaceChildren(...Array.from(rolePicker().childNodes));
  refreshRoleSwitch();

  const btn = byId('btn-role');
  const host = byId('role-switch');
  if (!btn || !host) return;

  btn.addEventListener('click', (event) => {
    event.stopPropagation();
    const open = pop?.classList.toggle('hidden');
    btn.setAttribute('aria-expanded', String(!open));
  });

  // 点空白处收起：弹出层不能靠再次点击同一颗按钮才能关掉。
  document.addEventListener('mousedown', (event) => {
    if (!host.contains(event.target as Node)) {
      pop?.classList.add('hidden');
      btn.setAttribute('aria-expanded', 'false');
    }
  });

  // Esc 也收起：弹出层开着时这颗按钮还握着焦点，键盘用户的第一反应就是 Esc。
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || pop.classList.contains('hidden')) return;
    pop.classList.add('hidden');
    btn.setAttribute('aria-expanded', 'false');
    btn.focus();
  });

  // 选完即收，并让角色切换的全局广播去重绘各处。
  pop?.addEventListener('click', () => {
    pop.classList.add('hidden');
    btn.setAttribute('aria-expanded', 'false');
  });
}

/** 语言切换或角色变化后，重绘顶栏角色切换器（脸、名、选中态）。 */
export function refreshRoleSwitch(): void {
  const art = byId('role-switch-art');
  const name = byId('role-switch-name');
  if (art) art.innerHTML = mascotImg(roleAvatar());
  if (name) name.textContent = coachLabel();

  const caret = byId('role-switch-caret');
  if (caret) setIcon(caret, 'chevron-down');

  const pop = byId('role-popover');
  if (!pop) return;
  const current = currentRole();
  for (const btn of Array.from(pop.querySelectorAll<HTMLElement>('.role-btn'))) {
    const on = btn.dataset.role === current;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-checked', String(on));
  }
}

/**
 * 切换输入区模式并同步界面状态。
 *
 * 陪练与翻译是同一段会话里的两种输入语言，切换只改界面状态、不动会话
 * （见 app.ts 的 switchMode）；写作是独立会话，由调用方负责换段。
 */
export function applyMode(next: Mode): void {
  store.mode = next;
  for (const mode of MODES) {
    const btn = byId(`mode-${mode}`);
    const on = mode === next;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-checked', String(on));
  }
  const writing = next === 'writing';
  byId('tab-timeline').classList.toggle('hidden', writing);
  byId('role-switch').classList.toggle('hidden', writing);
  // 输入语言开关写作模式也显示：母语草稿→翻译、目标语言草稿→润色，
  // 两种动作共用同一段文章，切换不丢已采用的段落。
  if (writing && store.practiceTab === 'timeline') applyPracticeTab('chat');
  renderModeHint();
  renderGoal();
  renderHeader();
}

/** 输入区模式的固定顺序；界面上按这个顺序摆，切换时也按它遍历。
 *  翻译已并入对话（作为输入语言），写作是独立模式。 */
export const MODES: Mode[] = ['coach', 'writing'];

const INPUT_LANG_KEY = 'opensay.inputLang';

/**
 * 切换对话模式里的输入语言，并持久化。切换只改界面状态、不动会话——
 * 目标语言与母语是同一段对话里的两种说法，上下文连续。
 */
export function applyInputLang(next: InputLang, persist = true): void {
  store.inputLang = next;
  for (const lang of INPUT_LANGS) {
    const btn = byId(`inputlang-${lang}`);
    const on = lang === next;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-checked', String(on));
  }
  if (persist) {
    try {
      localStorage.setItem(INPUT_LANG_KEY, next);
    } catch {
      // 隐私模式下写入会抛错，忽略即可。
    }
  }
  renderModeHint();
  renderGoal();
  renderHeader();
}

/** 从本地存储恢复上次用的输入语言；缺省目标语言。 */
export function loadInputLang(): InputLang {
  try {
    const raw = localStorage.getItem(INPUT_LANG_KEY);
    if (raw === 'native' || raw === 'target') return raw;
  } catch {
    // 无存储环境（单测）时忽略。
  }
  return 'target';
}

export const INPUT_LANGS: InputLang[] = ['target', 'native'];

/**
 * 输入区当前状态下方的一句说明。
 *
 * 目标语言要写目标语言、母语要写母语，写错语言就会一头雾水。所以当前
 * 输入语言始终带一行说明，随语言与目标语言一起变；写作也有一句自己的。
 */
export function renderModeHint(): void {
  const hint = byId('mode-hint');
  if (!hint) return;
  const key =
    store.mode === 'writing'
      ? store.inputLang === 'native'
        ? 'mode.writingTranslateTip'
        : 'mode.writingPolishTip'
      : store.inputLang === 'native'
        ? 'mode.translateTip'
        : 'mode.coachTip';
  hint.textContent = t(key);
}

/**
 * 侧栏个人信息区：阿叩本人 + 等级 + 奖牌。
 *
 * 这块得是主角的脸——用户在整个产品里就是「阿叩」这个角色，
 * 侧栏、用户气泡、品牌标识是同一张脸。
 */
function mountProfile(): void {
  const host = byId('side-profile');
  if (!host) return;
  host.replaceChildren(...Array.from(profileBlock().childNodes));
  bindNameEdit(host);
  renderAwards();
}

export function renderHeader(): void {
  byId('topic-title').textContent = store.session?.topic ?? t('top.defaultTitle');
  renderTaskCard();
  const sub = byId('topic-sub');
  sub.replaceChildren();

  // 写作模式这一行留空：段数与「写作」都在上面的情境卡里说过了，
  // 这里再写一遍就是同一句话在两张卡上各出现一次。
  const parts: string[] = [];
  if (store.mode !== 'writing') {
    // 现在是谁在跟你说话——换角色后这一行会跟着变。
    parts.push(t('header.partner', { name: coachLabel() }));
  }
  parts.forEach((text, i) => {
    if (i > 0) sub.append(el('span', 'sep', '·'));
    sub.append(el('span', undefined, text));
  });
  if (parts.length === 0 && store.mode !== 'writing') {
    sub.append(el('span', undefined, t('top.defaultSub')));
  }

  const pill = byId('state-pill');
  pill.textContent = store.busy
    ? t('state.processing')
    : (!store.session
      ? t('state.ready')
      : stateLabel(store.snapshot?.state ?? 'idle') ||
        store.snapshot?.state ||
        t('state.ready'));
  pill.classList.toggle('busy', store.busy);
  pill.classList.toggle('good', !store.busy && store.snapshot?.state === 'turn_complete');

  const input = byId<HTMLTextAreaElement>('input');
  input.placeholder = inputPlaceholder();
  input.disabled = store.busy;
  renderModeHint();
  syncArticleButton();
  updateSendState();
}

/**
 * 输入框的占位文案。
 *
 * 母语输入必须说清楚「写哪种语言」：它是唯一要用户写母语的路径，
 * 占位文案写成「用英语写出你的回答」会把人直接劝退。
 */
function inputPlaceholder(): string {
  if (store.mode === 'writing') {
    return store.inputLang === 'native'
      ? t('placeholder.writingTranslate', {
          native: uiLanguageName(store.config?.app?.ui_language),
          target: languageName(store.config?.app?.language),
        })
      : t('placeholder.writing');
  }
  if (store.mode === 'coach' && store.inputLang === 'native') {
    return t('placeholder.translate', {
      native: uiLanguageName(store.config?.app?.ui_language),
      target: languageName(store.config?.app?.language),
    });
  }
  if (store.session) return t('placeholder.answer');
  // 首次用户还没开口：首屏讲的是「说一句」，占位符也用说话语境，
  // 别让人在「输入话题」和「说一句」之间猜该做哪个（路线图 P0-1）。
  return t('placeholder.newcomer');
}

/**
 * 一级视图互斥的纯 DOM 切换：练习 / 洞察 / 设置。
 *
 * 只动容器与顶栏导航的 active 态，不做任何数据刷新——数据刷新由调用方
 * 按视图类型补上（app.ts 的 switchView、sessions.ts 打开会话回到练习）。
 * 放在 shell 里而不是 app 里，是为了让 sessions.ts 也能调用而不形成循环引用。
 *
 * 练习是**会话内**的工作台（对话 + 轨迹），洞察与设置是**全局**视图，
 * 三者属于同一层级，顶栏一组 tab 就能分清；会话内的两段收在练习视图内部，
 * 不再和全局视图平级占导航位。
 */
export function applyViewDom(next: View): void {
  store.view = next;
  const views = ['practice', 'insights', 'settings'] as const;
  for (const id of views) {
    byId(`view-${id}`).classList.toggle('hidden', id !== next);
    const tab = byId(`tab-${id}`);
    const on = id === next;
    tab.classList.toggle('active', on);
    tab.setAttribute('aria-selected', String(on));
  }
  syncComposerVisibility();
}

/**
 * 练习视图内部的子分段：对话 / 轨迹。
 *
 * 两者都是当前这一段会话的内容，切换不丢话题上下文，所以收在练习视图里，
 * 不上升为一级导航。输入区只属于对话分段，切到轨迹时收起来。
 */
export function applyPracticeTab(next: PracticeTab): void {
  store.practiceTab = next;
  const containers: Record<PracticeTab, string> = { chat: 'messages', timeline: 'timeline' };
  for (const id of ['chat', 'timeline'] as const) {
    byId(containers[id]).classList.toggle('hidden', id !== next);
    const tab = byId(`tab-${id}`);
    const on = id === next;
    tab.classList.toggle('active', on);
    tab.setAttribute('aria-selected', String(on));
  }
  syncComposerVisibility();
}

/** 输入区只在「练习视图 + 对话分段」里出现：别的分段或全局视图用不上，别白占一屏。 */
function syncComposerVisibility(): void {
  const wrap = byId('composer-wrap');
  if (!wrap) return;
  wrap.classList.toggle('hidden', store.view !== 'practice' || store.practiceTab !== 'chat');
}

/** 打开会话 / 新建会话时回到练习视图的对话分段：侧栏、错题行跳回、模式切换都会用到。 */
export function showChatView(): void {
  applyViewDom('practice');
  applyPracticeTab('chat');
}

/** 进入设置一级视图（由设置模块在开合时调用，避免它反向依赖 app）。 */
export function showSettingsView(): void {
  applyViewDom('settings');
}

/** 退出设置回到练习视图。 */
export function showPracticeView(): void {
  applyViewDom('practice');
}

/**
 * 「批改这篇」按钮的可见性：写作模式 + 至少一段已采用的正文。
 *
 * 没有正文时按钮不出现，而不是点了报错——空文章没东西可批。
 */
export function syncArticleButton(): void {
  const btn = document.getElementById('btn-article') as HTMLButtonElement | null;
  if (!btn) return;
  const ready = store.mode === 'writing' && store.articleParagraphs.length > 0;
  btn.classList.toggle('hidden', !ready);
  btn.disabled = store.busy;
}

export function updateSendState(): void {
  const input = byId<HTMLTextAreaElement>('input');
  byId<HTMLButtonElement>('btn-send').disabled =
    store.busy || input.value.trim().length === 0;
}

/**
 * 情境卡：这一轮到底在问什么。
 *
 * 以前这个问题藏在聊天流的最上面，往下滚两屏就看不见了——用户写着写着
 * 就忘了题目，只好往上翻。现在它固定在最上面一行，和稿纸同处一列。
 */
function renderTaskCard(): void {
  const kicker = byId('task-kicker');
  const title = byId('task-title');
  if (!kicker || !title) return;

  const round = store.snapshot?.round ?? 1;
  if (store.mode === 'writing') {
    kicker.textContent = t('task.kicker.writing', { n: store.articleParagraphs.length });
    title.textContent = store.session?.topic ?? t('writing.articleTopic');
  } else if (store.session) {
    kicker.textContent = t('task.kicker.round', { n: round });
    title.textContent = store.snapshot?.prompt?.trim() || store.session.topic;
  } else {
    kicker.textContent = t('task.kicker.idle');
    title.textContent = t('task.title.idle');
  }
}

export function renderGoal(): void {
  const bar = byId('goal-bar');
  bar.replaceChildren();
  const dims = store.config?.correction?.rubric.dimensions ?? [];
  const dimsText =
    dims.map((d) => dimensionLabel(d.name)).join(' / ') || t('goal.dimsFallback');

  // Writing has no score or partner: the bar only states how a draft becomes body text.
  // 「写作」由上面的情境卡说过了，这里不再复述模式名。
  if (store.mode === 'writing') {
    bar.append(
      el(
        'span',
        undefined,
        store.inputLang === 'native'
          ? t('writing.goalTranslateNote', { target: languageName(store.config?.app?.language) })
          : t('writing.goalNote'),
      ),
    );
    return;
  }

  // 母语输入（翻译）不打分，而且它有一句更该被看见的说明：谁说什么语言。
  if (store.mode === 'coach' && store.inputLang === 'native') {
    bar.append(el('span', undefined, t('mode.translate')));
    bar.append(el('span', 'sep', '·'));
    bar.append(
      el(
        'span',
        undefined,
        t('goal.translateNote', { target: languageName(store.config?.app?.language) }),
      ),
    );
    return;
  }

  if (!store.session) {
    // 新手首屏只给一句轻引导，规则后置：不摆「评分维度 / 语法 / 用词地道性…」——
    // 还没开口就先讲打分标准会劝退，也会和欢迎页的说明重复。
    // 维度清单在练起来之后（有 session 的分支）才出现，那时它才有意义。
    bar.append(el('span', undefined, t('goal.beforeStart')));
    return;
  }

  const limits = thresholds(store.config);
  bar.append(el('span', undefined, t('goal.target')));
  bar.append(el('b', undefined, t('goal.answer', { lang: languageName(store.config?.app?.language) })));
  bar.append(el('span', 'sep', '·'));
  bar.append(el('b', undefined, t('goal.pass', { score: limits.confirm })));
  bar.append(el('span', 'sep goal-dim-sep', '·'));
  bar.append(el('span', 'goal-dims', t('goal.dims', { dims: dimsText })));
  if (store.snapshot && store.snapshot.attempts > 0) {
    bar.append(el('span', 'sep', '·'));
    bar.append(
      el(
        'span',
        undefined,
        t('goal.attempted', { n: store.snapshot.attempts, max: limits.max }),
      ),
    );
  }
}

export function renderModel(): void {
  const chip = byId('model-chip');
  const config = store.config;
  if (!config) {
    chip.textContent = desktopReady ? t('model.configMissing') : t('model.preview');
    return;
  }
  const provider = config.model.provider ?? 'custom';
  // 芯片只摆模型名：供应商一个配置只有一家，挂在每句话旁边纯属重复，
  // 还会把模型名挤成省略号。完整信息留在悬停提示里。
  const modelId = (config.model.model_id ?? '').trim();
  const providerName = providerLabel(provider);
  chip.textContent = modelId || providerName;
  chip.title = modelId ? `${providerName} · ${modelId}` : providerName;
  const ttsOff = config.tts.enabled === false;
  byId('btn-speak').classList.toggle('hidden', ttsOff);
  if (ttsOff && store.autoSpeak) {
    store.autoSpeak = false;
    byId('btn-speak').classList.remove('on');
    byId('btn-speak').setAttribute('aria-pressed', 'false');
    localStorage.setItem('opensay.autoSpeak', '0');
  }
  renderPrivacy();
}

export function renderPrivacy(): void {
  const note = byId('side-profile');
  if (!note) return;
  const config = store.config;
  const provider = config?.model.provider ?? 'custom';
  const base = config?.model.base_url ?? '';
  const local =
    provider === 'ollama' ||
    /(^|\/\/)(127\.0\.0\.1|localhost|\[::1\])(:|\/|$)/.test(base);
  note.title = local ? '' : t('privacy.endpoint', { provider: providerLabel(provider) });
}
