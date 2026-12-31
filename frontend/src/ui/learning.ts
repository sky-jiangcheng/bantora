import { api, desktopReady } from '../bridge';
import { createDictation } from '../asr/dictation';
import { t } from '../i18n';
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
import { criteriaFor, goalFor, SCENARIOS } from '../lib/scenarios';
import { asrLanguage } from '../lib/voiceLang';
import { store } from '../state/store';
import { confirmAction } from './confirm';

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

  const language = () => store.config?.app.language ?? 'en';
  const notify = () => window.dispatchEvent(new Event('sololexis-learning-change'));
  const status = el('p', 'entry-note');
  status.setAttribute('role', 'status');

  const enqueue = <T,>(task: () => Promise<T>): Promise<T> => {
    const next = queue.then(task, task);
    queue = next.catch(() => undefined);
    return next;
  };
  const conflictNote = () =>
    t('learning.panel.conflict');
  const failNote = () => t('learning.panel.saveFailed');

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
    host.replaceChildren(el('h3', 'entry-title', t('learning.panel.title')));
    host.append(
      el(
        'p',
        'entry-sub',
        t('learning.panel.sub'),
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
        t('learning.panel.recoveryNote'),
      ),
    );
    host.append(
      button(t('learning.panel.exportRaw'), async () => {
        const raw = rawLearningPayloads();
        if (raw.length === 0) {
          status.textContent = t('learning.panel.noRaw');
          return;
        }
        download(`sololexis-learning-recovery.json`, JSON.stringify(raw, null, 2));
      }),
    );
    host.append(
      button(t('learning.panel.resetDamaged'), async () => {
        const ok = await confirmAction({
          title: t('learning.panel.resetTitle'),
          message: t('learning.panel.resetConfirm'),
          danger: true,
        });
        if (!ok) return;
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
      el('p', 'learning-criteria-title', t('learning.panel.criteria.title')),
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
          el('span', 'learning-evidence', verdict.evidence || t('learning.panel.criteria.noEvidence')),
        );
      }
      list.append(item);
    });
    host.append(list);
    if (latest?.note) {
      host.append(el('p', 'entry-note', t('learning.panel.criteria.modelNote') + latest.note));
    }
    if (answer) {
      host.append(
        button(
          latest
            ? t('learning.panel.criteria.recheck')
            : t('learning.panel.criteria.check'),
          async () => {
            status.textContent = t('learning.panel.criteria.checking');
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
            t('learning.panel.criteria.failed'),
        ),
      );
    } else {
      host.append(
        el('p', 'entry-note', t('learning.panel.criteria.noAnswer')),
      );
    }
    host.append(
      el(
        'p',
        'entry-note',
        t('learning.panel.criteria.note'),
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
        t('learning.panel.stats', {
          units: same.length,
          due,
          evidence,
        }),
      ),
    );

    let unit = nextUnit(units, active);
    if (!unit) {
      const next = same.filter((u) => u.stage === 'scheduled').sort((a, b) => a.due - b.due)[0];
      if (next) {
        host.append(
          el('p', 'entry-note', t('learning.panel.nextReview') + new Date(next.due).toLocaleString()),
        );
      }
      const list = el('div', 'scene-list');
      for (const scenario of SCENARIOS.filter((s) => criteriaFor(s.id, active))) {
        list.append(
          button(t(scenario.sceneKey), async () => {
            const context = criteriaFor(scenario.id, active);
            if (!context) return;
            const goal = goalFor(scenario, active, context);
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
                : t('learning.panel.reviewSaveFailed'),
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
        attempt: t('learning.stage.attempt'),
        feedback: t('learning.stage.feedback'),
        retry: t('learning.stage.retry'),
        compare: t('learning.stage.compare'),
        recall: t('learning.stage.recall'),
        transfer: t('learning.stage.transfer'),
        review: t('learning.stage.review'),
      };
      host.append(el('h4', '', labels[stage]), el('p', 'learning-goal', currentUnit.goal));
      if (stage === 'transfer') {
        host.append(
          el(
            'p',
            'entry-note',
            t('learning.panel.transferHint'),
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
          status.textContent = t('learning.panel.draftPending');
          if (draftTimer !== undefined) window.clearTimeout(draftTimer);
          draftTimer = window.setTimeout(() => {
            draftTimer = undefined;
            const base = current;
            if (!base || base.stage !== stage) return;
            void enqueue(() => save({ ...base, draft: value, updated: Date.now() }, base))
              .then(() => {
                status.textContent = t('learning.panel.draftSaved');
              })
              .catch((err: unknown) => {
                status.textContent = isLearningConflict(err) ? conflictNote() : failNote();
              });
          }, 300);
        });
        host.append(input);
        // 语音只做输入：转写进草稿，用户还能改；不保存音频，也不评价发音。
        if (desktopReady && store.config?.asr && store.config.asr.enabled !== false) {
          const mic = el('button', 'btn btn--ghost btn--sm', t('learning.panel.speak'));
          mic.type = 'button';
          mic.dataset.dictation = 'idle';
          const dictation = createDictation({
            lang: asrLanguage,
            onState: (state) => {
              mic.dataset.dictation = state;
              mic.disabled = state === 'starting' || state === 'transcribing';
              mic.textContent =
                state === 'starting'
                  ? t('learning.panel.speakPreparing')
                  : state === 'listening'
                    ? t('learning.panel.speakStop')
                    : state === 'transcribing'
                      ? t('learning.panel.speakTranscribing')
                      : t('learning.panel.speak');
            },
            onText: (raw) => {
              // 转写与手打走同一条路：填进草稿后触发防抖保存，提交前可改可删。
              input.value = input.value.trim() ? `${input.value.trim()} ${raw}` : raw;
              input.dispatchEvent(new Event('input'));
              status.textContent = t('learning.panel.transcribed');
            },
            onError: (failure) => {
              status.textContent =
                failure.kind === 'unsupported'
                  ? t('learning.panel.asrUnsupported')
                  : failure.kind === 'empty'
                    ? t('learning.panel.asrEmpty')
                    : t('learning.panel.asrFailed');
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
              t('learning.panel.voiceNote'),
            ),
          );
        }
        host.append(
          button(t('learning.panel.submit'), async () => {
            const answer = input.value.trim();
            if (!answer) {
              status.textContent = t('learning.panel.emptyAnswer');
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
        host.append(el('p', 'entry-note', t('learning.panel.original') + currentUnit.original));
        if (currentUnit.reference) {
          host.append(
            el(
              'p',
              '',
              t('learning.panel.reference') + currentUnit.reference,
            ),
          );
        }
        if (stage === 'feedback') renderCriteria(currentUnit, 'feedback');
        if (stage === 'feedback') {
          if (!currentUnit.reference) {
            host.append(
              button(t('learning.panel.requestReference'), async () => {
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
                status.textContent = t('learning.panel.generating');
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
              button(t('learning.panel.hideReference'), async () => {
                await enqueue(async () => {
                  const base = current;
                  if (!base) return;
                  await save(advanceUnit(base, 'begin-retry'), base);
                });
              }),
            );
          }
        } else {
          host.append(el('p', '', t('learning.panel.retry') + currentUnit.retry));
          if (stage === 'review') {
            host.append(
              el('p', '', t('learning.panel.delayedRecall') + currentUnit.recall),
              el('p', '', t('learning.panel.transfer') + currentUnit.transfer),
            );
          }
          renderCriteria(currentUnit, stage as AssessedStage);
          host.append(
            el(
              'p',
              'entry-note',
              t('learning.panel.reviewNote'),
            ),
          );
          for (const independent of [true, false]) {
            host.append(
              button(
                independent
                  ? t('learning.panel.independent')
                  : t('learning.panel.needsHelp'),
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
        button(t('learning.panel.delete'), async () => {
          const ok = await confirmAction({
            title: t('learning.panel.deleteTitle'),
            message: t('learning.panel.deleteConfirm'),
            confirmLabel: t('learning.panel.delete'),
            danger: true,
          });
          if (!ok) return;
          const target = current;
          if (!target) return;
          await deleteLearningUnit(target.id);
          current = null;
        }),
      );
    }

    host.append(
      button(t('learning.panel.export'), async () => {
        const units = await loadLearningUnits({ fresh: true });
        download('sololexis-learning.json', JSON.stringify({ version: 1, units }, null, 2));
      }),
    );
    host.append(
      button(t('learning.panel.import'), async () => {
        const picked = await pickJsonFile();
        if (!picked) return;
        if (picked.size > 5 * 1024 * 1024) {
          status.textContent = t('learning.panel.tooLarge');
          return;
        }
        const units = learningBackupUnits(JSON.parse(await picked.text()));
        const ok = await confirmAction({
          title: t('learning.panel.importTitle'),
          message: t('learning.panel.importConfirm'),
          confirmLabel: t('learning.panel.import'),
        });
        if (!ok) return;
        await replaceLearningUnits(units);
      }),
    );
    host.append(
      el(
        'p',
        'entry-note',
        t('learning.panel.storageNote'),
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
