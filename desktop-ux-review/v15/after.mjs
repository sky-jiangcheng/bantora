/* v15 重构后巡检：把重构后的每个视图截一遍 + 量化版面问题。
 *
 * 与 baseline.mjs 的差别：脚本针对新的信息架构重写——
 * 一级导航四项（练习 / 复盘 / 成长 / 设置）、情境条、输入区工具下拉、
 * 右侧批改抽屉、成长页四个子页、设置页六个分区、侧栏筛选菜单。
 *
 * 用法：
 *   cd frontend && npm run build && npx vite preview --port 5178 --strictPort &
 *   cd desktop-ux-review/v15 && node after.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, newPage, goto, shot, step, settle, results, ROOT } from './lib.mjs';

const only = process.argv.slice(2);
const pick = (id) => only.length === 0 || only.includes(id);

/** 设置页：切到设置视图并落到某个分区。 */
const openSettings = async (page, section) => {
  const open = await page.evaluate(
    () => !document.querySelector('#view-settings')?.classList.contains('hidden'),
  );
  if (!open) await page.click('#tab-settings');
  await page.waitForSelector('#view-settings:not(.hidden)', { timeout: 8000 }).catch(() => {});
  if (section) {
    await page.click(`#settings-rail .rail-item[data-section="${section}"]`, { timeout: 8000 });
    await settle(page, 300);
  }
};

/** 关闭设置：先处理未保存条，再退回练习视图。 */
const closeSettings = async (page) => {
  const dirty = await page.evaluate(() => {
    const bar = document.querySelector('#settings-unsaved');
    return !!bar && !bar.classList.contains('hidden');
  });
  if (dirty) {
    const discard = await page.$('#btn-discard-settings');
    if (discard) await discard.click();
    await settle(page, 200);
  }
  await page.click('#tab-practice');
  await settle(page, 250);
};

const sections = ['model', 'practice', 'voice', 'appearance', 'sync', 'data'];
const growthTabs = ['learning', 'assessment', 'records', 'progress'];

async function run() {
  const browser = await launch();
  const page = await newPage(browser, { viewport: { width: 1440, height: 900 } });
  await goto(page);

  // --- 练习屏 -------------------------------------------------------------
  await step(page, '练习屏（1440）', async () => {
    await shot(page, 'a01-practice-1440', '一级导航四项 + 情境条 + 输入区');
  });

  await step(page, '情境条「换情境」展开', async () => {
    await page.click('#btn-switch-scene');
    await settle(page, 350);
    await shot(page, 'a02-context-expanded', '情境详情：副标题与评分维度');
    await page.click('#btn-switch-scene');
    await settle(page, 250);
  });

  await step(page, '练习屏（960 窄窗）', async () => {
    await page.setViewportSize({ width: 960, height: 720 });
    await settle(page, 500);
    await shot(page, 'a03-practice-960', '窄窗下的练习屏');
    await page.setViewportSize({ width: 1440, height: 900 });
    await settle(page, 400);
  });

  await step(page, '对话里发一句', async () => {
    await page.fill('#input', 'Hey, how was your weekend?');
    await page.press('#input', 'Enter');
    await settle(page, 2200);
    await shot(page, 'a04-after-send', '发一句之后：批改内联在那句话下面');
  });

  await step(page, '工具下拉展开', async () => {
    await page.click('#btn-tools');
    await settle(page, 350);
    await shot(page, 'a05-tools-menu', '输入区「更多工具」下拉菜单');
    await page.click('#btn-tools');
    await settle(page, 250);
  });

  await step(page, '顶栏角色 popover', async () => {
    await page.click('#btn-role');
    await settle(page, 350);
    await shot(page, 'a06-role-popover', '情境条里的角色切换器');
    await page.keyboard.press('Escape');
    await settle(page, 250);
  });

  await step(page, '批改抽屉', async () => {
    await page.click('#btn-drawer');
    await settle(page, 500);
    await shot(page, 'a07-drawer', '右侧批改抽屉：本轮汇总 + 逐句批改');
    await page.click('#btn-close-drawer');
    await settle(page, 300);
  });

  await step(page, '侧栏筛选菜单', async () => {
    await page.click('#btn-session-filter');
    await settle(page, 350);
    await shot(page, 'a08-side-filter', '侧栏「筛选」弹出菜单');
    await page.keyboard.press('Escape');
    await page.click('#messages');
    await settle(page, 250);
  });

  // --- 复盘 ---------------------------------------------------------------
  await step(page, '复盘页', async () => {
    await page.click('#tab-review');
    await settle(page, 700);
    await shot(page, 'a09-review', '一级「复盘」：这一段会话的回看');
    await page.click('#tab-practice');
    await settle(page, 300);
  });

  // --- 成长 ---------------------------------------------------------------
  await step(page, '成长页四个子页', async () => {
    await page.click('#tab-growth');
    await settle(page, 900);
    for (const tab of growthTabs) {
      await page.click(`#growth-tab-${tab}`).catch(() => {});
      await settle(page, 600);
      await shot(page, `a10-growth-${tab}`, `成长 / ${tab}`);
    }
  });

  // --- 设置 ---------------------------------------------------------------
  await step(page, '设置页六个分区', async () => {
    await openSettings(page, null);
    for (const section of sections) {
      await openSettings(page, section);
      await shot(page, `a11-settings-${section}`, `设置 / ${section}`);
    }
    await closeSettings(page);
  });

  // --- 侧栏折叠 -----------------------------------------------------------
  await step(page, '侧栏折叠形态', async () => {
    await page.click('#btn-collapse');
    await settle(page, 500);
    await shot(page, 'a12-collapsed', '侧栏折叠后的顶栏形态');
    await page.click('#btn-collapse');
    await settle(page, 400);
  });

  // --- 查词抽屉 -----------------------------------------------------------
  await step(page, '查词抽屉', async () => {
    await page.click('#btn-tools');
    await settle(page, 300);
    await page.click('#btn-dict');
    await settle(page, 600);
    await shot(page, 'a13-dictionary', '查词面板');
    await page.click('#btn-dict');
    await settle(page, 300);
    await page.keyboard.press('Escape');
    await settle(page, 250);
  });

  // --- 写作模式 -----------------------------------------------------------
  await step(page, '写作模式', async () => {
    await page.click('#mode-writing');
    await settle(page, 1200);
    await shot(page, 'a14-writing-mode', '写作模式');
    await page.click('#mode-coach');
    await settle(page, 800);
  });

  save();
  await browser.close();

  const anomalies = results.shots.filter((s) => {
    const a = s.anomalies ?? {};
    return (
      (a.overlap?.length ?? 0) +
        (a.clipped?.length ?? 0) +
        (a.tinyTarget?.length ?? 0) +
        (a.offscreen?.length ?? 0) +
        (a.brokenImg?.length ?? 0) +
        (a.unnamed?.length ?? 0) >
      0
    );
  });
  console.log(`\n截图 ${results.shots.length} 张，步骤 ${results.steps.length} 步`);
  for (const s of results.steps) console.log(`  ${s.ok ? 'OK ' : 'FAIL'} ${s.label}${s.ok ? '' : ` → ${s.error}`}`);
  console.log('\n有版面问题的截图：');
  for (const s of anomalies) {
    const a = s.anomalies;
    console.log(
      `  ${s.file}: 重叠${a.overlap?.length ?? 0} 裁切${a.clipped?.length ?? 0} 截断${a.truncated?.length ?? 0} 出界${a.offscreen?.length ?? 0} 小目标${a.tinyTarget?.length ?? 0} 无名按钮${a.unnamed?.length ?? 0} 坏图${a.brokenImg?.length ?? 0}`,
    );
    for (const kind of ['overlap', 'clipped', 'truncated', 'offscreen', 'tinyTarget', 'unnamed', 'brokenImg']) {
      for (const item of a[kind] ?? []) console.log(`      ${kind}: ${item}`);
    }
  }
  const errs = results.shots.flatMap((s) => s.errors ?? []);
  if (errs.length) console.log(`\n控制台错误 ${errs.length} 条：\n${errs.slice(0, 10).join('\n')}`);
  const consoleErrs = results.shots.flatMap((s) => s.console ?? []);
  if (consoleErrs.length) console.log(`\n控制台 error/warning ${consoleErrs.length} 条：\n${consoleErrs.slice(0, 10).join('\n')}`);
}

/** 结果另存一份，不覆盖基线的 checks.json。 */
function save() {
  fs.writeFileSync(path.join(ROOT, 'after-checks.json'), JSON.stringify(results, null, 2));
}
