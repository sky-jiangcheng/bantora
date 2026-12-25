/**
 * 侧栏与设置中的个人信息和近期评分样本。
 * 积分不等同能力：这里不再展示累计等级和皇冠，学习证据由学习计划单独呈现。
 */
import { api } from '../bridge';
import { mascotImg } from '../mascots';
import { userAvatarMascot } from '../lib/userAvatar';
import { t } from '../i18n';
import { el } from '../lib/dom';
import {
  awardsFrom,
  type MedalTier,
} from '../lib/awards';
import { refreshRolePickers } from './roles';
import { thresholds, store } from '../state/store';
import { announce, errorMessage, system } from './messages';

/** 用户显示名的长度上限，与 core 的 USER_NAME_MAX 对齐（parity 检查两侧）。 */
export const USER_NAME_MAX = 24;

/**
 * 用户显示名：配置里用户自己改的名字优先，空/缺省时用内置默认「阿叩」。
 *
 * 阿叩是用户本人的形象：这里读到的就是「你是谁」，改名后侧栏、
 * 设置里的成长卡同步生效（走 refreshProfileBlocks）。
 */
export function userName(): string {
  const name = store.config?.app?.user_profile?.name?.trim();
  return name || t('profile.name');
}

/** 奖牌图标：皇冠是王冠，其余三档是奖牌。 */
function medalIcon(tier: Exclude<MedalTier, 'none'>): string {
  return tier === 'crown'
    ? '<path d="M3.5 18.5h17"/><path d="m4.5 18-1.2-10 5.4 4L12 5.5l3.3 6.5 5.4-4-1.2 10"/>'
    : '<circle cx="12" cy="15" r="5.2"/><path d="m8.8 10.2-2.6-6.2"/><path d="m15.2 10.2 2.6-6.2"/>';
}

/** 奖牌图标节点。 */
export function medalIconNode(tier: Exclude<MedalTier, 'none'>): HTMLElement {
  const span = el('span', 'award-icon');
  span.innerHTML = `<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${medalIcon(
    tier,
  )}</svg>`;
  return span;
}

/** 当前累计等级（累计总分 / 100 + 1）。 */
export function currentLevel(): number {
  const scores = store.progress?.scores ?? [];
  return awardsFrom(scores, thresholds(store.config).confirm).level;
}

/** 拉一次长期进步数据，用于算等级与解锁。失败时静默——这块不是关键路径。 */
export async function refreshAwards(): Promise<void> {
  try {
    store.progress = await api.progressOverview(200);
  } catch {
    store.progress = null;
  }
  renderAwards();
  // 通关数可能刚跨过解锁线，角色选择器要跟着解锁。
  refreshRolePickers();
}

/**
 * 刷新页面上所有个人信息区（侧栏 + 设置面板）。
 *
 * 用类名找而不是 id：两处同时存在时 id 会撞，类名不会。
 */
export function renderAwards(): void {
  // 侧栏复用 profileBlock 的子节点，因此同时查找侧栏容器。
  const blocks = document.querySelectorAll<HTMLElement>('.profile-block, #side-profile');
  const scores = store.progress?.scores ?? [];
  for (const block of blocks) {
    const level = block.querySelector<HTMLElement>('.profile-level');
    if (level) { level.textContent = ''; level.hidden = true; }
    const medals = block.querySelector<HTMLElement>('.profile-medals');
    if (medals) { medals.replaceChildren(); medals.hidden = true; }
    const summary = block.querySelector<HTMLElement>('.profile-best');
    if (summary) summary.textContent = t('profile.recentRecords', { n: String(scores.length) });
  }

  // 设置里的「我的成长」面板：整块重建（内容全是算出来的，不依赖输入焦点）
  const host = document.getElementById('settings-profile');
  if (host) host.replaceChildren(growthPanel());
}

/**
 * 设置中仅解释记录口径，不再展示升级进度或将达标计数包装为能力成长。
 */
export function growthPanel(): HTMLElement {
  const panel = el('div', 'growth-panel');
  const summary = el('div', 'growth-summary');
  summary.append(el('p', '', t('profile.recentRecords', { n: String(store.progress?.scores.length ?? 0) })));
  summary.append(el('p', 'entry-note', t('profile.evidenceNote')));
  summary.append(el('p', 'entry-note', t('profile.continueLearning')));
  panel.append(summary);
  return panel;
}

/**
 * 个人信息区：用户头像、名称与近期评分样本数。
 *
 * 这里出现的是**用户本人**——阿叩是主角，不是陪练。
 */
export function profileBlock(): HTMLElement {
  const block = el('button', 'profile-block');
  block.type = 'button';
  const avatar = el('div', 'profile-avatar');
  avatar.innerHTML = mascotImg(userAvatarMascot(store.config), 'avatar-user-img');
  const info = el('div', 'profile-info');
  const name = el('div', 'profile-name');
  name.append(el('span', 'profile-name-text', userName()));
  name.append(el('span', 'profile-level'));
  info.append(name);
  const medals = el('div', 'profile-medals');
  info.append(medals);
  const best = el('div', 'profile-best');
  info.append(best);
  block.append(avatar, info);
  return block;
}

/**
 * 给侧栏外壳绑上「点名字就地编辑」。外壳静态存在，只需绑一次；
 * 提示走 aria-label，不占 title（title 是隐私提示的）。
 */
export function bindNameEdit(host: HTMLElement): void {
  if (host.dataset.nameEditBound === '1') return;
  host.dataset.nameEditBound = '1';
  host.setAttribute('aria-label', t('profile.editName'));
  host.addEventListener('click', () => {
    const name = host.querySelector<HTMLElement>('.profile-name');
    if (name) startNameEdit(host, name);
  });
}

/**
 * 就地编辑用户显示名。
 *
 * 阿叩是用户本人，名字理应由用户自己维护：点击侧栏名牌变输入框，
 * Enter/失焦提交（空值恢复默认「阿叩」），Esc 还原。保存走独立的
 * save_user_profile 小命令，不碰设置面板的整包草稿。
 */
function startNameEdit(block: HTMLElement, name: HTMLElement): void {
  if (block.dataset.editing === '1') return;
  const text = name.querySelector<HTMLElement>('.profile-name-text');
  if (!text) return;
  const current = store.config?.app?.user_profile?.name?.trim() ?? '';
  const input = el('input', 'rename-input');
  input.value = current;
  input.maxLength = USER_NAME_MAX;
  input.setAttribute('aria-label', t('profile.editName'));
  input.placeholder = t('profile.namePlaceholder');
  text.replaceChildren(input);
  input.focus();
  input.select();
  block.dataset.editing = '1';

  let done = false;
  const finish = (save: boolean): void => {
    if (done) return;
    done = true;
    delete block.dataset.editing;
    const raw = save ? input.value.trim() : current;
    if (!save || raw === current) {
      refreshProfileBlocks();
      return;
    }
    void api
      .saveUserProfile(raw)
      .then((cfg) => {
        store.config = cfg;
        refreshProfileBlocks();
        announce(
          raw
            ? t('profile.nameSaved', { name: raw })
            : t('profile.nameReset', { name: t('profile.name') }),
        );
      })
      .catch((e: unknown) => {
        system(t('profile.nameFailed', { msg: errorMessage(e) }));
        refreshProfileBlocks();
      });
  };
  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') {
      e.preventDefault();
      finish(true);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      finish(false);
    }
  });
  input.addEventListener('click', (e) => e.stopPropagation());
  input.addEventListener('blur', () => finish(true));
}

/**
 * 换语言后重绘个人信息区。
 *
 * 名字与等级徽标是用 DOM 拼的，`applyI18n` 只管带 `data-i18n` 的静态节点，
 * 英文界面里如果留着「阿叩」就是漏网之鱼。
 */
export function refreshProfileBlocks(): void {
  for (const block of document.querySelectorAll<HTMLElement>('.profile-block')) {
    const fresh = profileBlock();
    block.replaceChildren(...Array.from(fresh.childNodes));
  }
  // 侧栏那块是「把 profileBlock 的子节点塞进 #side-profile」，本身没有 .profile-block，
  // 早先只刷 .profile-block，于是英文界面里侧栏永远留着「阿叩」。
  const side = document.querySelector<HTMLElement>('#side-profile');
  if (side) {
    side.replaceChildren(...Array.from(profileBlock().childNodes));
    bindNameEdit(side);
  }
  renderAwards();
}
