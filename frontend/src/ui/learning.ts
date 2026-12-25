import { api, desktopReady } from '../bridge';
import { createDictation } from '../asr/dictation';
import { getLang, t } from '../i18n';
import { el } from '../lib/dom';
import {
  advanceUnit,
  answerForStage,
  beginRecall,
  createUnit,
  latestAssessment,
  learningBackupUnits,
  nextUnit,
  recordAssessment,
  scheduleUnit,
  type AssessedStage,
  type LearningUnit,
} from '../lib/learning';
import {
  clearLearningUnits,
  deleteLearningUnit,
  isLearningConflict,
  loadLearningUnits,
  rawLearningPayloads,
  replaceLearningUnits,
  saveLearningUnit,
} from '../lib/learning-store';
import { criteriaFor, SCENARIOS, taskFor } from '../lib/scenarios';
import { asrLanguage } from '../lib/voiceLang';
import { store } from '../state/store';

// 欢迎页与洞察可能同时挂载，同一单元的参考请求复用，避免切页重复计费。
const referenceRequests = new Map<string, Promise<string>>();

/**
 * 连续学习工作台。
 *
 * 落库走 `lib/learning-store`：桌面端是 SQLite（带版本号），浏览器预览退回 localStorage。
 * 因此这里所有读写都是异步的；写操作串行化，避免「草稿自动保存」和「提交本步」
 * 抢同一个版本号互相判成冲突。
 */
export function learningPanel(): HTMLElement {
  const host = el('section', 'entry-section');
  host.dataset.learningPanel = 'true';
  let pending = false;
  let renderToken = 0;
  /** 当前正在操作的单元（含最新版本号）。 */
  let current: LearningUnit | null = null;
  let draftTimer: number | undefined;
  /** 写队列：草稿保存与提交本步按顺序落库，版本号不会互相挤压。 */
  let queue: Promise<unknown> = Promise.resolve();

  const zh = getLang().startsWith('zh');
  const text = (cn: string, en: string) => (zh ? cn : en);
  const language = () => store.config?.app.language ?? 'en';
  const notify = () => window.dispatchEvent(new Event('opensay-learning-change'));
  const status = el('p', 'entry-note');
  status.setAttribute('role', 'status');

  const enqueue = <T,>(task: () => Promise<T>): Promise<T> => {
    const next = queue.then(task, task);
    queue = next.catch(() => undefined);
    return next;
  };
  const conflictNote = () =>
    text(
      '这项学习已在其他视图修改，你的草稿仍在。重新打开学习计划可继续。',
      'This unit was changed in another view. Your draft is kept; reopen the learning plan to continue.',
    );
  const failNote = () => text('保存失败，请保留草稿后重试。', 'Save failed. Keep your draft and retry.');

  const save = async (unit: LearningUnit, expected?: LearningUnit): Promise<LearningUnit> => {
    const saved = await saveLearningUnit(unit, expected);
    current = saved;
    notify();
    return saved;
  };

  /** 失败提示由调用方决定：核对失败和保存失败不是一件事，别用一句话糊过去。 */
  const button = (label: string, action: () => Promise<void>, fail = failNote) => {
    const b = el('button', 'btn btn--ghost btn--sm', label);
    b.type = 'button';
    b.disabled = pending;
    b.addEventListener('click', () => {
      if (pending) return;
      pending = true;
      b.disabled = true;
      void (async () => {
        try {
          await action();
        } catch (err) {
          status.textContent = isLearningConflict(err) ? conflictNote() : fail();
        } finally {
          pending = false;
          await render();
        }
      })();
    });
    return b;
  };

  const outline = () => {
    host.replaceChildren(el('h3', 'entry-title', text('连续学习工作台', 'Continuous learning')));
    host.append(
      el(
        'p',
        'entry-sub',
        text(
          '初答 → 反馈 → 脱稿重试 → 到期回忆 → 换情境运用。每一步自动保存在本机。',
          'Attempt → feedback → retry → delayed recall → transfer. Saved on this device.',
        ),
      ),
    );
  };

  /** 读不出来时的出口：导出原文、确认后清空。不覆盖原始数据是硬约束。 */
  const renderRecovery = () => {
    outline();
    host.append(
      el(
        'p',
        'entry-note',
        text(
          '学习记录无法读取，系统不会覆盖原始数据。可先导出排查，再决定是否清空。',
          'Learning records could not be read. Original data will not be overwritten. Export it before considering a reset.',
        ),
      ),
    );
    host.append(
      button(text('导出原始记录', 'Export raw records'), async () => {
        const raw = rawLearningPayloads();
        if (raw.length === 0) {
          status.textContent = text('没有可导出的原始记录。', 'No raw records to export.');
          return;
        }
        download(`opensay-learning-recovery.json`, JSON.stringify(raw, null, 2));
      }),
    );
    host.append(
      button(text('清空损坏的学习记录', 'Reset damaged learning records'), async () => {
        if (
          !window.confirm(
            text(
              '确定永久清空本机所有语言的学习记录？请先导出原始数据。聊天记录不受影响。',
              'Permanently reset all local learning records? Export raw data first. Chat history is unaffected.',
            ),
          )
        )
          return;
        await clearLearningUnits();
      }),
    );
    host.append(status);
  };

  /**
   * 任务条件核对块：模型逐项判「信息说了没有」，与下面的自评分栏。
   *
   * 没有条件快照的单元（从聊天反馈采集来的）不显示这块——没有条件可核对时
   * 编一组「通用要求」去问模型，等于把产品假设冒充任务标准。
   */
  const renderCriteria = (unit: LearningUnit, stage: AssessedStage) => {
    const criteria = unit.criteria ?? [];
    if (criteria.length === 0) return;
    const answer = answerForStage(unit, stage).trim();
    const latest = latestAssessment(unit, stage);
    host.append(
      el('p', 'learning-criteria-title', text('任务条件核对 · 模型', 'Task criteria · model')),
    );
    const list = el('ul', 'learning-criteria');
    criteria.forEach((check, index) => {
      const verdict = latest?.verdicts[index];
      const item = el('li', 'learning-criterion');
      item.append(
        el('span', 'learning-mark', verdict ? (verdict.met ? '✓' : '○') : '·'),
        el('span', 'learning-criterion-text', check),
      );
      // 证据是原文里的词；没给证据就明确说「未给证据」，不补一句像是有依据的话。
      if (verdict) {
        item.append(
          el('span', 'learning-evidence', verdict.evidence || text('（未给证据）', '(no evidence)')),
        );
      }
      list.append(item);
    });
    host.append(list);
    if (latest?.note) {
      host.append(el('p', 'entry-note', text('模型建议：', 'Model note: ') + latest.note));
    }
    if (answer) {
      host.append(
        button(
          latest
            ? text('重新核对本步（调用已配置模型）', 'Re-check this step with the configured model')
            : text('让模型逐项核对本步（调用已配置模型）', 'Check each criterion with the configured model'),
          async () => {
            status.textContent = text('正在逐项核对…', 'Checking criteria…');
            const result = await api.assessLearningAnswer(
              unit.goal,
              unit.recipient ?? '',
              criteria,
              answer,
            );
            // 迟到响应前先回源：这一步可能已被改写或整条删除，不能把旧判定写回去。
            const latestUnit = (await loadLearningUnits({ fresh: true })).find(
              (u) => u.id === unit.id,
            );
            if (!latestUnit || answerForStage(latestUnit, stage) !== answer) return;
            await enqueue(() =>
              save(
                recordAssessment(latestUnit, stage, result.verdicts, result.note),
                latestUnit,
              ),
            );
          },
          () =>
            text(
              '核对没有完成（模型未返回可用结果）。本步照常可以继续，可以稍后重试。',
              'The check did not complete (no usable model result). You can continue; retry later.',
            ),
        ),
      );
    } else {
      host.append(
        el('p', 'entry-note', text('这一步还没有可核对的表达。', 'Nothing to check in this step yet.')),
      );
    }
    host.append(
      el(
        'p',
        'entry-note',
        text(
          '核对只判任务要求的信息是否齐全，不评语言水平，也不代表记住或掌握；下面的自评是另一栏证据，两者都不改写对方。',
          'The check only covers whether required information is present. It is not a language score and not mastery; self-assessment below is a separate column.',
        ),
      ),
    );
  };

  const render = async (): Promise<void> => {
    const token = ++renderToken;
    outline();
    const active = language();
    let units: LearningUnit[];
    try {
      units = await loadLearningUnits({ fresh: true });
    } catch {
      if (token === renderToken) renderRecovery();
      return;
    }
    if (token !== renderToken) return;

    const same = units.filter((u) => u.language === active);
    const due = same.filter((u) => u.stage === 'scheduled' && u.due <= Date.now()).length;
    const evidence = same
      .flatMap((u) => u.reviews)
      .filter((r) => r.independent && r.transfer).length;
    host.append(
      el(
        'p',
        'entry-note',
        text(
          `学习单元 ${same.length} · 到期 ${due} · 延迟回忆及迁移自评成功 ${evidence} 次（非能力认证）`,
          `${same.length} units · ${due} due · ${evidence} self-reported recall/transfer successes (not certified mastery)`,
        ),
      ),
    );

    let unit = nextUnit(units, active);
    if (!unit) {
      const next = same.filter((u) => u.stage === 'scheduled').sort((a, b) => a.due - b.due)[0];
      if (next) {
        host.append(
          el('p', 'entry-note', text('下次复习：', 'Next review: ') + new Date(next.due).toLocaleString()),
        );
      }
      const list = el('div', 'scene-list');
      for (const scenario of SCENARIOS.filter((s) => criteriaFor(s.id, active))) {
        list.append(
          button(t(scenario.sceneKey), async () => {
            const context = criteriaFor(scenario.id, active);
            if (!context) return;
            const goal = `${taskFor(scenario, active)}\n${text('沟通对象', 'Recipient')}: ${context.recipient}\n${text('完成条件', 'Completion criteria')}: ${context.checks.join(' · ')}`;
            await save({
              ...createUnit(active, scenario.id, goal),
              criteria: [...context.checks],
              recipient: context.recipient,
            });
          }),
        );
      }
      host.append(list);
    } else {
      // 到期后先隐藏原句/示范，不能把阅读当作提取练习。
      if (unit.stage === 'scheduled') {
        const scheduled = unit;
        try {
          unit = await save(beginRecall(unit), scheduled);
        } catch (err) {
          host.append(
            el(
              'p',
              'entry-note',
              isLearningConflict(err)
                ? conflictNote()
                : text('复习状态保存失败。', 'Could not save review state.'),
            ),
          );
          host.append(status);
          return;
        }
      }
      const currentUnit = unit;
      current = currentUnit;
      const stage = currentUnit.stage;
      const labels: Record<string, string> = {
        attempt: text('1 · 独立表达', '1 · Independent attempt'),
        feedback: text('2 · 对照参考表达', '2 · Review reference'),
        retry: text('3 · 不看示范重写', '3 · Retry without reference'),
        compare: text('4 · 对照并安排复习', '4 · Compare and schedule'),
        recall: text('5 · 到期回忆，不看原句', '5 · Delayed recall'),
        transfer: text('6 · 换情境运用', '6 · Transfer'),
        review: text('7 · 核对与自评', '7 · Compare and self-assess'),
      };
      host.append(el('h4', '', labels[stage]), el('p', 'learning-goal', currentUnit.goal));
      if (stage === 'transfer') {
        host.append(
          el(
            'p',
            'entry-note',
            text(
              '保持同一沟通目标，换一个对象、日期或项目；写出你真实会用的另一种表达。',
              'Keep the goal, but change the recipient, date or project. Write a new response.',
            ),
          ),
        );
      }

      if (['attempt', 'retry', 'recall', 'transfer'].includes(stage)) {
        const input = el('textarea');
        input.className = 'learning-draft';
        input.rows = 4;
        input.maxLength = 6000;
        input.value = currentUnit.draft;
        input.setAttribute('aria-label', labels[stage]);
        input.disabled = pending;
        // 草稿按输入防抖落库：逐键写库没有意义，但换视图/刷新必须还能找回。
        input.addEventListener('input', () => {
          const value = input.value;
          status.textContent = text('草稿待保存…', 'Draft pending…');
          if (draftTimer !== undefined) window.clearTimeout(draftTimer);
          draftTimer = window.setTimeout(() => {
            draftTimer = undefined;
            const base = current;
            if (!base || base.stage !== stage) return;
            void enqueue(() => save({ ...base, draft: value, updated: Date.now() }, base))
              .then(() => {
                status.textContent = text('草稿已保存', 'Draft saved');
              })
              .catch((err: unknown) => {
                status.textContent = isLearningConflict(err) ? conflictNote() : failNote();
              });
          }, 300);
        });
        host.append(input);
        // 语音只做输入：转写进草稿，用户还能改；不保存音频，也不评价发音。
        if (desktopReady && store.config?.asr && store.config.asr.enabled !== false) {
          const mic = el('button', 'btn btn--ghost btn--sm', text('语音作答', 'Speak your answer'));
          mic.type = 'button';
          mic.dataset.dictation = 'idle';
          const dictation = createDictation({
            lang: asrLanguage,
            onState: (state) => {
              mic.dataset.dictation = state;
              mic.disabled = state === 'starting' || state === 'transcribing';
              mic.textContent =
                state === 'starting'
                  ? text('准备录音…', 'Preparing…')
                  : state === 'listening'
                    ? text('停止并转写', 'Stop and transcribe')
                    : state === 'transcribing'
                      ? text('正在转写…', 'Transcribing…')
                      : text('语音作答', 'Speak your answer');
            },
            onText: (raw) => {
              // 转写与手打走同一条路：填进草稿后触发防抖保存，提交前可改可删。
              input.value = input.value.trim() ? `${input.value.trim()} ${raw}` : raw;
              input.dispatchEvent(new Event('input'));
              status.textContent = text(
                '已转写成文字，提交前可以修改。',
                'Transcribed into text; edit before submitting.',
              );
            },
            onError: (failure) => {
              status.textContent =
                failure.kind === 'unsupported'
                  ? text(
                      '这个环境的语音识别不可用，可以直接打字。',
                      'Speech recognition is unavailable here; type instead.',
                    )
                  : failure.kind === 'empty'
                    ? text(
                        '没有听到内容，再试一次或直接打字。',
                        'Nothing was captured; try again or type.',
                      )
                    : text('语音转写失败，可以直接打字。', 'Transcription failed; type instead.');
            },
          });
          mic.addEventListener('click', () => {
            void dictation.toggle();
          });
          host.append(mic);
          host.append(
            el(
              'p',
              'entry-note',
              text(
                '语音只把说的话转成文字：不保存音频，也不评价发音。',
                'Voice only becomes text: no audio is stored and pronunciation is not assessed.',
              ),
            ),
          );
        }
        host.append(
          button(text('提交本步', 'Submit step'), async () => {
            const answer = input.value.trim();
            if (!answer) {
              status.textContent = text('请先完成表达。', 'Write your response first.');
              return;
            }
            // 先取消还在排队的草稿写入，再整步提交：版本号只前进一次。
            if (draftTimer !== undefined) {
              window.clearTimeout(draftTimer);
              draftTimer = undefined;
            }
            await enqueue(async () => {
              const base = current;
              if (!base || base.stage !== stage) return;
              await save({ ...advanceUnit(base, 'answer', answer), draft: '' }, base);
            });
          }),
        );
      }

      if (['feedback', 'compare', 'review'].includes(stage)) {
        host.append(el('p', 'entry-note', text('原答：', 'Original: ') + currentUnit.original));
        if (currentUnit.reference) {
          host.append(
            el(
              'p',
              '',
              text('模型参考（不是评分或完成认证）：', 'Model reference (not a score): ') + currentUnit.reference,
            ),
          );
        }
        if (stage === 'feedback') renderCriteria(currentUnit, 'feedback');
        if (stage === 'feedback') {
          if (!currentUnit.reference) {
            host.append(
              button(text('获取参考表达（调用已配置模型）', 'Request reference from configured model'), async () => {
                const base = currentUnit;
                const requestKey = JSON.stringify([base.id, base.language, base.goal, base.original]);
                let request = referenceRequests.get(requestKey);
                if (!request) {
                  request = api.polishParagraph(base.goal, base.original, [], false);
                  referenceRequests.set(requestKey, request);
                  void request.then(
                    () => referenceRequests.delete(requestKey),
                    () => referenceRequests.delete(requestKey),
                  );
                }
                status.textContent = text('正在生成参考表达…', 'Generating reference…');
                const reference = await request;
                if (!reference.trim()) throw new Error('Empty reference');
                // 迟到响应前先回源：另一个视图可能已经推进或删除了这一单元。
                const latest = (await loadLearningUnits({ fresh: true })).find((u) => u.id === base.id);
                if (
                  latest?.stage === 'feedback' &&
                  latest.original === base.original &&
                  latest.goal === base.goal &&
                  latest.language === base.language
                ) {
                  // 参考要写回单元，失败时原答与草稿都还在，不丢证据。
                  await save(advanceUnit(latest, 'reference', reference), latest);
                }
              }),
            );
          }
          if (currentUnit.reference) {
            host.append(
              button(text('隐藏参考，开始重试', 'Hide reference and retry'), async () => {
                await enqueue(async () => {
                  const base = current;
                  if (!base) return;
                  await save(advanceUnit(base, 'begin-retry'), base);
                });
              }),
            );
          }
        } else {
          host.append(el('p', '', text('重试：', 'Retry: ') + currentUnit.retry));
          if (stage === 'review') {
            host.append(
              el('p', '', text('延迟回忆：', 'Delayed recall: ') + currentUnit.recall),
              el('p', '', text('迁移表达：', 'Transfer: ') + currentUnit.transfer),
            );
          }
          renderCriteria(currentUnit, stage as AssessedStage);
          host.append(
            el(
              'p',
              'entry-note',
              text(
                '按任务核对信息完整性、语气和下一步。以下是自评，不自动判定掌握。',
                'Check required information, tone and next steps. This is self-assessment, not mastery certification.',
              ),
            ),
          );
          for (const independent of [true, false]) {
            host.append(
              button(
                independent
                  ? text('能独立完成，安排下次', 'Completed independently · schedule')
                  : text('仍需提示，明天再练', 'Needed help · retry tomorrow'),
                async () => {
                  await enqueue(async () => {
                    const base = current;
                    if (!base) return;
                    await save(scheduleUnit(base, independent), base);
                  });
                },
              ),
            );
          }
        }
      }

      host.append(
        button(text('删除此学习单元', 'Delete this learning unit'), async () => {
          if (
            !window.confirm(
              text(
                '永久删除此单元的草稿、反馈及复习记录？',
                'Permanently delete this unit and its history?',
              ),
            )
          )
            return;
          const target = current;
          if (!target) return;
          await deleteLearningUnit(target.id);
          current = null;
        }),
      );
    }

    host.append(
      button(text('导出学习记录（包含原文）', 'Export learning records (includes your text)'), async () => {
        const units = await loadLearningUnits({ fresh: true });
        download('opensay-learning.json', JSON.stringify({ version: 1, units }, null, 2));
      }),
    );
    host.append(
      button(text('导入学习备份', 'Import learning backup'), async () => {
        const picked = await pickJsonFile();
        if (!picked) return;
        if (picked.size > 5 * 1024 * 1024) {
          status.textContent = text('备份超过 5 MB，未导入。', 'Backup exceeds 5 MB.');
          return;
        }
        const units = learningBackupUnits(JSON.parse(await picked.text()));
        if (
          !window.confirm(
            text(
              '将覆盖本机所有语言的连续学习记录（不影响聊天记录），是否继续？',
              'Replace all local learning records for all languages? Chat history is unaffected.',
            ),
          )
        )
          return;
        await replaceLearningUnits(units);
      }),
    );
    host.append(
      el(
        'p',
        'entry-note',
        text(
          '学习单元保存在本机数据库，统一备份与单独导出都包含原文；导入只替换学习部分，不动聊天。生成参考时会将任务与原答发送给已配置模型。',
          'Learning units live in the local database and are included in backups. Import replaces learning records only. Requesting a reference sends your task and response to the configured model.',
        ),
      ),
    );
    host.append(status);
  };

  void render();
  return host;
}

/** 触发一次下载；调用方负责把内容序列化好。 */
function download(name: string, body: string): void {
  const url = URL.createObjectURL(new Blob([body], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** 打开文件选择器并等用户选完，避免回调里再套一层事件。 */
function pickJsonFile(): Promise<File | null> {
  return new Promise((resolve) => {
    const picker = document.createElement('input');
    picker.type = 'file';
    picker.accept = '.json,application/json';
    picker.addEventListener('change', () => resolve(picker.files?.[0] ?? null), { once: true });
    picker.click();
  });
}
