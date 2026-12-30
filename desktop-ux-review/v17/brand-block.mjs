/**
 * 品牌块体检：侧栏顶部那套「符号 + 字标 + 副标题」。
 *
 * 尺寸不靠肉眼判断，全部从渲染后的 DOM 量：
 * - 气泡本体高度（§7.1：完整版 ≥48px）；
 * - 符号右缘到字样左缘的间距 ÷ 首条杠宽度（§6：= 2.6）；
 * - 字样高度、副标题是否被截断、品牌块有没有溢出侧栏。
 *
 * 跑得短：这个机器上的 Chrome 进程大约 25–30 秒会被系统杀掉。
 */
import { launch, newPage, goto, shot, settle, save, results } from './lib.mjs';

const browser = await launch();
const page = await newPage(browser);

await goto(page);

const brand = await page.evaluate(() => {
  const svg = document.querySelector('#side-brand-lockup svg');
  const sub = document.querySelector('.side-brand-sub');
  const sidebar = document.querySelector('.sidebar');
  if (!svg || !sub || !sidebar) return { error: '品牌块结构缺失' };

  const body = svg.querySelector('g path'); // 气泡本体
  const tail = svg.querySelector('g path:nth-of-type(2)');
  const bars = svg.querySelectorAll('g rect');
  const word = svg.querySelector('path[transform]:not(g path)');

  const bodyRect = body.getBoundingClientRect();
  const barRect = bars[0].getBoundingClientRect(); // rect 的 height 才是杠的粗细（width 是长度）
  const wordRect = word.getBoundingClientRect();
  const svgRect = svg.getBoundingClientRect();
  const subRect = sub.getBoundingClientRect();
  const sideRect = sidebar.getBoundingClientRect();
  const subStyle = getComputedStyle(sub);

  return {
    tier: svg.className.baseVal,
    bodyH: bodyRect.height,
    bodyW: bodyRect.width,
    barThickness: barRect.height,
    barCount: bars.length,
    gap: wordRect.left - bodyRect.right,
    wordH: wordRect.height,
    wordW: wordRect.width,
    lockupW: svgRect.width,
    lockupRight: svgRect.right,
    sideRight: sideRect.right,
    subText: (sub.textContent || '').trim(),
    subFont: subStyle.fontSize,
    subClipped: sub.scrollWidth > sub.clientWidth + 1,
    subRect: { top: subRect.top, bottom: subRect.bottom },
    sideLeft: sideRect.left,
    lockupLeft: svgRect.left,
  };
});

console.log('品牌块实测：', JSON.stringify(brand, null, 2));

const fails = [];
if (brand.error) fails.push(brand.error);
else {
  if (brand.tier.includes('full') && brand.bodyH < 47.9) fails.push(`气泡本体只有 ${brand.bodyH.toFixed(1)}px（完整版应 ≥48px）`);
  if (brand.barCount !== 3 && brand.tier.includes('full')) fails.push(`完整版只有 ${brand.barCount} 条杠`);
  if (brand.tier.includes('compact') && brand.barCount !== 2) fails.push(`紧凑版只有 ${brand.barCount} 条杠`);
  const ratio = brand.gap / brand.barThickness;
  if (Math.abs(ratio - 2.6) > 0.05) fails.push(`符号与字样间距 = ${ratio.toFixed(3)} × 首条杠宽（应为 2.6）`);
  if (brand.wordH < 23 || brand.wordH > 26) fails.push(`字样高度 ${brand.wordH.toFixed(1)}px 不在 23–26px 之间`);
  if (brand.subText !== '碎片时间的语言自习角') fails.push(`副标题文案是「${brand.subText}」`);
  if (brand.subClipped) fails.push('副标题被截断');
  if (parseFloat(brand.subFont) < 11) fails.push(`副标题字号 ${brand.subFont} 过小`);
  if (brand.lockupRight > brand.sideRight - 11) fails.push('锁标顶到侧栏右沿了');
  if (brand.lockupLeft < brand.sideLeft) fails.push('锁标溢出侧栏左沿');
}

await shot(page, 'brand-block', '侧栏品牌块（符号 + 字标 + 副标题）');

// 侧栏局部截图
const side = await page.$('.sidebar');
if (side) await side.screenshot({ path: new URL('./shots/brand-sidebar.png', import.meta.url).pathname });

results.steps.push({ label: '品牌块体检', ok: fails.length === 0, error: fails.join('；') || undefined });
save();

console.log(fails.length ? `✗ 品牌块体检失败：${fails.join('；')}` : '✓ 品牌块体检通过');
await browser.close();
process.exit(fails.length ? 1 : 0);
