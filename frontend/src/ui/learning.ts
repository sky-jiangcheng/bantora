import { api } from '../bridge';
import { getLang, t } from '../i18n';
import { el } from '../lib/dom';
import { advanceUnit, beginRecall, createUnit, LEARNING_KEY, learningBackupUnits, nextUnit, readLearningUnits, scheduleUnit, type LearningUnit } from '../lib/learning';
import { SCENARIOS, WORKPLACE_CRITERIA } from '../lib/scenarios';
import { store } from '../state/store';

// 欢迎页与洞察可能同时挂载，同一单元的参考请求复用，避免切页重复计费。
const referenceRequests = new Map<string, Promise<string>>();

/** 学习记录独立于聊天分数：自评只代表用户报告，不宣称模型验证掌握。 */
export function learningPanel(): HTMLElement {
  const host = el('section', 'entry-section');
  host.dataset.learningPanel = 'true';
  let pending = false;
  const zh = getLang().startsWith('zh');
  const text = (cn: string, en: string) => zh ? cn : en;
  const language = store.config?.app.language ?? 'en';
  const read = () => {
    const raw = localStorage.getItem(LEARNING_KEY);
    return readLearningUnits(raw);
  };
  const notify = () => window.dispatchEvent(new Event('opensay-learning-change'));
  const persist = (unit: LearningUnit, expected?: LearningUnit) => {
    const units = read();
    const index = units.findIndex((u) => u.id === unit.id);
    if (expected && (index < 0 || units[index].updated !== expected.updated || units[index].stage !== expected.stage)) {
      throw new Error('Learning unit changed in another view');
    }
    if (index >= 0) unit.updated = Math.max(unit.updated, units[index].updated + 1);
    if (index < 0) units.push(unit); else units[index] = unit;
    localStorage.setItem(LEARNING_KEY, JSON.stringify(units));
    notify();
  };
  const button = (label: string, action: () => void) => {
    const b = el('button', 'btn btn--ghost btn--sm', label);
    b.type = 'button';
    b.disabled = pending;
    b.addEventListener('click', () => {
      try { action(); } catch { status.textContent = text('状态已在其他视图改变，或保存失败。请保留草稿，重新进入学习计划后继续。', 'State changed in another view or saving failed. Keep your draft and reopen the learning plan.'); }
    });
    return b;
  };
  const status = el('p', 'entry-note');
  status.setAttribute('role', 'status');
  const render = () => {
    if (!host.isConnected && host.childElementCount > 0) return;
    host.replaceChildren(el('h3', 'entry-title', text('连续学习工作台', 'Continuous learning')));
    host.append(el('p', 'entry-sub', text('初答 → 反馈 → 脱稿重试 → 到期回忆 → 换情境运用。每一步自动保存在本机。', 'Attempt → feedback → retry → delayed recall → transfer. Saved on this device.')));
    let units: LearningUnit[];
    try { units = read(); } catch {
      host.append(el('p', 'entry-note', text('学习记录无法读取，系统不会覆盖原始数据。可先导出排查，再决定是否清空。', 'Learning records could not be read. Original data will not be overwritten. Export it before considering a reset.')));
      host.append(button(text('导出原始记录', 'Export raw records'), () => {
        const raw = localStorage.getItem(LEARNING_KEY);
        if (raw === null) return;
        const url = URL.createObjectURL(new Blob([raw], { type: 'application/json' }));
        const link = document.createElement('a'); link.href = url; link.download = 'opensay-learning-recovery.json'; link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }));
      host.append(button(text('清空损坏的学习记录', 'Reset damaged learning records'), () => {
        if (!window.confirm(text('确定永久清空本机所有语言的学习记录？请先导出原始数据。聊天记录不受影响。', 'Permanently reset all local learning records? Export raw data first. Chat history is unaffected.'))) return;
        localStorage.removeItem(LEARNING_KEY); render();
      }));
      host.append(status);
      return;
    }
    const same = units.filter((u) => u.language === language);
    const due = same.filter((u) => u.stage === 'scheduled' && u.due <= Date.now()).length;
    const evidence = same.flatMap((u) => u.reviews).filter((r) => r.independent && r.transfer).length;
    host.append(el('p', 'entry-note', text(`学习单元 ${same.length} · 到期 ${due} · 延迟回忆及迁移自评成功 ${evidence} 次（非能力认证）`, `${same.length} units · ${due} due · ${evidence} self-reported recall/transfer successes (not certified mastery)`)));
    let unit = nextUnit(units, language);
    if (!unit) {
      const next = same.filter((u) => u.stage === 'scheduled').sort((a, b) => a.due - b.due)[0];
      if (next) host.append(el('p', 'entry-note', text('下次复习：', 'Next review: ') + new Date(next.due).toLocaleString()));
      const list = el('div', 'scene-list');
      for (const s of SCENARIOS.filter((s) => WORKPLACE_CRITERIA[s.id])) list.append(button(t(s.sceneKey), () => {
        const context = WORKPLACE_CRITERIA[s.id];
        const goal = `${t(s.taskKey)}\n${text('沟通对象', 'Recipient')}: ${context.recipient}\n${text('完成条件', 'Completion criteria')}: ${context.checks.join(' · ')}`;
        const created = createUnit(language, s.id, goal);
        persist(created); render();
      }));
      host.append(list);
    } else {
      // 到期后先隐藏原句/示范，不能把阅读当作提取练习。
      if (unit.stage === 'scheduled') {
        const scheduled = unit;
        unit = beginRecall(unit);
        try { persist(unit, scheduled); } catch { host.append(el('p', 'entry-note', text('复习状态保存失败。', 'Could not save review state.'))); return; }
      }
      const current = unit;
      const labels: Record<string, string> = {
        attempt: text('1 · 独立表达', '1 · Independent attempt'), feedback: text('2 · 对照参考表达', '2 · Review reference'),
        retry: text('3 · 不看示范重写', '3 · Retry without reference'), compare: text('4 · 对照并安排复习', '4 · Compare and schedule'),
        recall: text('5 · 到期回忆，不看原句', '5 · Delayed recall'), transfer: text('6 · 换情境运用', '6 · Transfer'), review: text('7 · 核对与自评', '7 · Compare and self-assess'),
      };
      host.append(el('h4', '', labels[current.stage]), el('p', 'learning-goal', current.goal));
      if (current.stage === 'transfer') host.append(el('p', 'entry-note', text('保持同一沟通目标，换一个对象、日期或项目；写出你真实会用的另一种表达。', 'Keep the goal, but change the recipient, date or project. Write a new response.')));
      const move = (action: 'answer' | 'begin-retry', value = '') => { persist(advanceUnit(current, action, value), current); render(); };
      if (['attempt', 'retry', 'recall', 'transfer'].includes(current.stage)) {
        const input = el('textarea');
        input.className = 'learning-draft';
        input.rows = 4; input.maxLength = 6000; input.value = current.draft;
        input.setAttribute('aria-label', labels[current.stage]);
        input.disabled = pending;
        input.addEventListener('input', () => {
          const updated = { ...current, draft: input.value, updated: Date.now() };
          try { persist(updated, current); Object.assign(current, updated); status.textContent = text('草稿已保存', 'Draft saved'); }
          catch { status.textContent = text('草稿保存失败，请勿关闭页面。', 'Draft not saved. Keep this page open.'); }
        });
        host.append(input);
        host.append(button(text('提交本步', 'Submit step'), () => {
          const answer = input.value.trim();
          if (!answer) { status.textContent = text('请先完成表达。', 'Write your response first.'); return; }
          move('answer', answer);
        }));
      }
      if (['feedback', 'compare', 'review'].includes(current.stage)) {
        host.append(el('p', 'entry-note', text('原答：', 'Original: ') + current.original));
        if (current.reference) host.append(el('p', '', text('模型参考（不是评分或完成认证）：', 'Model reference (not a score): ') + current.reference));
        if (current.stage === 'feedback') {
          if (!current.reference) host.append(button(text('获取参考表达（调用已配置模型）', 'Request reference from configured model'), () => {
            pending = true; render(); status.textContent = text('正在生成，可保留页面等待。', 'Generating reference…');
            const requestKey = JSON.stringify([current.id, current.language, current.goal, current.original]);
            let request = referenceRequests.get(requestKey);
            if (!request) {
              request = api.polishParagraph(current.goal, current.original, [], false);
              referenceRequests.set(requestKey, request);
              void request.then(() => referenceRequests.delete(requestKey), () => referenceRequests.delete(requestKey));
            }
            void request.then((reference) => {
              if (!reference.trim()) throw new Error('Empty reference');
              const latest = read().find((u) => u.id === current.id);
              // 用户可能已在另一视图继续或删除，迟到响应不能回退状态或复活记录。
              if (latest?.stage === 'feedback' && latest.original === current.original && latest.goal === current.goal && latest.language === current.language) {
                persist(advanceUnit(latest, 'reference', reference), latest);
              }
            }).catch(() => { status.textContent = text('参考获取或保存失败，原答已保留，可重试。', 'Reference failed; your attempt is saved. Retry.'); })
              .finally(() => { pending = false; render(); });
          }));
          if (current.reference) host.append(button(text('隐藏参考，开始重试', 'Hide reference and retry'), () => move('begin-retry')));
        } else {
          host.append(el('p', '', text('重试：', 'Retry: ') + current.retry));
          if (current.stage === 'review') host.append(el('p', '', text('延迟回忆：', 'Delayed recall: ') + current.recall), el('p', '', text('迁移表达：', 'Transfer: ') + current.transfer));
          host.append(el('p', 'entry-note', text('按任务核对信息完整性、语气和下一步。以下是自评，不自动判定掌握。', 'Check required information, tone and next steps. This is self-assessment, not mastery certification.')));
          for (const independent of [true, false]) host.append(button(independent ? text('能独立完成，安排下次', 'Completed independently · schedule') : text('仍需提示，明天再练', 'Needed help · retry tomorrow'), () => {
            persist(scheduleUnit(current, independent), current); render();
          }));
        }
      }
      host.append(button(text('删除此学习单元', 'Delete this learning unit'), () => {
        if (!window.confirm(text('永久删除此单元的草稿、反馈及复习记录？', 'Permanently delete this unit and its history?'))) return;
        localStorage.setItem(LEARNING_KEY, JSON.stringify(read().filter((u) => u.id !== current.id))); notify(); render();
      }));
    }
    host.append(button(text('导出学习记录（包含原文）', 'Export learning records (includes your text)'), () => {
      const blob = new Blob([JSON.stringify({ version: 1, units: read() }, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url; link.download = 'opensay-learning.json'; link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }));
    host.append(button(text('导入学习备份', 'Import learning backup'), () => {
      const picker = document.createElement('input');
      picker.type = 'file'; picker.accept = '.json,application/json';
      picker.addEventListener('change', () => {
        const file = picker.files?.[0];
        if (!file) return;
        if (file.size > 5 * 1024 * 1024) { status.textContent = text('备份超过 5 MB，未导入。', 'Backup exceeds 5 MB.'); return; }
        void file.text().then((raw) => {
          const backup = JSON.parse(raw);
          const units = learningBackupUnits(backup);
          if (!window.confirm(text('将覆盖本机所有语言的连续学习记录（不影响聊天记录），是否继续？', 'Replace all local learning records for all languages? Chat history is unaffected.'))) return;
          localStorage.setItem(LEARNING_KEY, JSON.stringify(units)); notify(); render();
        }).catch(() => { status.textContent = text('备份无效或保存失败，未能导入。', 'Invalid backup or save failure.'); });
      });
      picker.click();
    }));
    host.append(el('p', 'entry-note', text('学习单元保存在当前设备。设置中的统一备份已包含学习记录；此处也支持单独导出，或从统一备份恢复学习部分（不恢复聊天）。生成参考时会将任务与原答发送给已配置模型。', 'Learning units are device-local and included in Settings backups. Import here restores only learning records, not chats. Requesting a reference sends your task and response to the configured model.')));
    host.append(status);
  };
  render();
  return host;
}
