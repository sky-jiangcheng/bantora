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
import { SCENARIOS, taskFor, type Scenario } from '../lib/scenarios';
import { STARTER_HINT_KEY, STARTER_LABEL_KEY, starterText, type StarterLevel } from '../lib/starters';
import type { InputLang, Mode, Theme, View } from '../lib/types';
import { bindProfileMenu, profileBlock, renderAwards } from './family';
import { bindRail, rail, selectRail } from './nav';
import { coachLabel, currentRole, roleAvatar, rolePicker } from './roles';
import { brandLockup } from './brand-lockup';

export const THEME_KEY = 'sololexis.theme';

/** 侧栏宽度的存储键。 */
export const SIDE_WIDTH_KEY = 'sololexis.sidebarWidth';

/** 侧栏折叠状态的存储键。 */
export const SIDE_COLLAPSED_KEY = 'sololexis.sidebarCollapsed';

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

/**
 * 展开或收起输入区的「更多工具」菜单。
 *
 * 工具（模板 / 语音 / 朗读 / 查词 / 批改这篇）收进一个下拉菜单，
 * 工具行上只留「更多」与「发送」两颗按钮——一行五个按钮在窄窗口里会折行，
 * 折行后发送键被挤到第二行，输入区的重心就散了。
 */
export function setToolsOpen(open: boolean): void {
  byId('tools-menu').classList.toggle('hidden', !open);
  const btn = byId('btn-tools');
  btn.classList.toggle('on', open);
  btn.setAttribute('aria-expanded', String(open));
}

/**
 * 右侧批改抽屉的开合。
 *
 * 抽屉只服务**写作模式**：整篇作文的批改没有逐句内联的地方，它的落点就是
 * 这栏抽屉（点「批改这篇」会自动打开）。
 *
 * 对话模式不提供这栏抽屉——逐句批改已经就地贴在它批的那句话下面
 * （见 review-panel 的内联批改），右边再摆一遍同一批分数卡，
 * 就是同一份数据在屏幕上摆两遍。
 */
export function setDrawerOpen(open: boolean): void {
  byId('drawer').classList.toggle('hidden', !open);
  const btn = byId('btn-drawer');
  btn.setAttribute('aria-expanded', String(open));
  btn.classList.toggle('on', open);
}

export function toggleDrawer(): void {
  setDrawerOpen(byId('drawer').classList.contains('hidden'));
}

/**
 * 批改抽屉入口的可见性：只有写作模式才有这栏抽屉。
 *
 * 视图切走或从写作切回对话时，顺手把开着的抽屉收起来——
 * 它留着只会挡住对话区，还会让人以为那是另一份批改。
 */
function syncDrawerButton(): void {
  const show = store.view === 'practice' && store.mode === 'writing';
  byId('btn-drawer').classList.toggle('hidden', !show);
  if (!show) setDrawerOpen(false);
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
        <!-- 品牌块：符号 + 字标 + 场景副标题。
             它以前浮在对话框正上方，下面紧跟着阿叩主视觉——对话区里两个图形叠着，
             品牌反而像贴纸。挪到产品框架上，它才像「这是哪个应用」。
             侧栏是应用自己的框架位，和系统标题栏不是一回事：窗口标题栏交给
             macOS 菜单栏（那里已经常驻应用名），这里负责把「符号 + SoloLexis +
             副标题」这套组合完整摆出来（见 brand/BRAND.md §7.3）。 -->
        <div class="side-brand" id="side-brand">
          <div class="side-brand-lockup" id="side-brand-lockup"></div>
          <div class="side-brand-sub" data-i18n="brand.subtitle">碎片时间的语言自习角</div>
        </div>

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
          <!-- 多选：批量删会话用的开关。图标与搜索框同行（省一行高度），
               语义走 title/aria。进多选后每行前面出现勾选框。 -->
          <button class="side-filter-btn" id="btn-session-select" type="button" aria-pressed="false"
            data-i18n-title="session.selectMode" data-i18n-aria-label="session.selectMode">
            ${icon('select')}
          </button>
          <!-- 排序与筛选收进一颗「筛选」图标按钮 + 弹出菜单：
               两个原生下拉并排时，侧栏顶上一排六个控件，挤得跟正文抢地方。
               图标与搜索框同行（省一行高度），语义走 title/aria。 -->
          <div class="side-filter">
            <button class="side-filter-btn" id="btn-session-filter" type="button" aria-haspopup="true" aria-expanded="false"
              data-i18n-title="session.filterLabel" data-i18n-aria-label="session.filterLabel">
              ${icon('filter')}
            </button>
            <div class="side-filter-menu hidden" id="session-filter-menu" role="menu" data-i18n-aria-label="session.filterLabel">
              <div class="side-filter-group">
                <div class="side-filter-group-title" data-i18n="session.filterGroup">筛选</div>
                <button class="side-filter-item" type="button" role="menuitemradio" aria-checked="true" data-filter="all"><span data-i18n="session.filterAll">全部</span></button>
                <button class="side-filter-item" type="button" role="menuitemradio" aria-checked="false" data-filter="pinned"><span data-i18n="session.filterPinned">置顶</span></button>
                <button class="side-filter-item" type="button" role="menuitemradio" aria-checked="false" data-filter="low_score"><span data-i18n="session.filterLow">有低分</span></button>
                <button class="side-filter-item" type="button" role="menuitemradio" aria-checked="false" data-filter="recent"><span data-i18n="session.filterRecent">最近7天</span></button>
                <button class="side-filter-item" type="button" role="menuitemradio" aria-checked="false" data-filter="translate"><span data-i18n="session.filterTranslate">翻译会话</span></button>
              </div>
              <div class="side-filter-group">
                <div class="side-filter-group-title" data-i18n="session.sortGroup">排序</div>
                <button class="side-filter-item" type="button" role="menuitemradio" aria-checked="true" data-sort="recent"><span data-i18n="session.sortRecent">最近</span></button>
                <button class="side-filter-item" type="button" role="menuitemradio" aria-checked="false" data-sort="oldest"><span data-i18n="session.sortOldest">最早</span></button>
                <button class="side-filter-item" type="button" role="menuitemradio" aria-checked="false" data-sort="topic"><span data-i18n="session.sortTopic">名称</span></button>
              </div>
              <!-- 一键清理：历史会话攒久了要能一次清掉，不必一段一段删。
                   「清理旧的」保留置顶，「清空全部」连置顶一起清。 -->
              <div class="side-filter-group">
                <div class="side-filter-group-title" data-i18n="session.cleanupGroup">清理</div>
                <!-- 天数要插值，静态 data-i18n 写不了：这颗按钮的文案由
                     ui/sessions.ts 的 refreshCleanupLabels() 写。 -->
                <button class="side-filter-item" type="button" role="menuitem" data-cleanup="old"><span id="session-cleanup-old">清理 30 天前的会话</span></button>
                <button class="side-filter-item side-filter-item--danger" type="button" role="menuitem" data-cleanup="all"><span data-i18n="session.cleanupAll">清空全部会话</span></button>
              </div>
            </div>
          </div>
        </div>

        <!-- 批量操作条：只在多选模式下出现，平时不占位置。
             分两行：计数独占一行，下面两颗按钮各占一格。
             以前四样东西挤在一行，侧栏只有 239px，「已选 N 项」被三颗按钮
             压到 0 宽——用户看不见自己选了几项，也点不准「删除所选」。 -->
        <div class="side-bulk hidden" id="session-bulk">
          <div class="side-bulk-head">
            <span class="side-bulk-count" id="session-bulk-count"></span>
            <button class="side-bulk-exit" id="btn-session-select-exit" type="button"
              data-i18n="session.selectExit" data-i18n-aria-label="session.selectExit">退出多选</button>
          </div>
          <div class="side-bulk-actions">
            <button class="side-bulk-btn" id="btn-session-select-all" type="button" data-i18n="session.selectAll">全选</button>
            <button class="side-bulk-btn side-bulk-btn--danger" id="btn-session-delete-selected" type="button" data-i18n="session.deleteSelected">删除所选</button>
          </div>
        </div>

        <div class="side-scroll" id="session-list"></div>

        <div class="side-foot" id="side-foot">
          <button class="side-foot-profile" id="side-profile" type="button" aria-haspopup="menu" aria-expanded="false"
            data-i18n-aria-label="profile.openMenu"></button>
          <!-- 点头像/名牌弹出的身份菜单：改名与设置。
               直接进改名太突亢——头像的点击预期是「我的东西」，菜单给出两个都能预期的动作。 -->
          <div class="profile-menu hidden" id="profile-menu" role="menu">
            <button class="profile-menu-item" id="menu-open-archive" type="button" role="menuitem">
              ${icon('user')}
              <span data-i18n="profile.openArchive">我的档案</span>
            </button>
            <button class="profile-menu-item" id="menu-edit-name" type="button" role="menuitem">
              ${icon('pencil')}
              <span data-i18n="profile.editName">编辑名字</span>
            </button>
            <button class="profile-menu-item" id="menu-open-settings" type="button" role="menuitem">
              ${icon('settings')}
              <span data-i18n="nav.settings">设置</span>
            </button>
          </div>
        </div>

        <div class="side-resize" id="side-resize" role="separator" aria-orientation="vertical" tabindex="0" data-i18n-aria-label="side.resize" data-i18n-title="side.resize"></div>
      </aside>

      <main class="main">
        <header class="topbar">
          <div class="topbar-left" id="topbar-left"></div>
          <nav class="rail rail--horizontal viewtabs" id="viewtabs" role="tablist" data-i18n-aria-label="view.switcher"></nav>
          <div class="run-status">
            <button class="tb-btn" id="btn-drawer" type="button" aria-haspopup="true" aria-expanded="false"
              data-i18n-title="drawer.open" data-i18n-aria-label="drawer.open">${icon('panel-right')}</button>
            <span class="model-chip" id="model-chip" data-i18n="model.loading">模型加载中…</span>
            <span class="pill" id="state-pill" aria-live="polite" data-i18n="state.ready">就绪</span>
          </div>
        </header>

        <div class="startup-banner hidden" id="startup-banner" role="alert"></div>

        <div class="views">
          <section class="view view--practice" id="view-practice">
            <!-- 练习屏只有四层：
                 ① 情境条（谁在陪、这轮问什么、达标线、换人换情境）
                 ② 对话流（逐句批改内联在对应那句话下面）
                 ③ 输入区（模式行 / 输入框 / 工具行）
                 ④ 右侧抽屉（默认收起，唤出后看本轮汇总与逐句批改） -->
            <div class="practice">
              <div class="work">
                <header class="context-bar" id="context-bar">
                  <div class="ctx-role" id="role-switch">
                    <button class="ctx-role-btn" id="btn-role" type="button" aria-haspopup="true" aria-expanded="false" data-i18n-title="role.switchTitle" data-i18n-aria-label="role.switchLabel">
                      <span class="ctx-role-art" id="role-switch-art"></span>
                      <span class="ctx-role-name" id="role-switch-name"></span>
                      <span class="ctx-role-caret" id="role-switch-caret"></span>
                    </button>
                    <div class="role-popover hidden" id="role-popover" role="menu"></div>
                  </div>
                  <span class="ctx-sep" id="ctx-sep" aria-hidden="true"></span>
                  <h2 class="ctx-title" id="context-title"></h2>
                  <span class="ctx-score" id="context-score"></span>
                  <div class="ctx-actions">
                    <button class="ctx-btn" id="btn-switch-partner" type="button" data-i18n="context.switchPartner">换搭子</button>
                    <!-- 「换情境」弹场景选择器；「本轮详情」是另一件事（副标题与评分维度），
                         曾经两颗按钮都叫「换情境」，点开才发现是展开详情——名字和行为必须对上。 -->
                    <div class="ctx-scene" id="scene-switch">
                      <button class="ctx-btn" id="btn-switch-scene" type="button" aria-haspopup="true" aria-expanded="false" data-i18n="context.switchScene">换情境</button>
                      <div class="scene-popover hidden" id="scene-popover"></div>
                    </div>
                    <button class="ctx-btn ctx-btn--icon" id="btn-context-detail" type="button" aria-expanded="false" aria-controls="context-detail" data-i18n-title="context.detailTitle" data-i18n-aria-label="context.detailTitle">${icon('target')}</button>
                  </div>
                </header>

                <div class="context-detail hidden" id="context-detail"></div>

                <div class="messages" id="messages" data-mode="sheet"></div>

                <div class="composer-wrap" id="composer-wrap">
                  <div class="template-host" id="template-host"></div>
                  <!-- 起步入口条：常驻在输入框正上方。
                       这套入口以前只长在欢迎屏里，用户一开口就被对话流顶掉，
                       占位文案还让人「点上面的入口」，上面却空了。 -->
                  <div class="starter-strip" id="starter-strip"></div>
                  <div class="composer">
                    <!-- 第一行：这一屏在干什么——对话/写作 与 输入语言。
                         两者合成一行：它们都在回答「我现在要说什么」，拆成两行
                         会把输入框推离视线，也把工具行挤到屏幕外。 -->
                    <div class="composer-head">
                      <div class="mode-switch" id="mode-switch" role="radiogroup" data-i18n-aria-label="mode.label">
                        <button id="mode-coach" class="active" type="button" role="radio" aria-checked="true" data-i18n="mode.coach" data-i18n-title="mode.coachTip">陪练</button>
                        <button id="mode-writing" type="button" role="radio" aria-checked="false" data-i18n="mode.writing" data-i18n-title="mode.writingTip">写作</button>
                      </div>
                      <!-- 陪练与翻译已合并：只用目标语言还是母语输入之别，用一组轻量开关表达，
                           不再占一个模式位。写作模式下这一组决定草稿卡的动作是「润色」还是「翻译」。 -->
                      <div class="input-lang-switch" id="input-lang-switch" role="radiogroup" data-i18n-aria-label="inputlang.label">
                        <button id="inputlang-target" class="active" type="button" role="radio" aria-checked="true" data-i18n="inputlang.target" data-i18n-title="inputlang.targetTip">目标语言</button>
                        <button id="inputlang-native" type="button" role="radio" aria-checked="false" data-i18n="inputlang.native" data-i18n-title="inputlang.nativeTip">母语</button>
                      </div>
                      <span class="mode-hint" id="mode-hint"></span>
                    </div>
                    <textarea id="input" rows="1" data-i18n-placeholder="input.topicPlaceholder"></textarea>
                    <div class="composer-tools">
                      <!-- 工具收进一个下拉菜单，工具行上只留「更多」与「发送」：
                           五颗工具按钮在窄窗口里会折行，发送键被挤到第二行。 -->
                      <div class="tools-wrap">
                        <button class="tool-btn tools-toggle" id="btn-tools" type="button" aria-haspopup="menu" aria-expanded="false" data-i18n-title="tools.label" data-i18n-aria-label="tools.label">${icon('more')}</button>
                        <div class="tools-menu hidden" id="tools-menu" role="menu" data-i18n-aria-label="tools.label">
                          <button class="tools-item" id="btn-templates" type="button" role="menuitem" data-i18n-title="tools.templates" data-i18n-aria-label="tools.templates">${icon('template')}<span data-i18n="tools.templates">模板</span></button>
                          <button class="tools-item hidden" id="btn-mic" type="button" role="menuitem" data-i18n-title="tools.micTitle" data-i18n-aria-label="tools.micTitle" aria-pressed="false">${icon('mic')}<span data-i18n="tools.mic">语音</span></button>
                          <button class="tools-item" id="btn-speak" type="button" role="menuitem" data-i18n-title="tools.speakTitle" data-i18n-aria-label="tools.speakTitle" aria-pressed="false">${icon('volume')}<span data-i18n="tools.speak">朗读</span></button>
                          <button class="tools-item" id="btn-dict" type="button" role="menuitem" data-i18n-title="dict.open" data-i18n-aria-label="dict.open">${icon('book')}<span data-i18n="tools.dict">查词</span></button>
                          <!-- 写作模式专属：整篇批改。只在有已采用的正文时出现。 -->
                          <button class="tools-item hidden" id="btn-article" type="button" role="menuitem" data-i18n-title="article.reviewTip" data-i18n-aria-label="article.review">${icon('check')}<span data-i18n="article.review">批改这篇</span></button>
                        </div>
                      </div>
                      <button class="send" id="btn-send" data-i18n-title="send.title" data-i18n-aria-label="send.label">${icon('send')}</button>
                    </div>
                  </div>
                </div>
              </div>

              <aside class="drawer hidden" id="drawer" aria-label="批改">
                <div class="drawer-head">
                  <h3 class="drawer-title" data-i18n="grade.title">批改</h3>
                  <span class="drawer-line" id="grade-line"></span>
                  <button class="icon-btn" id="btn-close-drawer" type="button" data-i18n-aria-label="drawer.close">${icon('close')}</button>
                </div>
                <div class="drawer-body" id="grade-body"></div>
              </aside>
            </div>
          </section>

          <section class="view view--review hidden" id="view-review">
            <div class="review-view" id="review-view"></div>
          </section>

          <section class="view view--growth hidden" id="view-growth">
            <div class="growth" id="growth"></div>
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
  mountViewNav();
  mountSideBrand();
}

/**
 * 侧栏顶部的品牌块：茶话泡符号 + SoloLexis 字标 + 场景副标题。
 *
 * 组合规则见 brand/BRAND.md §6 / §7.3：
 * - 符号用**紧凑版**（两条杠，40px）：40px 落在 §7.1 的 20–48px 档，
 *   完整版（三条杠）留给 ≥48px 的场合（应用图标、印刷物料）；
 * - 字样在符号右侧（横排），基线与气泡本体底沿对齐；
 * - 符号本体右缘到字样左缘的间距 = 2.6 × 首条线宽。
 * 字样的几何唯一权威是 `brand/sololexis-lockup.svg`，界面内联版
 * `frontend/src/ui/brand-wordmark.ts` 与它逐字一致（check-brand.mjs 会校验）。
 *
 * 颜色走 CSS 变量，深浅主题自动跟随：符号是 `--brand-mark` / `--brand-mark-bar`，
 * 字样是当前文字色（`--text`）。
 */
function mountSideBrand(): void {
  const host = byId('side-brand-lockup');
  if (!host) return;
  // 固定紧凑版：侧栏再窄，整块等比缩，缩出来仍在紧凑版的尺寸区间内。
  host.innerHTML = brandLockup('compact');
}

/**
 * 输入区上方的常驻起步入口条。
 *
 * 三个入口：主行动「开始写一句」、三级里的「照着写一句」与「随便写写」。
 * 「开始写一句」填的就是三级里「回答一问」那道起步问句——
 * 同一件事不再摆第二颗按钮，两个按钮做同一件事就是冗余。
 *
 * 写作模式不摆：它写的是一篇文章，没有「先说一句」这回事。
 */
export function renderStarterStrip(): void {
  const host = byId('starter-strip');
  if (!host) return;
  host.replaceChildren();
  if (store.mode === 'writing') {
    host.classList.add('hidden');
    return;
  }
  host.classList.remove('hidden');

  // 主行动：填一道起步问句过去——一个问题最容易被接过话去，比空输入框好开口。
  // 提示里带上「回答一问」：预填进去的是一道问题，不说明用户会以为要自己出题。
  const cta = el('button', 'starter-cta');
  cta.type = 'button';
  cta.append(el('span', undefined, t('start.cta')));
  cta.title = `${t('start.answer')} · ${t('start.ctaHint')}`;
  cta.addEventListener('click', () => fillStarter('answer'));
  host.append(cta);

  // 三级入口里剩下的两级：照着写一句（有人领着写）、随便写写（自己写）。
  for (const level of ['shadow', 'free'] as StarterLevel[]) {
    const chip = el('button', 'starter-chip');
    chip.type = 'button';
    chip.append(el('span', undefined, t(STARTER_LABEL_KEY[level])));
    chip.title = t(STARTER_HINT_KEY[level]);
    chip.addEventListener('click', () => fillStarter(level));
    host.append(chip);
  }
}

/** 把某一级的起步话填进输入框并聚焦；自由对话留空，只给焦点。 */
function fillStarter(level: StarterLevel): void {
  fillComposer(starterText(level, t));
}

/**
 * 往输入框里写一段话并聚焦。
 *
 * 输入框只有这一处，填它的地方也只有这一处：话题 chip、情境任务、回访、
 * 起步入口条都从这里走，免得各写一套「赋值 + 撑高 + 聚焦 + 刷新发送态」。
 */
export function fillComposer(text: string): void {
  const input = byId<HTMLTextAreaElement>('input');
  input.value = text;
  input.style.height = 'auto';
  input.style.height = `${Math.min(input.scrollHeight, 160)}px`;
  input.focus();
  updateSendState();
}

/**
 * 一级导航：练习 / 复盘 / 成长 / 设置。
 *
 * 与设置页内轨、侧栏筛选入口共用 `ui/nav.ts` 的 rail 组件：
 * 同一个产品里只有一套导航语言，用户不用每处重新学一遍。
 */
function mountViewNav(): void {
  const nav = byId('viewtabs');
  nav.replaceChildren(
    ...Array.from(
      rail(
        [
          { id: 'practice', label: t('nav.practice'), labelKey: 'nav.practice', icon: 'chat', controls: 'view-practice' },
          { id: 'review', label: t('nav.review'), labelKey: 'nav.review', icon: 'history', controls: 'view-review' },
          { id: 'growth', label: t('nav.growth'), labelKey: 'nav.growth', icon: 'chart', controls: 'view-growth' },
          { id: 'settings', label: t('nav.settings'), labelKey: 'nav.settings', icon: 'settings', controls: 'view-settings' },
        ],
        { direction: 'horizontal', label: t('view.switcher'), active: 'practice' },
      ).childNodes,
    ),
  );
  bindRail(nav, (id) => {
    document.dispatchEvent(new CustomEvent('sololexis:view', { detail: id }));
  });
}

/**
 * 情境条常驻的角色切换器。
 *
 * 换角色是高频操作（换人=换语气+话题），不能只在欢迎页出现。
 * 这里是「当前角色的脸 + 名」，点开弹出整排选择器，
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
    toggleRolePopover();
  });

  // 情境条上的「换搭子」与脸按钮指向同一个弹出层。
  byId('btn-switch-partner')?.addEventListener('click', (event) => {
    event.stopPropagation();
    toggleRolePopover(true);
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

/** 开合角色弹出层；`open` 为真时只开不关。 */
export function toggleRolePopover(open?: boolean): void {
  const pop = byId('role-popover');
  const btn = byId('btn-role');
  if (!pop || !btn) return;
  const next = open ?? pop.classList.contains('hidden');
  pop.classList.toggle('hidden', !next);
  btn.setAttribute('aria-expanded', String(next));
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
  // 写作没有陪练对象：情境条里的角色徽章与「换搭子」一起收起来。
  byId('role-switch').classList.toggle('hidden', writing);
  byId('btn-switch-partner').classList.toggle('hidden', writing);
  // 写作是写一篇文章，不存在「练哪个情境」，情境选择器一起收起来。
  byId('scene-switch').classList.toggle('hidden', writing);
  byId('ctx-sep').classList.toggle('hidden', writing);
  // 输入语言开关写作模式也显示：母语草稿→翻译、目标语言草稿→润色，
  // 两种动作共用同一段文章，切换不丢已采用的段落。
  renderModeHint();
  // 起步入口条跟着模式走：写作是写一篇文章，没有「先说一句」。
  renderStarterStrip();
  // 批改抽屉是写作模式的落点：切回对话就收起来，别让同一份批改摆两遍。
  syncDrawerButton();
  renderGoal();
  renderHeader();
}

/** 输入区模式的固定顺序；界面上按这个顺序摆，切换时也按它遍历。
 *  翻译已并入对话（作为输入语言），写作是独立模式。 */
export const MODES: Mode[] = ['coach', 'writing'];

const INPUT_LANG_KEY = 'sololexis.inputLang';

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
  bindProfileMenu();
  renderAwards();
}

export function renderHeader(): void {
  byId('topic-title').textContent = store.session?.topic ?? t('top.defaultTitle');
  renderContextBar();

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
 * 情境条：这一轮在跟谁练、问什么、达标线多少。
 *
 * 以前这里是「任务卡」一行 + 「目标行」一行，两行常驻占掉屏幕上四分之一。
 * 现在合成一行：角色徽章 + 陪练名 + 任务标题 + 达标线胶囊 + 两个动作。
 * 副标题与评分维度收进「本轮详情」的展开区——新手看不到，老手点开就有。
 */
/**
 * 当前会话对应的情境；不是从情境开的会话就是 undefined。
 *
 * 情境条用它显示场景名，「本轮详情」用它显示任务正文。
 */
function activeScenario(): Scenario | undefined {
  const id = store.activeScenario;
  if (!id) return undefined;
  return SCENARIOS.find((s) => s.id === id);
}

/**
 * 情境条的重画入口：模式、输入语言、角色、情境变了都要调它。
 */
function renderContextBar(): void {
  const title = byId('context-title');
  if (!title) return;

  const writing = store.mode === 'writing';
  const scenario = activeScenario();
  if (writing) {
    title.textContent = store.session?.topic ?? t('writing.articleTopic');
  } else if (scenario) {
    // 情境会话：标题写场景名（「茶水间闲聊」），不写一长串任务正文。
    // 任务正文在「本轮详情」里，用户要读随时能读。
    title.textContent = t(scenario.sceneKey);
  } else if (store.session) {
    title.textContent = store.snapshot?.prompt?.trim() || store.session.topic;
  } else {
    title.textContent = t('task.title.idle');
  }

  // 达标线胶囊：只在「有会话、陪练、目标语言输入」时出现——
  // 别的组合下这个数字没有意义（翻译不打分，写作评的是整篇）。
  const pill = byId('context-score');
  const limits = thresholds(store.config);
  const showScore = !writing && !!store.session && store.inputLang === 'target';
  pill.classList.toggle('hidden', !showScore);
  if (showScore) pill.textContent = t('goal.pass', { score: limits.confirm });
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
 * 一级视图互斥的纯 DOM 切换：练习 / 复盘 / 成长 / 设置。
 *
 * 只动容器与顶栏导航的 active 态，不做任何数据刷新——数据刷新由调用方
 * 按视图类型补上（app.ts 的 switchView、sessions.ts 打开会话回到练习）。
 * 放在 shell 里而不是 app 里，是为了让 sessions.ts 也能调用而不形成循环引用。
 *
 * 四者同一层级但尺度不同：练习是这一轮，复盘是这一段会话，
 * 成长是全部历史，设置为全局配置。
 */
export function applyViewDom(next: View): void {
  store.view = next;
  const views = ['practice', 'review', 'growth', 'settings'] as const;
  for (const id of views) {
    byId(`view-${id}`).classList.toggle('hidden', id !== next);
  }
  selectRail(byId('viewtabs'), next);
  // 批改抽屉只在写作模式的练习视图里有意义：别的视图没有「这一轮」可批，
  // 对话模式的批改就地贴在句子下面，不需要另开一栏。
  syncDrawerButton();
  syncComposerVisibility();
}

/** 输入区只在练习视图里出现：别的视图用不上，别白占一屏。 */
function syncComposerVisibility(): void {
  const wrap = byId('composer-wrap');
  if (!wrap) return;
  wrap.classList.toggle('hidden', store.view !== 'practice');
}

/** 打开会话 / 新建会话时回到练习视图：侧栏、错题行跳回、模式切换都会用到。 */
export function showChatView(): void {
  applyViewDom('practice');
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
 * 情境详情：副标题、评分维度、已尝试次数。
 *
 * 这些话以前常驻在情境卡下面，现在收进「换情境」的展开区：
 * 新手首屏不必先读一遍打分标准，练起来之后点开就有。
 */
export function renderGoal(): void {
  const box = byId('context-detail');
  if (!box) return;
  box.replaceChildren();
  const dims = store.config?.correction?.rubric.dimensions ?? [];
  const dimsText =
    dims.map((d) => dimensionLabel(d.name)).join(' / ') || t('goal.dimsFallback');
  const limits = thresholds(store.config);

  // 一行说明：这一轮是什么（第几轮 / 写作第几段 / 还没开始）。
  const kicker = el('div', 'ctx-kicker');
  const round = store.snapshot?.round ?? 1;
  if (store.mode === 'writing') {
    kicker.textContent = t('task.kicker.writing', { n: store.articleParagraphs.length });
  } else if (store.session) {
    kicker.textContent = t('task.kicker.round', { n: round });
  } else {
    kicker.textContent = t('task.kicker.idle');
  }
  box.append(kicker);

  const body = el('div', 'ctx-detail-body');

  // 情境会话：把任务正文摆出来——它是这一轮要说的那句话，
  // 情境条只写场景名，正文收在这里。
  const scenario = activeScenario();
  if (scenario && store.mode !== 'writing') {
    body.append(el('span', 'ctx-task', taskFor(scenario, store.config?.app?.language ?? 'en')));
  }

  // Writing has no score or partner: the detail only states how a draft becomes body text.
  // 「写作」由上面的情境条说过了，这里不再复述模式名。
  if (store.mode === 'writing') {
    body.append(
      el(
        'span',
        undefined,
        store.inputLang === 'native'
          ? t('writing.goalTranslateNote', { target: languageName(store.config?.app?.language) })
          : t('writing.goalNote'),
      ),
    );
    box.append(body);
    return;
  }

  // 母语输入（翻译）不打分，而且它有一句更该被看见的说明：谁说什么语言。
  if (store.mode === 'coach' && store.inputLang === 'native') {
    body.append(el('span', undefined, t('mode.translate')));
    body.append(el('span', 'sep', '·'));
    body.append(
      el(
        'span',
        undefined,
        t('goal.translateNote', { target: languageName(store.config?.app?.language) }),
      ),
    );
    box.append(body);
    return;
  }

  if (!store.session) {
    // 新手首屏只给一句轻引导，规则后置：不摆「评分维度 / 语法 / 用词地道性…」——
    // 还没开口就先讲打分标准会劝退，也会和欢迎页的说明重复。
    // 维度清单在练起来之后（有 session 的分支）才出现，那时它才有意义。
    body.append(el('span', undefined, t('goal.beforeStart')));
    box.append(body);
    return;
  }

  body.append(el('span', undefined, t('goal.target')));
  body.append(el('b', undefined, t('goal.answer', { lang: languageName(store.config?.app?.language) })));
  body.append(el('span', 'sep', '·'));
  body.append(el('b', undefined, t('goal.pass', { score: limits.confirm })));
  body.append(el('span', 'sep goal-dim-sep', '·'));
  body.append(el('span', 'goal-dims', t('goal.dims', { dims: dimsText })));
  if (store.snapshot && store.snapshot.attempts > 0) {
    body.append(el('span', 'sep', '·'));
    body.append(
      el(
        'span',
        undefined,
        t('goal.attempted', { n: store.snapshot.attempts, max: limits.max }),
      ),
    );
  }
  box.append(body);
}

/**
 * 「本轮详情」展开区的开合。
 *
 * 展开区里是本轮的任务正文与评分维度——平时不占高度，想看的人点一下就有。
 * 这颗按钮以前叫「换情境」，和真正的换情境挤在同一颗按钮上，
 * 名字对不上行为；现在它有自己的图标按钮与自己的名字。
 */
export function setContextDetailOpen(open: boolean): void {
  byId('context-detail').classList.toggle('hidden', !open);
  byId('btn-context-detail').setAttribute('aria-expanded', String(open));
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
    localStorage.setItem('sololexis.autoSpeak', '0');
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
