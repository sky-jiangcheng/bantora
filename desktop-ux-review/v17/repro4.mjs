/* 复现四：只是等 40 秒，看 Chrome 会不会被系统杀掉。 */
import { launch, newPage, goto, settle } from './lib.mjs';

const browser = await launch();
const page = await newPage(browser, { viewport: { width: 1440, height: 900 }, controls: { seed: 'rich' } });
page.on('crash', () => console.log('!! PAGE CRASH'));
page.on('close', () => console.log('!! PAGE CLOSE'));
await goto(page);
await settle(page, 600);

console.log('开始等 40 秒…');
for (let i = 0; i < 8; i += 1) {
  await settle(page, 5000);
  console.log(`  ${(i + 1) * 5}s，浏览器还活着：${browser.isConnected()}`);
  if (!browser.isConnected()) break;
}
await browser.close().catch(() => {});
console.log('结束');
