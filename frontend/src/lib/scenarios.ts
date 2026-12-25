/**
 * 情境短任务（路线图 P1-1：有引导的情境练习）。
 *
 * 自选话题对有目标的用户好，但新用户容易无从下手。这里按真实场景给一组
 * 现成的短任务，每个任务带一个「开放度」等级：
 *   1 = 照着说（一句示范），2 = 短答（一个问题），3 = 自由展开（一个场景目标）。
 * 用户水平越高，越该往开放度高的任务走——分级是产品建议，不是模型评分。
 *
 * 任务正文按**目标语言**给，而不是按界面语言：练德语的人看到一句英语任务，
 * 只能先把任务翻一遍再作答，那练的不是职场表达。界面语言只负责按钮与说明。
 *
 * 只放**数据结构与筛选逻辑**（纯函数，可测）；文案键交给 i18n，DOM 交给 UI 层。
 */

export type Openness = 1 | 2 | 3;

/** 应用支持的目标语言。任务与完成条件都要有这一套。 */
export type TaskLang = 'en' | 'de' | 'es' | 'ja';

/** 同一场景在某个目标语言下的说法：给学生看的任务，和喂给模型的场景语境。 */
interface LocalizedTask {
  task: string;
  seed: string;
}

export interface Scenario {
  id: string;
  /** 场景名 i18n 键（求职面试 / 旅行 / 会议 / 日常寒暄）。 */
  sceneKey: string;
  /** 开放度：1 照说、2 短答、3 自由展开。 */
  openness: Openness;
  /** 按目标语言给的任务与场景语境；找不到对应语言时回退到 `en`。 */
  text: Record<TaskLang, LocalizedTask>;
}

/** 完成条件与沟通对象：也是按目标语言给的，德语任务不配英语条件。 */
export interface CriteriaSet {
  recipient: string;
  checks: readonly string[];
}

/** 情境短任务表。顺序即界面推荐顺序：职场碎片化任务在前，生活场景在后。 */
export const SCENARIOS: Scenario[] = [
  {
    id: 'standup',
    sceneKey: 'scene.standup',
    openness: 1,
    text: {
      en: {
        task: 'Give a 30-second update: what you finished, what is next.',
        seed: 'Daily standup update',
      },
      de: {
        task: 'Gib in 30 Sekunden ein Update: was du erledigt hast und was als Nächstes kommt.',
        seed: 'Tägliches Stand-up',
      },
      es: {
        task: 'Da una actualización de 30 segundos: qué terminaste y qué viene después.',
        seed: 'Reunión diaria del equipo',
      },
      ja: {
        task: '30秒で進捗を共有してください。終わったことと、次にやることを話します。',
        seed: '毎日の朝会',
      },
    },
  },
  {
    id: 'email-followup',
    sceneKey: 'scene.emailFollowup',
    openness: 2,
    text: {
      en: {
        task: 'Write one line to follow up on an email a client has not answered.',
        seed: 'Client email follow-up',
      },
      de: {
        task: 'Schreib eine Zeile, um bei einer unbeantworteten Kundenmail nachzuhaken.',
        seed: 'Nachfassen per Kundenmail',
      },
      es: {
        task: 'Escribe una línea para retomar un correo que el cliente no ha respondido.',
        seed: 'Seguimiento de correo con el cliente',
      },
      ja: {
        task: '返信のないクライアントへのメールに、一行だけ催促を書いてください。',
        seed: 'クライアントへのメール催促',
      },
    },
  },
  {
    id: 'client-apology',
    sceneKey: 'scene.clientApology',
    openness: 2,
    text: {
      en: {
        task: 'Apologize for a delayed delivery and offer a new date.',
        seed: 'Apologizing for a delayed delivery',
      },
      de: {
        task: 'Entschuldige dich für eine verspätete Lieferung und nenne einen neuen Termin.',
        seed: 'Entschuldigung für verspätete Lieferung',
      },
      es: {
        task: 'Discúlpate por un retraso en la entrega y propón una nueva fecha.',
        seed: 'Disculpa por una entrega retrasada',
      },
      ja: {
        task: '納品の遅れを謝り、新しい期日を伝えてください。',
        seed: '納品遅延のお詫び',
      },
    },
  },
  {
    id: 'interview',
    sceneKey: 'scene.interview',
    openness: 2,
    text: {
      en: { task: 'Introduce yourself and one strength for a job.', seed: 'Job interview' },
      de: {
        task: 'Stell dich vor und nenne eine Stärke für die Stelle.',
        seed: 'Bewerbungsgespräch',
      },
      es: {
        task: 'Preséntate y menciona una fortaleza para el puesto.',
        seed: 'Entrevista de trabajo',
      },
      ja: {
        task: '自己紹介をして、この仕事での強みを一つ伝えてください。',
        seed: '就職面接',
      },
    },
  },
  {
    id: 'meeting',
    sceneKey: 'scene.meeting',
    openness: 3,
    text: {
      en: { task: 'Share your view on a project and ask for next steps.', seed: 'Business meeting' },
      de: {
        task: 'Sag deine Meinung zu einem Projekt und frag nach den nächsten Schritten.',
        seed: 'Geschäftsmeeting',
      },
      es: {
        task: 'Da tu opinión sobre un proyecto y pregunta por los siguientes pasos.',
        seed: 'Reunión de trabajo',
      },
      ja: {
        task: 'プロジェクトへの意見を述べ、次のステップを確認してください。',
        seed: '仕事の会議',
      },
    },
  },
  {
    id: 'weekly-report',
    sceneKey: 'scene.weeklyReport',
    openness: 3,
    text: {
      en: {
        task: 'Summarize this week for your manager in three sentences.',
        seed: 'Weekly progress report to your manager',
      },
      de: {
        task: 'Fass deinem Vorgesetzten die Woche in drei Sätzen zusammen.',
        seed: 'Wochenbericht an deinen Vorgesetzten',
      },
      es: {
        task: 'Resume la semana para tu jefe en tres frases.',
        seed: 'Informe semanal a tu jefe',
      },
      ja: {
        task: '今週の内容を上司に三文でまとめてください。',
        seed: '上司への週次報告',
      },
    },
  },
  {
    id: 'smalltalk',
    sceneKey: 'scene.smalltalk',
    openness: 1,
    text: {
      en: { task: 'Say hello and tell me how your day is going.', seed: 'Everyday small talk' },
      de: { task: 'Sag Hallo und erzähl, wie dein Tag läuft.', seed: 'Alltäglicher Small Talk' },
      es: { task: 'Saluda y cuenta cómo va tu día.', seed: 'Conversación cotidiana' },
      ja: { task: 'あいさつをして、今日の調子を話してください。', seed: '日常の雑談' },
    },
  },
  {
    id: 'travel',
    sceneKey: 'scene.travel',
    openness: 2,
    text: {
      en: { task: 'Ask about a good place to visit and why.', seed: 'Travel planning' },
      de: { task: 'Frag nach einem guten Reiseziel und warum es sich lohnt.', seed: 'Reiseplanung' },
      es: { task: 'Pregunta por un buen lugar para viajar y por qué.', seed: 'Planear un viaje' },
      ja: { task: 'おすすめの旅行先と、その理由を聞いてください。', seed: '旅行の計画' },
    },
  },
];

/**
 * 任务目标独立于语言分数；用于作答前定向、练后逐项自检，不冒充模型判定。
 *
 * 每个场景一套「沟通对象 + 三条完成条件」，按目标语言给：条件本身就是要说的内容，
 * 拿英语条件去核对德语作答，用户只能自己先翻译一遍才算得清。
 */
const CRITERIA: Record<string, Record<TaskLang, CriteriaSet>> = {
  standup: {
    en: {
      recipient: 'Team colleagues',
      checks: ['Completed work', 'Next step', 'Blocker or explicit no blocker'],
    },
    de: {
      recipient: 'Teamkolleg:innen',
      checks: ['Erledigte Arbeit', 'Nächster Schritt', 'Blocker oder klar: kein Blocker'],
    },
    es: {
      recipient: 'Compañeros de equipo',
      checks: ['Trabajo terminado', 'Siguiente paso', 'Bloqueo o que no hay bloqueo'],
    },
    ja: {
      recipient: 'チームの同僚',
      checks: ['終わった作業', '次のステップ', 'ブロッカー、または無いことの明言'],
    },
  },
  'email-followup': {
    en: {
      recipient: 'Client',
      checks: ['Reason for following up', 'One clear request', 'Polite next step or date'],
    },
    de: {
      recipient: 'Kunde',
      checks: ['Grund fürs Nachfassen', 'Eine klare Bitte', 'Höflicher nächster Schritt oder Termin'],
    },
    es: {
      recipient: 'Cliente',
      checks: ['Motivo del seguimiento', 'Una petición clara', 'Siguiente paso o fecha con cortesía'],
    },
    ja: {
      recipient: 'クライアント',
      checks: ['催促の理由', 'はっきりした依頼が一つ', '丁寧な次のステップか期日'],
    },
  },
  'client-apology': {
    en: {
      recipient: 'Client',
      checks: ['Acknowledge the delay', 'State a revised date', 'Offer a concrete next step'],
    },
    de: {
      recipient: 'Kunde',
      checks: ['Verspätung einräumen', 'Neuen Termin nennen', 'Konkreten nächsten Schritt anbieten'],
    },
    es: {
      recipient: 'Cliente',
      checks: ['Reconocer el retraso', 'Indicar una nueva fecha', 'Ofrecer un siguiente paso concreto'],
    },
    ja: {
      recipient: 'クライアント',
      checks: ['遅れを認める', '新しい期日を示す', '具体的な次の一手を出す'],
    },
  },
  interview: {
    en: {
      recipient: 'Interviewer',
      checks: ['Relevant experience', 'One concrete example', 'Connection to the role'],
    },
    de: {
      recipient: 'Interviewer:in',
      checks: ['Relevante Erfahrung', 'Ein konkretes Beispiel', 'Bezug zur Stelle'],
    },
    es: {
      recipient: 'Entrevistador',
      checks: ['Experiencia relevante', 'Un ejemplo concreto', 'Relación con el puesto'],
    },
    ja: {
      recipient: '面接官',
      checks: ['関連する経験', '具体的な例を一つ', '職務との結びつき'],
    },
  },
  meeting: {
    en: {
      recipient: 'Cross-functional colleague',
      checks: ['State your position', 'Give a reason', 'Propose an action'],
    },
    de: {
      recipient: 'Kolleg:in aus einem anderen Team',
      checks: ['Eigene Position nennen', 'Begründung geben', 'Handlung vorschlagen'],
    },
    es: {
      recipient: 'Colega de otro equipo',
      checks: ['Expresar tu postura', 'Dar una razón', 'Proponer una acción'],
    },
    ja: {
      recipient: '他部署の同僚',
      checks: ['自分の立場を述べる', '理由を添える', '行動を提案する'],
    },
  },
  'weekly-report': {
    en: {
      recipient: 'Manager',
      checks: ['Outcome this week', 'Risk or blocker', 'Plan for next week'],
    },
    de: {
      recipient: 'Vorgesetzte:r',
      checks: ['Ergebnis dieser Woche', 'Risiko oder Blocker', 'Plan für nächste Woche'],
    },
    es: {
      recipient: 'Jefe',
      checks: ['Resultado de la semana', 'Riesgo o bloqueo', 'Plan para la próxima semana'],
    },
    ja: {
      recipient: '上司',
      checks: ['今週の成果', 'リスクかブロッカー', '来週の計画'],
    },
  },
};

/** 语言代码归一：`en-US` / `en-GB` 都算英语，未支持的语言回退英语。 */
export function baseLang(language: string): TaskLang {
  const base = language.toLowerCase().split('-')[0];
  return base === 'de' || base === 'es' || base === 'ja' ? base : 'en';
}

/** 某场景在目标语言下的任务正文。 */
export function taskFor(scenario: Scenario, language: string): string {
  return (scenario.text[baseLang(language)] ?? scenario.text.en).task;
}

/** 某场景在目标语言下的语境种子（喂给模型的开场语境）。 */
export function seedFor(scenario: Scenario, language: string): string {
  return (scenario.text[baseLang(language)] ?? scenario.text.en).seed;
}

/** 某场景在目标语言下的沟通对象与完成条件；没有条件表的场景返回 undefined。 */
export function criteriaFor(id: string, language: string): CriteriaSet | undefined {
  const sets = CRITERIA[id];
  if (!sets) return undefined;
  return sets[baseLang(language)] ?? sets.en;
}

/**
 * 学习目标里两个小标题的目标语言说法。
 *
 * 目标文本会随任务一起发给模型对照评分，跟着界面语言走会让它一句话里混两种语言
 * （德语任务配「完成条件」），所以这里按目标语言给。
 */
const GOAL_LABELS: Record<TaskLang, { recipient: string; checks: string }> = {
  en: { recipient: 'Recipient', checks: 'Completion criteria' },
  de: { recipient: 'Gesprächspartner', checks: 'Erfüllungskriterien' },
  es: { recipient: 'Interlocutor', checks: 'Criterios de cumplimiento' },
  ja: { recipient: '相手', checks: '達成条件' },
};

/** 把任务、沟通对象和完成条件拼成写进学习单元的目标文本（一种语言）。 */
export function goalFor(
  scenario: Scenario,
  language: string,
  criteria: CriteriaSet,
): string {
  const labels = GOAL_LABELS[baseLang(language)];
  return [
    taskFor(scenario, language),
    `${labels.recipient}: ${criteria.recipient}`,
    `${labels.checks}: ${criteria.checks.join(' · ')}`,
  ].join('\n');
}

/** 按开放度上限筛选任务：等级越低，任务越具体、越好开口。 */
export function scenariosUpTo(maxOpenness: Openness): Scenario[] {
  return SCENARIOS.filter((s) => s.openness <= maxOpenness);
}

/**
 * 把场景语境与任务拼成要填进输入框的开场话。
 * 语境用与任务同一门目标语言（喂给模型），用户看到的是一句带场景的任务，
 * 教练开场便知道「这是求职面试」，而不是把它当成普通闲聊。
 */
export function scenarioPrompt(s: Scenario, task: string, language = 'en'): string {
  const trimmed = task.trim();
  const seed = seedFor(s, language);
  return trimmed ? `${seed} — ${trimmed}` : seed;
}

/**
 * 依据「通关次数」推断建议开放度（骨架规则，可后续替换为水平评估）。
 *
 * 刚起步给照说类，练出几次通关后逐步放开。这是引导用的建议上限，
 * 用户始终可以手动选更高开放度的任务。
 */
export function suggestedOpenness(crowns: number): Openness {
  if (crowns >= 6) return 3;
  if (crowns >= 2) return 2;
  return 1;
}
