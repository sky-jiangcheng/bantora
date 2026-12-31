/**
 * 应用内确认弹窗。
 *
 * **为什么不用 window.confirm**：Tauri 桌面端跑在 WKWebView 上，wry 只给
 * WKUIDelegate 实现了文件上传那一个方法，没有实现
 * `runJavaScriptConfirmPanelWithMessage`。WebKit 在这种情况下**不弹窗、
 * 直接返回 false**——本机实测（Swift + WKWebView，复刻 wry 的 delegate
 * 配置）结果是 confirm 立刻返回 false、面板从未出现。
 *
 * 后果很致命：每一次删除 / 清理都在调用后端之前被自己 abort 掉，
 * 用户看到的就是「点了没反应、也删不掉」。所以确认必须由应用自己画。
 *
 * 顺带解决的：原生 confirm 盖在应用自己的窗口上，样式不可控、焦点不归位、
 * 也读不到当前界面语言。这里的弹窗走应用的令牌与文案，Esc 取消、
 * 关闭后焦点回到触发它的那颗按钮。
 */
import { t } from '../i18n';
import { el } from '../lib/dom';

export interface ConfirmOptions {
  /** 标题：一句话说清要做什么。 */
  title: string;
  /** 正文：把后果讲明白（会删几段、能不能撤销）。 */
  message: string;
  /** 确认按钮文案，默认「确定」。 */
  confirmLabel?: string;
  /** 取消按钮文案，默认「取消」。 */
  cancelLabel?: string;
  /** 危险操作：确认按钮用警示色，初始焦点落在取消上。 */
  danger?: boolean;
}

/** 当前打开的弹窗的收尾函数；同一时刻只允许一个。 */
let pending: ((ok: boolean) => void) | null = null;

/**
 * 弹一个确认框，等用户拍板。
 *
 * 返回 true 表示确认，返回 false 表示取消或 Esc。
 */
export function confirmAction(options: ConfirmOptions): Promise<boolean> {
  // 上一张还没关就又弹一张：把上一张按「取消」收掉，别让两个遮罩叠着。
  if (pending) {
    const close = pending;
    pending = null;
    close(false);
  }
  return new Promise<boolean>((resolve) => {
    pending = resolve;
    mountDialog(options, resolve);
  });
}

/** 画弹窗并接上键盘与焦点。 */
function mountDialog(options: ConfirmOptions, resolve: (ok: boolean) => void): void {
  const opener = document.activeElement as HTMLElement | null;

  const mask = el('div', 'confirm-mask');
  const panel = el('div', 'confirm-panel');
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.tabIndex = -1;

  const titleId = 'confirm-title';
  const title = el('h2', 'confirm-title', options.title);
  title.id = titleId;
  panel.setAttribute('aria-labelledby', titleId);

  panel.append(title, el('p', 'confirm-message', options.message));

  const actions = el('div', 'confirm-actions');
  const cancel = el('button', 'btn btn--ghost', options.cancelLabel ?? t('confirm.cancel'));
  cancel.type = 'button';
  const ok = el(
    'button',
    options.danger ? 'btn btn--danger' : 'btn btn--primary',
    options.confirmLabel ?? t('confirm.ok'),
  );
  ok.type = 'button';
  actions.append(cancel, ok);
  panel.append(actions);
  mask.append(panel);
  document.body.append(mask);

  let closed = false;
  const close = (result: boolean): void => {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey, true);
    mask.remove();
    pending = null;
    // 焦点还回触发它的那颗按钮：键盘用户不会突然「失去落点」。
    if (opener && document.contains(opener)) opener.focus();
    resolve(result);
  };

  cancel.addEventListener('click', () => close(false));
  ok.addEventListener('click', () => close(true));
  // 点遮罩空白处 = 取消（和别的模态一致），点面板本身不算。
  mask.addEventListener('mousedown', (event) => {
    if (event.target === mask) close(false);
  });

  /** 面板里能聚焦的节点，按顺序循环。 */
  const focusables = (): HTMLElement[] =>
    Array.from(panel.querySelectorAll<HTMLElement>('button, [href], input, select, textarea')).filter(
      (node) => !node.hasAttribute('disabled'),
    );

  function onKey(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close(false);
      return;
    }
    if (event.key !== 'Tab') return;
    // 焦点锁在弹窗里：Tab 在两颗按钮之间来回，不跑到背后的界面上去。
    const nodes = focusables();
    if (nodes.length === 0) return;
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  document.addEventListener('keydown', onKey, true);
  // 危险操作把初始焦点放在「取消」上：手快按回车时不至于直接删掉。
  (options.danger ? cancel : ok).focus();
}
