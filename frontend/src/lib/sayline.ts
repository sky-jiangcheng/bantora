/**
 * 小译示范句的轻量解析（走查缺陷 A 轻方案）。
 *
 * 约定：小译提示「最后给出一句可以直接照着说的目标语言」，模型收尾基本是
 * 「……说：<示范句>」。这里取**最后一个冒号**（全角/半角）之后的内容作为示范句，
 * 不碰模型输出契约：解析不出（无冒号、残句过短）就返回 null，调用方回落整段。
 *
 * 只做纯文本解析，可测；展示与填入交给 messages 层。
 */
export function extractSayLine(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  // 从最后一个冒号往前找：示范句自身可能再含冒号（如邮件主题、时间），
  // 最后一个冒号后的残句太短时回退到更早的引导冒号。
  let idx = Math.max(trimmed.lastIndexOf('：'), trimmed.lastIndexOf(':'));
  while (idx >= 0) {
    const say = trimmed.slice(idx + 1).trim();
    if (say.length >= 8 && say.length <= 300) return say;
    idx = Math.max(trimmed.lastIndexOf('：', idx - 1), trimmed.lastIndexOf(':', idx - 1));
  }
  return null;
}
