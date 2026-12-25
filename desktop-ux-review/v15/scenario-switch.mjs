/* 「换情境」全链路巡检：模拟人工点击，验证这颗按钮真的换了情境。
 *
 * 之前这颗按钮被接成了「展开本轮详情」——名字与行为不符，点了看不出变化。
 * 这里逐条验证它现在做的事：
 *   A. 点开弹出层 → 场景清单齐全（按开放度分组、有推荐标）
 *   B. 没有会话时挑一个 → 开场话填进输入框
 *   C. 已经在练时挑一个 → 开一段新会话、旧对话清空、情境条显示场景名
 *   D. 「本轮详情」独立成键 → 展开的是任务正文与评分维度
 *   E. 每一屏都体检：裁切 / 截断 / 重叠 / 无名按钮 / 坏图 / 控制台错误
 *
 * 用法：
 *   cd frontend && npm run build && npx vite preview --port 5178 --strictPort &
 *   cd desktop-ux-review/v15 && node scenario-switch.mjs
 */
import { launch, newPage, goto, shot, step, settle, audit, results, save } from './lib.mjs';

const SCENE_IDS = 13;

/** 弹出层当前是否可见，以及里面有多少个场景。 */
const popoverState = (page) =>
  page.evaluate(() => {
    const pop = document.getElementById('scene-popover');
    if (!pop) return { exists: false };
    const cs = getComputedStyle(pop);
    const visible = !pop.classList.contains('hidden') && cs.display !== 'none' && pop.getClientRects().length > 0;
    return {
      exists: true,
      visible,
      items: pop.querySelectorAll('.scene-item').length,
      groups: pop.querySelectorAll('.scene-group').length,
      badges: pop.querySelectorAll('.scene-badge').length,
      titles: Array.from(pop.querySelectorAll('.scene-group-title')).map((n) => n.textContent.trim()),
      names: Array.from(pop.querySelectorAll('.scene-item-name')).map((n) => n.textContent.trim()),
      overflows: pop.scrollHeight > pop.clientHeight + 2,
    };
  });

/** 情境条当前显示的标题。 */
const contextTitle = (page) =>
  page.evaluate(() => document.getElementById('context-title')?.textContent?.trim() ?? '');

/** 对话流里的气泡文本。 */
const bubbles = (page) =>
  page.evaluate(() =>
    Array.from(document.querySelectorAll('#messages .bubble')).map((n) => n.textContent.trim()),
  );

async function run() {
  const browser = await launch();
  const page = await newPage(browser, { viewport: { width: 1440, height: 900 } });
  page.on('crash', () => console.log('!! PAGE CRASH'));
  await goto(page);

  // --- A. 弹出层 ------------------------------------------------------------
  await step(page, 'A1 点「换情境」弹出场景清单', async () => {
    await page.click('#btn-switch-scene', { timeout: 6000 });
    await settle(page, 400);
    const st = await popoverState(page);
    if (!st.visible) throw new Error('弹出层没有出现');
    if (st.items !== SCENE_IDS) throw new Error(`场景数量不对：${st.items}（应为 ${SCENE_IDS}）`);
    if (st.groups !== 3) throw new Error(`开放度分组数不对：${st.groups}（应为 3）`);
    if (st.badges < 1) throw new Error('没有「推荐」标');
    const expanded = await page.getAttribute('#btn-switch-scene', 'aria-expanded');
    if (expanded !== 'true') throw new Error('aria-expanded 没有跟着打开');
    await shot(page, 's1-scene-popover', '场景选择器：13 个场景，按开放度分三组');
  });

  await step(page, 'A2 点空白处收起', async () => {
    await page.mouse.click(200, 600);
    await settle(page, 300);
    const st = await popoverState(page);
    if (st.visible) throw new Error('点空白处没有收起');
  });

  await step(page, 'A3 Esc 也能收起', async () => {
    await page.click('#btn-switch-scene');
    await settle(page, 300);
    await page.keyboard.press('Escape');
    await settle(page, 300);
    const st = await popoverState(page);
    if (st.visible) throw new Error('Esc 没有收起');
  });

  // --- B. 没有会话时：填输入框 ----------------------------------------------
  await step(page, 'B1 还没开口时挑场景 → 任务填进输入框', async () => {
    await page.click('#btn-switch-scene');
    await settle(page, 300);
    await page.click('.scene-item[data-scene="interview"]', { timeout: 6000 });
    await settle(page, 500);
    const value = await page.inputValue('#input');
    if (!value.trim()) throw new Error('输入框是空的');
    if (!/interview|Bewerbungsgespr|求人|面接/i.test(value)) {
      throw new Error(`输入框里不是这个情境的开场话：${value.slice(0, 80)}`);
    }
    const st = await popoverState(page);
    if (st.visible) throw new Error('选完之后弹出层没收起');
    await shot(page, 's2-filled-input', '还没开口：任务填进输入框');
  });

  // --- C. 已经在练时：开一段新会话 -------------------------------------------
  await step(page, 'C1 先说一句，把会话开起来', async () => {
    await page.fill('#input', 'Hey, how was your weekend?');
    await page.press('#input', 'Enter');
    await settle(page, 2200);
    const before = await bubbles(page);
    if (!before.length) throw new Error('对话流里没有气泡');
    await shot(page, 's3-before-switch', '换情境之前');
  });

  await step(page, 'C2 在会话里换情境 → 开一段新会话', async () => {
    await page.click('#btn-switch-scene');
    await settle(page, 300);
    await page.click('.scene-item[data-scene="weekly-report"]', { timeout: 6000 });
    await settle(page, 1800);

    const title = await contextTitle(page);
    if (!/周报|Wochenbericht|informe|週次/i.test(title)) {
      throw new Error(`情境条没有显示场景名：「${title}」`);
    }
    const after = await bubbles(page);
    if (!after.length) throw new Error('换完情境对话流是空的');
    if (!after.some((b) => /Wochenbericht|week|周报|informe|週次/i.test(b))) {
      throw new Error(`新对话里没有情境的开场话：${JSON.stringify(after.slice(0, 3))}`);
    }
    if (after.some((b) => /weekend/i.test(b))) {
      throw new Error('上一段对话没有清掉');
    }
    await shot(page, 's4-after-switch', '换完情境：新会话 + 情境条显示场景名');
  });

  // --- C3. 重开会话：情境不能串台 ---------------------------------------------
  await step(page, 'C3 从侧栏重开：情境不串台', async () => {
    // 先重开刚才那段情境会话：情境条仍应写着场景名。
    await page.locator('#session-list .session-main', { hasText: 'Weekly progress report' }).first().click({ timeout: 6000 });
    await settle(page, 1200);
    const title = await contextTitle(page);
    if (!/周报|Wochenbericht|informe|週次/i.test(title)) {
      throw new Error(`重开情境会话后情境条写错了：「${title}」`);
    }
    // 再重开一段不是情境的会话：情境必须清掉，不能留着上一段的情境。
    await page.locator('#session-list .session-main', { hasText: 'Describe your weekend' }).first().click({ timeout: 6000 });
    await settle(page, 1200);
    const other = await contextTitle(page);
    if (/周报|Wochenbericht|informe|週次/i.test(other)) {
      throw new Error(`换到别的会话后情境没清：「${other}」`);
    }
  });

  // --- D. 「本轮详情」独立成键 ------------------------------------------------
  await step(page, 'D1 「本轮详情」展开的是任务正文', async () => {
    // 详情属于当前会话：先回到那段情境会话，再展开详情。
    await page.locator('#session-list .session-main', { hasText: 'Weekly progress report' }).first().click({ timeout: 6000 });
    await settle(page, 1200);
    const hiddenBefore = await page.evaluate(
      () => document.getElementById('context-detail')?.classList.contains('hidden') ?? true,
    );
    if (!hiddenBefore) throw new Error('详情面板一开始就是展开的');
    await page.click('#btn-context-detail', { timeout: 6000 });
    await settle(page, 400);
    const shown = await page.evaluate(() => {
      const box = document.getElementById('context-detail');
      return {
        hidden: box?.classList.contains('hidden') ?? true,
        text: (box?.textContent ?? '').replace(/\s+/g, ' ').trim(),
        expanded: document.getElementById('btn-context-detail')?.getAttribute('aria-expanded'),
      };
    });
    if (shown.hidden) throw new Error('详情面板没有展开');
    if (shown.expanded !== 'true') throw new Error('aria-expanded 没跟上');
    if (!/Wochenbericht|week|周报|informe|週次/i.test(shown.text)) {
      throw new Error(`详情里没有任务正文：${shown.text.slice(0, 90)}`);
    }
    await shot(page, 's5-context-detail', '本轮详情：任务正文 + 评分维度');
  });

  await step(page, 'D2 再点一次收起', async () => {
    await page.click('#btn-context-detail');
    await settle(page, 300);
    const hidden = await page.evaluate(
      () => document.getElementById('context-detail')?.classList.contains('hidden') ?? false,
    );
    if (!hidden) throw new Error('详情面板没有收起');
  });

  // --- E. 语言切换与窄窗 ----------------------------------------------------
  await step(page, 'E1 在设置里切到英文，场景名跟着换', async () => {
    // 界面语言以共享配置为准（app.ts 启动时读 config.app.ui_language），
    // 所以必须走设置页的真实入口，不能只改 localStorage。
    await page.click('#tab-settings', { timeout: 6000 }).catch(() => {});
    await settle(page, 600);
    // 界面语言在「外观」分页里，分页没打开时那一段是隐藏的（0×0，点不到）。
    await page.click('#settings-tab-appearance', { timeout: 6000 }).catch(() => {});
    await settle(page, 500);
    await page.click('#f-ui-lang .segmented-item[data-value="en"]', { timeout: 6000 });
    await settle(page, 700);
    await page.click('#tab-practice', { timeout: 6000 }).catch(() => {});
    await settle(page, 500);
    await page.click('#btn-switch-scene');
    await settle(page, 400);
    const st = await popoverState(page);
    if (!st.visible) throw new Error('英文界面下弹出层没出现');
    if (!st.titles.some((t) => /Say it as shown|Short answer|Open-ended/.test(t))) {
      throw new Error(`英文分组标题不对：${JSON.stringify(st.titles)}`);
    }
    if (st.items !== SCENE_IDS) throw new Error(`英文界面下场景数量不对：${st.items}`);
    await shot(page, 's6-english-popover', '英文界面的场景选择器');
    await page.keyboard.press('Escape');
  });

  await step(page, 'E2 窄窗下弹出层不越界', async () => {
    await page.setViewportSize({ width: 760, height: 620 });
    await settle(page, 500);
    await page.click('#btn-switch-scene');
    await settle(page, 400);
    const box = await page.evaluate(() => {
      const pop = document.getElementById('scene-popover');
      const r = pop.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, vw: window.innerWidth, vh: window.innerHeight };
    });
    if (box.left < -1 || box.right > box.vw + 1) {
      throw new Error(`弹出层横向越界：left=${box.left} right=${box.right} vw=${box.vw}`);
    }
    if (box.top < -1) throw new Error(`弹出层纵向越界：top=${box.top}`);
    await shot(page, 's7-narrow-popover', '窄窗下的场景选择器');
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 1440, height: 900 });
    await settle(page, 400);
  });

  await step(page, 'E3 暗色主题下的场景选择器', async () => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.reload({ waitUntil: 'load' });
    await settle(page, 1200);
    await page.click('#btn-switch-scene');
    await settle(page, 400);
    await shot(page, 's8-dark-popover', '暗色主题 · 场景选择器');
    await page.emulateMedia({ colorScheme: 'light' });
  });

  // --- 收尾体检 -------------------------------------------------------------
  const lastAudit = await audit(page);
  console.log('末屏体检：', JSON.stringify(lastAudit));

  save();
  await browser.close();

  console.log(`\n截图 ${results.shots.length} 张`);
  for (const s of results.steps) {
    console.log(`  ${s.ok ? 'OK  ' : 'FAIL'} ${s.label}${s.ok ? '' : ` → ${s.error}`}`);
  }
  const bad = results.shots.filter((s) => {
    const a = s.anomalies ?? {};
    return (
      (a.clipped?.length ?? 0) + (a.tinyTarget?.length ?? 0) + (a.brokenImg?.length ?? 0) +
      (a.unnamed?.length ?? 0) > 0
    );
  });
  console.log('\n有版面问题的截图：');
  for (const s of bad) {
    const a = s.anomalies;
    console.log(`  ${s.file}: 裁切${a.clipped?.length ?? 0} 截断${a.truncated?.length ?? 0} 小目标${a.tinyTarget?.length ?? 0} 无名按钮${a.unnamed?.length ?? 0} 坏图${a.brokenImg?.length ?? 0}`);
    for (const x of (a.clipped ?? []).slice(0, 4)) console.log(`      裁切: ${x}`);
    for (const x of (a.unnamed ?? []).slice(0, 4)) console.log(`      无名: ${x}`);
    for (const x of (a.brokenImg ?? []).slice(0, 4)) console.log(`      坏图: ${x}`);
  }
  const errs = results.shots.flatMap((s) => s.errors ?? []);
  if (errs.length) console.log(`\n控制台错误 ${errs.length} 条：\n${errs.slice(0, 12).join('\n')}`);
  else console.log('\n控制台错误：0');
}

run();
