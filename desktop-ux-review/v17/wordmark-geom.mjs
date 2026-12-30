/* 取字标权威几何：用浏览器的 getBBox 量，不靠解析路径字符串猜。 */
import { chromium } from '/Users/jiangcheng/.nvm/versions/node/v20.19.5/lib/node_modules/playwright/node_modules/playwright-core/index.mjs';
import fs from 'node:fs';

const ROOT = '/Users/jiangcheng/Workspace/Script/sololexis';
const svg = fs.readFileSync(`${ROOT}/brand/sololexis-lockup.svg`, 'utf8');

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage();
await page.setContent(
  `<!doctype html><html><body style="margin:0">${svg.replace(/<\?xml[^>]*\?>/, '')}</body></html>`,
);
await page.waitForTimeout(300);

const out = await page.evaluate(() => {
  const svgEl = document.querySelector('svg');
  const paths = Array.from(svgEl.querySelectorAll('path'));
  const word = paths[paths.length - 1];
  const bb = word.getBBox();
  const tr = word.getAttribute('transform');
  const g = svgEl.querySelector('g');
  const gbb = g.getBBox();
  const gtr = g.getAttribute('transform');
  const rects = Array.from(svgEl.querySelectorAll('rect')).map((r) => ({
    x: +r.getAttribute('x'),
    y: +r.getAttribute('y'),
    w: +r.getAttribute('width'),
    h: +r.getAttribute('height'),
  }));
  return {
    viewBox: svgEl.getAttribute('viewBox'),
    wordBBox: { x: bb.x, y: bb.y, w: bb.width, h: bb.height },
    wordTransform: tr,
    symBBox: { x: gbb.x, y: gbb.y, w: gbb.width, h: gbb.height },
    symTransform: gtr,
    rects,
    d: word.getAttribute('d'),
    len: word.getAttribute('d').length,
  };
});

await browser.close();

console.log('viewBox      :', out.viewBox);
console.log('字标 transform:', out.wordTransform);
console.log('字标 bbox    :', JSON.stringify(out.wordBBox));
console.log('符号 transform:', out.symTransform);
console.log('符号 bbox    :', JSON.stringify(out.symBBox));
console.log('条杠         :', JSON.stringify(out.rects));
console.log('字标 d 长度  :', out.len);
fs.writeFileSync('/tmp/wordmark-d.txt', out.d);
console.log('d 已写到 /tmp/wordmark-d.txt');
