// ── 기본 템플릿 원본 (복원용) ──────────────────────────
const DEFAULT_TEMPLATES = [
  { name: "전신 덤벨", desc: "7종목 · 하체→가슴→등→어깨→팔",
    exercises: [
      { name: "덤벨 스쿼트", sets: 3 }, { name: "덤벨 런지", sets: 3 },
      { name: "덤벨 데드리프트", sets: 3 }, { name: "플로어 프레스", sets: 3 },
      { name: "원암 덤벨 로우", sets: 3 }, { name: "숄더 프레스", sets: 3 },
      { name: "레터럴 레이즈", sets: 3 }
    ]},
  { name: "상체 덤벨", desc: "6종목 · 가슴→등→어깨→팔",
    exercises: [
      { name: "플로어 프레스", sets: 3 }, { name: "플로어 프레스 (모아서)", sets: 3 },
      { name: "원암 덤벨 로우", sets: 3 }, { name: "숄더 프레스", sets: 3 },
      { name: "레터럴 레이즈", sets: 3 }, { name: "이두 컬", sets: 3 }
    ]},
  { name: "하체 덤벨", desc: "5종목 · 대퇴→둔근→햄스트링",
    exercises: [
      { name: "덤벨 스쿼트", sets: 3 }, { name: "덤벨 런지", sets: 3 },
      { name: "덤벨 데드리프트", sets: 3 }, { name: "덤벨 힙 쓰러스트", sets: 3 },
      { name: "덤벨 카프 레이즈", sets: 3 }
    ]},
  { name: "어깨·팔", desc: "5종목 · 어깨→이두→삼두",
    exercises: [
      { name: "숄더 프레스", sets: 3 }, { name: "레터럴 레이즈", sets: 3 },
      { name: "프론트 레이즈", sets: 3 }, { name: "이두 컬", sets: 3 },
      { name: "해머 컬", sets: 3 }
    ]},
  { name: "맨몸 전신", desc: "6종목 · 도구 없이",
    exercises: [
      { name: "푸시업", sets: 3 }, { name: "와이드 푸시업", sets: 3 },
      { name: "딥스", sets: 3 }, { name: "스쿼트", sets: 3 },
      { name: "런지", sets: 3 }, { name: "플랭크", sets: 2 }
    ]},
];

// ── 템플릿 저장소 (localStorage) ──────────────────────
const Templates = {
  _key: 'v2_templates',
  getAll() { return lsGet(this._key, null); },
  _init() {
    if (this.getAll() === null) {
      const list = DEFAULT_TEMPLATES.map((t, i) => ({
        id: 'tpl_' + i, name: t.name, desc: t.desc,
        exercises: t.exercises.map(e => ({ ...e }))
      }));
      lsSet(this._key, list);
    }
  },
  list() { this._init(); return lsGet(this._key, []); },
  save(tpl) {
    const list = this.list();
    const idx = list.findIndex(t => t.id === tpl.id);
    if (idx >= 0) list[idx] = tpl; else list.push(tpl);
    lsSet(this._key, list);
  },
  delete(id) { lsSet(this._key, this.list().filter(t => t.id !== id)); },
  genId() { return 'tpl_' + Date.now().toString(36); },
  reset() {
    const list = DEFAULT_TEMPLATES.map((t, i) => ({
      id: 'tpl_' + i, name: t.name, desc: t.desc,
      exercises: t.exercises.map(e => ({ ...e }))
    }));
    lsSet(this._key, list);
  },
};

// ── LocalStorage 헬퍼 ──────────────────────────────────
function lsGet(key, fallback = null) {
  try { const v = localStorage.getItem(key); return v !== null ? JSON.parse(v) : fallback; }
  catch { return fallback; }
}
function lsSet(key, val) {
  try { localStorage.setItem(key, JSON.stringify(val)); } catch {}
}

// ── HTML 이스케이프 ────────────────────────────────────
function escHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

// ── 설정 ──────────────────────────────────────────────
const Settings = {
  get theme() {
    const saved = lsGet('v2_theme', null);
    if (saved === 'dark' || saved === 'light') return saved;
    try {
      return (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches) ? 'light' : 'dark';
    } catch { return 'dark'; }
  },
  set theme(v) { lsSet('v2_theme', v); },
  get restDuration() { return lsGet('v2_rest', 60); },
  set restDuration(v) { lsSet('v2_rest', v); },
  get soundEnabled() { return lsGet('v2_sound', true); },
  get weightStep() {
    const v = Number(lsGet('v2_weight_step', 2.5));
    return (v === 1 || v === 2.5 || v === 5 || v === 10) ? v : 2.5;
  },
  set weightStep(v) { lsSet('v2_weight_step', v); },
  set soundEnabled(v) { lsSet('v2_sound', v); },
  get lastRoutineId() { return lsGet('v2_last_routine', null); },
  set lastRoutineId(v) { lsSet('v2_last_routine', v); },
};

// ── 루틴 저장소 ───────────────────────────────────────
const MAX_ROUTINES = 10;

const Routines = {
  _key: 'v2_routines',
  getAll() { return lsGet(this._key, []); },
  save(routine) {
    // routine: { id, name, exercises: [{name, sets}], updatedAt }
    const list = this.getAll();
    const idx = list.findIndex(r => r.id === routine.id);
    if (idx >= 0) {
      list[idx] = routine;
    } else {
      if (list.length >= MAX_ROUTINES) return false; // 상한선 초과
      list.unshift(routine);
    }
    lsSet(this._key, list);
    return true;
  },
  delete(id) {
    const list = this.getAll().filter(r => r.id !== id);
    lsSet(this._key, list);
  },
  genId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); },
};

// ── 운동 기록 저장소 ───────────────────────────────────
const History = {
  _key: 'v2_history',
  getAll() { return lsGet(this._key, []); },
  add(record) {
    // record: { id, date, routineName, exercises:[{name,sets,setsCompleted,weight,reps}], durationMin, totalSets, completedSets }
    const list = this.getAll();
    list.unshift(record);
    if (list.length > 365) list.length = 365; // 최대 1년치
    lsSet(this._key, list);
  },
  delete(id) {
    lsSet(this._key, this.getAll().filter(r => r.id !== id));
  },
  getStreak() {
    const list = this.getAll();
    if (!list.length) return 0;
    const today = new Date(); today.setHours(0,0,0,0);
    let streak = 0, d = new Date(today);
    const dates = new Set(list.map(r => r.date));
    while (true) {
      const _pad = n => String(n).padStart(2,'0');
      const key = d.getFullYear()+'-'+_pad(d.getMonth()+1)+'-'+_pad(d.getDate());
      if (!dates.has(key)) {
        // 오늘이 없으면 어제부터 세기
        if (streak === 0 && d.getTime() === today.getTime()) { d.setDate(d.getDate()-1); continue; }
        break;
      }
      streak++;
      d.setDate(d.getDate()-1);
    }
    return streak;
  },
  getExerciseStats(name) {
    const list = this.getAll();
    const target = String(name || '').trim();
    if (!target) return null;
    let last = null;
    let prWeight = 0, prReps = 0, prVol = 0;
    for (const r of list) {
      const ex = (r.exercises || []).find(e => String(e.name || '').trim() === target && (e.setsCompleted > 0 || (e.setLogs && e.setLogs.length)));
      if (!ex) continue;
      const logs = Array.isArray(ex.setLogs) && ex.setLogs.length ? ex.setLogs : null;
      const w = logs ? Math.max(...logs.map(l => Number(l.weight) || 0)) : (Number(ex.weight) || 0);
      const rep = logs ? (Number(logs[logs.length - 1].reps) || 0) : (Number(ex.reps) || 0);
      const vol = Number(ex.volume) || (w * rep * (Number(ex.setsCompleted) || 1));
      if (!last) last = { weight: w, reps: rep, date: r.date };
      if (w > prWeight) prWeight = w;
      if (rep > prReps) prReps = rep;
      if (vol > prVol) prVol = vol;
    }
    return last ? { lastWeight: last.weight, lastReps: last.reps, lastDate: last.date, prWeight, prReps, prVol } : null;
  },
};

// ── 현재 세션 상태 ─────────────────────────────────────
const Session = {
  exercises: [],       // [{name, sets, setsCompleted, weight, reps}]
  routineName: '',
  exIdx: 0,
  resting: false,
  restRemaining: 0,
  pendingNext: -1,
  startTime: 0,
  startDateTime: '',

  init(exercises, routineName) {
    this.exercises = exercises.map(e => {
      const prev = History.getExerciseStats(e.name);
      const fallbackWeight = (String(e.name || '').includes('덤벨') || String(e.name || '').includes('프레스') || String(e.name || '').includes('레이즈') || String(e.name || '').includes('컬') ? 10 : 0);
      const fallbackReps = (String(e.name || '').includes('플랭크') ? 45 : 12);
      const defWeight = Number(e.weight) || (prev && prev.lastWeight > 0 ? prev.lastWeight : fallbackWeight);
      const defReps = Number(e.reps) || (prev && prev.lastReps > 0 ? prev.lastReps : fallbackReps);
      return {
        name: e.name,
        sets: e.sets,
        setsCompleted: 0,
        weight: defWeight,
        reps: defReps,
        setLogs: [],
      };
    });
    this.routineName = routineName;
    this.exIdx = 0;
    this.resting = false;
    this.restRemaining = 0;
    this.pendingNext = -1;
    this.startTime = Date.now();
    const now = new Date();
    const pad = n => String(n).padStart(2,'0');
    this.startDateTime = now.getFullYear()+'-'+pad(now.getMonth()+1)+'-'+pad(now.getDate())
      +' '+pad(now.getHours())+':'+pad(now.getMinutes())+':'+pad(now.getSeconds());
  },

  isAllDone() {
    return this.exercises.length > 0 && this.exercises.every(e => e.setsCompleted >= e.sets);
  },

  buildRecord() {
    const now = new Date();
    const pad = n => String(n).padStart(2,'0');
    const date = now.getFullYear()+'-'+pad(now.getMonth()+1)+'-'+pad(now.getDate());
    const durationMin = Math.round((Date.now() - this.startTime) / 60000);
    const totalSets = this.exercises.reduce((s, e) => s + e.sets, 0);
    const completedSets = this.exercises.reduce((s, e) => s + Math.min(e.setsCompleted, e.sets), 0);
    return {
      id: Date.now().toString(36),
      date,
      routineName: this.routineName,
      exercises: this.exercises.map(e => {
        const logs = Array.isArray(e.setLogs) ? e.setLogs : [];
        const completed = Math.min(e.setsCompleted, e.sets);
        const loggedVol = logs.reduce((s, l) => s + ((Number(l.weight) || 0) * (Number(l.reps) || 0)), 0);
        const fallbackVol = e.weight > 0 ? e.weight * e.reps * completed : 0;
        return {
          name: e.name,
          sets: e.sets,
          setsCompleted: e.setsCompleted,
          weight: e.weight,
          reps: e.reps,
          setLogs: logs,
          volume: loggedVol > 0 ? loggedVol : fallbackVol,
        };
      }),
      durationMin,
      totalSets,
      completedSets,
    };
  },
};
