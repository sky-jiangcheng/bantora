/**
 * 品牌块收小 + 批改抽屉去重：两条改动的定向核验。
 *
 * 1) 品牌块：符号 40px（紧凑版两条杠）、字样 20px、间距仍是 2.6 × 首条杠宽；
 * 2) 批改抽屉：对话模式不出现（顶栏没有那颗按钮），写作模式才出现并能打开。
 */
import { launch, newPage, goto, shot, settle, save, results } from './lib.mjs';

const failures = [];

function check(label, ok, detail = '') {
  if (ok) console.log(`  ✓ ${label}`);
  else {
    failures.push(`${label}${detail ? ` —— ${detail}` : ''}`);
    console.log(`  ✗ ${label}${detail ? ` —— ${detail}` : ''}`);
  }
}

const browser = await launch();
const page = await newPage(browser, { viewport: { width: 1440, height: 900 }, controls: { seed: 'rich' } });
await goto(page);
await settle(page, 500);

// --- 品牌块 --------------------------------------------------------------
const brand = await page.evaluate(() => {
  const svg = document.querySelector('#side-brand-lockup svg');
  const sub = document.querySelector('.side-brand-sub');
  const sidebar = document.querySelector('.sidebar');
  const body = svg.querySelector('g path');
  const bars = svg.querySelectorAll('g rect');
  const word = svg.querySelector('path[transform]');
  const bodyRect = body.getBoundingClientRect();
  const barRect = bars[0].getBoundingClientRect();
  const wordRect = word.getBoundingClientRect();
  const svgRect = svg.getBoundingClientRect();
  const sideRect = sidebar.getBoundingClientRect();
  return {
    tier: svg.className.baseVal,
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
    subFont: getComputedStyle(sub).fontSize,
  };
});
console.log('品牌块实测：', JSON.stringify(brand));
check('符号用紧凑版', brand.tier.includes('compact'), brand.tier);
check('紧凑版是两条杠', brand.barCount === 2, `${brand.barCount} 条`);
check('符号本体 40px', Math.abs(brand.bodyH - 40) < 0.2, `${brand.bodyH.toFixed(2)}px`);
check('字样高 20px', Math.abs(brand.wordH - 20) < 0.2, `${brand.wordH.toFixed(2)}px`);
const ratio = brand.gap / brand.barThickness;
check('间距仍是 2.6 × 首条杠宽', Math.abs(ratio - 2.6) < 0.05, ratio.toFixed(3));
check('锁标没顶到侧栏右沿', brand.lockupRight <= brand.sideRight - 11, JSON.stringify(brand));
check('副标题完整', brand.subText === '碎片时间的语言自习角' && !brand.subClipped, brand.subText);
await shot(page, 'D1-brand-small', '品牌块收小一档：40px 紧凑版 + 20px 字标');

// --- 批改抽屉：对话模式不该有 ---------------------------------------------
const inCoach = await page.evaluate(() => {
  const btn = document.getElementById('btn-drawer');
  const drawer = document.getElementById('drawer');
  return {
    btnHidden: btn.classList.contains('hidden'),
    btnVisible: btn.getBoundingClientRect().width > 0,
    drawerHidden: drawer.classList.contains('hidden'),
    drawerWidth: drawer.getBoundingClientRect().width,
  };
});
console.log('对话模式：', JSON.stringify(inCoach));
check('对话模式顶栏没有「批改」入口', inCoach.btnHidden === true && inCoach.btnVisible === false, JSON.stringify(inCoach));
check('右侧抽屉没有占屏宽', inCoach.drawerHidden === true && inCoach.drawerWidth === 0, JSON.stringify(inCoach));
await shot(page, 'D2-no-drawer-in-coach', '对话模式：右侧不再有重复的批改栏');

// --- 切到写作模式：抽屉要在 -----------------------------------------------
await page.click('#mode-writing');
await settle(page, 700);
const inWriting = await page.evaluate(() => {
  const btn = document.getElementById('btn-drawer');
  const drawer = document.getElementById('drawer');
  return {
    btnHidden: btn.classList.contains('hidden'),
    btnVisible: btn.getBoundingClientRect().width > 0,
    drawerHidden: drawer.classList.contains('hidden'),
  };
});
console.log('写作模式：', JSON.stringify(inWriting));
check('写作模式有「批改」入口', inWriting.btnHidden === false && inWriting.btnVisible === true, JSON.stringify(inWriting));

await page.click('#btn-drawer');
await settle(page, 500);
const opened = await page.evaluate(() => {
  const drawer = document.getElementById('drawer');
  return {
    hidden: drawer.classList.contains('hidden'),
    width: drawer.getBoundingClientRect().width,
    hasContent: (document.getElementById('grade-body')?.textContent || '').trim().length > 0,
  };
});
console.log('写作模式打开抽屉：', JSON.stringify(opened));
check('写作模式抽屉能打开', opened.hidden === false && opened.width > 0, JSON.stringify(opened));
await shot(page, 'D3-drawer-in-writing', '写作模式：批改抽屉在（作文批改的落点）');

// 切回对话，抽屉要自动收起
await page.click('#mode-coach');
await settle(page, 700);
const backToCoach = await page.evaluate(() => ({
  drawerHidden: document.getElementById('drawer').classList.contains('hidden'),
  btnHidden: document.getElementById('btn-drawer').classList.contains('hidden'),
}));
check('切回对话：抽屉自动收起', backToCoach.drawerHidden === true, JSON.stringify(backToCoach));
check('切回对话：入口也收起来', backToCoach.btnHidden === true, JSON.stringify(backToCoach));

save();
await browser.close();
console.log(failures.length ? `\n✗ ${failures.join('；')}` : '\n✓ 品牌块与抽屉去重断言全部通过');
process.exit(failures.length ? 1 : 0);
