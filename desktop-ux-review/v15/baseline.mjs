/* v15 基线巡检：把当前界面每个视图截一遍 + 量化版面问题。
 *
 * 用法：node baseline.mjs
 * 跑的是打进 app 的那一份 dist（:5178），与真机同一批字节。
 */
import { launch, newPage, goto, shot, step, settle, results, save } from './lib.mjs';

const only = process.argv.slice(2);
const pick = (id) => only.length === 0 || only.includes(id);

const openSettings = async (page, section) => {
  const open = await page.evaluate(() => !document.querySelector('#view-settings')?.classList.contains('hidden'));
  if (!open) await page.click('#tab-settings');
  await page.waitForSelector('#view-settings:not(.hidden)', { timeout: 8000 }).catch(() => {});
  if (section) {
    await page.click(`.rail-item[data-section="${section}"]`, { timeout: 8000 });
    await settle(page, 300);
  }
};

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
  await page.keyboard.press('Escape');
  await settle(page, 250);
};

const sections = ['model', 'practice', 'voice', 'appearance', 'sync', 'data'];
const insightTabs = ['learning', 'assessment', 'records', 'progress'];

async function run() {
  const browser = await launch();
  const page = await newPage(browser, { viewport: { width: 1440, height: 900 } });
  await goto(page);

  // --- 练习屏 -------------------------------------------------------------
  await step(page, '练习屏（1440）', async () => {
    await shot(page, '01-practice-1440', '当前一级视图：练习');
  });

  await step(page, '练习屏（960 窄窗）', async () => {
    await page.setViewportSize({ width: 960, height: 720 });
    await settle(page, 500);
    await shot(page, '02-practice-960', '窄窗下的练习屏');
    await page.setViewportSize({ width: 1440, height: 900 });
    await settle(page, 400);
  });

  await step(page, '对话里发一句', async () => {
    await page.fill('#input', 'Hey, how was your weekend?');
    await page.press('#input', 'Enter');
    await settle(page, 1800);
    await shot(page, '03-practice-after-send', '发一句之后的完整屏');
  });

  await step(page, '打开工具条', async () => {
    await page.click('#btn-tools');
    await settle(page, 350);
    await shot(page, '04-tools-open', '输入区「更多工具」展开');
    await page.click('#btn-tools');
    await settle(page, 250);
  });

  await step(page, '顶栏角色 popover', async () => {
    await page.click('#btn-role');
    await settle(page, 350);
    await shot(page, '05-role-popover', '顶栏角色切换器展开');
    await page.keyboard.press('Escape');
    await settle(page, 250);
  });

  await step(page, '轨迹子页', async () => {
    await page.click('#tab-timeline');
    await settle(page, 500);
    await shot(page, '06-timeline', '练习区子页：轨迹');
    await page.click('#tab-chat');
    await settle(page, 300);
  });

  await step(page, '写作模式', async () => {
    await page.click('#mode-writing');
    await settle(page, 1200);
    await shot(page, '07-writing-mode', '写作模式');
    await page.click('#mode-coach');
    await settle(page, 800);
  });

  await step(page, '查词抽屉', async () => {
    await page.click('#btn-dict');
    await settle(page, 500);
    await shot(page, '08-dictionary', '查词面板');
    await page.click('#btn-dict');
    await settle(page, 300);
  });

  // --- 洞察 ---------------------------------------------------------------
  await step(page, '洞察四个子页', async () => {
    await page.click('#tab-insights');
    await settle(page, 900);
    for (const tab of insightTabs) {
      await page.click(`#insights-tab-${tab}`).catch(() => {});
      await settle(page, 600);
      await shot(page, `09-insights-${tab}`, `洞察 / ${tab}`);
    }
  });

  // --- 设置 ---------------------------------------------------------------
  await step(page, '设置六个分区', async () => {
    await openSettings(page, null);
    for (const section of sections) {
      await openSettings(page, section);
      await shot(page, `10-settings-${section}`, `设置 / ${section}`);
    }
    await closeSettings(page);
  });

  // --- 侧栏折叠 -----------------------------------------------------------
  await step(page, '侧栏折叠形态', async () => {
    await page.click('#btn-collapse');
    await settle(page, 500);
    await shot(page, '11-collapsed', '侧栏折叠后的顶栏形态');
    await page.click('#btn-collapse');
    await settle(page, 400);
  });

  save();
  await browser.close();

  const anomalies = results.shots.filter((s) => {
    const a = s.anomalies ?? {};
    return (
      (a.overlap?.length ?? 0) + (a.clipped?.length ?? 0) + (a.tinyTarget?.length ?? 0) +
      (a.offscreen?.length ?? 0) + (a.brokenImg?.length ?? 0) + (a.unnamed?.length ?? 0) > 0
    );
  });
  console.log(`\n截图 ${results.shots.length} 张，步骤 ${results.steps.length} 步`);
  for (const s of results.steps) console.log(`  ${s.ok ? 'OK ' : 'FAIL'} ${s.label}${s.ok ? '' : ` → ${s.error}`}`);
  console.log('\n有版面问题的截图：');
  for (const s of anomalies) {
    const a = s.anomalies;
    console.log(`  ${s.file}: 重叠${a.overlap?.length ?? 0} 裁切${a.clipped?.length ?? 0} 截断${a.truncated?.length ?? 0} 出界${a.offscreen?.length ?? 0} 小目标${a.tinyTarget?.length ?? 0} 无名按钮${a.unnamed?.length ?? 0} 坏图${a.brokenImg?.length ?? 0}`);
  }
  const errs = results.shots.flatMap((s) => s.errors ?? []);
  if (errs.length) console.log(`\n控制台错误 ${errs.length} 条：\n${errs.slice(0, 10).join('\n')}`);
}

run();
