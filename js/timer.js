// ── 타이머 모듈 ───────────────────────────────────────
const Timer = (() => {
  let restTimer = null;
  let restEndAt = 0;
  let restTotalSec = 60;
  let elapsedTimer = null;
  let wakeLock = null;

  // ── Wake Lock ──────────────────────────────────────
  async function requestWakeLock() {
    if (!('wakeLock' in navigator)) return;
    try {
      wakeLock = await navigator.wakeLock.request('screen');
      TimerUI.updateWakeIndicator(true);
      wakeLock.addEventListener('release', () => TimerUI.updateWakeIndicator(false));
    } catch { TimerUI.updateWakeIndicator(false); }
  }

  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible') return;
    if (wakeLock !== null) await requestWakeLock();
    if (Session.resting) tickRest();
  });

  // ── 오디오 ────────────────────────────────────────
  let audioCtx = null;
  function getAudioCtx() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!audioCtx) audioCtx = new AC();
    return audioCtx;
  }
  function playTones(tones) {
    if (!Settings.soundEnabled) return;
    try {
      const ctx = getAudioCtx();
      if (!ctx) return;
      if (ctx.state === 'suspended') ctx.resume();
      tones.forEach(([freq, start, dur]) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.connect(g); g.connect(ctx.destination);
        o.frequency.value = freq; o.type = 'sine';
        const t = ctx.currentTime + start;
        g.gain.setValueAtTime(0.4, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + dur + 0.1);
        o.start(t); o.stop(t + dur + 0.15);
      });
    } catch {}
  }
  function playSetComplete() { playTones([[440,0,0.08],[660,0.12,0.08]]); }
  function playExComplete()  { playTones([[330,0,0.08],[440,0.1,0.08],[550,0.2,0.08],[660,0.3,0.15]]); }
  function playRestEnd()     { playTones([[880,0,0.06],[660,0.1,0.1]]); }
  function vibrateLong()     { if (navigator.vibrate) navigator.vibrate([220, 100, 220]); }

  // ── 응원 메시지 ────────────────────────────────────
  const CHEER_FIRST = ['탭해서 시작!','준비되면 탭!','자, 가보자!','시작해볼까요?','오늘도 화이팅!'];
  const CHEER_NEXT  = ['잘했어요! 탭!','한 세트 더!','그 기세 그대로!','멈추지 마요!','좋아, 다음!',
    '몸이 기억해요!','포기는 없다!','한 번 더 가자!','지금이 딱!','최고예요, 탭!',
    '이미 절반!','힘내요!','탭하면 끝!','조금만 더!','오늘 후회 없게!'];
  let lastCheerIdx = -1;
  function getCheer(isFirst) {
    const arr = isFirst ? CHEER_FIRST : CHEER_NEXT;
    let idx;
    do { idx = Math.floor(Math.random() * arr.length); } while (arr.length > 1 && idx === lastCheerIdx);
    lastCheerIdx = idx;
    return arr[idx];
  }

  // ── 루틴 선택 화면 ────────────────────────────────
  function showSelectView() {
    clearInterval(restTimer);
    clearInterval(elapsedTimer);
    restTimer = null;
    elapsedTimer = null;
    Session.resting = false;
    Session.pendingNext = -1;
    TimerUI.stopProgressBar();
    document.getElementById('selectView').style.display = 'block';
    document.getElementById('mainView').style.display = 'none';
    document.getElementById('doneView').style.display = 'none';
    _renderSelectRoutines();
    _renderSelectTemplates();
  }

  function _buildSelectItem(name, meta, exercises, badgeHtml, onStart) {
    const item = document.createElement('div');
    item.className = 'select-routine-item';
    item.innerHTML =
      '<div class="select-routine-row">' +
        '<div class="select-routine-info">' +
          badgeHtml +
          '<div class="select-routine-name">' + escHtml(name) + '</div>' +
          '<div class="select-routine-meta">' + escHtml(meta) + '</div>' +
        '</div>' +
        '<div class="select-item-actions">' +
          '<button class="select-start-btn">시작</button>' +
        '</div>' +
      '</div>' +
      '<div class="select-preview-body" style="display:none;">' +
        exercises.map(ex =>
          '<div class="preview-ex-item"><span class="preview-ex-name">' + escHtml(ex.name) + '</span><span class="preview-ex-sets">' + ex.sets + '세트</span></div>'
        ).join('') +
      '</div>';

    const body = item.querySelector('.select-preview-body');
    item.querySelector('.select-start-btn').addEventListener('click', e => { e.stopPropagation(); onStart(); });
    item.querySelector('.select-routine-row').addEventListener('click', () => {
      body.style.display = body.style.display !== 'none' ? 'none' : 'block';
    });
    return item;
  }

  function _renderSelectRoutines() {
    const list = document.getElementById('selectRoutineList');
    const wrap = list.closest('.routine-scroll-wrap');
    const routines = Routines.getAll();
    const lastId = Settings.lastRoutineId;
    list.innerHTML = '';
    routines.forEach(r => {
      const meta = r.exercises.length + '종목 · ' + r.exercises.reduce((s,e) => s+e.sets, 0) + '세트';
      const badge = r.id === lastId ? '<span class="last-used-badge">최근</span>' : '';
      const item = _buildSelectItem(r.name, meta, r.exercises, badge, () => startSession(r.exercises, r.name, r.id));
      if (r.id === lastId) item.classList.add('last-used');
      list.appendChild(item);
    });
    requestAnimationFrame(() => {
      if (wrap) wrap.classList.toggle('no-overflow', list.scrollHeight <= list.clientHeight);
    });
    if (!list.dataset.scrollBound) {
      list.dataset.scrollBound = '1';
      list.addEventListener('scroll', () => {
        if (wrap) wrap.classList.toggle('no-overflow', list.scrollTop + list.clientHeight >= list.scrollHeight - 4);
      }, { passive: true });
    }
  }

  function _renderSelectTemplates() {
    const list = document.getElementById('selectTemplateList');
    const templates = Templates.list();
    list.innerHTML = '';
    templates.forEach(t => {
      const item = _buildSelectItem(t.name, t.desc, t.exercises, '<span class="tpl-badge">템플릿</span>', () => startSession(t.exercises, t.name));
      list.appendChild(item);
    });
  }

  // ── 세션 시작 ──────────────────────────────────────
  function startSession(exercises, routineName, routineId = null) {
    clearInterval(restTimer);
    Session.init(exercises, routineName);
    if (routineId) Settings.lastRoutineId = routineId;
    document.getElementById('selectView').style.display = 'none';
    document.getElementById('mainView').style.display = 'block';
    document.getElementById('doneView').style.display = 'none';
    startElapsedTimer();
    requestWakeLock();
    TimerUI.render();
  }

  // ── 카드 탭 처리 ───────────────────────────────────
  function handleCardTap() {
    if (Session.resting) { skipRest(); return; }
    const ex = Session.exercises[Session.exIdx];
    if (ex && ex.setsCompleted >= ex.sets) return;
    completeSet();
  }

  function completeSet() {
    const ex = Session.exercises[Session.exIdx];
    if (!Array.isArray(ex.setLogs)) ex.setLogs = [];
    ex.setLogs.push({ weight: Number(ex.weight) || 0, reps: Number(ex.reps) || 0 });
    ex.setsCompleted++;
    if (ex.setsCompleted < ex.sets) {
      playSetComplete(); vibrateLong(); startRest(false);
    } else {
      playExComplete(); vibrateLong();
      if (Session.isAllDone()) {
        TimerUI.render();
        setTimeout(() => { TimerUI.showDone(); saveRecord(); }, 400);
      } else {
        let next = Session.exercises.findIndex((e, i) => i > Session.exIdx && e.setsCompleted < e.sets);
        if (next === -1) next = Session.exercises.findIndex(e => e.setsCompleted < e.sets);
        if (next !== -1) startRest(true, next);
        else { TimerUI.render(); setTimeout(() => { TimerUI.showDone(); saveRecord(); }, 400); }
      }
    }
  }

  function startRest(isExerciseDone, nextIdx = -1) {
    Session.resting = true;
    restTotalSec = Math.max(5, Number(Settings.restDuration) || 60);
    Session.restRemaining = restTotalSec;
    restEndAt = Date.now() + restTotalSec * 1000;
    Session.pendingNext = nextIdx;
    TimerUI.render();
    TimerUI.startProgressBar(restTotalSec, restEndAt);
    clearInterval(restTimer);
    restTimer = setInterval(tickRest, 1000);
  }

  function tickRest() {
    if (!Session.resting) { clearInterval(restTimer); return; }
    const remaining = Math.max(0, Math.ceil((restEndAt - Date.now()) / 1000));
    Session.restRemaining = remaining;
    if (remaining <= 0) {
      clearInterval(restTimer);
      Session.resting = false;
      if (Session.pendingNext !== -1) { Session.exIdx = Session.pendingNext; Session.pendingNext = -1; }
      playRestEnd(); vibrateLong(); TimerUI.render(); TimerUI.flashRestEnd();
    } else {
      TimerUI.updateRestDisplay(remaining);
    }
  }

  function skipRest() {
    clearInterval(restTimer);
    Session.resting = false;
    if (Session.pendingNext !== -1) { Session.exIdx = Session.pendingNext; Session.pendingNext = -1; }
    TimerUI.stopProgressBar();
    TimerUI.render();
  }

  function adjustRest(deltaSec) {
    if (!Session.resting) return;
    const now = Date.now();
    const currentRem = Math.max(0, Math.ceil((restEndAt - now) / 1000));
    const nextRem = Math.max(5, Math.min(300, currentRem + deltaSec));
    restTotalSec = Math.max(restTotalSec, nextRem);
    if (nextRem < restTotalSec && deltaSec < 0) {
      restTotalSec = Math.max(nextRem, restTotalSec + deltaSec);
    }
    restEndAt = now + nextRem * 1000;
    Session.restRemaining = nextRem;
    TimerUI.updateRestDisplay(nextRem);
    TimerUI.restoreProgressBar(restTotalSec, restEndAt);
    if (window.showToast) showToast('휴식 ' + nextRem + '초');
  }

  function undoLastSet() {
    if (Session.resting) return;
    const ex = Session.exercises[Session.exIdx];
    if (ex && ex.setsCompleted > 0) {
      ex.setsCompleted--;
      if (Array.isArray(ex.setLogs) && ex.setLogs.length) ex.setLogs.pop();
      TimerUI.render();
      if (window.showToast) showToast(ex.name + ' · ' + (ex.setsCompleted + 1) + '세트로 되돌렸어요');
      return;
    }
    if (Session.exIdx > 0) {
      const prev = Session.exercises[Session.exIdx - 1];
      if (prev && prev.setsCompleted > 0) {
        prev.setsCompleted--;
        if (Array.isArray(prev.setLogs) && prev.setLogs.length) prev.setLogs.pop();
        Session.exIdx--;
        TimerUI.render();
        if (window.showToast) showToast(prev.name + ' · ' + (prev.setsCompleted + 1) + '세트로 되돌렸어요');
        return;
      }
    }
    if (window.showToast) showToast('취소할 완료 세트가 없어요');
  }

  function adjustWeight(delta) {
    if (Session.resting) return;
    const ex = Session.exercises[Session.exIdx];
    if (!ex) return;
    const next = Math.max(0, Math.round(((Number(ex.weight) || 0) + delta) * 10) / 10);
    ex.weight = next;
    TimerUI.updateStepper(ex);
  }

  function adjustReps(delta) {
    if (Session.resting) return;
    const ex = Session.exercises[Session.exIdx];
    if (!ex) return;
    const next = Math.max(1, Math.min(200, (Number(ex.reps) || 1) + delta));
    ex.reps = next;
    TimerUI.updateStepper(ex);
  }

  function saveRecord() {
    const record = Session.buildRecord();
    Session._lastRecord = record; // 복사 버튼용 캐시
    History.add(record);
  }

  // ── 경과 시간 타이머 ────────────────────────────────
  function startElapsedTimer() {
    if (elapsedTimer) clearInterval(elapsedTimer);
    TimerUI.updateClock();
    elapsedTimer = setInterval(TimerUI.updateClock, 60000);
  }

  // ── 공개 API ──────────────────────────────────────
  return { startSession, showSelectView, handleCardTap, skipRest, adjustRest, undoLastSet, adjustWeight, adjustReps, getCheer, requestWakeLock };
})();

// ── 타이머 UI ─────────────────────────────────────────
const TimerUI = (() => {
  function render() {
    if (Session.isAllDone()) return; // done view is shown separately

    const s = Session;
    const ex = s.exercises[s.exIdx];
    if (!ex) return;

    // 종목명 (휴식 중에는 현재/방금 끝낸 종목 유지 → 아래 힌트에서 다음 운동 안내)
    document.getElementById('exName').textContent = s.resting && s.pendingNext !== -1
      ? ex.name + ' 완료'
      : ex.name;

    // 경과 시간
    const elapsed = Math.round((Date.now() - s.startTime) / 60000);
    document.getElementById('exCounterElapsed').textContent = '경과 ' + elapsed + '분';

    // 진행 카운터
    const doneCount = s.exercises.filter(e => e.setsCompleted >= e.sets).length;
    document.getElementById('listProgress').textContent = doneCount + ' / ' + s.exercises.length;

    renderDots(ex);
    renderTimerCard(ex);
    renderExList();
  }

  function renderDots(ex) {
    const row = document.getElementById('setsRow');
    row.innerHTML = '';
    for (let i = 0; i < ex.sets; i++) {
      const d = document.createElement('div');
      d.className = 'set-dot' + (i < ex.setsCompleted ? ' done' : (i === ex.setsCompleted ? ' active' : ''));
      row.appendChild(d);
    }
  }

  function renderTimerCard(ex) {
    const card = document.getElementById('timerCard');
    const badge = document.getElementById('timerStateBadge');
    const label = document.getElementById('timerLabel');
    const hint = document.getElementById('timerNextHint');
    const display = document.getElementById('timerDisplay');
    const prog = document.getElementById('progressWrap');
    const workRow = document.getElementById('timerCtrlRow');
    const restRow = document.getElementById('restCtrlRow');
    const undoBtn = document.getElementById('undoSetBtn');
    const s = Session;

    if (s.resting) {
      card.className = 'current-ex-card resting-mode';
      if (badge) { badge.className = 'timer-state-badge rest'; badge.textContent = '😮‍💨 휴식 타이머'; }
      display.textContent = s.restRemaining + '초';
      display.className = 'timer-display resting';
      label.textContent = '카드 탭 또는 아래 버튼으로 스킵';
      if (hint) {
        if (s.pendingNext !== -1 && s.exercises[s.pendingNext]) {
          hint.textContent = '다음 운동: ' + s.exercises[s.pendingNext].name + ' 1세트';
        } else {
          hint.textContent = '다음: ' + ex.name + ' ' + (ex.setsCompleted + 1) + '세트';
        }
      }
      prog.style.display = 'none';
      if (workRow) workRow.style.display = 'none';
      if (restRow) restRow.style.display = 'flex';
      const stepper = document.getElementById('stepperPanel');
      if (stepper) stepper.style.display = 'none';
      const quickRow = document.getElementById('quickExRow');
      if (quickRow) quickRow.style.display = 'none';
    } else if (ex.setsCompleted >= ex.sets) {
      card.className = 'current-ex-card completed-card';
      if (badge) { badge.className = 'timer-state-badge done'; badge.textContent = '✓ 종목 완료'; }
      display.textContent = '완료';
      display.className = 'timer-display completed';
      label.textContent = '아래 목록에서 다음 종목을 선택하세요';
      if (hint) hint.textContent = '';
      prog.style.display = 'none';
      if (workRow) workRow.style.display = 'none';
      if (restRow) restRow.style.display = 'none';
      const stepper = document.getElementById('stepperPanel');
      if (stepper) stepper.style.display = 'none';
      const quickRow = document.getElementById('quickExRow');
      if (quickRow) quickRow.style.display = 'flex';
    } else {
      card.className = 'current-ex-card';
      if (badge) { badge.className = 'timer-state-badge work'; badge.textContent = '🔥 세트 진행 중'; }
      display.textContent = (ex.setsCompleted + 1) + '세트';
      display.className = 'timer-display';
      label.textContent = '총 ' + ex.sets + '세트 중 ' + (ex.setsCompleted + 1) + '번째 · ' + Timer.getCheer(ex.setsCompleted === 0);
      if (hint) hint.textContent = '무게·횟수 맞추고 [세트 완료]를 누르세요';
      prog.style.display = 'none';
      if (workRow) workRow.style.display = 'flex';
      if (restRow) restRow.style.display = 'none';
      const stepper = document.getElementById('stepperPanel');
      if (stepper) stepper.style.display = 'block';
      const quickRow = document.getElementById('quickExRow');
      if (quickRow) quickRow.style.display = 'flex';
      updateStepper(ex);
      if (undoBtn) {
        const canUndo = ex.setsCompleted > 0 || (s.exIdx > 0 && s.exercises[s.exIdx - 1].setsCompleted > 0);
        undoBtn.disabled = !canUndo;
      }
    }
  }

  function updateStepper(ex) {
    const wEl = document.getElementById('stepWeightVal');
    const rEl = document.getElementById('stepRepsVal');
    const vEl = document.getElementById('stepperVolRow');
    const prEl = document.getElementById('prevPrBar');
    const wmBtn = document.getElementById('weightMinusBtn');
    const wpBtn = document.getElementById('weightPlusBtn');
    const step = (typeof Settings !== 'undefined' && Settings.weightStep) ? Settings.weightStep : 2.5;
    if (wmBtn) wmBtn.textContent = '−' + step;
    if (wpBtn) wpBtn.textContent = '+' + step;
    const w = Number(ex.weight) || 0;
    const r = Number(ex.reps) || 0;
    const isPlank = String(ex.name || '').includes('플랭크');
    if (wEl) wEl.innerHTML = (w % 1 === 0 ? w : w.toFixed(1)) + '<span>kg</span>';
    if (rEl) rEl.innerHTML = r + '<span>' + (isPlank ? '초' : '회') + '</span>';
    if (prEl) {
      const stats = (typeof History !== 'undefined' && History.getExerciseStats) ? History.getExerciseStats(ex.name) : null;
      if (stats) {
        const unit = isPlank ? '초' : '회';
        const isPrHit = !isPlank && stats.prWeight > 0 && (w > stats.prWeight || (w === stats.prWeight && r > stats.prReps));
        const lastTxt = stats.lastWeight > 0 ? stats.lastWeight + 'kg × ' + stats.lastReps + unit : stats.lastReps + unit;
        const prTxt = stats.prWeight > 0 ? stats.prWeight + 'kg' : stats.prReps + unit;
        prEl.style.display = 'flex';
        prEl.className = 'prev-pr-bar' + (isPrHit ? ' pr-hit' : '');
        prEl.innerHTML =
          '<span>직전 <strong>' + lastTxt + '</strong></span>' +
          '<span class="pr-badge">' + (isPrHit ? '🏆 PR 갱신!' : 'PR ' + prTxt) + '</span>';
      } else {
        prEl.style.display = 'flex';
        prEl.className = 'prev-pr-bar';
        prEl.innerHTML = '<span>첫 기록 종목 · 완료 시 직전/PR이 자동 저장돼요</span>';
      }
    }
    if (vEl) {
      const logs = Array.isArray(ex.setLogs) ? ex.setLogs : [];
      const doneVol = logs.reduce((sum, l) => sum + ((Number(l.weight) || 0) * (Number(l.reps) || 0)), 0);
      const curVol = w * r;
      if (w > 0) {
        vEl.textContent = '이번 세트 ' + curVol.toLocaleString() + 'kg · 누적 볼륨 ' + doneVol.toLocaleString() + 'kg';
      } else {
        vEl.textContent = logs.length
          ? '완료 기록: ' + logs.map(l => l.reps + (isPlank ? '초' : '회')).join(' · ')
          : '맨몸 운동 · 완료하면 자동 기록됩니다';
      }
    }
  }

  let exDragSrcIdx = null;
  let exTouchSrcIdx = null;
  let exDragFromHandle = false; // 핸들에서 시작된 드래그인지 여부

  document.addEventListener('touchmove', e => {
    if (exTouchSrcIdx === null) return;
    e.preventDefault();
    const touch = e.touches[0];
    const list = document.getElementById('exList');
    if (!list) return;
    list.querySelectorAll('.drag-over').forEach(el => el.classList.remove('drag-over'));
    const els = document.elementsFromPoint(touch.clientX, touch.clientY);
    const target = els.find(el => el.classList?.contains('ex-item') && parseInt(el.dataset.idx) !== exTouchSrcIdx);
    if (target) target.classList.add('drag-over');
  }, { passive: false });

  function remapIndex(idx, src, dst) {
    if (idx < 0) return idx;
    if (idx === src) return dst;
    if (src < idx && idx <= dst) return idx - 1;
    if (dst <= idx && idx < src) return idx + 1;
    return idx;
  }

  document.addEventListener('touchend', () => {
    if (exTouchSrcIdx === null) return;
    const list = document.getElementById('exList');
    if (!list) return;
    list.querySelectorAll('.dragging').forEach(el => el.classList.remove('dragging'));
    const overEl = list.querySelector('.drag-over');
    if (overEl && !Session.resting) {
      const dstIdx = parseInt(overEl.dataset.idx);
      if (dstIdx !== exTouchSrcIdx) {
        const moved = Session.exercises.splice(exTouchSrcIdx, 1)[0];
        Session.exercises.splice(dstIdx, 0, moved);
        Session.exIdx = remapIndex(Session.exIdx, exTouchSrcIdx, dstIdx);
        Session.pendingNext = remapIndex(Session.pendingNext, exTouchSrcIdx, dstIdx);
      }
    }
    exTouchSrcIdx = null;
    render();
  });

  function renderExList() {
    const list = document.getElementById('exList');
    list.innerHTML = '';
    const isResting = Session.resting;
    Session.exercises.forEach((ex, i) => {
      const isDone = ex.setsCompleted >= ex.sets;
      const item = document.createElement('div');
      item.className = 'ex-item' + (i === Session.exIdx ? ' current' : '') + (isDone ? ' completed' : '') + (isResting ? ' locked' : '');
      item.draggable = !isResting;
      item.dataset.idx = String(i);
      item.innerHTML =
        '<span class="drag-handle ex-drag-handle">⠿</span>' +
        '<span class="ex-num">' + (i+1) + '</span>' +
        '<span class="ex-name-item">' + escHtml(ex.name) + '</span>' +
        '<span class="ex-prog">' + (isDone ? '✓' : (ex.setsCompleted + 1) + ' / ' + ex.sets) + '</span>' +
        '<button type="button" class="yt-btn" title="종목 자세 YouTube 검색" aria-label="YouTube 검색">' +
        '<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">' +
        '<rect x="2" y="5" width="20" height="14" rx="4" fill="#FF0000"/>' +
        '<polygon points="10,8.5 16,12 10,15.5" fill="#fff"/>' +
        '</svg></button>';

      const ytBtn = item.querySelector('.yt-btn');
      ['mousedown', 'touchstart'].forEach(ev => {
        ytBtn.addEventListener(ev, e => e.stopPropagation(), { passive: true });
      });
      ytBtn.addEventListener('click', e => {
        e.stopPropagation();
        e.preventDefault();
        if (window.openYoutubeSheet) window.openYoutubeSheet(ex.name);
        else showToast('검색어: ' + ex.name + ' 자세');
      });
      item.onclick = () => {
        if (Session.resting) {
          if (window.showToast) showToast('휴식 타이머 중이에요 · 위 카드를 탭하면 스킵돼요');
          return;
        }
        Session.exIdx = i;
        render();
      };

      const handle = item.querySelector('.ex-drag-handle');
      // 핸들 mousedown → 플래그 ON, 그 외 mousedown → 플래그 OFF
      handle.addEventListener('mousedown', () => { if (!Session.resting) exDragFromHandle = true; });
      item.addEventListener('mousedown', e => { if (!e.target.closest('.ex-drag-handle')) exDragFromHandle = false; });

      item.addEventListener('dragstart', e => {
        if (Session.resting || !exDragFromHandle) { e.preventDefault(); return; }
        exDragFromHandle = false;
        exDragSrcIdx = i; e.dataTransfer.effectAllowed = 'move';
        requestAnimationFrame(() => item.classList.add('dragging'));
      });
      item.addEventListener('dragend', () => {
        exDragFromHandle = false;
        item.classList.remove('dragging');
        list.querySelectorAll('.drag-over').forEach(el => el.classList.remove('drag-over'));
      });
      item.addEventListener('dragover', e => {
        if (Session.resting) return;
        e.preventDefault();
        list.querySelectorAll('.drag-over').forEach(el => el.classList.remove('drag-over'));
        item.classList.add('drag-over');
      });
      item.addEventListener('drop', e => {
        e.preventDefault();
        if (Session.resting || exDragSrcIdx === null || exDragSrcIdx === i) return;
        const moved = Session.exercises.splice(exDragSrcIdx, 1)[0];
        Session.exercises.splice(i, 0, moved);
        Session.exIdx = remapIndex(Session.exIdx, exDragSrcIdx, i);
        Session.pendingNext = remapIndex(Session.pendingNext, exDragSrcIdx, i);
        exDragSrcIdx = null; render();
      });

      // 모바일: 핸들 touchstart → 터치 드래그 활성
      handle.addEventListener('touchstart', e => {
        if (Session.resting) return;
        exTouchSrcIdx = i; item.classList.add('dragging'); e.preventDefault();
      }, { passive: false });

      list.appendChild(item);
    });
  }

  function showDone() {
    document.getElementById('mainView').style.display = 'none';
    document.getElementById('doneView').style.display = 'block';
    const s = Session;
    const elapsed = Math.round((Date.now() - s.startTime) / 60000);
    const totalSets = s.exercises.reduce((sum, e) => sum + e.sets, 0);
    const totalVol = s.exercises.reduce((sum, e) => {
      const logs = Array.isArray(e.setLogs) ? e.setLogs : [];
      return sum + logs.reduce((ls, l) => ls + ((Number(l.weight) || 0) * (Number(l.reps) || 0)), 0);
    }, 0);
    document.getElementById('doneSub').textContent =
      s.exercises.length + '종목 ' + totalSets + '세트 · ' + elapsed + '분' + (totalVol > 0 ? ' · 총 ' + totalVol.toLocaleString() + 'kg' : '');
    const streak = History.getStreak();
    const streakEl = document.getElementById('doneStreak');
    if (streakEl) streakEl.textContent = streak > 0 ? '🔥 ' + streak + '일 연속 운동!' : '';
    const sumList = document.getElementById('doneSummaryList');
    if (sumList) {
      sumList.innerHTML = '';
      s.exercises.forEach(ex => {
        const logs = Array.isArray(ex.setLogs) ? ex.setLogs : [];
        const vol = logs.reduce((ls, l) => ls + ((Number(l.weight) || 0) * (Number(l.reps) || 0)), 0);
        const row = document.createElement('div');
        row.className = 'done-summary-row';
        row.innerHTML =
          '<span class="done-sum-name">' + escHtml(ex.name) + '</span>' +
          '<span class="done-sum-val">' + (logs.length ? logs.map(l => l.weight > 0 ? l.weight + '×' + l.reps : l.reps).join(' / ') : ex.setsCompleted + '/' + ex.sets + '세트') + (vol > 0 ? ' · ' + vol.toLocaleString() + 'kg' : '') + '</span>';
        sumList.appendChild(row);
      });
    }
  }

  let ringRaf = null;
  let ringAnimEndAt = 0;
  let ringAnimTotalMs = 60000;

  function _lerpHex(a, b, t) {
    const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
    const ar = (pa >> 16) & 255, ag = (pa >> 8) & 255, ab = pa & 255;
    const br = (pb >> 16) & 255, bg = (pb >> 8) & 255, bb = pb & 255;
    const r = Math.round(ar + (br - ar) * t);
    const g = Math.round(ag + (bg - ag) * t);
    const bl = Math.round(ab + (bb - ab) * t);
    return 'rgb(' + r + ', ' + g + ', ' + bl + ')';
  }

  function _getRingColor(ratio) {
    // 1.0(시작): 라임 #c8f135 → 0.5(중간): 앰버 #f5b727 → 0.15 이하: 오렌지레드 #ef4444
    if (ratio >= 0.5) return _lerpHex('#f5b727', '#c8f135', (ratio - 0.5) / 0.5);
    return _lerpHex('#ef4444', '#f5b727', Math.max(0, ratio) / 0.5);
  }

  function _runBorderRing() {
    const card = document.getElementById('timerCard');
    if (!card || !Session.resting) {
      if (card) {
        card.style.removeProperty('--rest-elapsed');
        card.style.removeProperty('--rest-ring-color');
      }
      ringRaf = null;
      return;
    }
    const remMs = Math.max(0, ringAnimEndAt - Date.now());
    const ratio = Math.min(1, remMs / Math.max(1, ringAnimTotalMs));
    const elapsedDeg = (1 - ratio) * 360;
    card.style.setProperty('--rest-elapsed', elapsedDeg.toFixed(2) + 'deg');
    card.style.setProperty('--rest-ring-color', _getRingColor(ratio));
    if (remMs > 0) {
      ringRaf = requestAnimationFrame(_runBorderRing);
    } else {
      ringRaf = null;
    }
  }

  function startProgressBar(duration, endAtMs) {
    if (ringRaf) { cancelAnimationFrame(ringRaf); ringRaf = null; }
    ringAnimTotalMs = Math.max(1, Number(duration) || 60) * 1000;
    ringAnimEndAt = Number(endAtMs) || (Date.now() + ringAnimTotalMs);
    const card = document.getElementById('timerCard');
    if (card) card.style.setProperty('--rest-elapsed', '0deg');
    _runBorderRing();
  }

  function stopProgressBar() {
    if (ringRaf) { cancelAnimationFrame(ringRaf); ringRaf = null; }
    const card = document.getElementById('timerCard');
    if (card) {
      card.style.setProperty('--rest-elapsed', '360deg');
      card.classList.remove('rest-warn');
    }
  }

  function updateRestDisplay(remaining) {
    const el = document.getElementById('timerDisplay');
    if (el) el.textContent = remaining + '초';
    const card = document.getElementById('timerCard');
    if (card) card.classList.toggle('rest-warn', remaining <= 5 && remaining > 0);
  }

  function flashRestEnd() {
    const card = document.getElementById('timerCard');
    if (!card) return;
    card.classList.remove('rest-warn', 'rest-end-flash');
    void card.offsetWidth;
    card.classList.add('rest-end-flash');
    setTimeout(() => card.classList.remove('rest-end-flash'), 900);
  }

  function updateClock() {
    const nowEl = document.getElementById('wakeNow');
    if (nowEl) {
      const now = new Date();
      const pad = n => String(n).padStart(2,'0');
      const days = ['일','월','화','수','목','금','토'];
      nowEl.textContent = pad(now.getMonth()+1)+'/'+pad(now.getDate())+'('+days[now.getDay()]+') '+pad(now.getHours())+':'+pad(now.getMinutes());
    }
    const elapsedEl = document.getElementById('exCounterElapsed');
    if (elapsedEl && Session.startTime && Session.exercises.length && !Session.isAllDone()) {
      const elapsed = Math.round((Date.now() - Session.startTime) / 60000);
      elapsedEl.textContent = '경과 ' + elapsed + '분';
    }
  }

  function updateWakeIndicator(active) {
    const dot = document.getElementById('wakeDot');
    const label = document.getElementById('wakeLabel');
    if (!dot || !label) return;
    if (active) {
      dot.style.display = '';
      label.style.display = '';
      dot.className = 'wake-dot active';
      label.textContent = '화면 유지 중';
    } else {
      dot.style.display = 'none';
      label.style.display = 'none';
    }
  }

  function restoreProgressBar(customTotal, endAtMs) {
    if (!Session.resting) return;
    const endMs = Number(endAtMs) || ringAnimEndAt || Date.now();
    const remMs = Math.max(0, endMs - Date.now());
    const rem = Math.max(0, Math.ceil(remMs / 1000));
    const total = Math.max(1, Number(customTotal) || Number(Settings.restDuration) || 60, rem);
    Session.restRemaining = rem;
    if (ringRaf) { cancelAnimationFrame(ringRaf); ringRaf = null; }
    ringAnimTotalMs = total * 1000;
    ringAnimEndAt = endMs;
    const card = document.getElementById('timerCard');
    if (card) card.classList.toggle('rest-warn', rem <= 5 && rem > 0);
    _runBorderRing();
  }

  return { render, showDone, startProgressBar, stopProgressBar, updateRestDisplay, flashRestEnd, updateClock, updateWakeIndicator, restoreProgressBar, updateStepper };
})();
