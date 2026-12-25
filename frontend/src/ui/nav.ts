/**
 * 导航组件：一套标记与样式，几处导航共用。
 *
 * 一级导航（练习 / 复盘 / 成长 / 设置）、设置页内轨、侧栏筛选入口
 * 都用这里的 `.rail` / `.rail-item`：同一个产品里不再出现三种各画各的
 * 分段控件——「这一组按钮是一组导航」这件事，用户只要学一次。
 */
import { icon, type IconName } from '../icons';

/** 一个导航项。 */
export interface RailItem {
  /** 稳定 id：既作 DOM id 后缀，也作选中态的判据。 */
  id: string;
  /** 界面文案（调用方给已本地化的文本）。 */
  label: string;
  /** 可选图标。 */
  icon?: IconName;
  /** i18n 键：给了它，切语言时 applyI18n 会自己刷，不用外部重绘。 */
  labelKey?: string;
  /** 面板 id：写进 aria-controls，读屏能跳到对应的内容区。 */
  controls?: string;
  /** 额外的 data-* 属性（设置页用它带分区 id）。 */
  data?: Record<string, string>;
}

export interface RailOptions {
  /** 排列方向：横向（一级导航）/ 纵向（设置页内轨）。 */
  direction?: 'horizontal' | 'vertical';
  /** 无障碍名（整个导航组）。 */
  label: string;
  /** 初始选中项的 id。 */
  active?: string;
  /** 附加类名（视图用它做局部布局）。 */
  className?: string;
  /** 按钮 id 前缀：同一页里两组导航时避免撞名。 */
  idPrefix?: string;
}

/**
 * 建一组导航。
 *
 * 项一律是 `role="tab"` + `aria-selected`：横向的是一级视图切换，
 * 纵向的是设置页分区切换，两者都是「一组里只亮一个」，语义相同。
 */
export function rail(items: RailItem[], opts: RailOptions): HTMLElement {
  const nav = document.createElement('nav');
  nav.className = `rail rail--${opts.direction ?? 'horizontal'}${opts.className ? ` ${opts.className}` : ''}`;
  nav.setAttribute('role', 'tablist');
  nav.setAttribute('aria-label', opts.label);
  const prefix = opts.idPrefix ?? 'tab-';

  for (const item of items) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'rail-item';
    btn.id = `${prefix}${item.id}`;
    btn.dataset.railItem = item.id;
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-selected', 'false');
    if (item.controls) btn.setAttribute('aria-controls', item.controls);
    for (const [key, value] of Object.entries(item.data ?? {})) btn.dataset[key] = value;
    if (item.icon) btn.insertAdjacentHTML('beforeend', icon(item.icon));
    const label = document.createElement('span');
    label.className = 'rail-item-label';
    label.textContent = item.label;
    if (item.labelKey) label.dataset.i18n = item.labelKey;
    btn.append(label);
    nav.append(btn);
  }

  if (opts.active) selectRail(nav, opts.active);
  return nav;
}

/**
 * 把一组导航的选中态对齐到某个 id。
 *
 * 选中项同时被标记成 `tabindex="-1"` 的兄弟项：键盘用户用方向键在组内移动，
 * 只有选中项能 Tab 进来。
 */
export function selectRail(nav: HTMLElement, id: string): void {
  for (const btn of Array.from(nav.querySelectorAll<HTMLElement>('.rail-item'))) {
    const on = btn.dataset.railItem === id;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-selected', String(on));
    btn.tabIndex = on ? 0 : -1;
  }
}

/**
 * 给一组导航绑上「点哪一项」的动作，并支持方向键移动。
 *
 * 键盘行为与原生 tablist 一致：左右（纵向时上下）移动、Home/End 跳到头尾。
 */
export function bindRail(nav: HTMLElement, onSelect: (id: string) => void): void {
  nav.addEventListener('click', (event) => {
    const target = (event.target as HTMLElement).closest<HTMLElement>('.rail-item');
    const id = target?.dataset.railItem;
    if (id) onSelect(id);
  });

  nav.addEventListener('keydown', (event) => {
    const keys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'];
    if (!keys.includes(event.key)) return;
    const items = Array.from(nav.querySelectorAll<HTMLElement>('.rail-item'));
    if (items.length === 0) return;
    event.preventDefault();
    const current = items.findIndex((item) => item === document.activeElement);
    const vertical = nav.classList.contains('rail--vertical');
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? items.length - 1
          : (current + (event.key === (vertical ? 'ArrowDown' : 'ArrowRight') ? 1 : -1) + items.length) %
            items.length;
    const target = items[next];
    if (!target) return;
    const id = target.dataset.railItem;
    if (id) onSelect(id);
    target.focus();
  });
}
