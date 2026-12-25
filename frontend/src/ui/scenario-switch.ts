/**
 * 情境条上的「换情境」：挑一个真实场景，换掉这一轮练什么。
 *
 * 这颗按钮以前被接成了「展开本轮详情」——名字与行为不符，点完看不出任何变化，
 * 于是被当成「只实现了一半」。现在它做名字说的那一件事：弹出场景选择器，挑中即换。
 *
 * 换的语义分两种情况：
 * - **还没开口**（没有会话）：把该情境的开场话填进输入框，等用户发送。
 *   与欢迎页的场景卡片是同一套动作，用户能先改一改再开口。
 * - **已经在练**（有会话）：开一段新会话，沿用当前搭子。旧会话留在侧栏历史里，
 *   不会丢。情境决定了整轮的任务与语境，中途改写一段已有会话做不到，
 *   所以换情境只能另起一段——这跟「换搭子」（原地换角色）不是一回事。
 *
 * 开放度只做**建议**：按通关数推断出建议档，打个「推荐」标，其余照常可选。
 * 不按进度锁死场景——`lib/scenarios.ts` 的口径是「用户始终可以手动选更高开放度的任务」，
 * 前端不自己发明后端没有的门槛。
 */
import { byId, el } from '../lib/dom';
import { t } from '../i18n';
import { store } from '../state/store';
import { currentCrowns, currentRole } from './roles';
import { beginCoachSession } from './coach';
import { announce, clearMessages, errorMessage, showError } from './messages';
import { openSettings } from './settings';
import { renderHeader, showChatView, updateSendState } from './shell';
import { fillInput } from './practice-entry';
import { refreshGradePanel } from './review-panel';
import { renderTimeline } from './timeline';
import { showToast } from './toast';
import {
  groupByOpenness,
  scenarioPrompt,
  suggestedOpenness,
  taskFor,
  type Openness,
  type Scenario,
} from '../lib/scenarios';

/**
 * 开放度档位的名字。
 *
 * 每个档位都写成字面量调用，而不是查表拿键名：i18n 的门禁靠扫描源码里的
 * 字面量键判定「这个键有没有译文」，查表里的字符串扫不到，漏译会静默显示键名。
 */
const OPENNESS_LABEL: Record<Openness, () => string> = {
  1: () => t('scene.openness1'),
  2: () => t('scene.openness2'),
  3: () => t('scene.openness3'),
};

/** 目标语言：任务正文按目标语言给，不是界面语言。 */
function targetLanguage(): string {
  return store.config?.app?.language ?? 'en';
}

/**
 * 场景选择器：按开放度分档，每档列出场景名与任务正文。
 *
 * 场景名用界面语言（这是界面上的标签），任务正文用目标语言
 * （练德语的人看到英语任务，等于先翻译一遍再练）。
 */
function scenarioPicker(): HTMLElement {
  const picker = el('div', 'scene-picker');
  picker.setAttribute('role', 'menu');
  picker.setAttribute('aria-label', t('scene.pickerLabel'));

  const suggested = suggestedOpenness(currentCrowns());
  for (const group of groupByOpenness()) {
    const label = OPENNESS_LABEL[group.openness]();
    const section = el('div', 'scene-group');
    section.setAttribute('role', 'group');
    section.setAttribute('aria-label', label);
    const head = el('div', 'scene-group-head');
    head.append(el('span', 'scene-group-title', label));
    if (group.openness === suggested) {
      head.append(el('span', 'scene-badge', t('scene.recommended')));
    }
    section.append(head);
    for (const s of group.items) section.append(sceneItem(s));
    picker.append(section);
  }
  picker.append(el('p', 'scene-picker-hint', t('scene.pickerHint')));
  return picker;
}

/** 选择器里的一个场景。 */
function sceneItem(s: Scenario): HTMLElement {
  const item = el('button', 'scene-item');
  item.type = 'button';
  item.setAttribute('role', 'menuitemradio');
  item.dataset.scene = s.id;
  const current = store.activeScenario === s.id;
  item.setAttribute('aria-checked', String(current));
  if (current) item.classList.add('is-current');

  item.append(el('span', 'scene-item-name', t(s.sceneKey)));
  // 任务正文按目标语言给；完整版挂在整条上的悬停提示里，界面上留两行。
  const task = taskFor(s, targetLanguage());
  item.title = task;
  item.append(el('span', 'scene-item-task', task));

  item.addEventListener('click', () => {
    void pickScenario(s);
  });
  return item;
}

/**
 * 选中一个场景：换掉这一轮练什么。
 *
 * 挑中之后一定要有看得见的变化——不然这颗按钮又变成「点了没反应」。
 */
async function pickScenario(s: Scenario): Promise<void> {
  closeScenarioPopover();
  const language = targetLanguage();
  const prompt = scenarioPrompt(s, taskFor(s, language), language);
  const name = t(s.sceneKey);

  if (!store.session) {
    // 还没开口：把开场话填进输入框，等用户发送——与欢迎页的场景卡片一致。
    fillInput(prompt);
    showToast(t('scene.filled', { name }));
    return;
  }

  if (store.busy) {
    showToast(t('toast.busy'));
    return;
  }

  // 已经在练：开一段新会话，沿用当前搭子。旧会话留在侧栏历史里。
  store.busy = true;
  renderHeader();
  updateSendState();
  try {
    showChatView();
    // 旧对话必须先清：两段对话叠在同一个滚动区里，
    // 用户会以为「换完情境模型还在回答上一段」。
    clearMessages();
    await beginCoachSession(prompt, currentRole(), s.id);
    announce(t('scene.switched', { name }));
  } catch (e) {
    showError(t('chat.createFailed'), errorMessage(e), [
      { label: t('action.openSettings'), onClick: openSettings },
    ]);
  } finally {
    store.busy = false;
    renderHeader();
    updateSendState();
    // 批改栏与复盘页都指着上一段会话，不刷新就还是旧成绩。
    void refreshGradePanel();
    renderTimeline();
  }
}

/** 开合场景选择器；`open` 为真时只开不关。 */
export function toggleScenarioPopover(open?: boolean): void {
  const pop = byId('scene-popover');
  const btn = byId('btn-switch-scene');
  if (!pop || !btn) return;
  const next = open ?? pop.classList.contains('hidden');
  if (next) renderScenarioPicker();
  pop.classList.toggle('hidden', !next);
  btn.setAttribute('aria-expanded', String(next));
}

/** 收起场景选择器。 */
export function closeScenarioPopover(): void {
  const pop = byId('scene-popover');
  const btn = byId('btn-switch-scene');
  if (!pop) return;
  pop.classList.add('hidden');
  btn?.setAttribute('aria-expanded', 'false');
}

/** 重画选择器内容：换界面语言后，场景名与说明都要跟着换。 */
export function renderScenarioPicker(): void {
  const pop = byId('scene-popover');
  if (!pop) return;
  // 整块 .scene-picker 放进去（不是它的子节点）：限高与滚动条都挂在这个容器上，
  // 只搬子节点会让弹出层撑到比窗口还高，底部那几项直接看不见了。
  pop.replaceChildren(scenarioPicker());
}

/**
 * 绑定「换情境」。
 *
 * 交互与角色选择器同一套语言：点开弹出层、点外面收起、Esc 收起。
 */
export function mountScenarioSwitch(): void {
  const btn = byId('btn-switch-scene');
  const host = byId('scene-switch');
  if (!btn || !host) return;

  btn.addEventListener('click', (event) => {
    event.stopPropagation();
    toggleScenarioPopover();
  });

  // 点空白处收起：弹出层不能靠再次点击同一颗按钮才能关掉。
  document.addEventListener('mousedown', (event) => {
    if (host.contains(event.target as Node)) return;
    closeScenarioPopover();
  });

  // Esc 也收起：弹出层开着时这颗按钮还握着焦点，键盘用户的第一反应就是 Esc。
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    closeScenarioPopover();
  });

  // 选完即收（选中的那一条已经自己收起过一次，这里兜住点空白处的选择）。
  byId('scene-popover')?.addEventListener('click', () => closeScenarioPopover());
}
