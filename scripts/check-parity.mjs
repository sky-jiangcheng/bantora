#!/usr/bin/env node
/**
 * 桌面 App 功能对齐检查。
 *
 * 不依赖任何第三方包，直接检查两端是否覆盖同一组能力：
 * - Tauri 命令与注册表（src-tauri）
 * - 前端 bridge 方法（frontend/src/bridge.ts）
 *
 * 任何一端新增/漏改都会在这里失败，避免两边功能悄悄漂移。
 * CLI 入口已移除，不再作为第三端参与检查。
 */
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('..', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');

/** 前端源码文件清单（用于扫描兜底值副本）。 */
function frontendSrcFiles() {
  const out = [];
  const walk = (url, prefix) => {
    for (const entry of readdirSync(url, { withFileTypes: true })) {
      const child = new URL(entry.name + (entry.isDirectory() ? '/' : ''), url);
      const rel = prefix + entry.name;
      if (entry.isDirectory()) walk(child, `${rel}/`);
      else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts')) {
        out.push(`frontend/src/${rel}`);
      }
    }
  };
  walk(new URL('frontend/src/', root), '');
  return out;
}

const tauriSrc = read('src-tauri/src/commands.rs');
const libSrc = read('src-tauri/src/lib.rs');
const bridgeSrc = read('frontend/src/bridge.ts');
const coreConfigSrc = read('core/src/config.rs');
const coreStateSrc = read('core/src/state.rs');
const coreInsightSrc = read('core/src/insight.rs');
const coreScoringSrc = read('core/src/scoring.rs');
const coreRolesSrc = read('core/src/roles/mod.rs');
const coreSessionSrc = read('core/src/session.rs');
const tsConfigSrc = read('frontend/src/types/config.ts');
const tsDesktopSrc = read('frontend/src/types/desktop.ts');
const schemaSrc = JSON.parse(read('config.schema.json'));

const tauriFns = new Set(
  [...tauriSrc.matchAll(/#\[tauri::command\][\s\S]*?pub\s+(?:async\s+)?fn\s+(\w+)/g)].map(
    (match) => match[1],
  ),
);
const handlerBlock = libSrc.match(/generate_handler!\[([\s\S]*?)\]/)?.[1] ?? '';
const registered = new Set(
  [...handlerBlock.matchAll(/commands::(\w+)/g)].map((match) => match[1]),
);

const apiBlock = bridgeSrc.match(/export const api = \{([\s\S]*?)\n\};/)?.[1] ?? '';
const bridgeMethods = new Set(
  [...apiBlock.matchAll(/^\s{2}(\w+):/gm)].map((match) => match[1]),
);
const bridgeCalls = new Set(
  [...bridgeSrc.matchAll(/call<[^>]*>\(\s*'([a-z_]+)'/g)].map((match) => match[1]),
);

/** 一份能力在两端的落点。 */
const capabilities = [
  {
    label: '会话列表',
    tauri: ['list_sessions'],
    bridge: ['listSessions'],
  },
  {
    label: '搜索 / 筛选 / 排序',
    tauri: ['list_sessions', 'search_sessions'],
    bridge: ['listSessions', 'searchSessions'],
  },
  {
    label: '置顶',
    tauri: ['set_session_pinned'],
    bridge: ['setSessionPinned'],
  },
  {
    label: '重命名',
    tauri: ['rename_session'],
    bridge: ['renameSession'],
  },
  {
    label: '删除',
    tauri: ['delete_session'],
    bridge: ['deleteSession'],
  },
  {
    label: '批量删除 / 一键清理',
    tauri: ['delete_sessions', 'clear_sessions'],
    bridge: ['deleteSessions', 'clearSessions'],
  },
  {
    label: '导出',
    tauri: ['export_session'],
    bridge: ['exportSession'],
  },
  {
    label: '恢复 / 历史',
    tauri: ['restore_session', 'get_session', 'get_session_history'],
    bridge: ['restoreSession', 'getSession', 'sessionHistory'],
  },
  {
    label: '练习轨迹',
    tauri: ['get_session_history'],
    bridge: ['sessionHistory'],
  },
  {
    label: '助力模式',
    tauri: ['chat_stream', 'record_message'],
    bridge: ['chat', 'recordMessage'],
  },
  {
    label: '开场白 / 老师反馈消息',
    tauri: ['chat_opening', 'coach_feedback_message'],
    bridge: ['chatOpening', 'coachFeedbackMessage'],
  },
  {
    label: '中文提示（陪练）',
    tauri: ['coach_hint'],
    bridge: ['coachHint'],
  },
  {
    label: '陪练一次交互（打分+接话）',
    tauri: ['coach_turn', 'apply_score'],
    bridge: ['coachTurn', 'applyScore'],
  },
  {
    label: '作文整篇批改',
    tauri: ['score_article', 'article_scores'],
    bridge: ['scoreArticle', 'articleScores'],
    note: '作文 rubric + 篇级落库（article_scores），不与逐句评分混用',
  },
  {
    label: '助力模式一次交互（表达+接话）',
    tauri: ['boost_chat'],
    bridge: ['boostChat'],
  },
  {
    label: '翻译模式一次交互（译文+接话）',
    tauri: ['translate_chat', 'translate_text', 'translate_passage'],
    bridge: ['translateChat', 'translate', 'translatePassage'],
  },
  {
    label: '评分 / 下一轮 / 回滚',
    tauri: [
      'submit_answer',
      'release_turn',
      'next_turn',
      'reset_practice',
      'cancel_submit',
    ],
    bridge: ['submit', 'releaseTurn', 'nextTurn', 'reset', 'cancelSubmit'],
  },
  {
    label: '后台批量补评分',
    tauri: ['backfill_scores'],
    bridge: ['backfillScores'],
    cli: [],
    note: '桌面专有',
  },
  {
    // save_config / validate_config / save_config_file / load_config_file 是 CLI / 测试
    // 复用的底层函数，刻意为本地优先 + 收敛攻击面不注册到 Tauri IPC，故不在此列。
    label: '配置',
    tauri: ['get_config', 'save_settings', 'configure_provider'],
    bridge: ['config', 'saveSettings', 'configure'],
  },
  {
    label: '我的档案',
    tauri: ['save_user_profile'],
    bridge: ['saveUserProfile'],
  },
  {
    label: 'AI 记录维护',
    tauri: [
      'backfill_memories',
      'list_memories',
      'save_memory',
      'delete_memory',
      'delete_memories',
      'compact_memories',
      'set_memory_enabled',
    ],
    bridge: [
      'backfillMemories',
      'listMemories',
      'saveMemory',
      'deleteMemory',
      'deleteMemories',
      'compactMemories',
      'setMemoryEnabled',
    ],
  },
  {
    label: 'TTS',
    tauri: ['tts_speak'],
    bridge: ['speak'],
  },
  {
    label: '语音识别',
    tauri: ['asr_transcribe'],
    bridge: ['transcribe'],
  },
  {
    label: '局域网同步',
    tauri: ['lan_start', 'lan_stop', 'lan_status'],
    bridge: ['lanStatus', 'lanStart', 'lanStop'],
  },
];

const failures = [];
const fail = (message) => failures.push(message);
const missingFrom = (set, names) => names.filter((name) => !set.has(name));

// 1. Tauri 注册表与实现必须一致。
for (const fn of tauriFns) {
  if (!registered.has(fn)) fail(`Tauri 命令 ${fn} 未在 generate_handler 中注册`);
}
for (const name of registered) {
  if (!tauriFns.has(name)) fail(`generate_handler 注册了不存在的命令 ${name}`);
}

// 2. 前端只能调用已注册的 Tauri 命令。
for (const name of bridgeCalls) {
  if (!registered.has(name)) fail(`前端 bridge 调用了未注册的 Tauri 命令 ${name}`);
}

// 3. 逐项检查两端能力覆盖。
const rows = [];
for (const capability of capabilities) {
  const missingTauri = missingFrom(registered, capability.tauri);
  const missingBridge = missingFrom(bridgeMethods, capability.bridge);

  for (const name of missingTauri) fail(`[${capability.label}] Tauri 缺少 ${name}`);
  for (const name of missingBridge) fail(`[${capability.label}] 前端缺少 ${name}()`);

  rows.push({
    label: capability.label,
    tauri: missingTauri.length ? `缺少 ${missingTauri.join(',')}` : 'OK',
    bridge: missingBridge.length ? `缺少 ${missingBridge.join(',')}` : 'OK',
  });
}

// 4. 类型镜像对齐：ADR-1 规定前端只镜像 Rust 类型，字段漂移会让 UI 渲染出错。
const rustBlock = (src, name) =>
  new RegExp(`pub struct ${name}\\s*\\{([\\s\\S]*?)\\n\\}`).exec(src)?.[1] ?? '';
const tsBlock = (src, name) =>
  new RegExp(`export interface ${name} \\{([\\s\\S]*?)\\n\\}`).exec(src)?.[1] ?? '';
const rustFields = (block) => [...block.matchAll(/^\s*pub (\w+):/gm)].map((m) => m[1]);
const tsFields = (block) => [...block.matchAll(/^\s{2}(\w+)\??:/gm)].map((m) => m[1]);

const mirroredStructs = [
  ['Config', coreConfigSrc, tsConfigSrc],
  ['AppConfig', coreConfigSrc, tsConfigSrc],
  ['ModelConfig', coreConfigSrc, tsConfigSrc],
  ['ChatOverride', coreConfigSrc, tsConfigSrc],
  ['TtsConfig', coreConfigSrc, tsConfigSrc],
  ['AsrConfig', coreConfigSrc, tsConfigSrc],
  ['Rubric', coreConfigSrc, tsConfigSrc],
  ['RubricDimension', coreConfigSrc, tsConfigSrc],
  ['Thresholds', coreConfigSrc, tsConfigSrc],
  ['CorrectionConfig', coreConfigSrc, tsConfigSrc],
  ['PersistenceConfig', coreConfigSrc, tsConfigSrc],
  ['MachineSnapshot', coreStateSrc, tsDesktopSrc],
  ['Transition', coreStateSrc, tsDesktopSrc],
  ['ScoreReport', coreScoringSrc, tsDesktopSrc],
  ['DimensionScore', coreScoringSrc, tsDesktopSrc],
  ['RoleInfo', coreRolesSrc, tsConfigSrc],
  ['Session', coreSessionSrc, tsDesktopSrc],
  ['MemoryRecord', coreSessionSrc, tsDesktopSrc],
  ['ArticleScoreRecord', coreSessionSrc, tsDesktopSrc],
  ['ProgressOverview', coreSessionSrc, tsDesktopSrc],
  ['ArticleProgress', coreSessionSrc, tsDesktopSrc],
  ['ProgressScore', coreSessionSrc, tsDesktopSrc],
  ['LevelAssessment', coreInsightSrc, tsDesktopSrc],
  ['BackfillMemoriesReport', coreSessionSrc, tsDesktopSrc],
  ['MemoryCompactionReport', coreSessionSrc, tsDesktopSrc],
];

const snake = (s) => s.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();
const rustEnum = (src, name) => {
  const block = new RegExp(`pub enum ${name}\\s*\\{([\\s\\S]*?)\\n\\}`).exec(src)?.[1] ?? '';
  const useSnake = /rename_all\s*=\s*"snake_case"/.test(
    src.slice(Math.max(0, src.indexOf(`pub enum ${name}`) - 200), src.indexOf(`pub enum ${name}`)),
  );
  const values = [];
  let pendingRename = null;
  for (const line of block.split('\n')) {
    const rename = /#\[serde\(rename\s*=\s*"([^"]+)"\)\]/.exec(line);
    if (rename) pendingRename = rename[1];
    const variant = /^\s{4}([A-Z]\w*)/.exec(line);
    if (variant) {
      values.push(pendingRename ?? (useSnake ? snake(variant[1]) : variant[1]));
      pendingRename = null;
    }
  }
  return values;
};
const tsEnum = (src, name) =>
  (new RegExp(`export type ${name} = ([^;]+);`).exec(src)?.[1] ?? '')
    .split('|')
    .map((s) => s.trim().replace(/^'|'$/g, ''))
    .filter(Boolean);

const mirroredEnums = [
  ['Persona', coreConfigSrc, tsConfigSrc],
  ['Language', coreConfigSrc, tsConfigSrc],
  ['UiLanguage', coreConfigSrc, tsConfigSrc],
  ['ModelSource', coreConfigSrc, tsConfigSrc],
  ['TtsEngine', coreConfigSrc, tsConfigSrc],
  ['AsrEngine', coreConfigSrc, tsConfigSrc],
  ['PracticeState', coreStateSrc, tsDesktopSrc],
  ['PracticeAction', coreStateSrc, tsDesktopSrc],
  ['Verdict', coreScoringSrc, tsDesktopSrc],
];

const diff = (a, b) => a.filter((x) => !b.includes(x)).map((x) => `-${x}`)
  .concat(b.filter((x) => !a.includes(x)).map((x) => `+${x}`));

for (const [name, rustSrc, tsSrc] of mirroredStructs) {
  const d = diff(rustFields(rustBlock(rustSrc, name)), tsFields(tsBlock(tsSrc, name)));
  if (d.length) fail(`[类型镜像] struct ${name} 字段不一致：${d.join(' ')}`);
}
for (const [name, rustSrc, tsSrc] of mirroredEnums) {
  const d = diff(rustEnum(rustSrc, name), tsEnum(tsSrc, name));
  if (d.length) fail(`[类型镜像] enum ${name} 取值不一致：${d.join(' ')}`);
}

// 4b. JSON Schema 是给用户和第三方工具看的契约。漏字段时编辑器把合法配置
//     标红，老 CLI 二进制还会用 deny_unknown_fields 直接拒绝加载。
const schemaStructs = {
  app: 'AppConfig',
  model: 'ModelConfig',
  tts: 'TtsConfig',
  asr: 'AsrConfig',
  correction: 'CorrectionConfig',
  persistence: 'PersistenceConfig',
};
for (const [section, name] of Object.entries(schemaStructs)) {
  const schemaFields = Object.keys(schemaSrc.properties?.[section]?.properties ?? {});
  const d = diff(rustFields(rustBlock(coreConfigSrc, name)), schemaFields);
  if (d.length) fail(`[配置 Schema] ${section} 与 ${name} 字段不一致：${d.join(' ')}`);
}

// 5. 默认值一致：前端在配置缺失时的兜底必须与 Rust 的默认值一致。
//    （曾经前端兜底 80、Rust 默认 85，导致「达标线」在两端口径不同。）
//
//    这里校验的是**字段映射**而不只是「值出现过」：把 confirm 与 auto 的兜底
//    写反同样要报错，所以逐字段比对 Rust 字段名与 TS 字段名的对应关系。
const rustThresholdDefaults = (() => {
  const impl =
    /impl Default for Thresholds \{[\s\S]*?Thresholds \{([\s\S]*?)\n\s*\}/.exec(
      coreConfigSrc,
    )?.[1] ?? '';
  const pick = (name) => {
    const m = new RegExp(`${name}:\\s*(\\d+)`).exec(impl);
    return m ? Number(m[1]) : null;
  };
  return {
    confirm_score: pick('confirm_score'),
    auto_pass_score: pick('auto_pass_score'),
    max_attempts: pick('max_attempts'),
  };
})();

// 前端兜底字段名 → Rust 字段名
const tsThresholdFields = [
  ['confirm', 'confirm_score'],
  ['auto', 'auto_pass_score'],
  ['max', 'max_attempts'],
];

const storeSrc = read('frontend/src/state/store.ts');
const thresholdsFn =
  /export function thresholds\([^)]*\)[^{]*\{[\s\S]*?return \{([\s\S]*?)\n\s*\};/.exec(
    storeSrc,
  )?.[1] ?? '';

for (const [tsField, rustField] of tsThresholdFields) {
  const rustValue = rustThresholdDefaults[rustField];
  if (rustValue == null) continue;
  const m = new RegExp(`${tsField}:\\s*t\\?\\.${rustField}\\s*\\?\\?\\s*(\\d+)`).exec(
    thresholdsFn,
  );
  if (!m) {
    fail(`[默认值] 前端 thresholds() 缺少 ${tsField}（对应 Rust ${rustField}）的兜底`);
    continue;
  }
  if (Number(m[1]) !== rustValue) {
    fail(
      `[默认值] ${tsField} 的前端兜底值与 Rust ${rustField} 不一致：` +
        `前端 ${m[1]}，Rust ${rustValue}`,
    );
  }
}

// 兜底值只能有一处来源：任何模块自己写 ?? 85 都会绕过上面的守卫。
const strayFallbacks = [];
for (const file of frontendSrcFiles()) {
  const lines = read(file).split('\n');
  lines.forEach((line, i) => {
    if (!/\?\?\s*(85|90|3)\b/.test(line)) return;
    if (/confirm|auto_pass|max_attempt|thresholds/i.test(line)) {
      strayFallbacks.push(`${file}:${i + 1} ${line.trim()}`);
    }
  });
}
for (const stray of strayFallbacks) {
  if (stray.startsWith('frontend/src/state/store.ts')) continue;
  fail(
    `[默认值] 阈值兜底值必须来自 state/store.ts 的 thresholds()，不要在别处重复写：${stray}`,
  );
}

const width = Math.max(...rows.map((row) => [...row.label].length), 20);
console.log('');
console.log('桌面 App 功能对齐检查');
console.log('-'.repeat(width + 36));
console.log(`${'能力'.padEnd(width)}  ${'Tauri'.padEnd(16)} Bridge`);
for (const row of rows) {
  console.log(`${row.label.padEnd(width)}  ${row.tauri.padEnd(16)} ${row.bridge}`);
}
console.log('-'.repeat(width + 36));

if (failures.length) {
  console.error(`\n发现 ${failures.length} 处不对齐：`);
  for (const message of failures) console.error(`- ${message}`);
  process.exit(1);
}

console.log(
  `\n通过：${rows.length} 项能力在两端均已覆盖；` +
  `${mirroredStructs.length} 个 struct / ${mirroredEnums.length} 个 enum 类型镜像对齐；` +
  `配置 schema ${Object.keys(schemaStructs).length} 段与 Rust 对齐。`,
);
