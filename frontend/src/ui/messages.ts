/**
 * 对话画布：消息气泡、系统提示、行内错误卡、欢迎页与历史回放。
 * 只负责呈现；打分判定来自后端。
 */
import { api, ApiError } from '../bridge';
import { mascotEmpty, mascotImg } from '../mascots';
import { userAvatarMascot } from '../lib/userAvatar';
import { languageName, t, uiLanguageName } from '../i18n';
import { el, byId, iconLabelButton, scrollBottom } from '../lib/dom';
import { extractSayLine } from '../lib/sayline';
import { clock } from '../lib/format';
import { STARTER_HINT_KEY, STARTER_LABEL_KEY, STARTER_LEVELS, starterText, type StarterLevel } from '../lib/starters';
import { scenarioTasks, voiceCard } from './practice-entry';
import { brandMark } from './brand-mark';
import { captureChatUnit } from '../lib/learning';
import { loadLearningUnits, saveLearningUnit } from '../lib/learning-store';
import type { MessageRole } from '../lib/types';
import { store } from '../state/store';
import type { SessionHistory } from '../types/desktop';
import { setIcon } from '../icons';
import { updateSendState } from './shell';
import {
  coachLabel,
  currentRole,
  roleAvatar,
  rolePicker,
  rolePurpose,
  roleRelation,
  roleTone,
  roleTopics,
} from './roles';

/**
 * 模板话题：后端角色话题取不到时的兜底。
 *
 * 正常情况下话题来自 `core/src/roles.rs`——每个角色自带一套场景，
 * 换人即换话题。
 */
export const TEMPLATES = [
  'Describe your weekend',
  'Introduce yourself',
  'Talk about your favorite food',
  'Explain a recent project you worked on',
  'What do you usually do on weekends?',
];

export interface ErrorAction {
  label: string;
  onClick: () => void;
}

/**
 * 每一侧都有一个人物：
 * 左边是当前陪练角色（妈妈 / 爸爸 / 老师 / 同学 / 鹦鹉），
 * 右边是用户本人——主角阿叩。
 *
 * 陪练里还多一个说中文的角色（小译）：她的气泡走 `hint`，
 * 单独一张脸、单独一种底色，一眼能看出「这句是中文提示，不是对话」。
 */
export function addMessage(role: MessageRole, text: string): HTMLElement {
  const box = byId('messages');
  box.classList.remove('welcome-mode');
  box.querySelector('.welcome')?.remove();

  const row = el('div', `msg msg-${role}`);
  if (role === 'coach') {
    const avatar = el('div', 'avatar-coach');
    avatar.innerHTML = mascotImg(roleAvatar(), 'avatar-coach-img');
    row.append(avatar);
  }
  if (role === 'hint') {
    const avatar = el('div', 'avatar-hint');
    avatar.innerHTML = mascotImg('yi-avatar', 'avatar-hint-img');
    row.append(avatar);
  }

  const body = el('div', 'msg-body');
  const meta = el('div', 'msg-meta');
  meta.append(el('span', 'msg-role', roleLabel(role)));
  meta.append(el('span', 'msg-time', clock()));
  body.append(meta);
  const bubble = el('div', 'bubble', text);
  body.append(bubble);
  row.append(body);
  if (role === 'user') {
    // 用户这一侧也有一张脸：阿叩——用户本人。
    // 头上只挂**这一轮**的奖牌（见 score.ts），不挂等级：
    // 等级在侧栏个人信息区常驻显示，每条回答旁边再报一遍是同一个数字反复出现。
    const avatar = el('div', 'avatar-user');
    avatar.innerHTML = mascotImg(userAvatarMascot(store.config), 'avatar-user-img');
    row.append(avatar);
  }

  if (role === 'coach') {
    const actions = el('div', 'msg-actions');
    const copy = iconLabelButton('act-btn', 'copy', t('action.copy'));
    copy.addEventListener('click', () => {
      void navigator.clipboard?.writeText(text);
    });
    actions.append(copy);
    if (text.trim()) {
      const speak = iconLabelButton('act-btn', 'volume', t('action.speak'));
      speak.addEventListener('click', () => {
        void api
          .speak(text)
          .catch((e: unknown) => system(t('speak.failed', { msg: errorMessage(e) })));
      });
      actions.append(speak);
    }
    body.append(actions);
  }

  if (role === 'hint') {
    // 中文提示里的小译：两个一键操作，外观与行为都区分开，不跟评分卡的「照抄」混淆。
    // 「照抄」= 填进输入框，直接发送就能用上；「复制」= 进剪贴板，自己粘贴。
    // 小译约定收尾给一句可照说的目标语言：解析得到就只填这一句，并把示范句
    // 单独亮出来——不用在中文解释里翻找那句英文；解析不出就回落整段兜底。
    const sayLine = extractSayLine(text);
    const actions = el('div', 'msg-actions');
    const use = iconLabelButton('act-btn act-btn--hint-use', 'template', t('hint.use'));
    use.title = sayLine ? t('hint.useSayTitle') : t('hint.useTitle');
    use.addEventListener('click', () => {
      const input = byId<HTMLTextAreaElement>('input');
      input.value = sayLine ?? text;
      input.style.height = 'auto';
      input.style.height = `${Math.min(input.scrollHeight, 160)}px`;
      input.focus();
      updateSendState();
    });
    const copy = iconLabelButton('act-btn', 'copy', t('action.copy'));
    copy.addEventListener('click', () => {
      void navigator.clipboard?.writeText(sayLine ?? text);
    });
    actions.append(use, copy);
    if (sayLine) {
      const sayRow = el('div', 'hint-say');
      sayRow.append(el('span', 'hint-say-line', sayLine));
      body.append(sayRow);
    }
    body.append(actions);
  }

  box.append(row);
  scrollBottom();
  return bubble;
}

/**
 * 用户气泡下方的辅助表达块。
 *
 * 翻译模式用它放「译文」，助力模式用它放「更优表达」。结构上它是
 * **用户那条消息的一部分**，不是对方说的话：挂在同一侧的 `msg-body` 里，
 * 靠一道左侧细线 + 小标签和原句分开。这样：
 * - 视觉上「我写的」和「它换成什么」是同一件事的两面，不会被读成两轮对话；
 * - 复制/朗读只作用于这一块本身，不会把原句一起念出来。
 *
 * 先放一个占位（`pending`），结果回来再原地替换——用户不用等模型说完才看到自己说了什么。
 */
export type AuxKind = 'translation' | 'upgrade';

const AUX_I18N: Record<
  AuxKind,
  {
    label: string;
    thinking: string;
    failed: string;
    retry: string;
    copyTitle: string;
    speakTitle: string;
  }
> = {
  translation: {
    label: 'translate.label',
    thinking: 'translate.thinking',
    failed: 'translate.failed',
    retry: 'translate.retry',
    copyTitle: 'translate.copyTitle',
    speakTitle: 'translate.speakTitle',
  },
  upgrade: {
    label: 'boost.label',
    thinking: 'boost.thinking',
    failed: 'boost.failed',
    retry: 'boost.retry',
    copyTitle: 'boost.copyTitle',
    speakTitle: 'boost.speakTitle',
  },
};

export function auxBlock(kind: AuxKind): HTMLElement {
  const cfg = AUX_I18N[kind];
  const block = el('div', `msg-${kind} pending`);
  const head = el('div', `msg-${kind}-head`);
  head.append(el('span', `msg-${kind}-label`, t(cfg.label)));
  block.append(head);
  const text = el('div', `msg-${kind}-text typing`);
  fillTyping(text, t(cfg.thinking));
  block.append(text);
  return block;
}

/**
 * 把辅助表达块插到用户气泡**正下方**。
 *
 * 不能简单 append 到 msg-body：气泡后面还挂着评分胶囊，append 会排到
 * 「72/100 · 需要修改」下面，读起来像辅助表达是评分的一部分。插在气泡之后，
 * 无论评分卡先来后到，位置都对。
 */
export function mountAux(body: HTMLElement, kind: AuxKind): HTMLElement {
  const block = auxBlock(kind);
  const bubble = body.querySelector('.bubble');
  if (bubble) bubble.after(block);
  else body.append(block);
  return block;
}

/** 结果回来后原地填充：清掉占位、写入正文、挂上复制与朗读。 */
export function fillAux(block: HTMLElement, kind: AuxKind, value: string): void {
  const cfg = AUX_I18N[kind];
  block.classList.remove('pending');
  const text = block.querySelector<HTMLElement>(`.msg-${kind}-text`);
  if (!text) return;
  text.classList.remove('typing');
  text.replaceChildren();
  text.textContent = value;

  const actions = el('div', `msg-${kind}-actions`);
  const copy = iconLabelButton('act-btn', 'copy', t('action.copy'));
  copy.title = t(cfg.copyTitle);
  copy.addEventListener('click', () => {
    void navigator.clipboard?.writeText(value);
  });
  const speak = iconLabelButton('act-btn', 'volume', t('action.speak'));
  speak.title = t(cfg.speakTitle);
  speak.addEventListener('click', () => {
    void api
      .speak(value)
      .catch((e: unknown) => system(t('speak.failed', { msg: errorMessage(e) })));
  });
  actions.append(copy);
  if (store.config?.tts?.enabled !== false) actions.append(speak);
  block.append(actions);
  scrollBottom();
}

/**
 * 阶段一 P0-2：把「更优表达」升级成可继续练的反馈三件套。
 *
 * 现有 fillAux 只把建议句填进气泡、给复制/朗读——能看结果，但「下一句练什么」不直接。
 * 这里在 same block 上补三件事：
 *   1. 最值得改的一点（一个标签，说明为什么要改）；
 *   2. 你刚才说 → 可以这样说，前后并排看得见变化；
 *   3. 一个「重说一遍」按钮：点一下把建议句填进输入框，直接就能发。
 * 再挂一个「这条建议有用」的轻量反馈，为建议有用率埋点。
 *
 * 注意：历史回放走 fillUpgrade → fillAux，不应出现按钮与埋点。因此这里在
 * 原句可读取（实时链路）时才增强，回放时用原样 fillAux（没有 .bubble 相邻可判定）。
 */
export function fillUpgradeForPractice(block: HTMLElement, upgrade: string): void {
  const body = block.closest<HTMLElement>('.msg-body');
  const original = body?.querySelector<HTMLElement>('.bubble')?.textContent?.trim() ?? '';
  if (!original) {
    // 回放等没有原句的场景：退回普通填充，保持历史一致。
    fillAux(block, 'upgrade', upgrade);
    return;
  }
  fillAux(block, 'upgrade', upgrade);
  block.classList.add('resay-card');

  const text = block.querySelector<HTMLElement>('.msg-upgrade-text');
  if (text) {
    const before = el('div', 'resay-before');
    before.append(el('span', 'resay-label', t('resay.yourLine')));
    before.append(el('span', 'resay-original', original));
    text.before(before);
    // 「可以这样说」是紧挨建议句的小标签，明确这行是可照说的表达。
    const sayLabel = el('span', 'resay-label resay-say', t('resay.sayThis'));
    text.before(sayLabel);
  }

  const head = block.querySelector<HTMLElement>('.msg-upgrade-head');
  if (head) {
    const why = el('span', 'resay-why', t('resay.why'));
    head.replaceChildren(why);
  }

  const actions = block.querySelector<HTMLElement>('.msg-upgrade-actions');
  if (actions) {
    // 照抄：只把建议句填进输入框，用户可以先改再发；「重说一遍」是填好直接发。
    const adopt = iconLabelButton('act-btn', 'template', t('hint.use'));
    adopt.title = t('hint.useTitle');
    adopt.addEventListener('click', () => {
      const input = byId<HTMLTextAreaElement>('input');
      input.value = upgrade;
      input.style.height = 'auto';
      input.style.height = `${Math.min(input.scrollHeight, 160)}px`;
      input.focus();
      updateSendState();
    });
    actions.prepend(adopt);
    const resay = el('button', 'resay-btn', t('resay.now'));
    resay.type = 'button';
    resay.addEventListener('click', () => {
      const input = byId<HTMLTextAreaElement>('input');
      input.value = upgrade;
      input.style.height = 'auto';
      input.style.height = `${Math.min(input.scrollHeight, 160)}px`;
      input.focus();
      updateSendState();
      fireResay();
    });
    actions.prepend(resay);

    const helpful = el('button', 'resay-helpful', t('resay.helpful'));
    helpful.type = 'button';
    helpful.addEventListener('click', () => {
      if (helpful.classList.contains('done')) return;
      helpful.classList.add('done');
      helpful.textContent = t('resay.helpfulDone');
      fireUseful(true);
    });
    actions.append(helpful);
    // 固定本轮所属会话与语言，不能在稍后点击时读取可能已切换的新会话。
    const sessionId = store.session?.id;
    const language = store.config?.app.language;
    const goal = store.session?.topic;
    if (sessionId && language && goal) {
      const save = el('button', 'act-btn', t('learning.capture'));
      save.type = 'button';
      save.addEventListener('click', () => {
        save.disabled = true;
        void (async () => {
          try {
            // 回源读取：别的视图可能刚加过同一句，去重要在最新数据上做。
            const units = await loadLearningUnits({ fresh: true });
            const next = captureChatUnit(units, language, sessionId, goal, original, upgrade);
            const created = next[next.length - 1];
            if (created && !units.some((u) => u.id === created.id)) {
              await saveLearningUnit(created);
              window.dispatchEvent(new Event('sololexis-learning-change'));
            }
            save.textContent = t('learning.captured');
          } catch {
            save.textContent = t('learning.captureFailed');
            save.disabled = false;
          }
        })();
      });
      actions.append(save);
    }
  }
  fireFeedbackShown();
}

/**
 * 作答后把反馈卡带进视野。
 *
 * 接话会 scrollBottom，把挂在用户气泡下的反馈卡顶到消息区上方——
 * 「重说一遍」按钮跟着消失，用户得往回滚一屏才发现它，
 * 「点一次就能重说」的承诺就落空了。反馈卡 + 接话通常矮于消息区，
 * 这里把卡片顶部对齐到可视区顶部，两者就能同屏。
 */
export function revealResayCard(block: HTMLElement): void {
  const box = byId('messages');
  if (!box) return;
  const cardTop = block.getBoundingClientRect().top - box.getBoundingClientRect().top;
  box.scrollTop = Math.max(0, box.scrollTop + cardTop);
}

/** 埋点钩子：由 telemetry 模块注入，避免 messages.ts 直接依赖本地存储细节。 */
let resayHook: () => void = () => undefined;
let usefulHook: (yes: boolean) => void = () => undefined;
let feedbackHook: () => void = () => undefined;

export function setFeedbackHooks(hooks: {
  onResay: () => void;
  onUseful: (yes: boolean) => void;
  onFeedback: () => void;
}): void {
  resayHook = hooks.onResay;
  usefulHook = hooks.onUseful;
  feedbackHook = hooks.onFeedback;
}

function fireResay(): void { resayHook(); }
function fireUseful(yes: boolean): void { usefulHook(yes); }
function fireFeedbackShown(): void { feedbackHook(); }

/** 结果失败：把占位换成一行可重试的提示，而不是留一个永远转的圈。 */
export function failAux(block: HTMLElement, kind: AuxKind, onRetry: () => void): void {
  const cfg = AUX_I18N[kind];
  block.classList.remove('pending');
  block.classList.add('failed');
  const text = block.querySelector<HTMLElement>(`.msg-${kind}-text`);
  if (text) {
    text.classList.remove('typing');
    text.replaceChildren();
    text.textContent = t(cfg.failed);
  }
  block.querySelector(`.msg-${kind}-actions`)?.remove();
  const actions = el('div', `msg-${kind}-actions`);
  const retry = iconLabelButton('act-btn', 'history', t(cfg.retry));
  retry.addEventListener('click', () => {
    block.classList.remove('failed');
    block.classList.add('pending');
    block.querySelector(`.msg-${kind}-actions`)?.remove();
    if (text) {
      text.classList.add('typing');
      text.replaceChildren();
      fillTyping(text, t(cfg.thinking));
    }
    onRetry();
  });
  actions.append(retry);
  block.append(actions);
}

// 翻译模式的历史接口：保留为薄封装，历史回放仍按「译文」还原。
export function translationBlock(): HTMLElement {
  return auxBlock('translation');
}

export function mountTranslation(body: HTMLElement): HTMLElement {
  return mountAux(body, 'translation');
}

export function fillTranslation(block: HTMLElement, translated: string): void {
  fillAux(block, 'translation', translated);
}

export function failTranslation(block: HTMLElement, onRetry: () => void): void {
  failAux(block, 'translation', onRetry);
}

/** 助力模式的辅助块接口：气泡下放「更优表达」。 */
export function mountUpgrade(body: HTMLElement): HTMLElement {
  return mountAux(body, 'upgrade');
}

export function fillUpgrade(block: HTMLElement, upgrade: string): void {
  fillAux(block, 'upgrade', upgrade);
}

export function failUpgrade(block: HTMLElement, onRetry: () => void): void {
  failAux(block, 'upgrade', onRetry);
}

export interface WritingCardActions {
  onPolish: (card: HTMLElement) => void;
  onEdit: (card: HTMLElement) => void;
  onRemove: (card: HTMLElement) => void;
}

/** 当前草稿卡的动作名：母语输入是「翻译」，目标语言输入是「润色」。 */
function writingActionLabel(): string {
  return t(store.inputLang === 'native' ? 'writing.translate' : 'writing.polish');
}

/** 语言开关切换后，刷新尚未采用的草稿卡上的动作按钮文案。 */
export function refreshWritingActions(): void {
  document.querySelectorAll<HTMLElement>('.writing-card:not(.adopted) .writing-action').forEach((btn) => {
    btn.textContent = writingActionLabel();
  });
}

/** One draft paragraph. The draft stays visible until its polished result is adopted. */
export function addWritingDraft(text: string, actions: WritingCardActions): HTMLElement {
  const box = byId('messages');
  box.classList.remove('welcome-mode');
  box.querySelector('.welcome')?.remove();
  const card = el('article', 'writing-card');
  card.dataset.draft = text;

  const head = el('div', 'writing-card-head');
  const title = el(
    'span',
    'writing-card-title',
    t('writing.draft', { n: box.querySelectorAll('.writing-card').length + 1 }),
  );
  const tools = el('div', 'writing-card-tools');
  const polish = el('button', 'act-btn writing-action', writingActionLabel());
  polish.type = 'button';
  polish.addEventListener('click', () => actions.onPolish(card));
  const edit = el('button', 'act-btn', t('writing.edit'));
  edit.type = 'button';
  edit.addEventListener('click', () => actions.onEdit(card));
  const remove = el('button', 'act-btn', t('writing.remove'));
  remove.type = 'button';
  remove.addEventListener('click', () => actions.onRemove(card));
  tools.append(polish, edit, remove);
  head.append(title, tools);

  card.append(head, el('div', 'writing-card-draft', text), el('div', 'writing-card-result hidden'));
  box.append(card);
  scrollBottom();
  return card;
}

/** Fill the inline result of a draft card with the polished English paragraph. */
export function showWritingResult(
  card: HTMLElement,
  text: string,
  onAdopt: () => void,
  onRetry: () => void,
): void {
  const result = card.querySelector<HTMLElement>('.writing-card-result');
  if (!result) return;
  result.replaceChildren();
  result.classList.remove('hidden');
  result.append(el('div', 'writing-card-text', text));
  const actions = el('div', 'writing-card-actions');
  const adopt = el('button', 'act-btn writing-adopt', t('writing.adopt'));
  adopt.type = 'button';
  adopt.addEventListener('click', onAdopt);
  const retry = el('button', 'act-btn', t('action.retry'));
  retry.type = 'button';
  retry.addEventListener('click', onRetry);
  const copy = iconLabelButton('act-btn', 'copy', t('action.copy'));
  copy.addEventListener('click', () => {
    void navigator.clipboard?.writeText(text);
  });
  actions.append(adopt, retry, copy);
  result.append(actions);
  scrollBottom();
}

/** Turn a draft card into a body paragraph; the original draft folds away. */
export function markWritingAdopted(card: HTMLElement, no: number, polished: string): void {
  card.classList.add('adopted');
  card.dataset.paragraph = polished;
  const title = card.querySelector<HTMLElement>('.writing-card-title');
  if (title) title.textContent = t('writing.paragraph', { n: no });
  card.querySelector('.writing-card-tools')?.remove();

  const draft = card.querySelector<HTMLElement>('.writing-card-draft');
  if (draft) {
    const details = el('details', 'writing-card-original');
    details.append(el('summary', undefined, t('writing.original')));
    details.append(el('div', undefined, draft.textContent ?? ''));
    draft.replaceWith(details);
  }

  const result = card.querySelector<HTMLElement>('.writing-card-result');
  if (!result) return;
  result.replaceChildren();
  result.classList.remove('hidden');
  result.append(el('div', 'writing-card-text', polished));
  const actions = el('div', 'writing-card-actions');
  const copy = iconLabelButton('act-btn', 'copy', t('action.copy'));
  copy.addEventListener('click', () => {
    void navigator.clipboard?.writeText(polished);
  });
  actions.append(copy);
  result.append(actions);
}

/** Rebuild the article view from persisted draft/adopted message pairs. */
export function renderWritingHistory(history: SessionHistory): void {
  const box = byId('messages');
  box.replaceChildren();
  box.classList.remove('welcome-mode');
  store.articleParagraphs = [];
  let draft = '';
  for (const msg of [...history.messages].sort((a, b) => a.created_at - b.created_at)) {
    if (msg.role === 'user') {
      draft = msg.content;
      continue;
    }
    if (msg.role !== 'polished') continue;
    const card = addWritingDraft(draft, {
      onPolish: () => undefined,
      onEdit: () => undefined,
      onRemove: () => undefined,
    });
    markWritingAdopted(card, store.articleParagraphs.length + 1, msg.content);
    store.articleParagraphs.push(msg.content);
    draft = '';
  }
  if (box.childElementCount === 0) box.append(el('p', 'writing-empty', t('writing.empty')));
}

/** 气泡上的角色名。 */
function roleLabel(role: MessageRole): string {
  if (role === 'coach') return coachLabel();
  if (role === 'hint') return t('family.who.yi');
  if (role === 'translation') return t('translate.label');
  return t('role.user');
}

/**
 * 清空对话流。
 *
 * 换情境要开一段新会话，旧对话必须先清掉：两段对话叠在同一个滚动区里，
 * 用户会以为「换情境之后模型还在回答上一段」。
 */
export function clearMessages(): void {
  const box = byId('messages');
  box.replaceChildren();
  box.classList.remove('welcome-mode');
}

/**
 * 角色选择器：挑一个跟你说话的人。
 *
 * 换人不是换个头像而已——后端会换掉整套语气与场景话题，
 * 所以这里每一张脸都要带名字，让人知道自己在换什么。
 */
export function showWelcome(): void {
  const box = byId('messages');
  box.replaceChildren();
  box.classList.add('welcome-mode');
  const wrap = el('div', 'welcome');

  if (store.mode === 'writing') {
    box.append(writingWelcome(wrap));
    return;
  }

  // 品牌符号（茶话泡）压在最上方：首屏是品牌落地最贵的一屏，
  // 一个正在说话的对话气泡 + 三条正在打字的圆头杠，
  // 正好接住「写一句，改一句」。
  const brand = el('div', 'welcome-brand');
  brand.innerHTML = brandMark('full');
  wrap.append(brand);

  const role = currentRole();
  const art = el('div', 'welcome-art');
  // 主视觉是主角阿叩伏案改句：这是「写一句，改一句」的品牌主视觉，
  // 不是说话的吉祥物，也不是听众——改句动作本身就是产品。
  art.innerHTML = mascotImg('kou-desk', 'welcome-mark');
  wrap.append(art);

  // 母语输入换一套开场说明：这一屏唯一要讲清楚的是「你写母语，对方说目标语言」，
  // 沿用陪练那句「用目标语言作答」会直接把不会写的人挡在门外。
  const title = el('h2');
  if (store.mode === 'coach' && store.inputLang === 'native') {
    title.append(document.createTextNode(t('welcome.translateTitle')));
    wrap.append(title);
    wrap.append(
      el(
        'p',
        undefined,
        t('welcome.translateBody', {
          native: uiLanguageName(store.config?.app?.ui_language),
          target: languageName(store.config?.app?.language),
        }),
      ),
    );
  } else {
    title.append(document.createTextNode(t('welcome.title')));
    wrap.append(title);
    // 新手首屏只讲一件事：一句话就能开始。规则（维度打分 / 通关解锁）
    // 全部后置到「更多玩法」与练习过程中，先说起来再介绍。
    wrap.append(el('p', undefined, t('welcome.bodyFriendly')));
  }

  // 阶段一 P0-1：降低开口门槛。主行动只有「开始 3 分钟口语练习」一个，
  // 下面三级入口按难度递进，每个带一句说明，点一下把起步话填进输入框。
  wrap.append(startLadder());

  // 为你推荐：档案非空时按角色与喜好生成开场话题，异步挂载不阻塞首屏。
  void mountForYou(wrap);

  // 渐进披露：角色 / 话题 / 场景 / 语音这些「探索区」收进可展开区，
  // 默认收起——新手首屏一屏放得下、不被术语淹没；想深挖的人点开就有。
  wrap.append(moreOptions(role));

  box.append(wrap);
}

/**
 * 欢迎页的「更多玩法」折叠区（渐进披露）。
 *
 * 首屏只留开口主行动（回访钩子单独放首屏，不在这里）；
 * 选角色、挑话题、场景任务、语音状态都放这里，默认收起。
 * 这样新手第一眼是「说一句」而不是一屏规则与选择，
 * 同时所有骨架能力都还在、可发现。
 */
function moreOptions(role: ReturnType<typeof currentRole>): HTMLElement {
  const details = el('details', 'welcome-more');
  const summary = el('summary', 'welcome-more-summary', t('welcome.more'));
  details.append(summary);

  const body = el('div', 'welcome-more-body');

  // 选人：换一个人，语气和话题都跟着换。关系说明跟着当前角色名走。
  const pick = el('div', 'welcome-pick');
  const labelRow = el('div', 'welcome-pick-label-row');
  labelRow.append(el('span', 'welcome-pick-label', t('role.pickLabel')));
  const rel = el('span', 'welcome-pick-rel');
  rel.append(el('b', undefined, coachLabel(role)));
  rel.append(document.createTextNode(` · ${roleRelation(role)}`));
  labelRow.append(rel);
  pick.append(labelRow);
  // P2-1：常驻一句「这个人练什么、什么语气」，让选角色有理由而非只换头像；
  // 切换时 app.ts 会就地更新这条，不再用 system() 销毁欢迎页。
  const reason = el('div', 'welcome-role-reason');
  reason.textContent = `${rolePurpose(role)} · ${roleTone(role)}`;
  pick.append(reason);
  pick.append(rolePicker());
  body.append(pick);

  // 话题来自当前角色：跟谁练，就聊谁的场景。
  body.append(topicChips(role));

  // 阶段二 P1-1：情境短任务。
  body.append(scenarioTasks());
  // P1-2：语音就绪状态可见，失败降级有明确说明。
  // 语音识别瞄准目标语言，只有目标语言输入才显示；母语输入用不上。
  if (store.mode === 'coach' && store.inputLang === 'target') body.append(voiceCard());

  details.append(body);
  return details;
}

function writingWelcome(wrap: HTMLElement): HTMLElement {
  const art = el('div', 'welcome-art');
  art.innerHTML = mascotImg('kou-desk', 'welcome-mark');
  const native = store.inputLang === 'native';
  const body = native
    ? t('writing.welcomeTranslateBody', {
        native: uiLanguageName(store.config?.app?.ui_language),
        target: languageName(store.config?.app?.language),
      })
    : t('writing.welcomeBody');
  wrap.append(
    art,
    el('h2', undefined, t('writing.welcomeTitle')),
    el('p', undefined, body),
  );
  return wrap;
}

/**
 * 首练阶梯：一个主 CTA + 三级入口。
 *
 * 这是欢迎页唯一的主行动区。三级入口从「跟读一句」到「回答一问」到「自由对话」
 * 开放度递增，点任一级都把起步话填进输入框并聚焦——用户按一下发送就说出来了，
 * 不必先弄懂话题 / 模式 / 达标线。跟现有话题 chip 一样只填输入框，不触发发送，
 * 避免 messages.ts 反向依赖 coach.ts 形成循环引用。
 */
function startLadder(): HTMLElement {
  const ladder = el('div', 'start-ladder');

  const cta = el('button', 'start-cta');
  cta.type = 'button';
  cta.append(el('span', 'start-cta-title', t('start.cta')));
  cta.append(el('span', 'start-cta-hint', t('start.ctaHint')));
  cta.addEventListener('click', () => {
    // 主 CTA 默认走「回答一问」：一个问题最容易被接过话去，比空输入框好开口。
    fillStarter('answer');
  });
  ladder.append(cta);

  const steps = el('div', 'start-steps');
  for (const level of STARTER_LEVELS) {
    const step = el('button', 'start-step');
    step.type = 'button';
    step.dataset.level = level;
    step.append(el('span', 'start-step-name', t(STARTER_LABEL_KEY[level])));
    step.append(el('span', 'start-step-hint', t(STARTER_HINT_KEY[level])));
    step.addEventListener('click', () => fillStarter(level));
    steps.append(step);
  }
  ladder.append(steps);
  return ladder;
}

/** 把某一级的起步话填进输入框并聚焦；自由对话留空，只给焦点。 */
function fillStarter(level: StarterLevel): void {
  const input = byId<HTMLTextAreaElement>('input');
  input.value = starterText(level, t);
  input.style.height = 'auto';
  input.style.height = `${Math.min(input.scrollHeight, 160)}px`;
  input.focus();
  updateSendState();
}

/** 一个可点的话题按钮：点一下填进输入框，用户还能改。 */
function topicChip(topic: string): HTMLElement {
  const chip = el('button', 'chip', topic);
  chip.type = 'button';
  chip.addEventListener('click', () => {
    const input = byId<HTMLTextAreaElement>('input');
    input.value = topic;
    input.focus();
    updateSendState();
  });
  return chip;
}

/**
 * 欢迎页「为你推荐」：档案非空时，按学习者的角色与喜好生成开场话题。
 *
 * 推荐是 AI 按档案生成的（兴趣、目标、身份），走对话端点，不占打分链路。
 * 档案为空时整个区块不出现——没有依据就不推荐；生成失败静默收场，
 * 推荐是锦上添花，不值得打断欢迎页。
 * 成功结果在本次运行内缓存：来回切视图不能每次都烧一次模型调用；
 * 档案本身每次重拉（便宜），用户刚填的喜好下一屏就能被推荐吃到。
 */
let forYouTopics: string[] | null = null;
let forYouInFlight = false;

async function mountForYou(wrap: HTMLElement): Promise<void> {
  const memories = await api.listMemories().catch(() => []);
  const usable = memories.filter((m) => m.content.trim().length > 0);
  if (usable.length === 0) return;

  const section = el('div', 'welcome-foryou');
  const head = el('div', 'welcome-foryou-head');
  head.append(el('span', 'welcome-foryou-title', t('welcome.forYou')));
  head.append(el('span', 'welcome-foryou-sub', t('welcome.forYouDesc')));
  section.append(head);

  // 档案出处：手写的在前，最多三条，只读展示——让推荐有出处感。
  const tags = el('div', 'welcome-foryou-tags');
  const manualFirst = [...usable].sort(
    (a, b) => Number(b.source === 'manual') - Number(a.source === 'manual'),
  );
  for (const m of manualFirst.slice(0, 3)) {
    tags.append(el('span', 'welcome-foryou-tag', m.content));
  }
  section.append(tags);

  const chips = el('div', 'chips welcome-foryou-chips');
  section.append(chips);
  wrap.append(section);

  if (forYouTopics && forYouTopics.length > 0) {
    for (const topic of forYouTopics) chips.append(topicChip(topic));
    return;
  }
  if (forYouTopics !== null || forYouInFlight) return;

  forYouInFlight = true;
  chips.append(el('span', 'welcome-foryou-loading', t('welcome.forYouLoading')));
  try {
    const topics = await api.suggestTopics(3);
    forYouTopics = topics;
    if (!chips.isConnected) return;
    chips.replaceChildren();
    if (topics.length === 0) {
      section.remove();
      return;
    }
    for (const topic of topics) chips.append(topicChip(topic));
  } catch {
    // 失败不缓存：下次回欢迎页还有机会；本次静默收场。
    forYouTopics = null;
    if (chips.isConnected) section.remove();
  } finally {
    forYouInFlight = false;
  }
}

/** 角色自带的话题（后端下发），取不到时退回兜底模板。 */
function topicChips(role: ReturnType<typeof currentRole>): HTMLElement {
  const topics = roleTopics(role);
  const list = topics.length > 0 ? topics : TEMPLATES;
  const chips = el('div', 'chips');
  for (const topic of list.slice(0, 3)) chips.append(topicChip(topic));
  return chips;
}

export interface SystemAction {
  label: string;
  onClick: () => void;
}

/**
 * 对话流里的系统提示。
 *
 * 带 `action` 时改成一块可点的提示：光说「去设置里改」等于把活推给用户，
 * 能一键解决的事就别让他自己找路。
 */
export function system(text: string, action?: SystemAction): void {
  const box = byId('messages');
  box.classList.remove('welcome-mode');
  box.querySelector('.welcome')?.remove();
  const row = el('div', action ? 'msg msg-notice' : 'msg msg-system');
  if (action) {
    const body = el('div', 'notice');
    body.append(el('span', 'notice-text', text));
    const btn = el('button', 'btn btn--ghost btn--sm', action.label);
    btn.type = 'button';
    btn.addEventListener('click', () => {
      row.remove();
      action.onClick();
    });
    body.append(btn);
    row.append(body);
  } else {
    row.append(el('div', 'sys', text));
  }
  box.append(row);
  scrollBottom();
  announce(text);
}

/** 恢复会话后在对话流内高亮当前待答问题，避免只靠顶部小字。 */
export function currentPromptCard(prompt: string): void {
  if (!prompt.trim()) return;
  const box = byId('messages');
  box.classList.remove('welcome-mode');
  box.querySelector('.welcome')?.remove();
  const row = el('div', 'msg msg-prompt');
  row.append(el('div', 'prompt-label', t('restore.currentPrompt')));
  row.append(el('div', 'prompt-text', prompt));
  box.append(row);
}

export function announce(text: string): void {
  const live = document.getElementById('live');
  if (live) live.textContent = text;
}

/** 评分/对话中的行内指示，避免用户只看到右上角的小 pill。 */
export function showThinking(label: string): HTMLElement {
  const box = byId('messages');
  box.classList.remove('welcome-mode');
  box.querySelector('.welcome')?.remove();
  const row = el('div', 'msg msg-coach thinking-row');
  const avatar = el('div', 'avatar-coach');
  avatar.innerHTML = mascotImg(roleAvatar(), 'avatar-coach-img');
  row.append(avatar);
  const body = el('div', 'msg-body');
  const bubble = el('div', 'bubble');
  fillTyping(bubble, label);
  body.append(bubble);
  row.append(body);
  box.append(row);
  scrollBottom();
  announce(label);
  return row;
}

/** 可操作的行内错误卡，替代灰色的一行系统提示。 */
export function showError(
  title: string,
  message: string,
  actions: ErrorAction[] = [],
): void {
  const box = byId('messages');
  box.classList.remove('welcome-mode');
  box.querySelector('.welcome')?.remove();
  box.querySelector('.error-card')?.closest('.msg')?.remove();

  const row = el('div', 'msg msg-system');
  const card = el('div', 'error-card');
  card.setAttribute('role', 'alert');
  const errorTitle = el('div', 'error-title');
  setIcon(errorTitle, 'alert');
  errorTitle.append(el('span', undefined, title));
  card.append(errorTitle);
  card.append(el('div', 'error-message', message));
  if (actions.length > 0) {
    const bar = el('div', 'error-actions');
    for (const action of actions) {
      const btn = el('button', 'error-btn', action.label);
      btn.addEventListener('click', action.onClick);
      bar.append(btn);
    }
    card.append(bar);
  }
  row.append(card);
  box.append(row);
  scrollBottom();
  announce(t('system.announce', { title, message }));
}

export function clearError(): void {
  byId('messages').querySelector('.error-card')?.closest('.msg')?.remove();
}

/**
 * 聆听态：当前陪练在对话流里探头，说"正在听"。
 * 识别开始时插入、结束时移除，不占用对话历史的行。
 */
export function showListening(): void {
  hideListening();
  const box = byId('messages');
  const row = el('div', 'msg msg-system mascot-listen-row');
  const art = el('div', 'mascot-listen-art');
  art.innerHTML = mascotImg(roleAvatar());
  row.append(art);
  row.append(el('div', 'sys', t('family.listening')));
  box.append(row);
  scrollBottom();
}

export function hideListening(): void {
  byId('messages').querySelector('.mascot-listen-row')?.remove();
}

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  const text = String(e);
  return text.replace(/^Error:\s*/, '');
}

export function fillTyping(node: HTMLElement, label: string): void {
  node.classList.add('typing');
  node.setAttribute('aria-label', label);
  for (let i = 0; i < 3; i += 1) node.append(el('span', 'typing-dot'));
}

/**
 * 恢复会话：按时间重放对话。
 *
 * 这里只有对话本身——分数、升级表达、维度点评都在洞察的「打分记录」里按需展开。
 * 聊天窗口摆评分的后果是每句话下面挂一张卡，回看时全是数字，反而看不清
 * 当时到底聊了什么。
 */
export function renderRestoredHistory(history: SessionHistory): void {
  const box = byId('messages');
  box.replaceChildren();
  box.classList.remove('welcome-mode');

  // 译文要挂回它翻译的那条用户消息：同轮里最近的一条用户气泡。
  const lastUserRow = new Map<string, HTMLElement | null>();
  const messages = [...history.messages].sort((a, b) => a.created_at - b.created_at);
  for (const msg of messages) {
    if (msg.role === 'hint') {
      // 中文提示是陪练里的第二个角色，回看时也要还原成她自己的气泡。
      addMessage('hint', msg.content);
      continue;
    }
    // 译文 / 更优表达本就是用户那条消息的一部分：还原成气泡下方的辅助块，不单独成行。
    if (msg.role === 'translation' || msg.role === 'upgrade') {
      const kind = msg.role === 'translation' ? 'translation' : 'upgrade';
      const row = lastUserRow.get(msg.turn_id);
      const body = row?.querySelector<HTMLElement>('.msg-body');
      if (body) {
        // 每次都是「插到气泡正下方」：一轮里可能有多条用户消息，
        // 全都要各带自己的辅助表达，不能聚成一块。
        const block = mountAux(body, kind);
        if (kind === 'translation') fillTranslation(block, msg.content);
        else fillUpgrade(block, msg.content);
      }
      continue;
    }
    if (msg.role !== 'user') {
      addMessage('coach', msg.content);
      continue;
    }
    const bubble = addMessage('user', msg.content);
    lastUserRow.set(msg.turn_id, bubble.closest<HTMLElement>('.msg'));
  }

  if (messages.length === 0) {
    box.append(mascotEmpty('ka-blank', t('family.empty.restore'), 'lg'));
  }
  scrollBottom();
}
