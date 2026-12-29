/**
 * 极简 toast：busy 期间被吞的操作要有回声。
 *
 * 背景：newSession / switchMode / send 在 store.busy 时静默 return——真实模型
 * 打分要 10–30 秒，这段时间里点「新对话」「写作」毫无反馈，赶时间的用户会
 * 以为按钮坏了。这里给一个不打断流程的小提示条，出现即走，不排队不堆叠。
 *
 * 只有一个实例：重复触发时刷新文案与计时，避免叠出一摞 toast。
 */
import { el } from '../lib/dom';

const TOAST_ID = 'sololexis-toast';
const TOAST_MS = 2400;

let hideTimer: ReturnType<typeof setTimeout> | null = null;

function toastNode(): HTMLElement {
  let node = document.getElementById(TOAST_ID);
  if (!node) {
    node = el('div');
    node.id = TOAST_ID;
    node.setAttribute('role', 'status');
    node.setAttribute('aria-live', 'polite');
    document.body.append(node);
  }
  return node;
}

/** 显示一条轻提示；重复调用会替换文案并重新计时。 */
export function showToast(text: string): void {
  const node = toastNode();
  node.textContent = text;
  node.classList.add('show');
  if (hideTimer) clearTimeout(hideTimer);
  hideTimer = setTimeout(() => {
    node.classList.remove('show');
    hideTimer = null;
  }, TOAST_MS);
}
