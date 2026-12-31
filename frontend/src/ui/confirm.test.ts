import { describe, expect, it } from 'vitest';

/**
 * 应用内确认弹窗的「不许退回原生 confirm」门禁。
 *
 * Tauri 桌面端跑在 WKWebView 上，wry 的 WKUIDelegate 没有实现
 * `runJavaScriptConfirmPanelWithMessage`：原生 confirm 不弹窗，直接返回 false。
 * 于是每一次删除 / 清理都在调后端之前被自己吞掉，表现就是「点了没反应、
 * 也删不掉」。
 *
 * 这个坑很安静——代码看着完全正常，只有在真机里才复现。所以这里立一条
 * 硬门禁：源码里只要还留着原生 confirm 的调用，测试就红。
 */

/** 源码原文（含整个前端，不只是 ui/）。 */
const sources = import.meta.glob(['../**/*.ts', '../**/*.tsx'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

/** 按路径后缀取源码（glob 的键是相对本文件所在目录的）。 */
const sourceOf = (suffix: string): string => {
  for (const [file, src] of Object.entries(sources)) {
    if (file.endsWith(suffix)) return src;
  }
  return '';
};

/** 原生 confirm 的调用形态。散文里提到它不算数，只有真调用才算。 */
const NATIVE_CONFIRM = /\bwindow\s*\.\s*confirm\s*\(/;

describe('应用内确认弹窗', () => {
  it('前端源码里没有原生 confirm 的调用', () => {
    const hits = Object.entries(sources)
      .filter(([file]) => !file.endsWith('.test.ts'))
      .filter(([, src]) => NATIVE_CONFIRM.test(src))
      .map(([file]) => file);
    expect(hits).toEqual([]);
  });

  it('删除与清理都走应用内弹窗', () => {
    const sessions = sourceOf('/sessions.ts');
    expect(sessions).toContain('confirmAction');
    // 三处危险动作：一段删、多选删、清空。
    expect(sessions.match(/confirmAction\(/g)?.length ?? 0).toBe(3);
  });

  it('弹窗模块本身提供 confirmAction', () => {
    expect(sourceOf('/confirm.ts')).toContain('export function confirmAction');
  });
});
