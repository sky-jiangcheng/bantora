import { launch, newPage, goto, settle } from './lib.mjs';

const browser = await launch();
const page = await newPage(browser, { viewport: { width: 1440, height: 900 } });
page.on('pageerror', (e) => console.log('!! pageerror:', String(e).slice(0, 200)));
await goto(page);
await settle(page, 500);
await page.evaluate(() => { window.__opensayMock.controls.nextTotals = [84, 92]; });

// 发两句
await page.evaluate(() => document.querySelector('.welcome-more')?.setAttribute('open', ''));
await page.click('.chip >> nth=0', { timeout: 8000 });
await page.fill('#input', 'Last weekend I go to park with friend and eat sandwich.');
await page.press('#input', 'Enter');
await settle(page, 1200);
await page.fill('#input', 'I went to the park with a friend because the weather was perfect.');
await page.press('#input', 'Enter');
await settle(page, 2000);
await page.screenshot({ path: 'shots/probe-wide-chat.png' });

// 批改栏可见性与内容
const grade = await page.evaluate(() => {
  const aside = document.getElementById('grade');
  const body = document.getElementById('grade-body');
  const r = aside?.getBoundingClientRect();
  return {
    asideVisible: !!r && r.width > 0,
    asideRect: r ? { x: Math.round(r.x), w: Math.round(r.width) } : null,
    bodyText: body?.textContent?.trim().slice(0, 160) ?? null,
    bodyChildCount: body?.children.length ?? 0,
  };
});
console.log('grade aside @1440:', JSON.stringify(grade, null, 2));

// 窄窗口对比
await page.setViewportSize({ width: 960, height: 720 });
await settle(page, 600);
const gradeNarrow = await page.evaluate(() => {
  const aside = document.getElementById('grade');
  const cs = aside ? getComputedStyle(aside) : null;
  const body = document.getElementById('grade-body');
  return {
    display: cs?.display,
    bodyChildCount: body?.children.length ?? 0,
    bodyText: body?.textContent?.trim().slice(0, 80) ?? null,
  };
});
console.log('grade aside @960:', JSON.stringify(gradeNarrow));
await page.screenshot({ path: 'shots/probe-narrow-chat.png' });
await browser.close();
