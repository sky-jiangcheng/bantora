/**
 * SoloLexis 桌面聊天界面的装配层。
 *
 * 这里只做三件事：持有共享状态、绑定事件、把各视图接到后端命令上。
 * 业务规则不在这里：打分/判定/落库全在 Rust core，UI 只负责呈现与调用命令。
 */
import { api, desktopReady, onChatReset, onToken, onTts } from './bridge';
import { createBrowserTts } from './tts/browser';
import { applyI18n, getLang, loadLang, setLang, t, type Lang } from './i18n';
import { el, byId } from './lib/dom';
import { langOfUiLanguage, UI_LANGUAGE_BY_LANG } from './lib/locale';
import type { Mode, View } from './lib/types';
import { store } from './state/store';
import { showToast } from './ui/toast';
import {
  applyInputLang,
  applyMode,
  applyTheme,
  applyViewDom,
  bindAutoCollapse,
  bindSideResize,
  loadInputLang,
  loadSideWidth,
  loadTheme,
  MODES,
  INPUT_LANGS,
  mountShell,
  refreshRoleSwitch,
  renderGoal,
  renderHeader,
  renderModel,
  renderStarterStrip,
  setCollapsed,
  setContextDetailOpen,
  setDrawerOpen,
  setSideWidth,
  setTheme,
  setToolsOpen,
  toggleDrawer,
  updateSendState,
} from './ui/shell';
import { reviewArticle } from './ui/article';
import { errorMessage, refreshWritingActions, showWelcome, system, TEMPLATES } from './ui/messages';
import { renderTimeline } from './ui/timeline';
import {
  ACTIVE_KEY,
  bindSessionBulkActions,
  bindSessionFilterMenu,
  loadSortMode,
  openSession,
  refreshCleanupLabels,
  refreshSessions,
  renderSessions,
} from './ui/sessions';
import { newSession, send, startWritingSession } from './ui/coach';
import { mountScenarioSwitch, renderScenarioPicker } from './ui/scenario-switch';
import {
  mountGrowth,
  openGrowth,
  refreshGrowth,
  switchGrowthTab,
} from './ui/growth';
import {
  closeSettings,
  leaveSettings,
  mountSettingsPanel,
  openMemoryArchive,
  openSettings,
  refreshLangPreviewInSettings,
  refreshRoleCard,
} from './ui/settings';
import { providerBaseUrl, setProviderInfos } from './lib/labels';
import { renderMic, setMicState, toggleMic } from './ui/voice';
import { copyLan, renderLan, toggleLan } from './ui/lan';
import { refreshCoachLabels, refreshRolePickers, setRoleInfos } from './ui/roles';
import { refreshAwards, refreshProfileBlocks, renderAwards } from './ui/family';
import {
  bindSelectionLookup,
  dictionaryOpen,
  mountDictionary,
  refreshDictionary,
  toggleDictionary,
} from './ui/dictionary';
import { closeReview, refreshReview } from './ui/review';
import { refreshAssessment } from './ui/assessment';
import { catchUpScores } from './ui/grading';
import { refreshGradePanel } from './ui/review-panel';
import { catchUpMemories } from './ui/memory';
import { markAppOpen, markResay, markUseful, markFeedbackShown } from './lib/telemetry';
import { setFeedbackHooks } from './ui/messages';

// --- 视图切换 ---------------------------------------------------------------

/**
 * 一级视图互斥切换：练习 / 复盘 / 成长 / 设置。
 *
 * 四个视图共用顶栏的导航与状态；切走时各自隐藏自己的容器与输入区，
 * 导航 tab 的 active 态在 shell 的 applyViewDom 里统一维护，避免散落各处。
 */
function switchView(next: View): void {
  applyViewDom(next);
  if (next === 'growth') void openGrowth();
  if (next === 'review') renderTimeline();
}

/**
 * 切换输入模式。
 *
 * 对话模式里「目标语言 / 母语」由输入语言开关负责，互相切换不换会话、不丢上下文；
 * 这里只在「对话 ↔ 写作」之间切换。写作是一段独立会话（一篇文章），切进去时
 * 恢复那一段最近的历史；没有就开一段新的空对话。
 */
async function switchMode(next: Mode): Promise<void> {
  if (next === store.mode) return;
  if (store.busy) {
    // 上一轮还在批改时切模式同样会被静默吞掉，给个回声。
    showToast(t('toast.busy'));
    return;
  }
  applyMode(next);
  // 批改栏的内容按模式分家：对话看逐句分，写作看整篇分。换模式就换一栏。
  void refreshGradePanel();
  try {
    const sessions = await api.listSessions(1, 'recent', next);
    const target = sessions[0];
    if (target) {
      await openSession(target);
      // 真的换过去了才收工；否则回落成一段新的空对话。
      if (store.session?.id === target.id) return;
    }
  } catch {
    // 取不到历史就当没有：下面开一段新的。
  }
  await newSession();
}

function showTemplates(): void {
  const host = byId('template-host');
  if (!host) return;
  const existing = host.querySelector('.template-row');
  if (existing) {
    existing.remove();
    return;
  }
  const row = el('div', 'template-row');
  for (const topic of TEMPLATES) {
    const chip = el('button', 'chip', topic);
    chip.type = 'button';
    chip.addEventListener('click', () => {
      const input = byId<HTMLTextAreaElement>('input');
      input.value = topic;
      input.focus();
      updateSendState();
    });
    row.append(chip);
  }
  host.append(row);
}

/** 切换界面语言后立即重绘所有动态区域，无需刷新页面。 */
export function switchLang(lang: Lang): void {
  if (lang === getLang()) return;
  setLang(lang);
  applyI18n();
  applyTheme();
  // 只是把当前状态重画一遍（图标/提示语），不代表用户改了偏好，别写回存储。
  setCollapsed(store.collapsed, false);
  renderHeader();
  renderGoal();
  renderSessions();
  renderTimeline();
  renderModel();
  renderMic();
  setMicState(store.micState);
  renderLan();
  renderAwards();
  updateSendState();

  // 动态拼出来的节点不受 applyI18n 管，得手动重来一遍，
  // 否则英文界面里会留着中文的角色名与个人信息。
  refreshProfileBlocks();
  refreshRolePickers();
  refreshRoleSwitch();
  refreshCoachLabels();
  refreshRoleCard();
  refreshLangPreviewInSettings();
  refreshDictionary();
  refreshGrowth();
  // 起步入口条也是运行时拼的：文案得跟着界面语言重画一遍。
  renderStarterStrip();
  // 「清理 N 天前」这条菜单带天数插值，切语言时要重写。
  refreshCleanupLabels();
  // 场景选择器是动态拼的：场景名与说明都跟着界面语言走，得重画一遍。
  renderScenarioPicker();

  // 欢迎页没有历史消息，可以随语言重绘；已追加的消息保持原样。
  if (document.querySelector('.welcome')) showWelcome();
}

/**
 * 启动时的模型连通性预检。
 *
 * 只探 TCP：不打模型接口、不花额度，也不会把「自定义端点不支持 /models」误判成故障。
 * 连不上就挂一条横幅，并给一个直达设置的口子——本地优先的产品里，
 * 模型不可达等于整个练习不可用，这件事必须发生在用户开口之前。
 */
async function warnIfModelUnreachable(): Promise<void> {
  if (!desktopReady) return;
  const banner = byId('startup-banner');
  banner.querySelector('[data-model-warning]')?.remove();

  const cfg = store.config;
  if (!cfg) return;
  const baseUrl = cfg.model.base_url || providerBaseUrl(cfg.model.provider ?? 'custom');
  if (!baseUrl) return;
  let reachable = true;
  try {
    reachable = await api.probeEndpoint(baseUrl);
  } catch {
    return; // 探测本身失败不代表模型不可用，安静放过。
  }
  if (reachable) {
    banner.classList.toggle('hidden', banner.childElementCount === 0);
    return;
  }
  const row = el('div', 'startup-warning');
  row.dataset.modelWarning = '1';
  row.append(
    el('span', undefined, t('model.unreachable', { url: baseUrl })),
  );
  const btn = el('button', 'startup-warning-action', t('action.openSettings'));
  btn.type = 'button';
  btn.addEventListener('click', () => openSettings());
  row.append(btn);
  banner.append(row);
  banner.classList.remove('hidden');
}

// --- 事件绑定 ---------------------------------------------------------------

function bindShellEvents(): void {
  // 保存设置后端点可能变化：重新探测并替换旧横幅，避免拿旧 URL 误导用户。
  window.addEventListener('sololexis:settings-saved', () => void warnIfModelUnreachable());
  byId('btn-collapse').addEventListener('click', () => setCollapsed(!store.collapsed));
  byId('btn-dict').addEventListener('click', () => toggleDictionary());
  // 顶栏模型芯片是运行状态的一部分：点一下直达设置的「模型连接」，不用自己找路。
  byId('model-chip').addEventListener('click', () => openSettings('model'));
  // 批改抽屉：默认收起，顶栏这颗按钮唤出。
  byId('btn-drawer').addEventListener('click', toggleDrawer);
  byId('btn-close-drawer').addEventListener('click', () => setDrawerOpen(false));
  // 「换情境」：弹出场景选择器，挑中即换掉这一轮练什么。
  mountScenarioSwitch();
  // 「本轮详情」：副标题与评分维度，平时不占高度。
  byId('btn-context-detail').addEventListener('click', () => {
    setContextDetailOpen(byId('context-detail').classList.contains('hidden'));
  });

  // 工具菜单：点开是一张弹出菜单，工具行上只留「更多」与「发送」。
  byId('btn-tools').addEventListener('click', (event) => {
    event.stopPropagation();
    setToolsOpen(byId('tools-menu').classList.contains('hidden'));
  });
  // 点菜单外面就收起：弹出层不能靠再次点击同一颗按钮才能关掉。
  document.addEventListener('mousedown', (event) => {
    const menu = byId('tools-menu');
    if (menu.classList.contains('hidden')) return;
    if (menu.parentElement?.contains(event.target as Node)) return;
    setToolsOpen(false);
  });
  // 菜单项点完即收；开关型（语音、朗读）保持开着，让用户看清当前状态。
  byId('tools-menu').addEventListener('click', (event) => {
    const item = (event.target as HTMLElement).closest<HTMLElement>('.tools-item');
    if (!item) return;
    if (item.hasAttribute('aria-pressed')) return;
    setToolsOpen(false);
  });
  byId('btn-templates').addEventListener('click', showTemplates);
  // 作文批改：整篇打分，与逐句评分是两条链路。
  byId('btn-article').addEventListener('click', () => void reviewArticle());
  byId('btn-mic').addEventListener('click', () => void toggleMic());
  byId('btn-lan-start').addEventListener('click', () => void toggleLan(true));
  byId('btn-lan-stop').addEventListener('click', () => void toggleLan(false));
  byId('btn-lan-copy').addEventListener('click', () => void copyLan());
  byId('btn-speak').addEventListener('click', () => {
    store.autoSpeak = !store.autoSpeak;
    byId('btn-speak').classList.toggle('on', store.autoSpeak);
    byId('btn-speak').setAttribute('aria-pressed', String(store.autoSpeak));
    localStorage.setItem('sololexis.autoSpeak', store.autoSpeak ? '1' : '0');
  });
}

function bindSessionEvents(): void {
  byId('btn-send').addEventListener('click', () => void send());
  byId('btn-new').addEventListener('click', () => void newSession());

  byId<HTMLInputElement>('session-search').addEventListener('input', () => {
    window.clearTimeout(store.searchTimer);
    store.sessionLimit = 50;
    store.searchTimer = window.setTimeout(() => void refreshSessions(), 180);
  });

  // 排序与筛选收进侧栏那颗「筛选」按钮的弹出菜单。
  bindSessionFilterMenu();
  bindSessionBulkActions();

  document.addEventListener('click', () => {
    document.querySelectorAll('.row-menu:not(.hidden)').forEach((n) => n.classList.add('hidden'));
    document
      .querySelectorAll('.row-more[aria-expanded="true"]')
      .forEach((n) => n.setAttribute('aria-expanded', 'false'));
  });
}

function bindModalEvents(): void {
  // 设置已提升为一级视图，入口在顶栏导航，不再有独立按钮；
  // 备份等设置内的按钮由 settings.ts 自己绑定，这里不重复绑，避免双触发。

  byId('btn-close-review').addEventListener('click', closeReview);
  byId('btn-refresh-review').addEventListener('click', () => void refreshReview());
  byId('review-mask').addEventListener('click', (e) => {
    if (e.target === byId('review-mask')) closeReview();
  });
}

function bindViewEvents(): void {
  // 一级导航：练习 / 复盘 / 成长 / 设置。
  // 导航本身由 ui/nav.ts 的 rail 组件绘制，它只发一个「切到哪一级」的意图，
  // 真正切视图的判断放在这里（设置页有未保存改动的守卫）。
  document.addEventListener('sololexis:view', (event) => {
    const next = (event as CustomEvent<string>).detail as View;
    if (next === 'settings') {
      openSettings();
      return;
    }
    // 从设置切走时先过脏状态守卫：改了没保存就走不了，避免静默丢改动。
    if (store.view === 'settings' && !leaveSettings()) return;
    switchView(next);
  });
  // 侧栏身份菜单「我的档案」：直接落到设置里的记忆卡（练习分区）。
  // 设置页内部处理分区切换与滚动，这里只负责进入设置视图。
  document.addEventListener('sololexis:archive', () => {
    openMemoryArchive();
  });
  for (const mode of MODES) {
    byId(`mode-${mode}`).addEventListener('click', () => void switchMode(mode));
  }
  // 输入语言：目标语言 / 母语。切换不换会话、不丢上下文；
  // 写作模式下它同时决定草稿卡的动作是「润色」还是「翻译」。
  for (const lang of INPUT_LANGS) {
    byId(`inputlang-${lang}`).addEventListener('click', () => {
      applyInputLang(lang);
      refreshWritingActions();
      // 还没开口时欢迎页的开场文案也随语言变（母语用「说你会的，练你要的」；
      // 写作里母语用「把母语草稿译成目标语言」）；已有会话时不重画欢迎页，保留当前对话。
      if (!store.session && store.view === 'practice') showWelcome();
    });
  }
}

function bindKeyboardEvents(): void {
  const input = byId<HTMLTextAreaElement>('input');
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void send();
    }
  });
  input.addEventListener('input', () => {
    input.style.height = 'auto';
    input.style.height = `${Math.min(input.scrollHeight, 160)}px`;
    updateSendState();
  });

  document.addEventListener('keydown', (e) => {
    // 设置已提升为一级视图，开合看视图容器，不再看模态遮罩。
    const settingsOpen = !byId('view-settings').classList.contains('hidden');
    const reviewOpen = !byId('review-mask').classList.contains('hidden');
    if (reviewOpen && e.key === 'Escape') {
      closeReview();
      return;
    }
    if (settingsOpen && e.key === 'Escape') {
      closeSettings();
      return;
    }
    // 查词面板是抽屉：开着的时候 Esc 是唯一不用挪鼠标的关法。
    if (e.key === 'Escape' && dictionaryOpen()) {
      toggleDictionary(false);
      return;
    }
    if (settingsOpen && e.key === 'Tab') {
      const nodes = Array.from(
        byId('settings-root').querySelectorAll<HTMLElement>('select, input, button'),
      ).filter((node) => !node.hasAttribute('disabled') && node.offsetParent !== null);
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first?.focus();
      }
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 't') {
      e.preventDefault();
      void newSession();
    }
  });
}

function bindEvents(): void {
  bindShellEvents();
  bindSessionEvents();
  bindModalEvents();
  bindViewEvents();
  bindKeyboardEvents();
}

// --- 启动 -------------------------------------------------------------------

async function boot(): Promise<void> {
  // 首练闭环埋点：记一次启动，并把反馈卡上的三个动作接到本地埋点。
  // 全部只写本机 localStorage，不上报。
  markAppOpen();
  setFeedbackHooks({
    onResay: markResay,
    onUseful: markUseful,
    onFeedback: markFeedbackShown,
  });
  setTheme(loadTheme());
  setLang(loadLang());
  applyTheme();
  mountShell();
  mountSettingsPanel();
  mountDictionary();
  mountGrowth();
  bindSelectionLookup();
  applyI18n();
  applyTheme();
  // 侧栏宽度：先落回上次的位置，再绑拖拽，起点才对得上。
  setSideWidth(loadSideWidth(), false);
  bindSideResize();
  store.sortMode = loadSortMode();
  const storedSide = localStorage.getItem('sololexis.sidebarCollapsed');
  // 首次启动且窗口窄：先自动折叠，但**不写回偏好**——
  // 否则「在窄窗口开一次」会把侧栏永久藏起来，之后换宽窗口也回不来。
  setCollapsed(
    storedSide === '1' ? true : storedSide === '0' ? false : window.innerWidth < 900,
    false,
  );
  bindAutoCollapse();
  store.autoSpeak = localStorage.getItem('sololexis.autoSpeak') === '1';
  byId('btn-speak').classList.toggle('on', store.autoSpeak);
  byId('btn-speak').setAttribute('aria-pressed', String(store.autoSpeak));
  applyMode('coach');
  applyInputLang(loadInputLang());
  // 批改栏先画出来：还没有会话时它是「先说一句」的空态。
  // 不等数据——空态不需要任何请求。
  void refreshGradePanel();

  bindEvents();
  // 设置页切换界面语言时由设置模块派发事件，这里统一处理重绘。
  document.addEventListener('sololexis:ui-lang', (e) => {
    const lang = (e as CustomEvent<string>).detail as Lang;
    switchLang(lang);
    // 界面语言也是「小译 / 点评 / 复盘」的说话语言：同步落盘，CLI 与提示词立刻跟上。
    if (desktopReady) {
      void api.saveUiLanguage(UI_LANGUAGE_BY_LANG[lang]).catch(() => {
        /* 落盘失败不影响界面切换 */
      });
    }
  });
  // 换陪练对象：重绘欢迎页与顶栏，让新角色立刻可见。
  document.addEventListener('sololexis:role-change', () => {
    renderHeader();
    refreshRoleSwitch();
    if (document.querySelector('.welcome')) showWelcome();
  });
  // P2-1：切换角色时给出「为什么推荐这个人」的理由（用途 + 语气）。
  // 在设置页切换时理由要就地可见——写进练习视图的 #messages 用户根本看不到。
  document.addEventListener('sololexis:role-reason', (e) => {
    const reason = (e as CustomEvent<string>).detail;
    if (!reason) return;
    // 理由就地展示，绝不往对话流插 system()——system() 会销毁欢迎页。
    // 三个落点：设置页、欢迎页、对话中（此时确实开新回合，才用 system）。
    if (store.view === 'settings') {
      const note = byId('settings-role-note');
      if (note) {
        note.textContent = reason;
        note.classList.remove('sr-only');
        note.classList.add('role-reason-note');
      }
    } else if (document.querySelector('.welcome')) {
      // 欢迎页已由 sololexis:role-change 重建，新角色的用途/语气已就地显示，
      // 这里不重复写、更不能用 system()（会销毁欢迎页）。留空即是正确处理。
    } else {
      system(reason);
    }
  });
  // 评估卡的「按这个练」：切到写作模式，按推荐话题开一篇新文章。
  // 模式切换牵涉会话恢复、批改栏、输入区，只在这里做一份，评估卡只管发意图。
  document.addEventListener('sololexis:practice-writing', (event) => {
    const topic = (event as CustomEvent<{ topic?: string }>).detail?.topic?.trim();
    if (!topic) return;
    void (async () => {
      switchView('practice');
      if (store.mode !== 'writing') await switchMode('writing');
      await startWritingSession('', topic);
    })();
  });
  // 复盘页的「看全局」：切到成长视图并落在练习趋势。
  // 复盘讲的是这一段会话，成长讲的是全部——两者各说各的，但要能一键互通。
  document.addEventListener('sololexis:growth-progress', () => {
    switchView('growth');
    switchGrowthTab('progress');
  });
  window
    .matchMedia('(prefers-color-scheme: dark)')
    .addEventListener('change', () => {
      if (store.theme === 'system') applyTheme();
    });

  if (desktopReady) {
    const tts = createBrowserTts();
    void onToken((delta) => {
      const target = store.streamTarget;
      if (!target) return;
      if (target.classList.contains('typing')) {
        target.classList.remove('typing');
        target.replaceChildren();
      }
      target.textContent = (target.textContent ?? '') + delta;
      const box = byId('messages');
      box.scrollTop = box.scrollHeight;
    });
    void onChatReset(() => {
      // 后端判定这段说成了中文，要重来一次：先把已经显示的半句清掉。
      const target = store.streamTarget;
      if (!target) return;
      target.textContent = '';
      const box = byId('messages');
      box.scrollTop = box.scrollHeight;
    });
    void onTts((req) => tts.speak(req));
  }

  showWelcome();
  renderHeader();
  renderGoal();

  if (!desktopReady) {
    renderModel();
    renderMic();
    return;
  }

  // 供应商注册表由后端下发；取不到就用界面里的兜底表，不阻断启动。
  try {
    setProviderInfos(await api.listProviders());
  } catch {
    /* 保留兜底表 */
  }

  // 角色注册表同理：谁在跟你说话、什么关系、可以聊什么。
  try {
    setRoleInfos(await api.listRoles());
    // 欢迎页先于注册表渲染，这里补一次——否则开场话题会停在兜底模板上。
    if (document.querySelector('.welcome')) showWelcome();
  } catch {
    /* 保留兜底表 */
  }

  // 等级与奖牌：启动就算一次，侧栏一开始就有东西看。
  void refreshAwards();

  try {
    store.config = await api.config();
    // 界面语言以共享配置为准：换台机器打开也保持一致（本机偏好只影响主题）。
    const fromConfig = langOfUiLanguage(store.config?.app?.ui_language);
    if (fromConfig) switchLang(fromConfig);
    renderModel();
    renderGoal();
    renderMic();
    // 配置到位后重画欢迎页：角色选择器高亮、关系说明与开场话题都依赖
    // config.app.role。早先那次重画发生在 store.config 还是 null 的时候，
    // 于是永远退回默认的老师——标题栏说「跟小卡练」，卡片却亮着格瑞。
    if (document.querySelector('.welcome')) showWelcome();
  } catch (e) {
    renderModel();
    renderMic();
    system(t('app.configLoadFailed', { msg: errorMessage(e) }));
  }

  const warnings = await api.startupWarnings().catch(() => [] as string[]);
  const banner = byId('startup-banner');
  banner.replaceChildren(...warnings.map((warning) => el('div', 'startup-warning', warning)));
  banner.classList.toggle('hidden', warnings.length === 0);
  // 模型端点连不上 = 一句话都练不了。启动时先探一次 TCP，别等用户打完再报错。
  void warnIfModelUnreachable();

  try {
    await refreshSessions();
  } catch (e) {
    system(t('sessions.loadFailed', { msg: errorMessage(e) }));
  }

  const activeId = localStorage.getItem(ACTIVE_KEY);
  const active = store.sessions.find((s) => s.id === activeId);
  if (active) {
    await openSession(active);
  } else {
    try {
      store.snapshot = await api.snapshot();
      renderHeader();
      renderTimeline();
    } catch {
      store.snapshot = null;
    }
  }
  renderHeader();
  renderGoal();
  updateSendState();
  void refreshGradePanel();
  byId<HTMLTextAreaElement>('input').focus();

  // 智能评估：启动时看一眼缓存与素材指纹，只在练习记录变了（或没缓存）时才真打模型。
  // 还没练过时后端会直接拒绝，那是正常状态，安静收起来，别摆一条报错。
  void refreshAssessment({ silent: true });
  // 旧版本（评分卡在对话链路上）留下了一批「有原话、没分数」的轮次，
  // 启动后空闲时补一次，让成长数据对上真实记录。
  catchUpScores();
  catchUpMemories();
}

void boot();
