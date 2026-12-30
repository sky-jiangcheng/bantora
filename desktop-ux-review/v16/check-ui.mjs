/* v16 定向核验：品牌符号挪进左侧栏 + 起步入口条常驻在输入框上方。
 *
 * 这轮只查两件事，逐条给断言，不靠肉眼：
 *   1) 茶话泡只出现在侧栏顶部，欢迎屏里不再有第二个品牌图形；
 *   2) 起步入口条在欢迎屏、对话开始之后都在；写作模式收起来；
 *      入口条与输入框不重叠、按钮文字不截断。
 *
 * 用法：
 *   cd frontend && npm run build && npx vite preview --port 5178 --strictPort &
 *   cd desktop-ux-review/v16 && node check-ui.mjs
 */
import { launch, newPage, goto, shot, step, settle, results, save } from './lib.mjs';

const failures = [];

function check(label, ok, detail = '') {
  if (ok) {
    console.log(`  ✓ ${label}`);
  } else {
    failures.push(`${label}${detail ? ` —— ${detail}` : ''}`);
    console.log(`  ✗ ${label}${detail ? ` —— ${detail}` : ''}`);
  }
}

/** 元素是否真的画在屏幕上（不是被祖先藏起来的空壳）。 */
const isVisible = (sel) => {
  const el = document.querySelector(sel);
  if (!el) return false;
  const cs = getComputedStyle(el);
  if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && el.getClientRects().length > 0;
};

async function run() {
  const browser = await launch();
  const page = await newPage(browser, { viewport: { width: 1440, height: 900 } });
  await goto(page);

  // --- 1. 品牌符号在侧栏顶部 -----------------------------------------------
  await step(page, '品牌符号只留在侧栏', async () => {
    const side = await page.evaluate(
      () => document.querySelectorAll('#side-brand svg.brand-mark').length,
    );
    check('侧栏顶部有茶话泡符号', side === 1, `找到 ${side} 个`);

    const inMessages = await page.evaluate(
      () => document.querySelectorAll('#messages svg.brand-mark').length,
    );
    check('对话框里不再有品牌符号', inMessages === 0, `对话区仍有 ${inMessages} 个`);

    // 侧栏里不能有第二个品牌图形（只此一枚）。
    const inSidebar = await page.evaluate(
      () => document.querySelectorAll('.sidebar svg.brand-mark').length,
    );
    check('侧栏里品牌符号只有一枚', inSidebar === 1, `找到 ${inSidebar} 个`);

    const visible = await page.evaluate(isVisible, '#side-brand');
    check('侧栏品牌符号真的画出来了', visible === true);

    // 符号本体不是图片，是内联 SVG：几何与 brand/sololexis-mark*.svg 同一套。
    const box = await page.evaluate(() => {
      const el = document.querySelector('#side-brand svg');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { w: Math.round(r.width), h: Math.round(r.height) };
    });
    check('符号尺寸在 20–48px 区间', !!box && box.w >= 20 && box.w <= 48, JSON.stringify(box));
  });
  await shot(page, '01-welcome', '欢迎屏：品牌符号已在侧栏，欢迎屏只剩主视觉');

  // --- 2. 起步入口条在欢迎屏 -----------------------------------------------
  await step(page, '起步入口条常驻', async () => {
    const strip = await page.evaluate(() => {
      const host = document.getElementById('starter-strip');
      if (!host) return null;
      const cs = getComputedStyle(host);
      const r = host.getBoundingClientRect();
      return {
        hidden: host.classList.contains('hidden'),
        display: cs.display,
        buttons: Array.from(host.querySelectorAll('button')).map((b) => ({
          text: (b.textContent || '').trim(),
          title: b.getAttribute('title') || '',
          cls: b.className,
          w: Math.round(b.getBoundingClientRect().width),
          h: Math.round(b.getBoundingClientRect().height),
        })),
        top: Math.round(r.top),
        bottom: Math.round(r.bottom),
      };
    });
    check('入口条存在且可见', !!strip && !strip.hidden && strip.display !== 'none', JSON.stringify(strip?.display));
    check('入口条上是三颗按钮', strip?.buttons.length === 3, `实际 ${strip?.buttons.length} 颗`);
    check(
      '主行动是「开始写一句」',
      strip?.buttons[0]?.text === '开始写一句',
      strip?.buttons[0]?.text,
    );
    check(
      '另外两级是照着写一句 / 随便写写',
      strip?.buttons[1]?.text === '照着写一句' && strip?.buttons[2]?.text === '随便写写',
      strip?.buttons.map((b) => b.text).join(' / '),
    );
    check(
      '按钮不是小到点不准（≥24px 高）',
      (strip?.buttons ?? []).every((b) => b.h >= 24 && b.w >= 24),
      JSON.stringify(strip?.buttons.map((b) => `${b.w}x${b.h}`)),
    );

    // 旧的三级阶梯（欢迎屏里的 .start-ladder 等）必须彻底没了。
    const legacy = await page.evaluate(
      () => document.querySelectorAll('.start-ladder, .start-cta, .start-step').length,
    );
    check('欢迎屏里的旧阶梯已撤掉', legacy === 0, `仍剩 ${legacy} 个`);

    // 同一个动作只摆一次：全页「开始写一句」只有一颗按钮。
    const ctas = await page.evaluate(
      () => Array.from(document.querySelectorAll('button')).filter((b) => (b.textContent || '').trim() === '开始写一句').length,
    );
    check('「开始写一句」全页只有一颗', ctas === 1, `找到 ${ctas} 颗`);
  });

  // --- 3. 入口条不压住输入框 ------------------------------------------------
  await step(page, '入口条与输入框不重叠', async () => {
    const geo = await page.evaluate(() => {
      const strip = document.getElementById('starter-strip').getBoundingClientRect();
      const composer = document.querySelector('.composer').getBoundingClientRect();
      const wrap = document.getElementById('composer-wrap').getBoundingClientRect();
      const chips = Array.from(document.querySelectorAll('#starter-strip button')).map((b) => {
        const r = b.getBoundingClientRect();
        return { text: (b.textContent || '').trim(), clipped: b.scrollWidth > b.clientWidth + 2, right: Math.round(r.right) };
      });
      return {
        stripBottom: Math.round(strip.bottom),
        composerTop: Math.round(composer.top),
        stripTop: Math.round(strip.top),
        wrapTop: Math.round(wrap.top),
        chips,
        vw: window.innerWidth,
      };
    });
    check('入口条底边不越过输入框顶边', geo.stripBottom <= geo.composerTop, JSON.stringify(geo));
    check('入口条在输入区容器里', geo.stripTop >= geo.wrapTop - 1, JSON.stringify(geo));
    check('按钮文字没有被截断', geo.chips.every((c) => !c.clipped), JSON.stringify(geo.chips));
    check('按钮没有横向溢出', geo.chips.every((c) => c.right <= geo.vw), JSON.stringify(geo.chips));
  });

  // --- 4. 三颗入口真的能用 --------------------------------------------------
  await step(page, '入口条按钮可用', async () => {
    await page.click('#starter-strip .starter-cta');
    await settle(page, 200);
    const afterCta = await page.inputValue('#input');
    check('主行动填进一道起步问句', afterCta.includes('?'), afterCta);

    await page.click('#starter-strip .starter-chip:nth-of-type(2)').catch(async () => {
      await page.click('#starter-strip button:nth-child(3)');
    });
    await settle(page, 200);
    const afterShadow = await page.inputValue('#input');
    check('「照着写一句」填进可照抄的半句', afterShadow.includes('My name is'), afterShadow);

    const chips = await page.$$('#starter-strip .starter-chip');
    await chips[chips.length - 1].click();
    await settle(page, 200);
    const afterFree = await page.inputValue('#input');
    const focused = await page.evaluate(() => document.activeElement?.id === 'input');
    check('「随便写写」留空并把焦点交给输入框', afterFree === '' && focused, `value="${afterFree}" focus=${focused}`);
  });

  // --- 5. 对话开始之后入口条还在 -------------------------------------------
  await step(page, '开口之后入口条仍在', async () => {
    await page.fill('#input', 'Hey, how was your weekend?');
    await page.press('#input', 'Enter');
    await settle(page, 2500);
    const state = await page.evaluate(() => {
      const host = document.getElementById('starter-strip');
      const cs = getComputedStyle(host);
      const r = host.getBoundingClientRect();
      return {
        welcome: !!document.querySelector('.welcome'),
        hidden: host.classList.contains('hidden'),
        display: cs.display,
        h: Math.round(r.height),
        messages: document.querySelectorAll('#messages .msg').length,
      };
    });
    check('欢迎屏已被对话流替换', state.welcome === false);
    check('对话流里有消息', state.messages > 0, `消息数 ${state.messages}`);
    check('入口条还在（没被隐藏）', state.hidden === false && state.display !== 'none' && state.h > 0, JSON.stringify(state));
  });
  await shot(page, '02-in-conversation', '对话开始之后：起步入口条仍在输入框上方');

  // --- 6. 写作模式收起 ------------------------------------------------------
  await step(page, '写作模式收起入口条', async () => {
    await page.click('#mode-writing');
    await settle(page, 1200);
    const hidden = await page.evaluate(isVisible, '#starter-strip');
    check('写作模式不摆起步入口条', hidden === false);
  });
  await shot(page, '03-writing-mode', '写作模式：起步入口条收起');

  // --- 7. 窄窗 ---------------------------------------------------------------
  await step(page, '窄窗 960×720', async () => {
    await page.click('#mode-coach');
    await settle(page, 800);
    await page.setViewportSize({ width: 960, height: 720 });
    await settle(page, 800);
    const geo = await page.evaluate(() => {
      const strip = document.getElementById('starter-strip').getBoundingClientRect();
      const composer = document.querySelector('.composer').getBoundingClientRect();
      const chips = Array.from(document.querySelectorAll('#starter-strip button')).map((b) => ({
        text: (b.textContent || '').trim(),
        clipped: b.scrollWidth > b.clientWidth + 2,
        h: Math.round(b.getBoundingClientRect().height),
      }));
      return { stripBottom: Math.round(strip.bottom), composerTop: Math.round(composer.top), chips };
    });
    check('窄窗下入口条仍不压住输入框', geo.stripBottom <= geo.composerTop, JSON.stringify(geo));
    check('窄窗下按钮文字仍完整', geo.chips.every((c) => !c.clipped), JSON.stringify(geo.chips));
  });
  await shot(page, '04-narrow-960', '窄窗 960×720');

  await step(page, '最小窗 720×560', async () => {
    await page.setViewportSize({ width: 720, height: 560 });
    await settle(page, 800);
    const geo = await page.evaluate(() => {
      const strip = document.getElementById('starter-strip').getBoundingClientRect();
      const composer = document.querySelector('.composer').getBoundingClientRect();
      const chips = Array.from(document.querySelectorAll('#starter-strip button')).map((b) => ({
        text: (b.textContent || '').trim(),
        clipped: b.scrollWidth > b.clientWidth + 2,
        right: Math.round(b.getBoundingClientRect().right),
      }));
      return { stripBottom: Math.round(strip.bottom), composerTop: Math.round(composer.top), chips, vw: window.innerWidth };
    });
    check('最小窗下入口条仍不压住输入框', geo.stripBottom <= geo.composerTop, JSON.stringify(geo));
    check('最小窗下按钮文字仍完整', geo.chips.every((c) => !c.clipped), JSON.stringify(geo.chips));
    check('最小窗下按钮不横向溢出', geo.chips.every((c) => c.right <= geo.vw), JSON.stringify(geo.chips));
  });
  await shot(page, '05-narrow-720', '最小窗 720×560');

  await page.setViewportSize({ width: 1440, height: 900 });
  await settle(page, 400);

  // --- 8. 英文界面：入口条跟着换语言 -----------------------------------------
  await step(page, '切英文后入口条重画', async () => {
    // 走应用自己的路径：设置 → 外观 → 界面语言 English，
    // 不改存储键（界面语言以共享配置为准，改本地键不生效）。
    await page.click('#tab-settings');
    await settle(page, 600);
    await page.click('#settings-tab-appearance');
    await settle(page, 600);
    await page.click('#f-ui-lang .segmented-item[data-value="en"]');
    await settle(page, 1200);
    await page.click('#tab-practice');
    await settle(page, 600);
    const texts = await page.evaluate(() =>
      Array.from(document.querySelectorAll('#starter-strip button')).map((b) => (b.textContent || '').trim()),
    );
    check(
      '入口条文案跟着界面语言走',
      texts.includes('Write one sentence') && !texts.some((t) => /[一-鿿]/.test(t)),
      JSON.stringify(texts),
    );
  });
  await shot(page, '06-english', '英文界面：入口条重画');

  save();
  await browser.close();

  const errs = results.shots.flatMap((s) => s.errors ?? []);
  const consoleErrs = results.shots.flatMap((s) => s.console ?? []).filter((l) => l.includes('[error]'));
  console.log('\n步骤：');
  for (const s of results.steps) console.log(`  ${s.ok ? 'OK  ' : 'FAIL'} ${s.label}${s.ok ? '' : ` → ${s.error}`}`);
  console.log(`\n页面异常 ${errs.length} 条 / 控制台 error ${consoleErrs.length} 条`);
  if (errs.length) console.log(errs.slice(0, 10).join('\n'));
  if (consoleErrs.length) console.log(consoleErrs.slice(0, 10).join('\n'));

  const layoutBad = results.shots.filter((s) => {
    const a = s.anomalies ?? {};
    return (
      (a.overlap?.length ?? 0) + (a.clipped?.length ?? 0) + (a.tinyTarget?.length ?? 0) +
      (a.brokenImg?.length ?? 0) + (a.unnamed?.length ?? 0) > 0
    );
  });
  console.log('\n版面体检：');
  for (const s of layoutBad) {
    const a = s.anomalies;
    console.log(`  ${s.file}: 重叠${a.overlap?.length ?? 0} 裁切${a.clipped?.length ?? 0} 截断${a.truncated?.length ?? 0} 出界${a.offscreen?.length ?? 0} 小目标${a.tinyTarget?.length ?? 0} 无名按钮${a.unnamed?.length ?? 0}`);
    for (const x of (a.overlap ?? []).slice(0, 5)) console.log(`      重叠: ${x}`);
    for (const x of (a.clipped ?? []).slice(0, 5)) console.log(`      裁切: ${x}`);
    for (const x of (a.unnamed ?? []).slice(0, 5)) console.log(`      无名: ${x}`);
  }
  if (!layoutBad.length) console.log('  （无版面问题）');

  if (failures.length) {
    console.error(`\n断言失败 ${failures.length} 条：`);
    for (const f of failures) console.error(`  - ${f}`);
    process.exit(1);
  }
  console.log('\n全部断言通过。');
}

run();
