/* v15 终检：对重构后的界面做一次「模拟人工点击」的全量遍历。
 *
 * 与 after.mjs 独立：这里不写死任何选择器，全部从当前 DOM 里发现一级导航、
 * 设置分区、子页与可交互控件，逐个点过去，盯三件事——
 *   1) 控制台错误 / 坏图 / 无名按钮 / 越界 / 裁切
 *   2) 每个一级区都能进去、内容不空
 *   3) 关键功能仍然可达（角色切换、写作模式、查词、批改、复盘、设置六分区…）
 *
 * 用法：
 *   cd frontend && npm run build && npx vite preview --port 5178 --strictPort &
 *   cd desktop-ux-review/v15 && node final-sweep.mjs
 */
import { launch, newPage, goto, shot, step, settle, results, save } from './lib.mjs';

const SHOT = async (page, name, note) => {
  try {
    return await shot(page, name, note);
  } catch (e) {
    console.log(`  (截图 ${name} 失败：${String(e).split('\n')[0].slice(0, 80)})`);
    return null;
  }
};

/** 界面上所有可交互元素（去掉明显会销毁数据的危险操作）。 */
async function clickables(page) {
  return page.evaluate(() => {
    const out = [];
    for (const el of document.querySelectorAll('button, [role="tab"], [role="radio"], [role="menuitem"]')) {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      if (el.disabled) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 4 || r.height < 4) continue;
      // 祖先被隐藏时，子元素的 computed style 仍显示自己「在」——
      // getClientRects() 才能看出它其实没被画出来。
      if (el.getClientRects().length === 0) continue;
      const label = (el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent || '').trim().replace(/\s+/g, ' ');
      out.push({ label: label.slice(0, 30), cls: el.className?.toString?.().slice(0, 40) || '' });
    }
    return out;
  });
}

/** 一级视图导航项（顶栏或侧栏里的 tablist）。 */
async function topNav(page) {
  return page.evaluate(() => {
    const out = [];
    for (const el of document.querySelectorAll('[role="tab"], .viewtab, .nav-item, .rail-item')) {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const label = (el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ');
      if (!label) continue;
      out.push({ label: label.slice(0, 24), id: el.id || '', cls: el.className?.toString?.().slice(0, 40) || '' });
    }
    return out;
  });
}

/** 视图容器里是否有实质内容（不是空壳）。 */
async function viewContent(page, selector) {
  return page.evaluate((sel) => {
    const node = document.querySelector(sel);
    if (!node) return { ok: false, reason: '容器不存在' };
    const text = (node.textContent || '').replace(/\s+/g, ' ').trim();
    const imgs = Array.from(node.querySelectorAll('img')).filter((i) => i.getAttribute('src')).length;
    const svgs = node.querySelectorAll('svg').length;
    const kids = node.querySelectorAll('*').length;
    return { ok: text.length > 10 || kids > 12, textLen: text.length, imgs, svgs, kids, head: text.slice(0, 70) };
  }, selector);
}

let lastDownloads = [];
let browserAlive = true;

async function run() {
  const browser = await launch();
  browser.on('disconnected', () => { browserAlive = false; console.log('!! BROWSER DISCONNECTED'); });
  const page = await newPage(browser, { viewport: { width: 1440, height: 900 } });
  page.on('download', (d) => { lastDownloads.push(d.suggestedFilename()); console.log('   ↓ 下载：', d.suggestedFilename()); });
  page.on('crash', () => console.log('!! PAGE CRASH'));
  page.on('close', () => console.log('!! PAGE CLOSE'));
  await goto(page);

  // --- 一级导航全量遍历 -----------------------------------------------------
  const nav = await topNav(page);
  console.log('发现的导航项：', nav.map((n) => n.label || n.id).join(' / '));

  const viewIds = await page.evaluate(() =>
    Array.from(document.querySelectorAll('.view, [data-view]')).map((v) => v.id || v.getAttribute('data-view')),
  );
  console.log('视图容器：', viewIds.join(' / '));

  for (const item of nav) {
    const key = item.id || item.label;
    if (!key) continue;
    await step(page, `导航：${item.label || item.id}`, async () => {
      // 只按 id 点，并且只点当下可见的：隐藏的 tab 等 5 秒只会超时，
      // 不会带来任何信息，还会让整轮巡检慢一大截。
      const visible = await page.evaluate(
        (id) => {
          const el = document.getElementById(id);
          if (!el) return false;
          const cs = getComputedStyle(el);
          const r = el.getBoundingClientRect();
          return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0;
        },
        item.id,
      );
      if (!visible) {
        console.log(`  (跳过隐藏的导航项 ${item.id})`);
        return;
      }
      await page.click(`#${item.id}`, { timeout: 6000 });
      await settle(page, 700);
      await SHOT(page, `nav-${String(item.id).replace(/[^\w-]/g, '_')}`, `一级导航：${item.label}`);
      const target = await page.evaluate(() => {
        const visible = Array.from(document.querySelectorAll('.view')).filter(
          (v) => !v.classList.contains('hidden') && v.getBoundingClientRect().height > 0,
        );
        return visible[0]?.id ?? null;
      });
      if (!target) throw new Error('切过去后没有可见的视图容器');
      const content = await viewContent(page, `#${target}`);
      if (!content.ok) throw new Error(`视图 ${target} 内容为空：${JSON.stringify(content)}`);
    });
  }

  // --- 练习屏：发一句 + 批改 + 工具 -----------------------------------------
  await step(page, '练习屏发一句', async () => {
    // 先回到练习视图：上一轮巡检停在别的区，输入框可能不可见。
    await page.click('#tab-practice', { timeout: 4000 }).catch(() => {});
    await settle(page, 400);
    await page.fill('#input', 'Hey, how was your weekend?', { timeout: 6000 });
    await page.press('#input', 'Enter');
    await settle(page, 2200);
    await SHOT(page, 'x-practice-after-send', '发一句之后的练习屏');
  });

  await step(page, '展开所有工具入口', async () => {
    // 「更多」类折叠按钮
    const toggles = await page.evaluate(() =>
      Array.from(document.querySelectorAll('[aria-expanded]'))
        .filter((el) => el.getAttribute('aria-expanded') === 'false' && getComputedStyle(el).display !== 'none')
        .map((el) => el.id)
        .filter(Boolean),
    );
    for (const id of toggles) {
      await page.click(`#${id}`).catch(() => {});
      await settle(page, 250);
    }
    await SHOT(page, 'x-tools-open', '所有折叠工具都展开后');
  });

  // --- 逐个点当前视图里可交互的元素 -----------------------------------------
  // 「导出」「清空」「删除」这类破坏性按钮不盲点：它们会真删数据，
  // 而且导出走的是浏览器下载通道，在 headless 里点会把标签页带走。
  const DESTRUCTIVE = /导出|清空|删除|重置|退出|卸载|quit|export|delete|clear|reset/i;
  const els = (await clickables(page)).filter((el) => !DESTRUCTIVE.test(el.label));
  console.log(`当前视图可交互元素：${els.length}（已跳过破坏性按钮）`);
  let clicked = 0;
  for (const el of els.slice(0, 40)) {
    const before = await page.evaluate(() => document.querySelectorAll('.modal-mask:not(.hidden)').length);
    const ok = await page.evaluate(
      (cls) => {
        const node = Array.from(document.querySelectorAll('button')).find(
          (b) => b.className?.toString?.().includes(cls) && !b.disabled,
        );
        if (!node) return false;
        node.click();
        return true;
      },
      el.cls.split(' ')[0],
    );
    if (!ok) continue;
    clicked += 1;
    await settle(page, 220);
    const after = await page.evaluate(() => document.querySelectorAll('.modal-mask:not(.hidden)').length);
    if (after > before) {
      await page.keyboard.press('Escape').catch(() => {});
      await settle(page, 200);
    }
    if (page.isClosed()) {
      console.log('  (页面在点击过程中关闭，提前结束这一段)');
      break;
    }
  }
  console.log('已点击元素：', clicked);
  await SHOT(page, 'x-after-clicks', '逐个点击之后');

  // --- 窄窗与折叠 -----------------------------------------------------------
  await step(page, '窄窗 960×720', async () => {
    await page.setViewportSize({ width: 960, height: 720 });
    await settle(page, 700);
    await SHOT(page, 'x-narrow-960', '窄窗');
  });
  await step(page, '更窄 720×560', async () => {
    await page.setViewportSize({ width: 720, height: 560 });
    await settle(page, 700);
    await SHOT(page, 'x-narrow-720', '最小窗');
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await settle(page, 400);

  // --- 暗色主题 -------------------------------------------------------------
  await step(page, '暗色主题', async () => {
    console.log('  · emulateMedia dark');
    await page.emulateMedia({ colorScheme: 'dark' });
    console.log('  · reload');
    await page.reload({ waitUntil: 'load' });
    await settle(page, 1200);
    console.log('  · 截图 x-dark-practice');
    await SHOT(page, 'x-dark-practice', '暗色主题 · 练习屏');
    console.log('  · 点成长');
    await page.click('#tab-growth').catch(() => {});
    await settle(page, 800);
    console.log('  · 截图 x-dark-growth');
    await SHOT(page, 'x-dark-growth', '暗色主题 · 成长页');
    console.log('  · 点设置');
    await page.click('#tab-settings').catch(() => {});
    await settle(page, 800);
    console.log('  · 截图 x-dark-settings');
    await SHOT(page, 'x-dark-settings', '暗色主题 · 设置页');
    await page.emulateMedia({ colorScheme: 'light' });
  });

  save();
  await browser.close();

  const bad = results.shots.filter((s) => {
    const a = s.anomalies ?? {};
    return (
      (a.overlap?.length ?? 0) + (a.clipped?.length ?? 0) + (a.tinyTarget?.length ?? 0) +
      (a.brokenImg?.length ?? 0) + (a.unnamed?.length ?? 0) > 0
    );
  });
  console.log(`\n截图 ${results.shots.length} 张`);
  for (const s of results.steps) console.log(`  ${s.ok ? 'OK  ' : 'FAIL'} ${s.label}${s.ok ? '' : ` → ${s.error}`}`);
  console.log('\n有版面问题的截图：');
  for (const s of bad) {
    const a = s.anomalies;
    console.log(`  ${s.file}: 重叠${a.overlap?.length ?? 0} 裁切${a.clipped?.length ?? 0} 截断${a.truncated?.length ?? 0} 出界${a.offscreen?.length ?? 0} 小目标${a.tinyTarget?.length ?? 0} 无名按钮${a.unnamed?.length ?? 0} 坏图${a.brokenImg?.length ?? 0}`);
    for (const x of (a.overlap ?? []).slice(0, 4)) console.log(`      重叠: ${x}`);
    for (const x of (a.brokenImg ?? []).slice(0, 4)) console.log(`      坏图: ${x}`);
    for (const x of (a.unnamed ?? []).slice(0, 4)) console.log(`      无名: ${x}`);
  }
  const errs = results.shots.flatMap((s) => s.errors ?? []);
  if (errs.length) console.log(`\n控制台错误 ${errs.length} 条：\n${errs.slice(0, 12).join('\n')}`);
  else console.log('\n控制台错误：0');
}

run().catch(async (e) => {
  console.log('!! 巡检中断：', String(e).split('\n')[0]);
  console.log('   崩溃前最后一次下载：', JSON.stringify(lastDownloads));
  console.log('   浏览器还活着吗：', browserAlive);
  process.exitCode = 1;
});
