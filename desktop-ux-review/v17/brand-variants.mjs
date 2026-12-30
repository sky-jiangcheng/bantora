/**
 * 品牌块的三种形态：深色主题、窄窗、折叠侧栏。
 *
 * 窄窗是最容易出问题的地方：侧栏一窄，锁标要缩、符号要换档，
 * 副标题也可能被挤掉——这些都用脚本量，不用肉眼。
 */
import { chromium } from '/Users/jiangcheng/.nvm/versions/node/v20.19.5/lib/node_modules/playwright/node_modules/playwright-core/index.mjs';
import { APP_URL, mockSrc } from './lib.mjs';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.dirname(new URL(import.meta.url).pathname);
const SHOTS = path.join(ROOT, 'shots');

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const fails = [];

async function open(viewport, init = {}) {
  const context = await browser.newContext({ viewport, locale: 'zh-CN', timezoneId: 'Asia/Shanghai', deviceScaleFactor: 1 });
  await context.addInitScript(({ src, init }) => {
    for (const [key, value] of Object.entries(init)) localStorage.setItem(key, value);
    // eslint-disable-next-line no-new-func
    new Function(src)();
  }, { src: mockSrc, init });
  const page = await context.newPage();
  page.on('dialog', async (d) => d.accept());
  await page.goto(APP_URL, { waitUntil: 'load' });
  await page.waitForSelector('#btn-new', { timeout: 10000 });
  await page.waitForTimeout(400);
  return { context, page };
}

const measure = (page) =>
  page.evaluate(() => {
    const svg = document.querySelector('#side-brand-lockup svg');
    const sub = document.querySelector('.side-brand-sub');
    const sidebar = document.querySelector('.sidebar');
    if (!svg || !sub || !sidebar) return { error: '品牌块结构缺失' };
    const body = svg.querySelector('g path');
    const bars = svg.querySelectorAll('g rect');
    const word = svg.querySelector('path[transform]');
    const bodyRect = body.getBoundingClientRect();
    const barRect = bars[0].getBoundingClientRect();
    const wordRect = word.getBoundingClientRect();
    const svgRect = svg.getBoundingClientRect();
    const subRect = sub.getBoundingClientRect();
    const sideRect = sidebar.getBoundingClientRect();
    const wordColor = getComputedStyle(word).fill;
    return {
      tier: svg.className.baseVal.includes('full') ? 'full' : 'compact',
      bodyH: bodyRect.height,
      barCount: bars.length,
      barThickness: barRect.height,
      gap: wordRect.left - bodyRect.right,
      wordH: wordRect.height,
      lockupW: svgRect.width,
      lockupRight: svgRect.right,
      sideRight: sideRect.right,
      subText: (sub.textContent || '').trim(),
      subClipped: sub.scrollWidth > sub.clientWidth + 1,
      subBottom: subRect.bottom,
      sideVisible: getComputedStyle(sidebar).display !== 'none',
      markFill: getComputedStyle(body).fill,
      wordColor,
    };
  });

// 1) 深色主题
{
  const { context, page } = await open({ width: 1440, height: 900 }, { 'sololexis.theme': 'dark' });
  const m = await measure(page);
  console.log('深色主题：', JSON.stringify(m));
  if (!m.error) {
    if (m.markFill === 'rgb(15, 98, 254)') fails.push('深色主题下气泡还是浅色版的蓝');
    if (m.wordColor === 'rgb(23, 24, 28)') fails.push('深色主题下字样还是深色');
    await page.screenshot({ path: path.join(SHOTS, 'brand-dark.png') });
    const side = await page.$('.sidebar');
    if (side) await side.screenshot({ path: path.join(SHOTS, 'brand-sidebar-dark.png') });
  } else fails.push(m.error);
  await context.close();
}

// 2) 窄窗
{
  // 窄窗下侧栏会自动折叠（<900px），这里显式固定成展开，才能量到品牌块
  const { context, page } = await open({ width: 720, height: 560 }, { 'sololexis.sidebarCollapsed': '0' });
  const m = await measure(page);
  console.log('窄窗 720×560：', JSON.stringify(m));
  if (!m.error) {
    if (m.tier !== 'compact') fails.push(`窄窗下还是完整版（${m.tier}）`);
    if (m.barCount !== 2) fails.push(`窄窗下紧凑版有 ${m.barCount} 条杠`);
    if (m.bodyH >= 48) fails.push(`窄窗下符号还是 ${m.bodyH.toFixed(1)}px（应缩到 48px 以下）`);
    const ratio = m.gap / m.barThickness;
    if (Math.abs(ratio - 2.6) > 0.05) fails.push(`窄窗下间距比例 ${ratio.toFixed(3)}（应为 2.6）`);
    if (m.lockupRight > m.sideRight - 11) fails.push('窄窗下锁标顶到侧栏右沿');
    if (m.subClipped) fails.push('窄窗下副标题被截断');
    await page.screenshot({ path: path.join(SHOTS, 'brand-narrow.png') });
    const side = await page.$('.sidebar');
    if (side) await side.screenshot({ path: path.join(SHOTS, 'brand-sidebar-narrow.png') });
  } else fails.push(m.error);
  await context.close();
}

fs.writeFileSync(path.join(ROOT, 'checks-brand-variants.json'), JSON.stringify({ fails }, null, 2));
console.log(fails.length ? `✗ ${fails.join('；')}` : '✓ 深色 / 窄窗两态通过');
await browser.close();
process.exit(fails.length ? 1 : 0);
