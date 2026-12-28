// ── 인앱 토스트 & 확인 모달 (mini-app 호환: alert/confirm 대체) ──
let _toastTimer = null;
window.showToast = function(msg) {
  const el = document.getElementById('pickleToast');
  if (!el) return;
  el.textContent = String(msg || '');
  el.classList.add('show');
  if (_toastTimer) clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
};
window.showConfirm = function(msg, onOk, okLabel = '확인') {
  const overlay = document.getElementById('pickleConfirmOverlay');
  const msgEl = document.getElementById('pickleConfirmMsg');
  const okBtn = document.getElementById('pickleConfirmOk');
  const cancelBtn = document.getElementById('pickleConfirmCancel');
  if (!overlay || !msgEl || !okBtn || !cancelBtn) return;
  msgEl.textContent = String(msg || '');
  okBtn.textContent = okLabel;
  overlay.classList.add('open');
  const close = () => overlay.classList.remove('open');
  okBtn.onclick = () => { close(); if (typeof onOk === 'function') onOk(); };
  cancelBtn.onclick = close;
  overlay.onclick = e => { if (e.target === overlay) close(); };
};

// ── 앱 메인 ───────────────────────────────────────────
const App = (() => {
  let currentTab = 'timer';

  function switchTab(tab) {
    currentTab = tab;
    document.querySelectorAll('.tab').forEach((el, i) => {
      const tabs = ['timer', 'planner', 'history'];
      el.classList.toggle('active', tabs[i] === tab);
    });
    document.getElementById('timerTab').style.display   = tab === 'timer'   ? 'block' : 'none';
    document.getElementById('plannerTab').style.display = tab === 'planner' ? 'block' : 'none';
    document.getElementById('historyTab').style.display = tab === 'history' ? 'block' : 'none';

    if (tab === 'planner') { Planner.renderRoutineList(); Planner.renderTemplateList(); }
    if (tab === 'history') HistoryUI.render();
    if (tab === 'timer') {
      if (Session.exercises.length && !Session.isAllDone()) TimerUI.restoreProgressBar();
    }
  }

  function init() {
    // 테마 적용
    applyTheme(Settings.theme);

    // 설정 슬라이더
    const restSlider = document.getElementById('restSlider');
    restSlider.value = Settings.restDuration;
    document.getElementById('restVal').textContent = Settings.restDuration + '초';
    restSlider.addEventListener('input', () => {
      Settings.restDuration = parseInt(restSlider.value);
      document.getElementById('restVal').textContent = Settings.restDuration + '초';
    });

    const soundToggle = document.getElementById('soundToggle');
    soundToggle.checked = Settings.soundEnabled;
    soundToggle.addEventListener('change', () => { Settings.soundEnabled = soundToggle.checked; });

    // 운동 환경 모드 버튼 (덤벨 / 기구 / 믹스)
    const gymModeLabels = { dumbbell: '덤벨 홈트', machine: '헬스장 기구', mix: '믹스' };
    const refreshGymModeBtns = () => {
      const cur = Settings.gymMode;
      document.querySelectorAll('.gym-mode-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.mode === cur);
      });
    };
    refreshGymModeBtns();
    document.querySelectorAll('.gym-mode-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const nextMode = btn.dataset.mode;
        if (nextMode === Settings.gymMode) return;
        Settings.gymMode = nextMode;
        refreshGymModeBtns();
        Planner.renderTemplateList();
        const selectView = document.getElementById('selectView');
        if (selectView && selectView.style.display !== 'none') Timer.showSelectView();
        if (window.showToast) showToast((gymModeLabels[nextMode] || nextMode) + ' 템플릿 5종으로 전환했어요!');
      });
    });

    // 무게 증감 단위 버튼 (1 / 2.5 / 5 / 10kg)
    const refreshStepBtns = () => {
      const cur = Settings.weightStep;
      document.querySelectorAll('.weight-step-btn').forEach(btn => {
        btn.classList.toggle('active', parseFloat(btn.dataset.step) === cur);
      });
    };
    refreshStepBtns();
    document.querySelectorAll('.weight-step-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        Settings.weightStep = parseFloat(btn.dataset.step);
        refreshStepBtns();
        if (Session.exercises[Session.exIdx]) TimerUI.updateStepper(Session.exercises[Session.exIdx]);
      });
    });

    // 테마 버튼
    document.getElementById('themeDark').addEventListener('click', () => applyTheme('dark'));
    document.getElementById('themeLight').addEventListener('click', () => applyTheme('light'));

    // 세트 수 버튼
    document.querySelectorAll('.sets-btn').forEach(b => {
      b.classList.toggle('active', parseInt(b.dataset.n) === 3);
      b.addEventListener('click', () => {
        document.querySelectorAll('.sets-btn').forEach(x => x.classList.remove('active'));
        b.classList.add('active');
      });
    });

    // 타이머 카드 탭
    document.getElementById('timerCard').addEventListener('click', Timer.handleCardTap);
    document.getElementById('completeSetBtn')?.addEventListener('click', () => Timer.handleCardTap());
    document.getElementById('undoSetBtn')?.addEventListener('click', () => Timer.undoLastSet());
    document.getElementById('restMinusBtn')?.addEventListener('click', () => Timer.adjustRest(-10));
    document.getElementById('restPlusBtn')?.addEventListener('click', () => Timer.adjustRest(10));
    document.getElementById('restSkipBtn')?.addEventListener('click', () => Timer.skipRest());
    bindHoldStepper('weightMinusBtn', () => Timer.adjustWeight(-Settings.weightStep));
    bindHoldStepper('weightPlusBtn', () => Timer.adjustWeight(Settings.weightStep));
    bindHoldStepper('repsMinusBtn', () => Timer.adjustReps(-1));
    bindHoldStepper('repsPlusBtn', () => Timer.adjustReps(1));

    // 운동 중 퀵 액션 (+1세트 추가 / 종목 즉시 교체)
    document.getElementById('addSetQuickBtn')?.addEventListener('click', () => {
      if (Session.resting) { showToast('휴식 중에는 잠시 후 추가해 주세요.'); return; }
      const ex = Session.exercises[Session.exIdx];
      if (!ex) return;
      ex.sets = Math.min(20, (Number(ex.sets) || 1) + 1);
      TimerUI.render();
      showToast(ex.name + ' 총 ' + ex.sets + '세트로 늘렸어요!');
    });
    document.getElementById('swapExQuickBtn')?.addEventListener('click', () => {
      if (Session.resting) { showToast('휴식 중에는 잠시 후 교체해 주세요.'); return; }
      if (window.openSwapSheet) window.openSwapSheet();
    });

    // Enter 키
    document.addEventListener('keydown', e => {
      if (e.key !== 'Enter' || currentTab !== 'timer') return;
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (document.querySelector('.sheet-panel.open')) return;
      Timer.handleCardTap();
    });

    // 기록 복사
    document.getElementById('midCopyBtn')?.addEventListener('click', () => copyRecord(false));
    document.getElementById('doneCopyBtn')?.addEventListener('click', () => copyRecord(true));

    // 다시 시작 → 선택 화면으로
    document.getElementById('resetBtn')?.addEventListener('click', () => Timer.showSelectView());

    // 기본 템플릿 복원
    document.getElementById('resetTemplatesBtn')?.addEventListener('click', () => {
      showConfirm('기본 템플릿 5종으로 초기화할까요?', () => {
        Templates.reset();
        Planner.renderTemplateList();
        showToast('기본 템플릿이 복원되었습니다.');
      }, '초기화');
    });

    // 루틴 에디터
    document.getElementById('saveRoutineBtn')?.addEventListener('click', Planner.saveEditRoutine);
    document.getElementById('addEditorExBtn')?.addEventListener('click', Planner.addEditorEx);
    document.getElementById('applyToSessionBtn')?.addEventListener('click', Planner.applyToSession);

    // 기록 상세 닫기
    document.getElementById('closeDetailBtn')?.addEventListener('click', HistoryUI.closeRecordDetail);
    document.getElementById('recordDetailSheetOverlay')?.addEventListener('click', HistoryUI.closeRecordDetail);

    // 루틴 에디터 닫기
    document.getElementById('closeEditorBtn')?.addEventListener('click', () => Planner.closeSheet('routineEditorSheet'));
    document.getElementById('routineEditorSheetOverlay')?.addEventListener('click', () => Planner.closeSheet('routineEditorSheet'));

    // 차트 탭 전환
    document.querySelectorAll('.chart-tab').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.chart-tab').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        HistoryUI.renderChart();
      });
    });

    // 첫 방문 한 줄 안내 배너 (닫으면 다시 안 뜸)
    const banner = document.getElementById('onboardBanner');
    const closeBannerBtn = document.getElementById('onboardCloseBtn');
    if (banner && lsGet('v3_tip_dismissed', false) !== true) {
      banner.style.display = 'block';
    }
    closeBannerBtn?.addEventListener('click', () => {
      if (banner) banner.style.display = 'none';
      lsSet('v3_tip_dismissed', true);
    });

    // 조건부 좌우 스와이프 탭 전환 (타이머 진행 중·시트·가로 스크롤 영역 제외)
    bindConditionalSwipe();

    // 초기 렌더
    TimerUI.updateClock();
    Timer.requestWakeLock();
    Timer.showSelectView();

    switchTab('timer');

    // URL 딥링크: ?r=encodeURIComponent(JSON) → 루틴 자동 로드
    const r = new URLSearchParams(location.search).get('r');
    if (r) {
      try {
        const routine = JSON.parse(r);
        if (Array.isArray(routine.exercises) && routine.label) {
          Timer.startSession(routine.exercises, routine.label);
        }
      } catch {}
    }
  }

  // ── 조건부 좌우 스와이프 탭 전환 ─────────────────────
  function bindConditionalSwipe() {
    const order = ['timer', 'planner', 'history'];
    let sx = 0, sy = 0, tracking = false;
    const blockedSelector = '.history-filter-row, .stepper-panel, .ex-list, .drag-handle, input, textarea, select, button, a, .sheet-panel, .pickle-confirm-overlay';
    document.addEventListener('touchstart', e => {
      if (!e.touches || e.touches.length !== 1) { tracking = false; return; }
      if (document.querySelector('.sheet-panel.open, .pickle-confirm-overlay.open')) { tracking = false; return; }
      const mainView = document.getElementById('mainView');
      if (currentTab === 'timer' && mainView && mainView.style.display === 'block') { tracking = false; return; }
      if (e.target && e.target.closest && e.target.closest(blockedSelector)) { tracking = false; return; }
      sx = e.touches[0].clientX;
      sy = e.touches[0].clientY;
      tracking = true;
    }, { passive: true });
    document.addEventListener('touchend', e => {
      if (!tracking || !e.changedTouches || !e.changedTouches.length) return;
      tracking = false;
      const dx = e.changedTouches[0].clientX - sx;
      const dy = e.changedTouches[0].clientY - sy;
      if (Math.abs(dx) < 68 || Math.abs(dx) < Math.abs(dy) * 1.6) return;
      const idx = order.indexOf(currentTab);
      if (idx === -1) return;
      if (dx < 0 && idx < order.length - 1) switchTab(order[idx + 1]);
      else if (dx > 0 && idx > 0) switchTab(order[idx - 1]);
    }, { passive: true });
  }

  // 꾹 누르기 반복 헬퍼 (짧은 탭 1회, 길게 누르면 최대 10회 연속 증감)
  function bindHoldStepper(btnId, stepFn) {
    const btn = document.getElementById(btnId);
    if (!btn) return;
    let holdTimer = null;
    let repeatTimer = null;
    let count = 0;
    let active = false;
    const stop = () => {
      active = false;
      if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
      if (repeatTimer) { clearInterval(repeatTimer); repeatTimer = null; }
    };
    const start = e => {
      if (e.type === 'touchstart') e.preventDefault();
      if (active) return;
      active = true;
      count = 1;
      stepFn();
      holdTimer = setTimeout(() => {
        repeatTimer = setInterval(() => {
          if (count >= 10) { stop(); return; }
          count++;
          stepFn();
        }, 110);
      }, 320);
    };
    btn.addEventListener('touchstart', start, { passive: false });
    btn.addEventListener('touchend', stop);
    btn.addEventListener('touchcancel', stop);
    btn.addEventListener('mousedown', start);
    btn.addEventListener('mouseup', stop);
    btn.addEventListener('mouseleave', stop);
  }

  function applyTheme(t) {
    Settings.theme = t;
    document.documentElement.classList.toggle('light', t === 'light');
    document.getElementById('themeDark').classList.toggle('active', t === 'dark');
    document.getElementById('themeLight').classList.toggle('active', t === 'light');
  }

  function copyRecord(isDone) {
    // 완료 후 복사: 완료 시점에 저장된 record 사용 (재계산 시 시간 오차 방지)
    const record = (isDone && Session._lastRecord) ? Session._lastRecord : Session.buildRecord();
    const totalVol = (record.exercises || []).reduce((s, e) => s + (e.volume || 0), 0);
    const lines = [
      '🏋️ ' + record.routineName + ' · ' + record.date,
      '소요 ' + record.durationMin + '분 · ' + record.completedSets + '/' + record.totalSets + '세트' + (totalVol > 0 ? ' · 총 볼륨 ' + totalVol.toLocaleString() + 'kg' : ''),
      '',
    ];
    (record.exercises || []).forEach(ex => {
      const logs = Array.isArray(ex.setLogs) ? ex.setLogs : [];
      if (logs.length) {
        const detail = logs.map(l => (l.weight > 0 ? l.weight + 'kg×' + l.reps : l.reps + '회')).join(', ');
        lines.push('- ' + ex.name + ': ' + detail + (ex.volume > 0 ? ' (' + ex.volume.toLocaleString() + 'kg)' : ''));
      } else {
        lines.push('- ' + ex.name + ': ' + ex.setsCompleted + '/' + ex.sets + '세트' + (ex.volume > 0 ? ' (' + ex.volume.toLocaleString() + 'kg)' : ''));
      }
    });
    if (window.openCopySheet) window.openCopySheet(lines.join('\n'));
  }

  function resetAll() {
    const defaultTemplate = DEFAULT_TEMPLATES[0];
    Timer.startSession(defaultTemplate.exercises.map(e => ({...e})), defaultTemplate.name);
  }

  return { switchTab, init };
})();

document.addEventListener('DOMContentLoaded', App.init);
