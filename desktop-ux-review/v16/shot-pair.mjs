/* 改动前后各截一张练习屏（欢迎态），用于人眼比对。 */
import { launch, newPage, goto, settle } from './lib.mjs';

const pairs = [
  { url: 'http://localhost:5179/', dir: 'shots-before', name: '01-welcome' },
  { url: 'http://localhost:5178/', dir: 'shots', name: '01-welcome' },
];

for (const p of pairs) {
  const browser = await launch();
  const page = await newPage(browser, { viewport: { width: 1440, height: 900 } });
  await page.goto(p.url, { waitUntil: 'load' });
  await page.waitForSelector('#btn-new', { timeout: 10000 });
  await settle(page, 800);
  await page.screenshot({ path: `${p.dir}/${p.name}.png` });
  console.log('已截图', p.dir + '/' + p.name + '.png', p.url);
  await browser.close();
}
