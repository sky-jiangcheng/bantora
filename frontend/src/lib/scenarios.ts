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

/**
 * 情境短任务表。顺序即界面推荐顺序：
 * 「茶水间」五景在最前（品牌场景层，见 brand/BRAND.md §8），
 * 工位任务（站会 / 客户跟进 / 延误致歉 / 周报）次之，生活场景在后。
 */
export const SCENARIOS: Scenario[] = [
  {
    id: 'pantry-chat',
    sceneKey: 'scene.pantryChat',
    openness: 1,
    text: {
      en: {
        task: 'Open with one line to a colleague you bump into in the pantry.',
        seed: 'Pantry small talk with a colleague',
      },
      de: {
        task: 'Beginne mit einer Kollegin ein Gespräch, die du in der Teeküche triffst.',
        seed: 'Small Talk in der Teeküche',
      },
      es: {
        task: 'Abre la conversación con un compañero que encuentras en la cocina.',
        seed: 'Charla en la cocina de la oficina',
      },
      ja: {
        task: 'オフィスの給湯室で会った同僚に、最初のひと言をかけてください。',
        seed: '給湯室での雑談',
      },
    },
  },
  {
    id: 'elevator-30s',
    sceneKey: 'scene.elevator30',
    openness: 1,
    text: {
      en: {
        task: 'In 30 seconds, greet a colleague from another team and say one thing about your day.',
        seed: 'Thirty-second elevator chat',
      },
      de: {
        task: 'Begrüße in 30 Sekunden eine Kollegin aus einem anderen Team und sag eine Sache zu deinem Tag.',
        seed: '30-Sekunden-Gespräch im Aufzug',
      },
      es: {
        task: 'En 30 segundos, saluda a alguien de otro equipo y di una cosa de tu día.',
        seed: 'Charla de 30 segundos en el ascensor',
      },
      ja: {
        task: '30秒で他部署の人にあいさつし、今日のことを一つ話してください。',
        seed: 'エレベーターでの30秒トーク',
      },
    },
  },
  {
    id: 'icebreaker',
    sceneKey: 'scene.icebreaker',
    openness: 2,
    text: {
      en: {
        task: 'Open a meeting with a two-line icebreaker for a team you have just joined.',
        seed: 'Icebreaker before a meeting',
      },
      de: {
        task: 'Eröffne ein Meeting mit einem zweiseiligen Icebreaker für ein neues Team.',
        seed: 'Icebreaker vor dem Meeting',
      },
      es: {
        task: 'Abre una reunión con un rompehielos de dos frases para un equipo nuevo.',
        seed: 'Rompehielos antes de la reunión',
      },
      ja: {
        task: '新しいチームの会議を、二文のアイスブレイクで始めてください。',
        seed: '会議前のアイスブレイク',
      },
    },
  },
  {
    id: 'friday-plan',
    sceneKey: 'scene.fridayPlan',
    openness: 2,
    text: {
      en: {
        task: 'Ask a colleague about their weekend plan without prying.',
        seed: 'Friday afternoon chat about weekend plans',
      },
      de: {
        task: 'Frag eine Kollegin nach ihren Wochenendplänen, ohne zu weit zu gehen.',
        seed: 'Freitagnachmittag: Pläne fürs Wochenende',
      },
      es: {
        task: 'Pregunta a un compañero por sus planes del fin de semana sin ser entrometido.',
        seed: 'Viernes por la tarde: planes del fin de semana',
      },
      ja: {
        task: '同僚に週末の予定を、踏み込みすぎないように聞いてください。',
        seed: '金曜午後の週末の予定',
      },
    },
  },
  {
    id: 'pantry-hot',
    sceneKey: 'scene.pantryHot',
    openness: 3,
    text: {
      en: {
        task: 'Take a friendly side on this week’s hot topic in the pantry, and give one reason.',
        seed: 'This week’s pantry hot topic',
      },
      de: {
        task: 'Bezieh freundlich Stellung zum Trendthema der Woche in der Teeküche und nenne einen Grund.',
        seed: 'Das Kaffeeküchen-Trendthema der Woche',
      },
      es: {
        task: 'Da tu opinión, con buen rollo, sobre el tema de moda de la semana en la cocina y una razón.',
        seed: 'El tema de moda de la semana en la cocina',
      },
      ja: {
        task: '今週の給湯室の話題について、やわらかい雰囲気で意見を一つと理由を述べてください。',
        seed: '今週の給湯室の話題',
      },
    },
  },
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
  'pantry-chat': {
    en: {
      recipient: 'A colleague',
      checks: ['A greeting or opener', 'One light topic', 'Room for the other side to reply'],
    },
    de: {
      recipient: 'Eine Kollegin',
      checks: ['Begrüßung oder Einstieg', 'Ein leichtes Thema', 'Platz für eine Antwort'],
    },
    es: {
      recipient: 'Un compañero',
      checks: ['Saludo o apertura', 'Un tema ligero', 'Espacio para que responda'],
    },
    ja: {
      recipient: '同僚',
      checks: ['あいさつか切り出し', '軽い話題を一つ', '相手が返せる余白'],
    },
  },
  'elevator-30s': {
    en: {
      recipient: 'A colleague from another team',
      checks: [
        'Greeting by name or role',
        'One concrete detail about today',
        'A clean close in under 30 seconds',
      ],
    },
    de: {
      recipient: 'Kolleg:in aus einem anderen Team',
      checks: [
        'Begrüßung mit Name oder Rolle',
        'Ein konkretes Detail zum Tag',
        'Sauberer Abschluss in unter 30 Sekunden',
      ],
    },
    es: {
      recipient: 'Alguien de otro equipo',
      checks: [
        'Saludo con nombre o rol',
        'Un detalle concreto del día',
        'Cierre limpio en menos de 30 segundos',
      ],
    },
    ja: {
      recipient: '他部署の人',
      checks: ['名前か役割を添えたあいさつ', '今日の具体的なことを一つ', '30秒以内のきれいな締め'],
    },
  },
  icebreaker: {
    en: {
      recipient: 'A new team',
      checks: ['A warm opening', 'One easy question', 'A bridge back to the meeting'],
    },
    de: {
      recipient: 'Ein neues Team',
      checks: ['Warmer Einstieg', 'Eine leichte Frage', 'Brücke zurück zum Meeting'],
    },
    es: {
      recipient: 'Un equipo nuevo',
      checks: ['Apertura cálida', 'Una pregunta fácil', 'Puente de vuelta a la reunión'],
    },
    ja: {
      recipient: '新しいチーム',
      checks: ['あたたかい切り出し', '答えやすい質問を一つ', '会議へ戻すつなぎ'],
    },
  },
  'friday-plan': {
    en: {
      recipient: 'A colleague',
      checks: ['A light question', 'Respect for the boundary', 'Your own plan offered back'],
    },
    de: {
      recipient: 'Eine Kollegin',
      checks: ['Eine leichte Frage', 'Grenze respektieren', 'Eigener Plan als Antwort'],
    },
    es: {
      recipient: 'Un compañero',
      checks: ['Una pregunta ligera', 'Respeto al límite', 'Tu propio plan como respuesta'],
    },
    ja: {
      recipient: '同僚',
      checks: ['軽い質問', '踏み込みの線を守る', '自分の予定も返す'],
    },
  },
  'pantry-hot': {
    en: {
      recipient: 'Colleagues in the pantry',
      checks: ['A clear take', 'One reason', 'Friendly tone if others disagree'],
    },
    de: {
      recipient: 'Kolleg:innen in der Teeküche',
      checks: ['Klare Position', 'Ein Grund', 'Freundlicher Ton bei Widerspruch'],
    },
    es: {
      recipient: 'Compañeros en la cocina',
      checks: ['Postura clara', 'Una razón', 'Tono amable si no comparten'],
    },
    ja: {
      recipient: '給湯室の同僚',
      checks: ['はっきりした意見', '理由を一つ', '意見が違ってもやわらかい語調'],
    },
  },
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

/** 开放度分组：选择器按「照着说 / 短答 / 自由展开」分档展示。 */
export interface OpennessGroup {
  openness: Openness;
  items: Scenario[];
}

/**
 * 把场景按开放度分档，档位从低到高。
 *
 * 开放度在这里只是**建议**不是门槛：用户始终可以手动挑更自由的任务
 * （见 {@link suggestedOpenness} 的说明），所以这里只分组，不裁剪也不禁用。
 * 真要按进度锁住任务，就得先有后端的判定口径——前端不自己发明。
 */
export function groupByOpenness(
  scenarios: readonly Scenario[] = SCENARIOS,
): OpennessGroup[] {
  const groups: OpennessGroup[] = [];
  for (const openness of [1, 2, 3] as const) {
    const items = scenarios.filter((s) => s.openness === openness);
    if (items.length > 0) groups.push({ openness, items });
  }
  return groups;
}

/**
 * 从会话话题反查它是不是从某个情境开出来的。
 *
 * 情境会话的话题是「语境种子 — 任务正文」（见 {@link scenarioPrompt}），
 * 种子在所有目标语言里唯一，所以拿话题开头那一截就能认回来：
 * 从侧栏重新打开一段情境会话时，情境条仍能写对场景名，
 * 而不是退化成「上一段随机的话题」。
 *
 * 认不出来就返回 undefined：用户自己写的话题不是情境，不硬套。
 */
export function scenarioByTopic(topic: string): Scenario | undefined {
  const head = topic.split('—')[0]?.trim().toLowerCase();
  if (!head) return undefined;
  return SCENARIOS.find((s) =>
    Object.values(s.text).some((txt) => txt.seed.trim().toLowerCase() === head),
  );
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
