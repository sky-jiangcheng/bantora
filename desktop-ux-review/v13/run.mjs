/* v13：品牌 v3 + 三栏主屏 + 作文闭环 + 翻译分流时代的用户旅程巡检。
 * 跑打包进 app 的那份 dist：OPENSAY_APP_URL=http://localhost:5178/ node run.mjs [S01 S02 ...]
 */
import { launch, newPage, goto, shot, step, settle, results, save } from './lib.mjs';

const scenarios = [];
const scenario = (id, title, fn, opts = {}) => scenarios.push({ id, title, fn, opts });
const only = process.argv.slice(2);
const pick = (s) => only.length === 0 || only.includes(s.id);

const type = (page, text) => page.fill('#input', text);
const enter = (page) => page.press('#input', 'Enter');
const inputVal = (page) => page.evaluate(() => document.querySelector('#input')?.value ?? '');
const clearInput = (page) => page.evaluate(() => { const i = document.querySelector('#input'); if (i) { i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); } });
const rail = (page, section) => page.click(`.rail-item[data-section="${section}"]`, { timeout: 8000 });
const roleBtn = (page, label) => page.click(`.welcome .role-picker .role-btn:has-text("${label}")`, { timeout: 8000 });
/** 展开「想换个练法？」折叠区（渐进披露，选角色/话题/场景都在里面）。 */
const expandWelcome = async (page) => {
  const open = await page.evaluate(() => document.querySelector('.welcome-more')?.open ?? false);
  if (!open) {
    await page.click('.welcome-more-summary', { timeout: 8000 });
    await settle(page, 300);
  }
};
const openSettings = async (page, section) => {
  const open = await page.evaluate(() => !document.querySelector('#view-settings')?.classList.contains('hidden'));
  if (!open) await page.click('#tab-settings');
  await page.waitForSelector('#view-settings:not(.hidden)', { timeout: 8000 }).catch(() => {});
  if (section) { await rail(page, section); await settle(page, 300); }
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
const setUiLang = async (page, lang) => {
  await openSettings(page, 'appearance');
  await page.click(`#f-ui-lang [data-value="${lang}"]`).catch(async () => {
    // 退路：点不到分段控件就试 select
    await page.selectOption('#f-ui-lang', lang).catch(() => {});
  });
  await settle(page, 400);
};

/** 可见文本里的中文残留扫描（排除输入框、用户数据与正在打字态）。 */
const scanChinese = (page) => page.evaluate(() => {
  const bad = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const seen = new Set();
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const text = (node.textContent || '').trim();
    if (!text || !/[\u4e00-\u9fff]/.test(text)) continue;
    const host = node.parentElement;
    if (!host) continue;
    if (host.tagName === 'TEXTAREA' || host.tagName === 'INPUT' || host.isContentEditable) continue;
    const cs = getComputedStyle(host);
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue;
    const r = host.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    const key = text.slice(0, 24);
    if (seen.has(key)) continue;
    seen.add(key);
    let path = host.tagName.toLowerCase();
    if (host.id) path += `#${host.id}`;
    else if (typeof host.className === 'string' && host.className) path += `.${host.className.trim().split(/\s+/).slice(0, 2).join('.')}`;
    let scope = path;
    let p = host.parentElement;
    while (p && p !== document.body) {
      if (p.id || (typeof p.className === 'string' && p.className)) {
        scope = `${p.id ? `#${p.id}` : `.${String(p.className).trim().split(/\s+/).slice(0, 2).join('.')}`}>${scope}`;
        break;
      }
      p = p.parentElement;
    }
    bad.push({ scope, text: key });
  }
  return bad;
});

// ---------------------------------------------------------------------------
scenario('S01', '主屏与入口：三栏、角色、情境任务、三级入口', async (page) => {
  await goto(page);
  await page.setViewportSize({ width: 960, height: 720 });
  await settle(page, 500);
  await shot(page, 'b01-home-960', '主屏三栏 960×720：侧栏 / 任务区 / 输入区');

  await step(page, '展开「想换个练法？」', async () => {
    await expandWelcome(page);
    await shot(page, 'b01b-welcome-open', '展开后：角色卡 + 话题 + 情境任务');
  });

  await step(page, '切换角色到妈妈', async () => {
    await roleBtn(page, '妈妈');
    await settle(page, 350);
    const active = await page.evaluate(() => document.querySelector('.welcome .role-picker .role-btn.active')?.textContent?.trim() ?? '');
    if (!active.startsWith('妈妈')) throw new Error(`点妈妈后 active 角色是「${active}」`);
    await shot(page, 'b02-role-mum', '切妈妈后：本轮任务与话题随关系变化');
  });

  await step(page, '顶栏角色切换器也能换角色', async () => {
    await page.click('#btn-role');
    await settle(page, 350);
    const pop = await page.evaluate(() => {
      const p = document.querySelector('#role-popover');
      const r = p?.getBoundingClientRect();
      return r ? { w: r.width, h: r.height } : null;
    });
    if (!pop || pop.w === 0) throw new Error('点顶栏角色后 popover 没展开');
    await shot(page, 'b02b-role-popover', '顶栏角色 popover 展开');
    await page.keyboard.press('Escape');
    await settle(page, 250);
  });

  await step(page, '点锁定角色（噗噜）', async () => {
    const locked = await page.$('.welcome .role-picker .role-btn.is-locked');
    if (!locked) throw new Error('找不到锁定态角色按钮');
    await locked.click({ timeout: 8000 });
    await settle(page, 300);
    const v = await inputVal(page);
    if (v.trim()) throw new Error(`锁定角色把文案填进了输入框：「${v.slice(0, 24)}」`);
    const active = await page.evaluate(() => document.querySelector('.welcome .role-picker .role-btn.active')?.textContent?.trim() ?? '');
    if (active.includes('噗噜')) throw new Error('锁定角色居然被选中了');
    await shot(page, 'b03-locked-role', '锁定角色不可选，输入不受影响');
  });

  await step(page, '情境短任务填入', async () => {
    await page.click('.scene-chip >> nth=1', { timeout: 8000 });
    await settle(page, 200);
    const v = await inputVal(page);
    if (!v.trim()) throw new Error('情境任务点击后输入框为空');
    await clearInput(page);
  });

  await step(page, '话题 chip 填入', async () => {
    await page.click('.chip >> nth=0', { timeout: 8000 });
    await settle(page, 200);
    const v = await inputVal(page);
    if (!v.trim()) throw new Error('话题 chip 点击后输入框为空');
    await clearInput(page);
    await shot(page, 'b04-entry-region', '情境任务与话题入口区');
  });

  await step(page, '三级入口「照着写一句」', async () => {
    await page.click('.start-step >> nth=0', { timeout: 8000 });
    await settle(page, 250);
    await shot(page, 'b05-start-step', '三级入口点击后的引导状态');
    await clearInput(page);
  });
});

// ---------------------------------------------------------------------------
scenario('S02', '对话主链路：发送→教练接话→后台补分→批改栏', async (page) => {
  await goto(page);
  await page.setViewportSize({ width: 960, height: 720 });
  await settle(page, 500);
  await page.evaluate(() => { window.__opensayMock.controls.nextTotals = [84]; });

  await step(page, '收起折叠区后再发起对话（回归主路径）', async () => {
    await page.click('.welcome-more-summary', { timeout: 8000 });
    await settle(page, 250);
  });

  await step(page, '发起会话并发出第一句', async () => {
    await expandWelcome(page);
    await page.click('.chip >> nth=0', { timeout: 8000 });
    await type(page, 'Last weekend I go to park with friend and eat sandwich.');
    await enter(page);
    await settle(page, 900);
    await shot(page, 'b06-first-send', '第一句发出：气泡 + 开场白');
  });

  await step(page, '等教练接话（chat 流式）', async () => {
    await page.waitForFunction(
      () => document.querySelectorAll('.msg-coach .bubble').length >= 2
        || (document.querySelector('.msg-coach .bubble')?.textContent?.trim().length ?? 0) > 10,
      null, { timeout: 15000 },
    );
    await settle(page, 400);
    await shot(page, 'b07-coach-reply', '教练接话完成');
  });

  await step(page, '等后台补分把批改栏点亮', async () => {
    const ok = await page.waitForFunction(() => {
      const g = document.querySelector('#grade-body');
      if (!g) return false;
      const txt = g.textContent.trim();
      return txt.length > 6 && !g.querySelector('.grade-skeleton');
    }, null, { timeout: 15000 }).then(() => true).catch(() => false);
    if (!ok) {
      const state = await page.evaluate(() => ({
        gradeHtml: document.querySelector('#grade-body')?.textContent?.trim().slice(0, 120) ?? null,
        snapshotState: window.__opensayMock?.state?.machine?.state ?? null,
      }));
      throw new Error(`批改栏 15s 内没有出分：${JSON.stringify(state)}`);
    }
    await settle(page, 350);
    await shot(page, 'b08-grade-panel', '批改栏：本轮评分 + 升级表达');
  });

  await step(page, '继续发第二句（新轮次）', async () => {
    await page.evaluate(() => { window.__opensayMock.controls.nextTotals = [92]; });
    await type(page, 'I went to the park with a friend because the weather was perfect.');
    await enter(page);
    await settle(page, 1200);
    await shot(page, 'b09-second-round', '第二轮：接话 + 批改');
  });

  await step(page, '切到轨迹子页签', async () => {
    await page.click('#tab-timeline');
    await settle(page, 400);
    await shot(page, 'b10-timeline', '轨迹页：统计卡 + 分数走势');
    const detail = await page.$('.tl-row, .tl-point, .tl-stat');
    if (detail) { await detail.click({ timeout: 4000 }).catch(() => {}); await settle(page, 300); await shot(page, 'b11-timeline-detail', '轨迹详情'); }
    await page.click('#tab-chat');
    await settle(page, 300);
  });
});

// ---------------------------------------------------------------------------
scenario('S03', '写作模式：草稿卡 → 润色 → 整篇批改', async (page) => {
  await goto(page);
  await page.setViewportSize({ width: 960, height: 720 });
  await settle(page, 500);
  await page.evaluate(() => { window.__opensayMock.controls.articleTotal = 86; });

  await step(page, '切到写作模式', async () => {
    await page.click('#mode-writing');
    await settle(page, 350);
    await shot(page, 'b12-writing-mode', '写作模式主屏');
  });

  await step(page, '提交一篇短文', async () => {
    await type(page, 'My weekend was very good. I go to park with friend. We eat sandwich and drink coke. The weather is sunny so we very happy.');
    await enter(page);
    await settle(page, 900);
    await shot(page, 'b13-writing-draft', '写作草稿卡');
  });

  await step(page, '草稿卡操作（润色/翻译/批改）', async () => {
    const btns = await page.evaluate(() =>
      [...document.querySelectorAll('.writing-card button, .writing-draft button')].map((b) => b.textContent.trim()),
    );
    if (btns.length === 0) throw new Error('草稿卡上没有任何操作按钮');
    await shot(page, 'b14-writing-actions', `草稿卡按钮：${btns.join(' / ')}`);
    // 逐个点一遍（除「打开/新会话」类导航），每个点完截图
    const handles = await page.$$('.writing-card button, .writing-draft button');
    let i = 0;
    for (const h of handles) {
      const label = (await h.textContent() || '').trim();
      if (/润色|polish/i.test(label) || i === 0) {
        await h.click().catch(() => {});
        await settle(page, 700);
        await shot(page, `b15-writing-act-${i}`, `点了「${label}」之后`);
      }
      i += 1;
    }
  });

  await step(page, '采用润色段落并整篇批改', async () => {
    const adopt = await page.$$('.writing-card button, .writing-draft button');
    const adoptBtn = await page.evaluate(() => {
      const btns = [...document.querySelectorAll('button')].filter((b) => /^(采用|重试)$/.test(b.textContent.trim()));
      if (btns.length === 0) return null;
      btns[0].click();
      return btns[0].textContent.trim();
    });
    if (!adoptBtn) throw new Error('草稿卡上没有「采用」按钮');
    await settle(page, 600);
    const visible = await page.evaluate(() => {
      const b = document.querySelector('#btn-article');
      return !!b && !b.classList.contains('hidden');
    });
    if (!visible) throw new Error('采用段落后「批改这篇」按钮仍没出现');
    await page.click('#btn-article');
    await settle(page, 1500);
    await shot(page, 'b16-article-grade', '整篇批改结果：总分 + 逐段点评');
  });
});

// ---------------------------------------------------------------------------
scenario('S04', '翻译分流：母语输入 → 译文 + 教练续聊', async (page) => {
  await goto(page);
  await page.setViewportSize({ width: 960, height: 720 });
  await settle(page, 500);

  await step(page, '切到母语输入', async () => {
    await page.click('#inputlang-native');
    await settle(page, 300);
    await shot(page, 'b17-native-input', '输入语言切到母语');
  });

  await step(page, '用中文开口', async () => {
    await type(page, '我上周和朋友去了公园，还吃了三明治。');
    await enter(page);
    await settle(page, 1000);
    await shot(page, 'b18-translate-send', '中文发出：气泡 + 译文');
  });

  await step(page, '等译文与教练英文回复', async () => {
    const ok = await page.waitForFunction(() => {
      const txt = document.body.textContent;
      return /went to the park|park with a friend/i.test(txt);
    }, null, { timeout: 12000 }).then(() => true).catch(() => false);
    if (!ok) throw new Error('12s 内没看到英文译文/续聊');
    await settle(page, 400);
    await shot(page, 'b19-translate-result', '译文 + 角色英文接话');
  });

  await step(page, '切回目标语言', async () => {
    await page.click('#inputlang-target');
    await settle(page, 300);
    await shot(page, 'b20-target-back', '切回目标语言输入');
  });
});

// ---------------------------------------------------------------------------
scenario('S05', '洞察页：模块页签与分轨进步', async (page) => {
  await goto(page);
  await page.setViewportSize({ width: 960, height: 720 });
  await settle(page, 500);
  await page.click('#tab-insights');
  await settle(page, 500);
  await shot(page, 'b21-insights', '洞察页默认视图');

  await step(page, '遍历洞察模块页签', async () => {
    const tabs = await page.$$('.insights-tabs .subtab');
    let i = 0;
    for (const tb of tabs) {
      await tb.click().catch(() => {});
      await settle(page, 450);
      await shot(page, `b22-insight-tab-${i}`, `洞察页签 ${i}`);
      i += 1;
    }
    if (i === 0) throw new Error('洞察页没有模块页签');
  });
});

// ---------------------------------------------------------------------------
scenario('S06', '设置六分区巡检', async (page) => {
  await goto(page);
  await page.setViewportSize({ width: 960, height: 720 });
  await settle(page, 500);
  await openSettings(page);
  await shot(page, 'b23-settings-model', '设置：模型连接');

  for (const sec of ['practice', 'voice', 'appearance', 'sync', 'data']) {
    await step(page, `设置分区 ${sec}`, async () => {
      await rail(page, sec);
      await settle(page, 350);
      await shot(page, `b24-settings-${sec}`, `设置：${sec}`);
    });
  }
  await closeSettings(page);
});

// ---------------------------------------------------------------------------
scenario('S07', '多语言巡检与中文残留扫描', async (page) => {
  for (const lang of ['en', 'ja', 'de', 'es']) {
    await goto(page);
    await page.setViewportSize({ width: 960, height: 720 });
    await settle(page, 400);
    await setUiLang(page, lang);
    await settle(page, 300);
    await shot(page, `b30-${lang}-home`, `${lang} 界面：主屏`);
    await page.click('#tab-insights');
    await settle(page, 450);
    await shot(page, `b31-${lang}-insights`, `${lang} 界面：洞察`);
    await openSettings(page);
    await shot(page, `b32-${lang}-settings`, `${lang} 界面：设置`);
    await closeSettings(page);
    await page.click('#tab-practice');
    await settle(page, 300);
    const bad = await scanChinese(page);
    if (bad.length > 0) {
      console.log(`  [${lang}] 中文残留 ${bad.length} 处:`);
      for (const b of bad.slice(0, 12)) console.log(`    - ${b.scope} "${b.text}"`);
    }
    results.scenarios.push({ id: `residual-${lang}`, ok: true, steps: [], note: `中文残留 ${bad.length} 处`, residual: bad });
  }
});

// ---------------------------------------------------------------------------
scenario('S08', '回归断言：工具条/模式开关/输入语言不相交', async (page) => {
  for (const lang of ['zh-CN', 'en', 'de', 'es', 'ja']) {
    await goto(page);
    await page.setViewportSize({ width: 960, height: 720 });
    await settle(page, 400);
    if (lang !== 'zh-CN') await setUiLang(page, lang);
    const rects = await page.evaluate(() => {
      const g = (sel) => {
        const el = document.querySelector(sel);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: r.x, y: r.y, w: r.width, h: r.height, visible: r.width > 0 && r.height > 0 };
      };
      return {
        dict: g('#btn-dict'), coach: g('#mode-coach'), writing: g('#mode-writing'),
        target: g('#inputlang-target'), native: g('#inputlang-native'),
        tools: g('#btn-tools'), mic: g('#btn-mic'), speak: g('#btn-speak'), tpl: g('#btn-templates'),
      };
    });
    const inter = (a, b) => a && b && a.visible && b.visible
      && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    const hits = [];
    if (inter(rects.dict, rects.coach) || inter(rects.dict, rects.writing)) hits.push('查词×模式开关');
    if (inter(rects.dict, rects.target) || inter(rects.dict, rects.native)) hits.push('查词×输入语言');
    if (inter(rects.tpl, rects.coach) || inter(rects.tpl, rects.writing)) hits.push('模板×模式开关');
    if (inter(rects.mic, rects.target) || inter(rects.mic, rects.native)) hits.push('语音×输入语言');
    if (hits.length > 0) throw new Error(`[${lang}] 工具条重叠：${hits.join('、')}`);
    results.scenarios.push({ id: `toolbar-${lang}`, ok: true, steps: [], note: '工具条无重叠' });
    await shot(page, `b40-toolbar-${lang}`, `${lang}：输入区工具条几何`);
  }
});

// ---------------------------------------------------------------------------
scenario('S09', '小窗口适配：720×560 与 1440×900', async (page) => {
  await goto(page);
  await page.setViewportSize({ width: 720, height: 560 });
  await settle(page, 500);
  await shot(page, 'b41-home-720', '主屏 720×560（最小窗口）');
  await page.setViewportSize({ width: 1440, height: 900 });
  await settle(page, 500);
  await shot(page, 'b42-home-1440', '主屏 1440×900');
  const hscroll = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  if (hscroll) throw new Error('出现横向滚动');
});

// ---------------------------------------------------------------------------
scenario('S10', '错误路径：模型断连的错误卡与重试', async (page) => {
  await goto(page);
  await page.setViewportSize({ width: 960, height: 720 });
  await settle(page, 500);
  await page.evaluate(() => { window.__opensayMock.controls.failChat = true; });
  await step(page, '发送后模型失败', async () => {
    await expandWelcome(page);
    await page.click('.chip >> nth=0', { timeout: 8000 });
    await type(page, 'Last weekend I go to park with friend.');
    await enter(page);
    await settle(page, 1200);
    await type(page, 'I ate sandwiches and drank coke in the sun.');
    await enter(page);
    await settle(page, 1800);
    await shot(page, 'b43-error-card', '模型失败：错误卡');
  });
  await step(page, '错误卡带可执行动作', async () => {
    const acts = await page.evaluate(() =>
      [...document.querySelectorAll('[class*=error] button, .error-actions button, [role=alert] button')].map((b) => b.textContent.trim()).filter(Boolean),
    );
    if (acts.length === 0) throw new Error('错误卡没有任何动作按钮');
    await shot(page, 'b44-error-actions', `错误卡动作：${acts.join(' / ')}`);
  });
});

// ---------------------------------------------------------------------------
for (const s of scenarios) {
  if (!pick(s)) continue;
  console.log(`▶ ${s.id} ${s.title}`);
  const browser = await launch();
  try {
    const page = await newPage(browser, { viewport: { width: 960, height: 720 } });
    page.on('crash', () => console.log(`  !! ${s.id} PAGE CRASH`));
    browser.on?.('disconnected', () => console.log(`  !! browser disconnected during ${s.id}`));
    try {
      await s.fn(page);
      results.scenarios.push({ id: s.id, title: s.title, ok: true });
      console.log(`  ✓ ${s.id}`);
    } catch (e) {
      const msg = String(e?.message ?? e).split('\n')[0].slice(0, 300);
      results.scenarios.push({ id: s.id, title: s.title, ok: false, error: msg });
      console.log(`  ✗ ${s.id}: ${msg}`);
      try { await shot(page, `fail-${s.id}`, `场景失败现场`); } catch {}
    }
    await page.context().close().catch(() => {});
  } catch (e) {
    results.scenarios.push({ id: s.id, title: s.title, ok: false, error: `browser/setup: ${String(e).split('\n')[0].slice(0, 200)}` });
    console.log(`  ✗ ${s.id} (browser)`);
  }
  await browser.close().catch(() => {});
}
save();
const failed = results.scenarios.filter((s) => s.ok === false);
console.log(`\nscenarios=${results.scenarios.length} failed=${failed.length} shots=${results.shots.length} steps failed=${results.steps.filter((x) => !x.ok).length}`);
process.exit(0);
