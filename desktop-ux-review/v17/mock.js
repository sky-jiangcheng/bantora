/* OpenSay 桌面端 IPC mock：在浏览器里复刻 Rust 命令语义，供 Playwright 全界面巡检使用。
 * 只做「像后端一样回应」，不含评分质量；分数走向由 window.__opensayMock.controls 控制。 */
(() => {
  const overrides = window.__OPENSAY_MOCK_CONTROLS ?? {};
  const controls = Object.assign({
    /** 下一次评分的总分队列；用尽后用 defaultTotal。 */
    nextTotals: [],
    defaultTotal: 72,
    /** score_answer 直接抛错（可重试）。 */
    failScore: false,
    failScoreOnce: false,
    /** coach_feedback_message 抛错。 */
    failFeedback: false,
    /** coach_hint 返回空。 */
    emptyHint: false,
    /** assess_level 抛「还没有可评估的练习记录」。 */
    assessEmpty: false,
    /** analyze_session 抛错。 */
    failReview: false,
    /** define_word 抛错。 */
    failDefine: false,
    /** list_models 抛错。 */
    failModels: false,
    /** chat_stream 抛错。 */
    failChat: false,
    /** translate_text 抛错。 */
    failTranslate: false,
    /** translate_text 返回空串。 */
    emptyTranslate: false,
    /** chat_stream 分片延迟（毫秒）。 */
    chatDelay: 25,
    /** score_answer 人工延迟（毫秒），用来截「处理中」状态。 */
    scoreDelay: 0,
    /** get_config 抛错。 */
    failConfig: false,
    /** list_sessions 抛错。 */
    failSessions: false,
    /** restore_session 抛错。 */
    failRestore: false,
    /** progress_overview 抛错。 */
    failProgress: false,
    /** startup_warnings 内容。 */
    warnings: [],
    /** save_settings 抛错。 */
    failSave: false,
    /** 预置数据：sessions / progress scores。 */
    seed: 'rich',
    /** 评分时每个维度的评语开关。 */
    dimComments: true,
  }, overrides);
  window.__opensayMock = { controls, calls: [], state: null };

  const calls = window.__opensayMock.calls;
  const now = () => Date.now();
  let seq = 1000;
  const uid = (p) => `${p}_${++seq}`;
  const DAY = 86400000;
  const HOUR = 3600000;

  // ------------------------------------------------------------------ 配置
  const config = {
    version: '1.0.0',
    app: { name: '开口 OpenSay', persona: 'encouraging', language: 'en', ui_language: 'zh-CN', role: null },
    model: {
      source: 'remote',
      provider: 'deepseek',
      base_url: 'https://api.deepseek.com/v1',
      model_id: 'deepseek-chat',
      api_key: 'enc:v1:fake',
      temperature: 0.3,
      max_tokens: 1024,
      timeout_secs: 60,
      chat: null,
    },
    tts: { engine: 'browser', enabled: true, voice: null, rate: 1, pitch: 1 },
    asr: { engine: 'browser', enabled: true, language: null, base_url: null, model_id: null, api_key: null },
    correction: {
      persona: 'encouraging',
      rubric: {
        dimensions: [
          { name: '语法', weight: 0.3 },
          { name: '用词地道性', weight: 0.3 },
          { name: '句式多样性', weight: 0.2 },
          { name: '连贯性', weight: 0.2 },
        ],
      },
      thresholds: { confirm_score: 85, auto_pass_score: 90, max_attempts: 3 },
    },
    persistence: { db_path: '~/Library/Application Support/opensay/coach.db', history_limit: 200 },
  };

  // ---------------------------------------------------------------- 多语言
  /** 与 core/src/config.rs 的 Rubric::for_language 对齐：换目标语言就换一套维度。 */
  const RUBRIC_PRESETS = {
    en: [
      { name: '语法', weight: 0.3 },
      { name: '用词地道性', weight: 0.3 },
      { name: '句式多样性', weight: 0.2 },
      { name: '连贯性', weight: 0.2 },
    ],
    ja: [
      { name: '语法与助词', weight: 0.25 },
      { name: '敬语与文体', weight: 0.25 },
      { name: '用词与搭配', weight: 0.25 },
      { name: '连贯与自然度', weight: 0.25 },
    ],
    de: [
      { name: '语法：格与性', weight: 0.25 },
      { name: '语序与从句', weight: 0.2 },
      { name: '用词与语域', weight: 0.3 },
      { name: '连贯性', weight: 0.25 },
    ],
    es: [
      { name: '语法与时态', weight: 0.25 },
      { name: '虚拟式与语气', weight: 0.25 },
      { name: '词汇丰富度', weight: 0.25 },
      { name: '连贯与流畅', weight: 0.25 },
    ],
  };
  const ROLE_CONTENT = {"ja": {"teacher": {"topics": ["自己紹介をして、好きな教科を一つ挙げてください", "印象に残っている授業と、その理由を話してください", "自分の失敗と、そこから学んだことを話してください", "先生に一日休みをお願いするメールを書いてください", "半年間留学できるとしたら、何をしますか"], "opening": "こんにちは、グレイです。今日は「{topic}」を練習しましょう。日本語で話してください。一緒に磨いていきますよ。"}, "classmate": {"topics": ["週末のことを楽しく描写してみてください", "休み時間に何をしたいか、隣の席の友達に話してください", "学校で一番笑った出来事を教えてください", "好きなアニメか映画をすすめてください", "明日試験があるなら、今夜どう勉強しますか"], "opening": "よっ！「{topic}」なら任せて。日本語で気軽に話して、考えすぎないでね！"}, "mum": {"topics": ["お母さんに今日一日のことを話してください", "お母さんに、自分が一番上手に作れる料理を話してください", "今日うれしかったことをお母さんに話してください", "今週末に何をしたいか、お母さんと話してください", "自分の部屋を描写して、変えたいところを話してください"], "opening": "おかえり、今日は「{topic}」について話しましょう。日本語で話してね。ちゃんとご飯も食べてね。"}, "dad": {"topics": ["お父さんに週末のことを話してください", "好きなスポーツやアウトドアの活動を話してください", "作りたいもの、直したいものを描写してください", "覚えたい技術について、お父さんと話してください", "家族で行きたい旅行を描写してください"], "opening": "おう、元気そうだな。「{topic}」か。日本語で話してみて。聞いてるぞ。"}, "friend": {"topics": ["小鳥の友達に今日のことを話してください", "小鳥に挨拶して、今の気分を話してください", "今日一番いいことを描写してください", "好きな色とその理由を友達に話してください", "今週末に何をしたいか友達に話してください"], "opening": "やっほー！「{topic}」！ねえねえ、日本語で教えて！どんな感じ？"}}, "de": {"teacher": {"topics": ["Stell dich vor und sag, welches Schulfach du am liebsten magst", "Beschreibe eine Stunde, die dir gefallen hat, und warum", "Erzähl von einem Fehler und was du daraus gelernt hast", "Schreib deiner Lehrerin eine E-Mail und bitte um einen Tag frei", "Wenn du ein halbes Jahr im Ausland lernen könntest, was würdest du tun?"], "opening": "Hallo, ich bin Grey. Heute üben wir „{topic}“. Erzähl es auf Deutsch, und wir feilen gemeinsam daran."}, "classmate": {"topics": ["Beschreib dein Wochenende auf eine lustige Art", "Erzähl deiner Sitznachbarin, was du in der Pause machen willst", "Erzähl die lustigste Sache, die in der Schule passiert ist", "Empfiehl einen Anime oder einen Film, den du liebst", "Wenn morgen eine Prüfung wäre, wie würdest du heute Abend lernen?"], "opening": "Hey! „{topic}“ – genau mein Ding. Erzähl es einfach auf Deutsch, denk nicht zu viel nach!"}, "mum": {"topics": ["Erzähl deiner Mutter von deinem Tag", "Erzähl deiner Mutter von dem Gericht, das du am besten kochst", "Erzähl deiner Mutter, was dich heute gefreut hat", "Sprich mit deiner Mutter darüber, was du am Wochenende machen willst", "Beschreib dein Zimmer und was du daran ändern würdest"], "opening": "Hallo Schatz, lass uns über „{topic}“ sprechen. Erzähl es auf Deutsch und vergiss nicht, heute richtig zu essen."}, "dad": {"topics": ["Erzähl deinem Vater von deinem Wochenende", "Sprich über einen Sport oder eine Aktivität draußen, die du magst", "Beschreib etwas, das du bauen oder reparieren willst", "Sprich mit deinem Vater über eine Fähigkeit, die du lernen willst", "Beschreib eine Reise, die du mit deiner Familie machen möchtest"], "opening": "Hey, schön dich zu sehen. Also, „{topic}“ – erzähl es auf Deutsch. Ich höre zu."}, "friend": {"topics": ["Erzähl deinem Vogel von deinem Tag", "Sag deinem Vogel hallo und erzähl ihm, wie du dich fühlst", "Beschreib das Schönste, das heute passiert ist", "Erzähl deinem Freund von deiner Lieblingsfarbe und warum", "Erzähl deinem Freund, was du am Wochenende machen willst"], "opening": "Hallo hallo! „{topic}“! Sag es mir, sag es mir – auf Deutsch! Wie ist es?"}}, "es": {"teacher": {"topics": ["Preséntate y di qué asignatura te gusta más", "Describe una clase que te gustó y por qué", "Habla de un error que cometiste y de lo que aprendiste", "Escribe un correo a tu profesor para pedir un día libre", "Si pudieras estudiar medio año en el extranjero, ¿qué harías?"], "opening": "Hola, soy Grey. Hoy vamos a practicar «{topic}». Cuéntamelo en español y lo puliremos juntos."}, "classmate": {"topics": ["Describe tu fin de semana de forma divertida", "Cuéntale a tu compañera qué quieres hacer en el recreo", "Cuenta lo más gracioso que pasó en el colegio", "Recomienda un anime o una película que te encante", "Si mañana hay examen, ¿cómo estudiarías esta noche?"], "opening": "¡Ey! «{topic}» es lo mío. Cuéntamelo en español, ¡sin pensarlo demasiado!"}, "mum": {"topics": ["Cuéntale a tu madre cómo fue tu día", "Cuéntale a tu madre el plato que mejor cocinas", "Cuéntale a tu madre algo que te hizo feliz hoy", "Habla con tu madre sobre lo que quieres hacer este fin de semana", "Describe tu habitación y qué cambiarías de ella"], "opening": "Hola cariño, hablemos de «{topic}». Cuéntamelo en español, y no olvides comer bien hoy."}, "dad": {"topics": ["Cuéntale a tu padre cómo fue tu fin de semana", "Habla de un deporte o una actividad al aire libre que te guste", "Describe algo que quieras construir o arreglar", "Habla con tu padre sobre una habilidad que quieras aprender", "Describe un viaje que te gustaría hacer con tu familia"], "opening": "Hola, qué bueno verte. A ver, «{topic}»: cuéntamelo en español. Te escucho."}, "friend": {"topics": ["Cuéntale a tu pajarito cómo fue tu día", "Saluda a tu pajarito y cuéntale cómo te sientes", "Describe lo mejor que te pasó hoy", "Cuéntale a tu amigo cuál es tu color favorito y por qué", "Cuéntale a tu amigo qué quieres hacer este fin de semana"], "opening": "¡Hola hola! ¡«{topic}»! Dímelo, dímelo... ¡en español! ¿Cómo es?"}}};
  const langBase = () => String(config.app.language || 'en').slice(0, 2);
  /** 角色说的话按目标语言；界面文案按 ui_language。 */
  const roleTopics = (id) => {
    const base = langBase();
    if (base === 'en') return null;
    return ROLE_CONTENT[base]?.[id]?.topics ?? null;
  };
  const openingFor = (id, topic) => {
    const base = langBase();
    if (base === 'en') return (openings[id] ?? openings.teacher)(topic);
    const tpl = ROLE_CONTENT[base]?.[id]?.opening ?? '{topic}';
    return tpl.replace('{topic}', topic);
  };

  const clone = (v) => JSON.parse(JSON.stringify(v));
  const thresholds = () => config.correction.thresholds;

  // ------------------------------------------------------------------ 存储
  /** sessions: Session[]；turns/messages/scores 以 session id 分桶。 */
  const db = { sessions: [], turns: new Map(), messages: new Map(), scores: new Map(), articles: new Map() };
  const mockMemories = [];
  const bucket = (map, id) => {
    if (!map.has(id)) map.set(id, []);
    return map.get(id);
  };

  function makeSession(topic, at, opts = {}) {
    const s = {
      id: uid('sess'),
      topic,
      config_version: '1.0.0',
      started_at: at,
      pinned: !!opts.pinned,
      role: opts.role ?? null,
      mode: opts.mode ?? 'coach',
      target_language: langBase(),
      ui_language: config.app.ui_language ?? 'zh-CN',
      last_score: null,
    };
    db.sessions.push(s);
    bucket(db.turns, s.id);
    bucket(db.messages, s.id);
    bucket(db.scores, s.id);
    return s;
  }

  function addTurn(s, ordinal, prompt, state, attempts, at) {
    const t = { id: uid('turn'), session_id: s.id, ordinal, prompt, state, attempts, created_at: at };
    bucket(db.turns, s.id).push(t);
    return t;
  }
  function addMessage(s, turn, role, content, at) {
    bucket(db.messages, s.id).push({ id: uid('msg'), turn_id: turn.id, role, content, created_at: at });
  }
  function addScore(s, turn, attempt, total, verdict, at) {
    const report = makeReport(total);
    // 真后端在会话上带「最后一次打分」，列表里能直接看见这段练得怎么样。
    s.last_score = total;
    bucket(db.scores, s.id).push({
      id: uid('score'),
      turn_id: turn.id,
      attempt,
      total,
      verdict,
      dimensions: report.dimensions,
      model_id: config.model.model_id,
      created_at: at,
      upgrade: report.upgrade,
      alternatives: report.alternatives,
    });
  }

  /** 一段已经练过的陪练会话：两轮，第一轮 72→88，第二轮 91。 */
  function seedCoachSession(topic, at, opts = {}) {
    const s = makeSession(topic, at, opts);
    let t = addTurn(s, 1, topic, 'turn_complete', 2, at);
    addMessage(s, t, 'assistant', `Hi, I'm Grey. Let's work on "${topic}" today. Tell me in English and I'll help you polish it as we go.`, at + 1000);
    addMessage(s, t, 'user', 'Last weekend I go to the park with my family and we have a picnic.', at + 60000);
    addScore(s, t, 1, 72, 'needs_correction', at + 61000);
    addMessage(s, t, 'hint', '上一句里 “Last weekend I go” 应该用过去式 “went”。先说去了哪儿，再说做了什么，两句更清楚。', at + 62000);
    addMessage(s, t, 'user', 'Last weekend I went to the park with my family and we had a picnic there.', at + 120000);
    addScore(s, t, 2, 88, 'confirmed', at + 121000);
    addMessage(s, t, 'assistant', 'Much better — the past tense is right now. Nice work. What did you eat at the picnic?', at + 122000);
    t = addTurn(s, 2, 'What did you eat at the picnic?', 'turn_complete', 1, at + 123000);
    addMessage(s, t, 'user', 'We ate sandwiches and my mum made some lemonade. It was delicious.', at + 180000);
    addScore(s, t, 1, 91, 'auto_passed', at + 181000);
    addMessage(s, t, 'hint', '这一句很自然。“It was delicious” 这种短句点评很地道，可以多用。', at + 182000);
    addMessage(s, t, 'assistant', 'That sounds lovely! Did you make the lemonade yourself, or is it a family recipe?', at + 183000);
    addTurn(s, 3, 'Did you make the lemonade yourself, or is it a family recipe?', 'idle', 0, at + 184000);
    return s;
  }

  function seedFreeSession(topic, at) {
    const s = makeSession(topic, at, { mode: 'free' });
    const t = addTurn(s, 1, topic, 'idle', 0, at);
    addMessage(s, t, 'user', 'Hi! I just watched a really good movie last night.', at + 1000);
    addMessage(s, t, 'assistant', 'Oh? Which one? I need something to watch this weekend.', at + 2000);
    addMessage(s, t, 'user', 'It was an animation about a little girl who can talk to animals.', at + 3000);
    addMessage(s, t, 'assistant', "That sounds adorable. Was it funny or more like a tear-jerker?", at + 4000);
    return s;
  }

  const progressScores = [];
  function seedProgress() {
    const base = now() - 6 * DAY;
    const totals = [64, 70, 58, 66, 72, 61, 75, 69, 78, 71, 80, 74, 83, 77, 86, 81, 88, 84, 90, 87, 92, 89];
    totals.forEach((total, i) => {
      const at = base + Math.floor(i / 4) * DAY + (i % 4) * HOUR;
      const verdict = total >= 90 ? 'auto_passed' : total >= 85 ? 'confirmed' : 'needs_correction';
      progressScores.push({ at, total, verdict, dimensions: makeReport(total).dimensions });
    });
  }

  function seedRich() {
    seedProgress();
    const t0 = now();
    seedMemories(t0);
    // 真后端会把「这段跟谁练的」记在会话上，列表里要能看见。
    seedCoachSession('Describe your weekend', t0 - 10 * 60000, { role: 'classmate' });
    seedCoachSession('Introduce yourself and say which subject you like best', t0 - 3 * DAY, { role: 'teacher' });
    seedFreeSession('自由对话', t0 - DAY - 2 * HOUR);
    seedCoachSession('Talk about a mistake you made and what you learned from it', t0 - 5 * DAY, { pinned: true });
    const s = makeSession(
      'Describe a trip you would like to take with your family and explain why the destination matters to you',
      t0 - 12 * DAY,
      { role: 'dad' },
    );
    const t = addTurn(s, 1, s.topic, 'needs_correction', 1, t0 - 12 * DAY);
    addMessage(s, t, 'assistant', `Hi, I'm Grey. Let's work on "${s.topic}" today. Tell me in English and I'll help you polish it as we go.`, t0 - 12 * DAY + 1000);
    addMessage(s, t, 'user', 'I want go to Japan because I like anime very much and the food is good.', t0 - 12 * DAY + 2000);
    addScore(s, t, 1, 58, 'needs_correction', t0 - 12 * DAY + 3000);
    const empty = makeSession('Write an email to your teacher asking for a day off', t0 - 40 * DAY);
    addTurn(empty, 1, empty.topic, 'idle', 0, t0 - 40 * DAY);
  }

  /**
   * 记忆种子：AI 记的一堆 + 用户手写的一条。
   *
   * 故意放两条内容重复的 AI 记忆（去重要看得出效果），
   * 也放一条 35 天前的会话（清理旧会话要能清掉它）。
   */
  function seedMemories(t0) {
    const push = (content, kind, source, at) => {
      mockMemories.push({ id: `mem_${mockMemories.length + 1}_mock`, content, kind, source, updated_at: at });
    };
    push('学习目标是能开口介绍自己的家乡', 'goal', 'ai', t0 - 2 * HOUR);
    push('常犯错误：过去式动词用错', 'weakness', 'ai', t0 - 5 * HOUR);
    push('喜欢聊旅行和美食', 'interest', 'ai', t0 - DAY);
    push('学习目标是能开口介绍自己的家乡', 'goal', 'ai', t0 - 2 * DAY);
    push('偏好用中文解释语法点', 'preference', 'ai', t0 - 3 * DAY);
    push('希望练习时先给中文提示', 'preference', 'manual', t0 - 4 * DAY);
  }

  function seedEmpty() {
    seedProgress();
  }

  function seedMany() {
    seedRich();
    const t0 = now();
    for (let i = 0; i < 55; i += 1) {
      makeSession(`Practice topic number ${i + 1} for load-more testing`, t0 - (i + 1) * HOUR);
    }
  }

  // ------------------------------------------------------------------ 评分
  function makeReport(total) {
    const clamp = (n) => Math.max(0, Math.min(100, Math.round(n)));
    const dims = config.correction.rubric.dimensions;
    const offsets = [4, -2, 1, -6];
    const names = config.correction.rubric.dimensions.map((d) => d.name);
    const comments = {
      语法: '时态要统一：讲过去的事用过去式，别在中途切回现在时。',
      用词地道性: '“very good” 可以换成 more natural 的说法，比如 “delicious” 或 “lovely”。',
      句式多样性: '三句话都是 “主语 + 动词” 开头，试试用 “Last weekend,” 或 “What I loved most was…” 起句。',
      连贯性: '句子之间缺一个连接，加一个 “and then” 或 “after that” 会更顺。',
    };
    const dimensions = dims.map((d, i) => ({
      name: d.name,
      score: clamp(total + offsets[i]),
      weight: d.weight,
      comment: controls.dimComments ? comments[d.name] : null,
    }));
    return {
      dimensions,
      total: clamp(total),
      comments: [
        '整体意思清楚，但有几处时态和用词可以更自然。',
        '下一句试着先给结论，再补一个细节，听起来更像母语者。',
      ],
      upgrade: 'Last weekend, my family and I went to the park for a picnic — it was such a lovely afternoon.',
      alternatives: [
        'We had a picnic in the park last weekend with my family.',
        'Last weekend saw us heading to the park for a family picnic.',
      ],
    };
  }

  function verdictFor(total) {
    const th = thresholds();
    if (total >= th.auto_pass_score) return 'auto_passed';
    if (total >= th.confirm_score) return 'confirmed';
    return 'needs_correction';
  }

  // ------------------------------------------------------------------ 状态机
  const machine = {
    state: 'idle',
    attempts: 0,
    last: null,
    history: [],
    seq: 0,
    sessionId: null,
    turnId: null,
    ordinal: 0,
    prompt: '',
  };

  function snap() {
    return {
      state: machine.state,
      round: machine.turnId ? Math.max(machine.ordinal, 1) : machine.ordinal + 1,
      prompt: machine.prompt,
      attempts: machine.attempts,
      max_attempts: thresholds().max_attempts,
      attempts_remaining: Math.max(0, thresholds().max_attempts - machine.attempts),
      last_report: machine.last ? clone(machine.last) : null,
      history: clone(machine.history),
    };
  }

  function transition(action, to, total, verdict, note) {
    machine.seq += 1;
    machine.history.push({
      seq: machine.seq,
      from: machine.state,
      action,
      to,
      attempts: machine.attempts,
      total: total ?? null,
      verdict: verdict ?? null,
      note,
    });
    machine.state = to;
  }

  function submit() {
    if (machine.state === 'idle') {
      machine.attempts = 1;
      machine.last = null;
      transition('submit_answer', 'awaiting_score', null, null, '首次提交，等待打分');
    } else if (machine.state === 'needs_correction') {
      machine.attempts += 1;
      transition('submit_answer', 'awaiting_score', null, null, `第 ${machine.attempts} 次提交，等待重新打分`);
    } else {
      throw { code: 'internal', message: `非法状态转移：当前 ${machine.state} 不接受动作 SubmitAnswer`, retryable: false };
    }
    return snap();
  }

  function cancelSubmit() {
    if (machine.state !== 'awaiting_score') {
      throw { code: 'internal', message: '非法状态转移：当前状态不接受撤销提交', retryable: false };
    }
    const t = machine.history.pop();
    if (t) {
      machine.state = t.from;
      machine.attempts = Math.max(0, machine.attempts - 1);
      machine.seq = Math.max(0, machine.seq - 1);
    } else {
      machine.state = 'idle';
      machine.attempts = 0;
    }
    return snap();
  }

  function applyScore(report, topic, answer) {
    if (machine.state !== 'awaiting_score') {
      throw { code: 'internal', message: '非法状态转移：当前状态不接受打分', retryable: false };
    }
    const th = thresholds();
    const verdict = verdictFor(report.total);
    machine.last = clone(report);
    const pass = verdict !== 'needs_correction';
    const released = !pass && machine.attempts >= th.max_attempts;
    const to = pass || released ? 'turn_complete' : 'needs_correction';
    const note = pass
      ? verdict === 'auto_passed'
        ? '达到自动放行线，直接完成'
        : '达到确认线，本轮完成'
      : released
        ? '达到最大修改次数，按最佳努力放行'
        : `未达标，剩余 ${th.max_attempts - machine.attempts} 次修改机会`;
    transition('apply_score', to, report.total, verdict, note);

    // 落库：会话 / 轮次 / 用户消息 / 评分
    let session = db.sessions.find((s) => s.id === machine.sessionId);
    if (!session) {
      session = makeSession(topic, now(), { role: config.app.role, mode: 'coach' });
      machine.sessionId = session.id;
    }
    let turn = bucket(db.turns, session.id).find((t) => t.id === machine.turnId);
    if (!turn) {
      turn = addTurn(session, machine.ordinal + 1, topic, 'awaiting_score', machine.attempts, now());
      machine.turnId = turn.id;
      machine.ordinal = turn.ordinal;
      machine.prompt = topic;
    }
    bucket(db.messages, session.id).push({ id: uid('msg'), turn_id: turn.id, role: 'user', content: answer, created_at: now() });
    bucket(db.scores, session.id).push({
      id: uid('score'),
      turn_id: turn.id,
      attempt: machine.attempts,
      total: report.total,
      verdict,
      dimensions: clone(report.dimensions),
      model_id: config.model.model_id,
      created_at: now(),
      upgrade: report.upgrade,
      alternatives: report.alternatives,
    });
    turn.state = machine.state;
    turn.attempts = machine.attempts;
    progressScores.push({ at: now(), total: report.total, verdict, dimensions: clone(report.dimensions) });
    return snap();
  }

  function nextTurn(prompt) {
    if (machine.state !== 'turn_complete') {
      throw { code: 'internal', message: '非法状态转移：当前状态不接受进入下一轮', retryable: false };
    }
    const p = (prompt ?? '').trim();
    transition('next_turn', 'idle', null, null, '进入下一轮');
    machine.attempts = 0;
    machine.last = null;
    const session = db.sessions.find((s) => s.id === machine.sessionId);
    if (session) {
      const turn = addTurn(session, machine.ordinal + 1, p, 'idle', 0, now());
      machine.turnId = turn.id;
      machine.ordinal = turn.ordinal;
    } else {
      machine.turnId = null;
    }
    machine.prompt = p;
    return snap();
  }

  function resetPractice() {
    const from = machine.state;
    machine.state = 'idle';
    machine.attempts = 0;
    machine.last = null;
    machine.seq += 1;
    machine.history.push({ seq: machine.seq, from, action: 'reset', to: 'idle', attempts: 0, total: null, verdict: null, note: '重置' });
    const turn = machine.turnId && bucket(db.turns, machine.sessionId).find((t) => t.id === machine.turnId);
    if (turn) {
      turn.state = 'idle';
      turn.attempts = 0;
    }
    return snap();
  }

  function rebuildHistory(sessionId) {
    const turns = bucket(db.turns, sessionId);
    if (turns.length === 0) return [];
    const scores = bucket(db.scores, sessionId);
    const out = [];
    let seqNo = 0;
    let from = 'idle';
    seqNo += 1;
    out.push({ seq: seqNo, from: 'idle', action: 'reset', to: 'idle', attempts: 0, total: null, verdict: null, note: `开始会话：${turns[0].prompt}` });
    for (let i = 0; i < turns.length; i += 1) {
      const turn = turns[i];
      const ts = scores.filter((s) => s.turn_id === turn.id);
      for (const score of ts) {
        seqNo += 1;
        out.push({ seq: seqNo, from, action: 'submit_answer', to: 'awaiting_score', attempts: score.attempt, total: null, verdict: null, note: `提交第 ${score.attempt} 次回答` });
        const pass = score.verdict !== 'needs_correction';
        const released = !pass && score.attempt >= thresholds().max_attempts;
        const to = pass || released ? 'turn_complete' : 'needs_correction';
        seqNo += 1;
        out.push({
          seq: seqNo,
          from: 'awaiting_score',
          action: 'apply_score',
          to,
          attempts: score.attempt,
          total: score.total,
          verdict: score.verdict,
          note: released ? '达到最大修改次数，按最佳努力放行' : `模型打分 ${score.total}`,
        });
        from = to;
      }
      if (i + 1 < turns.length && ts.length > 0) {
        seqNo += 1;
        out.push({ seq: seqNo, from, action: 'next_turn', to: 'idle', attempts: 0, total: null, verdict: null, note: '进入下一轮' });
        from = 'idle';
      }
    }
    return out;
  }

  function restore(sessionId) {
    const session = db.sessions.find((s) => s.id === sessionId);
    if (!session) throw { code: 'storage', message: `会话不存在: ${sessionId}`, retryable: false };
    let turns = bucket(db.turns, sessionId).slice();
    if (turns.length && turns[turns.length - 1].state === 'turn_complete') {
      turns.push(addTurn(session, turns[turns.length - 1].ordinal + 1, session.topic, 'idle', 0, now()));
    }
    const turn = turns[turns.length - 1];
    const last = turn ? bucket(db.scores, sessionId).filter((s) => s.turn_id === turn.id).slice(-1)[0] : null;
    const state = turn ? (turn.state === 'awaiting_score' ? 'idle' : turn.state) : 'idle';
    const attempts = turn ? (turn.state === 'awaiting_score' ? 0 : turn.attempts) : 0;
    machine.state = state;
    machine.attempts = attempts;
    machine.last = last
      ? { dimensions: clone(last.dimensions), total: last.total, comments: [], upgrade: null, alternatives: [] }
      : null;
    machine.history = [];
    machine.seq = 0;
    machine.sessionId = sessionId;
    machine.turnId = turn ? turn.id : null;
    machine.ordinal = turn ? turn.ordinal : 0;
    machine.prompt = (turn && turn.prompt.trim()) || session.topic;
    const s = snap();
    s.history = rebuildHistory(sessionId);
    return s;
  }

  function startSession(topic, role, mode) {
    const session = makeSession(topic, now(), { role: role ?? config.app.role, mode: mode ?? 'coach' });
    machine.state = 'idle';
    machine.attempts = 0;
    machine.last = null;
    machine.history = [];
    machine.seq = 0;
    machine.sessionId = session.id;
    const turn = addTurn(session, 1, topic, 'idle', 0, now());
    machine.turnId = turn.id;
    machine.ordinal = 1;
    machine.prompt = topic;
    return clone(session);
  }

  // ------------------------------------------------------------------ 注册表
  const providers = [
    { id: 'ollama', display_name: 'Ollama（本地）', base_url: 'http://127.0.0.1:11434/v1', api_key_required: false, supports_streaming: true, note: '本地推理，无需鉴权；模型名需与 ollama list 一致' },
    { id: 'deepseek', display_name: 'DeepSeek', base_url: 'https://api.deepseek.com/v1', api_key_required: true, supports_streaming: true, note: '需要 API Key；打分建议固定低温度' },
    { id: 'openai', display_name: 'OpenAI', base_url: 'https://api.openai.com/v1', api_key_required: true, supports_streaming: true, note: '需要 API Key；接口与标准 OpenAI 完全一致' },
    { id: 'azure', display_name: 'Azure OpenAI', base_url: null, api_key_required: true, supports_streaming: true, note: '无统一默认端点，需填 deployment 路径' },
    { id: 'moonshot', display_name: 'Moonshot（Kimi）', base_url: 'https://api.moonshot.cn/v1', api_key_required: true, supports_streaming: true, note: '需要 API Key' },
    { id: 'zhipu', display_name: '智谱 GLM', base_url: 'https://open.bigmodel.cn/api/paas/v4', api_key_required: true, supports_streaming: true, note: '需要 API Key' },
    { id: 'dashscope', display_name: '百炼（Qwen）', base_url: 'https://dashscope.aliyuncs.com/compatible-mode/v1', api_key_required: true, supports_streaming: true, note: '需要 API Key；兼容模式走 OpenAI 协议' },
    { id: 'custom', display_name: '自定义（OpenAI 兼容）', base_url: null, api_key_required: false, supports_streaming: true, note: '任意 OpenAI 兼容服务，需自行填 base_url 与 model_id' },
  ];
  const roles = [
    { id: 'teacher', display_name: '格瑞老师', relation: '英语老师，严谨但护着你', topics: ['Introduce yourself and say which subject you like best', 'Describe a class you enjoyed and why', 'Talk about a mistake you made and what you learned from it', 'Write an email to your teacher asking for a day off', 'If you could study abroad for half a year, what would you do?'] },
    { id: 'classmate', display_name: '小卡', relation: '同桌，最爱和你八卦', topics: ['Describe your weekend in a fun way', 'Tell your seatmate what you want to do at break', 'Tell me the funniest thing that happened at school', 'Recommend an animation or a movie you love', 'If there is an exam tomorrow, how would you study tonight?'] },
    { id: 'mum', display_name: '妈妈', relation: '总在催你早睡的那个', topics: ['Describe your day to your mum', 'Tell your mum about the dish you cook best', 'Tell your mum about something that made you happy today', 'Talk with your mum about what you want to do this weekend', 'Describe your room and what you would change about it'] },
    { id: 'dad', display_name: '爸爸', relation: '带你运动、带你修东西的那个', topics: ['Tell your dad about your weekend', 'Talk about a sport or outdoor activity you like', 'Describe something you want to build or fix', 'Talk with your dad about a skill you want to learn', 'Describe a trip you would like to take with your family'] },
    { id: 'friend', display_name: '噗噜', relation: '养在窗台上的小鹦鹉', topics: ['Tell your bird friend about your day', 'Say hello to your bird and tell it about your mood', 'Describe the best thing that happened today', 'Tell your friend about your favorite color and why', 'Tell your friend what you want to do this weekend'] },
  ];
  const openings = {
    teacher: (t) => `Hi, I'm Grey. Let's work on "${t}" today. Tell me in English and I'll help you polish it as we go.`,
    classmate: (t) => `Yo! "${t}" — that's my thing. Just tell me about it in English, don't overthink it!`,
    mum: (t) => `Hi sweetie, let's talk about "${t}". Tell me about it in English, and don't forget to eat properly today.`,
    dad: (t) => `Hey, good to see you. So, "${t}" — tell me about it in English. I'm listening.`,
    friend: (t) => `Hi hi! "${t}"! Tell me, tell me — in English! What's it like?`,
  };

  // ------------------------------------------------------------------ 事件
  const callbacks = new Map();
  let cbSeq = 0;
  const eventListeners = new Map(); // event -> Set(ids)
  window.__opensayMock.emit = (event, payload) => {
    const ids = eventListeners.get(event) ?? [];
    for (const id of ids) {
      const cb = callbacks.get(id);
      if (cb) cb({ event, id, payload });
    }
  };

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  /**
   * 翻译模式的假译文：按目标语言给一句像样的口译。
   *
   * 按原文里的关键词挑一句，好让截图里「原文 ↔ 译文」读得通——
   * 固定返回同一句会让巡检截图看起来像翻错了。
   */
  const TRANSLATIONS = {
    movie: {
      en: "I'd like to ask my classmate to see a movie this weekend — and check when she's free.",
      ja: '今週末、同級生を映画に誘いたいんだけど、いつ空いてるか聞いてみたいです。',
      de: 'Ich möchte meine Sitznachbarin dieses Wochenende ins Kino einladen und fragen, wann sie Zeit hat.',
      es: 'Quiero invitar a mi compañera al cine este fin de semana y preguntarle cuándo tiene tiempo.',
    },
    weather: {
      en: 'The weather is lovely today — perfect for a walk.',
      ja: '今日はいい天気ですね。散歩日和です。',
      de: 'Das Wetter ist heute schön — ideal für einen Spaziergang.',
      es: 'Hoy hace muy buen tiempo, ideal para dar un paseo.',
    },
    picnic: {
      en: 'Last weekend I went to the park and had a picnic with a friend.',
      ja: '先週末、友だちと公園へ行ってピクニックをしました。',
      de: 'Letztes Wochenende war ich mit einer Freundin im Park picknicken.',
      es: 'El fin de semana pasado fui al parque de pícnic con una amiga.',
    },
    plain: {
      en: 'That sounds like a good plan to me.',
      ja: 'それはいい計画だと思います。',
      de: 'Das klingt für mich nach einem guten Plan.',
      es: 'Me parece un buen plan.',
    },
  };

  function translateFor(source) {
    const text = String(source || '');
    const key = /电影|映画|Kino|cine/i.test(text)
      ? 'movie'
      : /天气|天気|Wetter|tiempo/i.test(text)
        ? 'weather'
        : /野餐|公园|ピクニック|Picknick|pícnic/i.test(text)
          ? 'picnic'
          : 'plain';
    const byLang = TRANSLATIONS[key];
    return controls.emptyTranslate ? '' : (byLang[langBase()] ?? byLang.en);
  }

  async function chatStream(history) {
    if (controls.failChat) throw { code: 'model', message: '连接模型失败：401 Unauthorized', retryable: true };
    const last = history[history.length - 1]?.content ?? '';
    const byLang = {
      en: "That sounds like a lovely weekend. A picnic in the park is such a simple pleasure, isn't it? What did you eat there?",
      ja: "いい週末だったみたいですね。公園でのピクニックはいいものです。そこで何を食べましたか。",
      de: "Das klingt nach einem schönen Wochenende. Ein Picknick im Park ist etwas Feines, oder? Was hast du dort gegessen?",
      es: "Suena a un fin de semana estupendo. Un pícnic en el parque es un placer sencillo, ¿verdad? ¿Qué comiste allí?",
    };
    void last;
    const text = byLang[langBase()] ?? byLang.en;
    for (const piece of text.split(/(?<=[,.?!])\s/)) {
      await sleep(controls.chatDelay);
      window.__opensayMock.emit('opensay://token', `${piece} `);
    }
    return text;
  }

  // ------------------------------------------------------------------ 命令分发
  const S = (v) => JSON.parse(JSON.stringify(v));

  /**
   * 真 Tauri 会把前端的 camelCase 参数名转成 Rust 的 snake_case。
   * mock 得做同一件事，否则 save_settings 读到的 model_id 全是 undefined，
   * 界面就会显示「DeepSeek · undefined」这种假故障。
   * 这里两种写法都给上，handler 随便用哪个都拿得到。
   */
  function normalizeArgs(args) {
    const out = {};
    for (const [key, value] of Object.entries(args || {})) {
      out[key] = value;
      const snake = key.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase());
      out[snake] = value;
    }
    return out;
  }

  async function invoke(cmd, rawArgs = {}) {
    const args = normalizeArgs(rawArgs);
    calls.push({ cmd, args });
    await sleep(15);
    switch (cmd) {
      case 'plugin:app|version':
        return '0.8.0';
      case 'plugin:event|unlisten':
        return null;
      case 'get_config':
        if (controls.failConfig) throw { code: 'internal', message: '读取配置失败：文件被占用', retryable: false };
        return S(config);
      case 'startup_warnings':
        return S(controls.warnings);
      case 'get_snapshot':
        return snap();
      case 'list_providers':
        return S(providers);
      case 'list_roles':
        return S(roles.map((r) => ({ ...r, topics: roleTopics(r.id) ?? r.topics })));
      case 'list_models': {
        if (controls.failModels || String(args.baseUrl ?? args.base_url ?? '').includes('fail')) {
          throw { code: 'model', message: '404 Not Found：该端点不支持 /models', retryable: false };
        }
        return ['deepseek-chat', 'deepseek-reasoner', 'deepseek-coder'];
      }
      case 'probe_endpoint':
        return controls.probeReachable !== false;
      case 'save_ui_language': {
        config.app.ui_language = String(args.uiLanguage ?? 'zh-CN');
        return S(config);
      }
      case 'set_role': {
        config.app.role = args.role ?? null;
        return S(config);
      }
      case 'list_memories': {
        return S(mockMemories);
      }
      case 'save_memory': {
        const content = String(args.content ?? '').trim();
        if (!content) throw { code: 'internal', message: '记忆内容不能为空', retryable: false };
        const kind = String(args.kind ?? 'fact');
        const now = Date.now();
        const rec = { id: args.id ?? `mem_${now}_mock`, content, kind, updated_at: now };
        const i = mockMemories.findIndex((m) => m.id === rec.id);
        if (i >= 0) mockMemories[i] = rec;
        else mockMemories.unshift(rec);
        return S(rec);
      }
      case 'delete_memory': {
        const i = mockMemories.findIndex((m) => m.id === String(args.id ?? ''));
        if (i >= 0) mockMemories.splice(i, 1);
        return S(mockMemories);
      }
      case 'delete_memories': {
        // 批量删记忆：返回真正删掉的条数（不存在的 id 直接跳过）。
        const ids = new Set((args.ids ?? []).map((x) => String(x)));
        const before = mockMemories.length;
        const kept = mockMemories.filter((m) => !ids.has(m.id));
        const removed = before - kept.length;
        mockMemories.length = 0;
        mockMemories.push(...kept);
        return removed;
      }
      case 'compact_memories': {
        // 整理档案：AI 记忆去重 + 压回上限；手写记忆不动。
        const AI_LIMIT = 40;
        const before = mockMemories.length;
        const manual = mockMemories.filter((m) => m.source === 'manual');
        const ai = mockMemories.filter((m) => m.source !== 'manual');
        // 去重：同内容只留最新的一条。
        const seen = new Set();
        const deduped = ai.filter((m) => {
          const key = String(m.content ?? '').trim().toLowerCase();
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        });
        const removedDup = ai.length - deduped.length;
        // 超限：最旧的一批交给「模型」合并成一半条数。
        let added = 0;
        let compacted = removedDup > 0;
        let kept = deduped;
        if (deduped.length > AI_LIMIT) {
          const overflow = deduped.length - AI_LIMIT;
          const target = Math.ceil(overflow / 2);
          const newest = deduped.slice(0, AI_LIMIT - target);
          const merged = [];
          for (let i = 0; i < target; i += 1) {
            merged.push({
              id: `mem_compact_${now()}_${i}`,
              content: `合并后的要点 ${i + 1}`,
              kind: 'fact',
              source: 'ai',
              updated_at: now(),
            });
          }
          kept = [...newest, ...merged];
          added = target;
          compacted = true;
        }
        mockMemories.length = 0;
        mockMemories.push(...manual, ...kept);
        const after = kept.length + manual.length;
        return {
          before,
          after,
          removed: before - after + added,
          added,
          compacted,
          limit: AI_LIMIT,
        };
      }
      case 'backfill_memories': {
        // mock 不模拟提取：返回空报告，让前端自然收手。
        return S({ updated: 0, failed: 0, remaining: 0 });
      }
      case 'set_memory_enabled': {
        const prev = config.app.user_profile ?? { name: '' };
        config.app.user_profile = { ...prev, memory_enabled: !!args.enabled };
        return S(config);
      }
      case 'save_user_profile': {
        const name = String(args.name ?? '');
        if (name.trim().length > 24) throw { code: 'storage', message: 'app.user_profile.name 不能超过 24 个字符', retryable: false };
        config.app.user_profile = { name };
        return S(config);
      }
      case 'save_settings': {
        if (controls.failSave) throw { code: 'storage', message: '写入配置失败：磁盘只读', retryable: false };
        config.model.provider = args.provider;
        config.model.base_url = args.base_url || config.model.base_url;
        config.model.model_id = args.model_id;
        config.model.temperature = args.temperature ?? config.model.temperature;
        config.model.chat = args.chatModelId ? { model_id: args.chatModelId, temperature: args.chatTemperature ?? undefined } : null;
        if (args.language) {
          const next = String(args.language);
          const prevPreset = JSON.stringify(config.correction.rubric.dimensions.map((d) => d.name));
          const builtin = Object.values(RUBRIC_PRESETS).some((dims) => JSON.stringify(dims.map((d) => d.name)) === prevPreset);
          config.app.language = next;
          if (builtin) config.correction.rubric.dimensions = clone(RUBRIC_PRESETS[next.slice(0, 2)] ?? RUBRIC_PRESETS.en);
        }
        config.app.ui_language = args.uiLanguage || config.app.ui_language;
        config.app.persona = args.persona;
        config.correction.persona = args.persona;
        config.correction.thresholds = { confirm_score: args.confirmScore, auto_pass_score: args.autoPassScore, max_attempts: args.maxAttempts };
        config.app.role = args.role ?? null;
        config.tts.enabled = args.ttsEnabled;
        config.tts.engine = args.ttsEngine;
        config.asr.enabled = args.asrEnabled;
        config.asr.engine = args.asrEngine;
        config.asr.language = args.asrLanguage || null;
        return S(config);
      }
      case 'progress_overview': {
        if (controls.failProgress) throw { code: 'storage', message: '数据库被锁', retryable: true };
        const list = progressScores.slice(-(args.limit ?? 200));
        // articles：作文篇级进度（2026-12-24 起 fingerprintOf/评估锚点会读它）。
        return { sessions: db.sessions.length, turns: db.sessions.reduce((n, s) => n + bucket(db.turns, s.id).length, 0), scores: S(list), articles: [...db.articles.values()].flat() };
      }
      case 'start_session':
        return startSession(String(args.topic), args.role, args.mode);
      case 'list_sessions':
      case 'search_sessions': {
        if (controls.failSessions) throw { code: 'storage', message: '数据库被锁', retryable: true };
        let list = db.sessions.slice();
        const q = String(args.query ?? '').trim().toLowerCase();
        if (cmd === 'search_sessions' && q) list = list.filter((s) => s.topic.toLowerCase().includes(q));
        const filter = String(args.filter ?? 'all');
        const th = thresholds().confirm_score;
        if (filter === 'pinned') list = list.filter((s) => s.pinned);
        else if (filter === 'low_score') {
          list = list.filter((s) => bucket(db.scores, s.id).some((sc) => sc.total < th));
        } else if (filter === 'recent') list = list.filter((s) => s.started_at >= now() - 7 * DAY);
        else if (filter === 'coach') list = list.filter((s) => s.mode === 'coach');
        else if (filter === 'free') list = list.filter((s) => s.mode === 'free');
        else if (filter === 'translate') list = list.filter((s) => s.mode === 'translate');
        else if (filter === 'writing') list = list.filter((s) => s.mode === 'writing');
        const sort = String(args.sort ?? 'recent');
        list.sort((a, b) => {
          if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
          if (sort === 'oldest') return a.started_at - b.started_at;
          if (sort === 'topic') return a.topic.localeCompare(b.topic);
          return b.started_at - a.started_at;
        });
        return S(list.slice(0, Number(args.limit ?? 50)));
      }
      case 'set_session_pinned': {
        const s = db.sessions.find((x) => x.id === args.sessionId);
        if (!s) throw { code: 'storage', message: '会话不存在', retryable: false };
        s.pinned = !!args.pinned;
        return S(s);
      }
      case 'rename_session': {
        const s = db.sessions.find((x) => x.id === args.sessionId);
        if (!s) throw { code: 'storage', message: '会话不存在', retryable: false };
        if (!String(args.topic).trim()) throw { code: 'internal', message: '话题不能为空', retryable: false };
        s.topic = String(args.topic).trim();
        return S(s);
      }
      case 'delete_session': {
        const i = db.sessions.findIndex((x) => x.id === args.sessionId);
        if (i < 0) throw { code: 'storage', message: '会话不存在', retryable: false };
        db.sessions.splice(i, 1);
        if (machine.sessionId === args.sessionId) {
          machine.sessionId = null;
          machine.turnId = null;
          machine.state = 'idle';
          machine.history = [];
          machine.ordinal = 0;
        }
        return null;
      }
      case 'delete_sessions': {
        // 批量删会话：一次事务，要么全删要么不动；返回真正删掉的条数。
        const ids = new Set((args.ids ?? []).map((x) => String(x)));
        const kept = db.sessions.filter((s) => !ids.has(s.id));
        const removed = db.sessions.length - kept.length;
        db.sessions.length = 0;
        db.sessions.push(...kept);
        for (const id of ids) {
          if (machine.sessionId === id) {
            machine.sessionId = null;
            machine.turnId = null;
            machine.state = 'idle';
            machine.history = [];
            machine.ordinal = 0;
          }
        }
        return removed;
      }
      case 'clear_sessions': {
        // 一键清理：before 为空表示全清，否则只清开始时间早于它的；
        // keep_pinned 为真时置顶的保留。
        const before = args.before === null || args.before === undefined ? null : Number(args.before);
        const keepPinned = args.keepPinned === undefined ? true : !!args.keepPinned;
        const kept = db.sessions.filter((s) => {
          if (keepPinned && s.pinned) return true;
          if (before === null) return false;
          return s.started_at >= before;
        });
        const removed = db.sessions.length - kept.length;
        db.sessions.length = 0;
        db.sessions.push(...kept);
        if (!db.sessions.some((s) => s.id === machine.sessionId)) {
          machine.sessionId = null;
          machine.turnId = null;
          machine.state = 'idle';
          machine.history = [];
          machine.ordinal = 0;
        }
        return removed;
      }
      case 'export_session': {
        const s = db.sessions.find((x) => x.id === args.sessionId);
        if (!s) throw { code: 'storage', message: '会话不存在', retryable: false };
        const messages = bucket(db.messages, s.id);
        const content =
          args.format === 'json'
            ? JSON.stringify({ session: s, messages }, null, 2)
            : `# ${s.topic}\n\n` + messages.map((m) => `- **${m.role}**: ${m.content}`).join('\n');
        return { filename: `${s.topic.slice(0, 24).replace(/\s+/g, '-')}.${args.format === 'json' ? 'json' : 'md'}`, content };
      }
      case 'restore_session': {
        if (controls.failRestore) throw { code: 'storage', message: '数据库被锁', retryable: true };
        return restore(String(args.sessionId));
      }
      case 'get_session_history': {
        const id = String(args.sessionId);
        return S({ turns: bucket(db.turns, id), messages: bucket(db.messages, id), scores: bucket(db.scores, id) });
      }
      case 'get_session': {
        const s = db.sessions.find((x) => x.id === args.sessionId);
        if (!s) throw { code: 'storage', message: `会话不存在: ${args.sessionId}`, retryable: false };
        return S(s);
      }
      case 'list_mistakes': {
        // 与 Rust 一致：轮次里只要有一次低于阈值就算错题；score 是该轮最近一次打分。
        const below = Number(args.below ?? 85);
        const items = [];
        for (const s of db.sessions) {
          const turns = bucket(db.turns, s.id);
          const scores = bucket(db.scores, s.id);
          for (const t of turns) {
            const all = scores.filter((x) => x.turn_id === t.id);
            if (!all.some((x) => x.total < below)) continue;
            const sc = all.slice(-1)[0];
            items.push({ turn: S(t), score: sc ? S(sc) : null, lowest: S(all.reduce((a, b) => (b.total < a.total ? b : a))), topic: s.topic });
          }
        }
        items.sort((a, b) => b.turn.created_at - a.turn.created_at);
        return S(items.slice(0, Number(args.limit ?? 30)));
      }
      case 'submit_answer':
        return submit();
      case 'cancel_submit':
        return cancelSubmit();
      // bf36923 后：陪练走 boostChat 一次返回「更优表达 + 角色接话」，
      // 提交后不实时打分，由 release_turn 直接放行，分数交给后台 backfill。
      case 'boost_chat': {
        if (controls.failChat) throw { code: 'model', message: '连接模型失败：401 Unauthorized', retryable: true };
        const upgrade = controls.emptyBoost
          ? ''
          : 'Last weekend, my family and I went to the park for a picnic — it was such a lovely afternoon.';
        const reply = ({
          en: 'That sounds like a lovely weekend. A picnic in the park is such a simple pleasure. What did you eat there?',
          ja: 'いい週末だったみたいですね。公園でのピクニックはいいものです。そこで何を食べましたか。',
          de: 'Das klingt nach einem schönen Wochenende. Was hast du dort gegessen?',
          es: 'Suena a un fin de semana estupendo. ¿Qué comiste allí?',
        })[langBase()] ?? 'That sounds like a lovely weekend. What did you eat there?';
        return { upgrade, reply };
      }
      case 'release_turn': {
        // 从 awaiting_score 放行到 turn_complete（不再等实时评分）。
        if (machine.state === 'awaiting_score') {
          transition('release_turn', 'turn_complete', null, null, '不打分直接放行，分数后台补写');
        }
        return snap();
      }
      case 'backfill_scores': {
        // 给当前会话当前轮补一条分数（没有才补），让批改栏有数据可画。
        const s = db.sessions.find((x) => x.id === machine.sessionId);
        let scored = 0;
        if (s && machine.turnId) {
          const turn = bucket(db.turns, s.id).find((t) => t.id === machine.turnId);
          const scores = bucket(db.scores, s.id);
          const lastUser = [...bucket(db.messages, s.id)].reverse().find((m) => m.role === 'user');
          if (turn && !scores.some((sc) => sc.turn_id === turn.id) && lastUser) {
            const total = controls.nextTotals.length ? controls.nextTotals.shift() : controls.defaultTotal;
            const report = makeReport(total);
            scores.push({
              id: uid('score'), turn_id: turn.id, attempt: 1, total: report.total,
              verdict: verdictFor(report.total), dimensions: report.dimensions,
              model_id: config.model.model_id, created_at: now(),
              upgrade: report.upgrade, alternatives: report.alternatives,
            });
            turn.state = 'turn_complete';
            scored = 1;
          }
        }
        return { scored, failed: 0, remaining: 0 };
      }
      case 'record_message': {
        const s = db.sessions.find((x) => x.id === machine.sessionId);
        if (!s || !String(args.content).trim()) return null;
        let turn = bucket(db.turns, s.id).find((t) => t.id === machine.turnId);
        if (!turn) {
          turn = addTurn(s, machine.ordinal + 1, machine.prompt, 'idle', 0, now());
          machine.turnId = turn.id;
          machine.ordinal = turn.ordinal;
        }
        bucket(db.messages, s.id).push({ id: uid('msg'), turn_id: turn.id, role: String(args.role), content: String(args.content), created_at: now() });
        return null;
      }
      case 'next_turn':
        return nextTurn(args.prompt);
      case 'reset_practice':
        return resetPractice();
      case 'score_answer': {
        if (controls.scoreDelay) await sleep(controls.scoreDelay);
        if (controls.failScore || controls.failScoreOnce) {
          controls.failScoreOnce = false;
          throw { code: 'model', message: '模型请求失败：连接超时（60s）', retryable: true };
        }
        const total = controls.nextTotals.length ? controls.nextTotals.shift() : controls.defaultTotal;
        if (total === null) throw { code: 'model', message: '模型返回了无法解析的评分', retryable: true };
        const report = makeReport(total);
        return applyScore(report, String(args.topic), String(args.answer));
      }
      case 'coach_feedback_message':
        if (controls.failFeedback) throw { code: 'model', message: '生成反馈失败', retryable: true };
        return ({
          'en': "Nice — this round is complete. Your sentence is clear and the tense is consistent now. What did you enjoy most about it?",
          'ja': "いいですね、このラウンドは完了です。文がはっきりしていて、時制もそろいました。何が一番楽しかったですか。",
          'de': "Gut – diese Runde ist geschafft. Dein Satz ist klar und die Zeitform stimmt jetzt. Was hat dir am besten gefallen?",
          'es': "Bien, esta ronda está terminada. Tu frase es clara y el tiempo verbal ya es correcto. ¿Qué fue lo que más te gustó?",
        })[langBase()] ?? "Nice — this round is complete. Your sentence is clear and the tense is consistent now. What did you enjoy most about it?";
      case 'coach_hint':
        if (controls.emptyHint) return '';
        return ({
          'zh-CN': "你想说的是上周末和朋友去了公园。问题在动词形式：go 的过去式是 went，另外 with friend 要加冠词说 with a friend。可以照着说：Last weekend I went to the park with a friend.",
          'en-US': "You meant that you went to the park with a friend last weekend. The verb tense is the issue: use the past form “went”, and add an article — “with a friend”. Try saying: Last weekend I went to the park with a friend.",
          'ja-JP': "先週末に友だちと公園へ行った、と言いたいんですね。動詞の形がポイントで、go の過去形は went、with friend は with a friend と冠詞が必要です。そのまま言える形：Last weekend I went to the park with a friend.",
          'de-DE': "Du meinst, dass du am Wochenende mit einer Freundin im Park warst. Das Problem ist die Zeitform: „go“ wird zu „went“, und „with friend“ braucht einen Artikel – „with a friend“. So kannst du es sagen: Last weekend I went to the park with a friend.",
          'es-ES': "Quieres decir que el fin de semana pasado fuiste al parque con una amiga. El problema es el tiempo verbal: “go” en pasado es “went”, y “with friend” necesita artículo: “with a friend”. Puedes decirlo así: Last weekend I went to the park with a friend.",
        })[config.app.ui_language ?? 'zh-CN'] ?? "你想说的是上周末和朋友去了公园。问题在动词形式：go 的过去式是 went，另外 with friend 要加冠词说 with a friend。可以照着说：Last weekend I went to the park with a friend.";
      case 'chat_opening':
        return openingFor(config.app.role ?? 'teacher', String(args.topic));
      case 'analyze_session': {
        if (controls.failReview) throw { code: 'model', message: '复盘失败：模型返回空内容', retryable: true };
        await sleep(300);
        return {
          summary: '整段对话意思清楚，时态基本正确；主要问题是句式单一，几处用词偏直译。',
          highlights: ['“we had a picnic there” 用得自然', '能主动补充细节（lemonade）'],
          issues: [
            { quote: 'Last weekend I go to the park', problem: '讲过去的周末要用过去式。', better: 'Last weekend I went to the park.' },
            { quote: 'the food is good', problem: '“good” 太笼统，口语里可以更具体。', better: 'The food was delicious.' },
          ],
          next_steps: ['每轮至少用一次连接词（and then / after that）', '把 “very + 形容词” 换成更具体的形容词'],
          recommended_topics: ['Describe a meal you had outdoors', 'Talk about a family tradition'],
        };
      }
      case 'assess_level': {
        if (controls.assessEmpty || progressScores.length === 0) {
          throw { code: 'internal', message: '还没有可评估的练习记录，先练一轮再来评估', retryable: false };
        }
        await sleep(200);
        return {
          level: '高中英语（CEFR B1）',
          score_range: '70–85 分',
          evidence: '最近 12 次练习平均 76 分，时态正确率明显提升，句式多样性仍是短板。',
          strengths: ['能完整表达一件事的经过', '愿意补充细节'],
          weaknesses: ['句式单一，多为简单句', '连接词使用偏少'],
          recommended_role: 'classmate',
          recommended_topics: ['Describe your weekend in a fun way', 'Recommend an animation or a movie you love'],
        };
      }
      case 'define_word': {
        if (controls.failDefine || /fail/i.test(String(args.word))) {
          throw { code: 'model', message: '查词失败：模型返回空结果', retryable: true };
        }
        const w = String(args.word).trim().toLowerCase();
        return {
          word: w,
          phonetic: '/ˈpɪknɪk/',
          part_of_speech: 'n.',
          meaning: '野餐：带食物到户外（公园、郊外）一起吃的活动。',
          example: 'We had a picnic in the park last Sunday.',
          example_zh: '上周日我们在公园野餐。',
          note: '常与 have / go for 搭配：have a picnic / go for a picnic。',
        };
      }
      case 'translate_text': {
        if (controls.failTranslate) throw { code: 'model', message: '翻译失败：模型返回空内容', retryable: true };
        const src = String(args.text ?? '');
        return translateFor(src);
      }
      case 'chat_stream':
        return chatStream(args.history ?? []);
      case 'tts_speak':
        return null;
      case 'asr_transcribe':
        await sleep(400);
        return { text: 'This is a transcribed sentence from the mock recognizer.', confidence: 0.92, engine: 'browser' };
      case 'lan_status':
        return S(lan);
      case 'lan_start':
        lan = { running: true, url: 'http://192.168.1.23:8787', code: '482913' };
        return S(lan);
      case 'lan_stop':
        lan = { running: false, url: null, code: null };
        return S(lan);
      // ---- v13 新增：作文批改 / 翻译分流 / 润色 / 偏好保存 ----
      case 'apply_score':
        return applyScore(args.report, String(args.topic ?? machine.prompt ?? '练习'), String(args.answer ?? ''));
      case 'coach_turn': {
        const ctTotal = controls.nextTotals.length ? controls.nextTotals.shift() : controls.defaultTotal;
        const ctReport = makeReport(ctTotal);
        if (machine.state === 'idle') {
          machine.attempts = 1;
          machine.last = null;
          transition('submit_answer', 'awaiting_score', null, null, '首次提交，等待打分');
        } else if (machine.state === 'needs_correction') {
          machine.attempts += 1;
          transition('submit_answer', 'awaiting_score', null, null, `第 ${machine.attempts} 次提交，等待重新打分`);
        }
        applyScore(ctReport, String(args.topic ?? machine.prompt ?? '练习'), String(args.answer ?? ''));
        return { report: ctReport, reply: 'Nice — your sentence is clear and the tense is consistent now. What did you enjoy most?' };
      }
      case 'score_article': {
        if (controls.failScore) throw { code: 'model', message: '批改失败：模型返回空内容', retryable: true };
        const clampA = (n) => Math.max(0, Math.min(100, Math.round(n)));
        const aTotal = clampA(controls.articleTotal ?? 86);
        const sid = String(args.sessionId ?? machine.sessionId ?? 'sess_mock');
        const paras = Array.isArray(args.paragraphs) ? args.paragraphs : [];
        const list = bucket(db.articles, sid);
        const rec = {
          id: uid('ascore'),
          session_id: sid,
          attempt: list.length + 1,
          total: aTotal,
          dimensions: config.correction.rubric.dimensions.map((d, i) => ({
            name: d.name,
            score: clampA(aTotal + [4, -2, 1, -6][i % 4]),
            weight: d.weight,
            comment: i === 0 ? '立意清楚，注意段尾收束。' : null,
          })),
          comments: [
            '第一段立意清楚，注意段尾收束。',
            '第二段举例很好，可以再具体一点。',
            '最值得改的一点：全文都是简单句，试着把两句合并为一个从句。',
          ],
          paragraphs: paras.length,
          chars: paras.join('').length,
          model_id: config.model.model_id,
          created_at: now(),
        };
        list.push(rec);
        return clone(rec);
      }
      case 'article_scores':
        return clone(bucket(db.articles, String(args.sessionId)));
      case 'translate_chat': {
        if (controls.failTranslate) throw { code: 'model', message: '翻译失败：模型返回空内容', retryable: true };
        return { translation: translateFor(String(args.text ?? '')), reply: 'Oh nice! Tell me a bit more about it.' };
      }
      case 'translate_passage':
        if (controls.failTranslate) throw { code: 'model', message: '翻译失败：模型返回空内容', retryable: true };
        return controls.emptyTranslate ? '' : translateFor(String(args.text ?? ''));
      case 'polish_paragraph':
        if (controls.failTranslate) throw { code: 'model', message: '润色失败：模型返回空内容', retryable: true };
        return args.translate
          ? translateFor(String(args.draft ?? ''))
          : 'Polished paragraph that reads more naturally and keeps your original meaning.';
      case 'save_preferences': {
        if (controls.failSave) throw { code: 'storage', message: '写入配置失败：磁盘只读', retryable: false };
        return clone(config);
      }
      case 'save_target_language': {
        const nextLang = String(args.targetLanguage ?? config.app.language);
        const prevPreset = JSON.stringify(config.correction.rubric.dimensions.map((d) => d.name));
        const builtin = Object.values(RUBRIC_PRESETS).some((dims) => JSON.stringify(dims.map((d) => d.name)) === prevPreset);
        config.app.language = nextLang;
        if (builtin) config.correction.rubric.dimensions = clone(RUBRIC_PRESETS[nextLang.slice(0, 2)] ?? RUBRIC_PRESETS.en);
        return clone(config);
      }
      case 'configure_provider': {
        if (controls.failSave) throw { code: 'storage', message: '写入配置失败：磁盘只读', retryable: false };
        return clone(config);
      }
      default:
        throw { code: 'internal', message: `mock 未实现的命令: ${cmd}`, retryable: false };
    }
  }
  let lan = { running: false, url: null, code: null };

  // transformCallback 的注册要先于 listen：listen 会先调用 transformCallback 拿到 id，再把 id 传给 invoke。
  const pendingCallbacks = new Map();
  window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main', windowLabel: 'main' } },
    transformCallback: (cb, once) => {
      const id = ++cbSeq;
      pendingCallbacks.set(id, cb);
      return id;
    },
    convertFileSrc: (p) => p,
    invoke: async (cmd, args) => {
      if (cmd === 'plugin:event|listen') {
        const id = ++cbSeq;
        callbacks.set(id, pendingCallbacks.get(args.handler));
        const set = eventListeners.get(args.event) ?? new Set();
        set.add(id);
        eventListeners.set(args.event, set);
        calls.push({ cmd, args });
        return id;
      }
      return invoke(cmd, args);
    },
  };
  window.isTauri = true;

  if (controls.seed === 'rich') seedRich();
  else if (controls.seed === 'many') seedMany();
  else seedEmpty();
  window.__opensayMock.state = { db, machine, config, progressScores };
})();
