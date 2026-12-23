/**
 * 侧栏个人信息区：阿叩本人 + 等级 + 奖牌。
 *
 * 这一块回答一个问题：「我练了多少、现在什么水平」。
 * 数据来自后端的长期进步汇总，前端只做汇总与展示（规则见 lib/awards.ts）。
 *
 * 同一套渲染服务侧栏与设置面板两处：侧栏是常驻的，
 * 设置面板里再给一份完整的，方便在换模型的时候顺手看看自己到了哪。
 */
import { api } from '../bridge';
import { icon } from '../icons';
import { mascotImg } from '../mascots';
import { t } from '../i18n';
import { el } from '../lib/dom';
import {
  awardsFrom,
  levelProgress,
  nextUnlock,
  unlockRoad,
  type MedalTier,
} from '../lib/awards';
import { ROLES, currentRole, refreshRolePickers, roleView } from './roles';
import { thresholds, store } from '../state/store';
import { announce, errorMessage, system } from './messages';

/** 用户显示名的长度上限，与 core 的 USER_NAME_MAX 对齐（parity 检查两侧）。 */
export const USER_NAME_MAX = 24;

/**
 * 用户显示名：配置里用户自己改的名字优先，空/缺省时用内置默认「阿吒」。
 *
 * 阿吒是用户本人的形象：这里读到的就是「你是谁」，改名后侧栏、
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
  // 侧栏那块是把 profileBlock 的子节点塞进 #side-profile，本身没有 .profile-block；
  // 只查 .profile-block 会让侧栏等级停在首次渲染的 Lv.1。
  const blocks = document.querySelectorAll<HTMLElement>('.profile-block, #side-profile');
  const scores = store.progress?.scores ?? [];
  const limits = thresholds(store.config);
  const awards = awardsFrom(scores, limits.confirm);

  for (const block of blocks) {
    const level = block.querySelector<HTMLElement>('.profile-level');
    if (level) level.textContent = t('profile.level', { level: String(awards.level) });

    const medals = block.querySelector<HTMLElement>('.profile-medals');
    if (medals) {
      medals.replaceChildren();
      const chip = el('span', 'award award--crown');
      chip.title = t('growth.crownTip', {
        count: String(awards.crowns),
        confirm: String(limits.confirm),
      });
      chip.setAttribute('aria-label', chip.title);
      chip.append(medalIconNode('crown'));
      chip.append(el('span', 'award-count', String(awards.crowns)));
      medals.append(chip);

      const upcoming = nextUnlock(
        awards.crowns,
        currentRole(),
        ROLES.map((r) => r.id),
      );
      if (upcoming) {
        const hint = el('span', 'award-unlock');
        hint.textContent = t('award.unlock', {
          need: String(upcoming.need),
          role: t(ROLES.find((r) => r.id === upcoming.role)!.nameKey),
        });
        hint.title = t('role.lockedTip', {
          need: String(upcoming.need),
          confirm: String(limits.confirm),
        });
        medals.append(hint);
      }
    }

    const best = block.querySelector<HTMLElement>('.profile-best');
    if (best) {
      best.textContent = awards.best > 0 ? t('profile.best', { score: String(awards.best) }) : '';
    }
  }

  // 设置里的「我的成长」面板：整块重建（内容全是算出来的，不依赖输入焦点）
  const host = document.getElementById('settings-profile');
  if (host) host.replaceChildren(growthPanel());
}

/**
 * 「我的成长」面板（设置 → 外观）：等级进度 + 通关规则 + 解锁路线。
 *
 * 侧栏那块个人信息只够摆「我是谁、几级、几冠」；通关是什么意思、怎么通关、
 * 通关能解锁谁——这些得有一个能停下来读的地方，就是这张卡。
 * 数字全部来自 awardsFrom / levelProgress / unlockRoad 同一套口径。
 */
export function growthPanel(): HTMLElement {
  const scores = store.progress?.scores ?? [];
  const limits = thresholds(store.config);
  const awards = awardsFrom(scores, limits.confirm);
  const lp = levelProgress(awards.total);
  const cur = currentRole();
  const ids = ROLES.map((r) => r.id);
  const road = unlockRoad(awards.crowns, cur, ids);
  const next = nextUnlock(awards.crowns, cur, ids);

  const panel = el('div', 'growth-panel');

  // —— 左：我是谁 + 等级进度 + 皇冠 ——
  const summary = el('div', 'growth-summary');
  const top = el('div', 'growth-top');
  const avatar = el('div', 'growth-avatar');
  avatar.innerHTML = mascotImg('kou-avatar', 'growth-avatar-img');
  top.append(avatar);

  const main = el('div', 'growth-main');
  const head = el('div', 'growth-head');
  head.append(el('span', 'growth-name', userName()));
  head.append(el('span', 'growth-level', t('profile.level', { level: String(awards.level) })));
  if (awards.best > 0) {
    head.append(el('span', 'growth-best', t('profile.best', { score: String(awards.best) })));
  }
  main.append(head);

  const meter = el('div', 'growth-meter');
  const track = el('div', 'growth-meter-track');
  const fill = el('div', 'growth-meter-fill');
  fill.style.width = `${lp.pct}%`;
  track.append(fill);
  meter.append(track);
  meter.append(
    el(
      'span',
      'growth-meter-note',
      t('growth.levelNote', {
        total: String(awards.total),
        next: String(lp.level + 1),
        need: String(lp.need),
      }),
    ),
  );
  main.append(meter);
  top.append(main);

  const crown = el('div', 'growth-crown');
  const crownIco = el('span', 'growth-crown-icon');
  crownIco.innerHTML = icon('crown');
  crown.append(crownIco);
  crown.append(el('b', 'growth-crown-num', String(awards.crowns)));
  crown.append(el('span', 'growth-crown-label', t('growth.crownLabel')));
  crown.title = t('growth.crownTip', {
    count: String(awards.crowns),
    confirm: String(limits.confirm),
  });
  top.append(crown);
  summary.append(top);

  // 下一个解锁：谁、还差几次，带一小段进度轨。
  if (next) {
    const step = road.find((r) => r.role === next.role);
    const at = step?.at ?? next.need;
    const pct = at > 0 ? Math.min(100, Math.round((awards.crowns / at) * 100)) : 100;
    const box = el('div', 'growth-next');
    box.append(
      el(
        'span',
        'growth-next-text',
        t('growth.nextUnlock', {
          role: t(roleView(next.role).nameKey),
          need: String(next.need),
        }),
      ),
    );
    const ntrack = el('div', 'growth-next-track');
    const nfill = el('div', 'growth-next-fill');
    nfill.style.width = `${pct}%`;
    ntrack.append(nfill);
    box.append(ntrack);
    summary.append(box);
  } else {
    summary.append(el('div', 'growth-all-unlocked', t('growth.allUnlocked')));
  }

  panel.append(summary);

  // —— 右：怎样算通关（阈值从配置读，不写死 85/90/3）——
  const rule = el('details', 'growth-rule');
  rule.append(el('summary', 'growth-rule-title', t('growth.ruleTitle')));
  const steps = el('div', 'growth-rule-steps');
  const addRule = (kind: string, tag: string, title: string, note: string): void => {
    const item = el('div', `growth-rule-item growth-rule-item--${kind}`);
    item.append(el('span', 'growth-rule-tag', tag));
    item.append(el('b', 'growth-rule-item-title', title));
    item.append(el('span', 'growth-rule-item-note', note));
    steps.append(item);
  };
  addRule(
    'pass',
    t('growth.rulePassTag', { confirm: String(limits.confirm) }),
    t('growth.rulePassTitle'),
    t('growth.rulePassNote'),
  );
  addRule(
    'retry',
    t('growth.ruleRetryTag', { confirm: String(limits.confirm) }),
    t('growth.ruleRetryTitle'),
    t('growth.ruleRetryNote', { max: String(limits.max) }),
  );
  addRule(
    'release',
    t('growth.ruleReleaseTag', { max: String(limits.max) }),
    t('growth.ruleReleaseTitle'),
    t('growth.ruleReleaseNote'),
  );
  rule.append(steps);
  panel.append(rule);

  // —— 下：解锁路线已有角色选择卡展示，保留于详细规则内供查阅 ——
  const roadBox = el('div', 'growth-road');
  roadBox.append(el('div', 'growth-rule-title', t('growth.roadTitle')));
  const list = el('div', 'growth-road-list');
  for (const step of road) {
    const view = roleView(step.role);
    const item = el(
      'div',
      `growth-road-item${step.unlocked ? ' is-unlocked' : ''}${view.id === cur ? ' is-current' : ''}`,
    );
    const art = el('span', 'growth-road-art');
    art.innerHTML = mascotImg(view.avatar);
    item.append(art);
    item.append(el('span', 'growth-road-name', t(view.nameKey)));
    item.append(
      el(
        'span',
        'growth-road-tag',
        step.unlocked
          ? t('growth.roadUnlocked')
          : t('growth.roadLocked', { need: String(step.remain) }),
      ),
    );
    list.append(item);
  }
  roadBox.append(list);
  rule.append(roadBox);

  return panel;
}

/**
 * 个人信息区：阿叩的头像 + 等级 + 奖牌行 + 最高分。
 *
 * 这里出现的是**用户本人**——阿叩是主角，不是陪练。
 */
export function profileBlock(): HTMLElement {
  const block = el('button', 'profile-block');
  block.type = 'button';
  const avatar = el('div', 'profile-avatar');
  avatar.innerHTML = mascotImg('kou-avatar', 'avatar-user-img');
  const info = el('div', 'profile-info');
  const name = el('div', 'profile-name');
  name.append(el('span', 'profile-name-text', userName()));
  name.append(el('span', 'profile-level', t('profile.level', { level: String(currentLevel()) })));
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
 * 阿吒是用户本人，名字理应由用户自己维护：点击侧栏名牌变输入框，
 * Enter/失焦提交（空值恢复默认「阿吒」），Esc 还原。保存走独立的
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
