// ── 기록/통계 모듈 (루틴별 필터 & 상세 대시보드) ──────────────
const HistoryUI = (() => {
  let selectedRoutine = 'ALL';

  function getFiltered() {
    const all = History.getAll();
    if (selectedRoutine === 'ALL') return all;
    return all.filter(r => (r.routineName || '이름 없음') === selectedRoutine);
  }

  function getRoutineNames() {
    const all = History.getAll();
    const counts = {};
    all.forEach(r => {
      const k = r.routineName || '이름 없음';
      counts[k] = (counts[k] || 0) + 1;
    });
    return Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
  }

  function setFilter(name) {
    selectedRoutine = name || 'ALL';
    render();
  }

  // ── 메인 렌더링 ────────────────────────────────────
  function render() {
    const names = getRoutineNames();
    if (selectedRoutine !== 'ALL' && !names.includes(selectedRoutine)) {
      selectedRoutine = 'ALL';
    }
    renderFilterRow(names);
    renderSummaryCards();
    renderHeatmap();
    renderRoutineBreakdown();
    renderChart();
    renderHistoryList();
  }

  // ── 이번 달 운동 잔디 히트맵 (날짜 없는 7열 달력형) ───────────
  function renderHeatmap() {
    const wrap = document.getElementById('heatmapGrid');
    const titleEl = document.getElementById('heatmapTitle');
    const meta = document.getElementById('heatmapMeta');
    if (!wrap) return;
    const records = getFiltered();
    const setsByDate = {};
    records.forEach(r => {
      setsByDate[r.date] = (setsByDate[r.date] || 0) + (r.completedSets || 0);
    });

    const today = new Date(); today.setHours(0, 0, 0, 0);
    const year = today.getFullYear();
    const month = today.getMonth();
    if (titleEl) titleEl.textContent = (month + 1) + '월 운동 잔디';

    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    // 월요일 시작 기준 앞 빈칸 개수 (월=0 ... 일=6)
    const leadingBlanks = (firstDay.getDay() + 6) % 7;

    let activeDays = 0;
    let totalSetsMonth = 0;
    let html = '';

    for (let b = 0; b < leadingBlanks; b++) {
      html += '<div class="hm-cell blank"></div>';
    }
    for (let day = 1; day <= lastDay.getDate(); day++) {
      const d = new Date(year, month, day);
      const key = localDateStr(d);
      const isFuture = d > today;
      const sets = isFuture ? 0 : (setsByDate[key] || 0);
      if (sets > 0) { activeDays++; totalSetsMonth += sets; }
      let lvl = 0;
      if (sets >= 19) lvl = 4;
      else if (sets >= 13) lvl = 3;
      else if (sets >= 6) lvl = 2;
      else if (sets > 0) lvl = 1;
      const isToday = key === localDateStr(today);
      html += '<div class="hm-cell lv-' + lvl + (isFuture ? ' future' : '') + (isToday ? ' today' : '') + '" title="' + key + (sets ? ' · ' + sets + '세트' : '') + '"></div>';
    }
    wrap.innerHTML = html;
    if (meta) {
      meta.textContent = activeDays + '일 운동 · ' + totalSetsMonth + '세트';
    }
  }

  // ── 루틴별 필터 칩 ─────────────────────────────────
  function renderFilterRow(names) {
    const row = document.getElementById('historyFilterRow');
    if (!row) return;
    row.innerHTML = '';

    const allChip = document.createElement('button');
    allChip.type = 'button';
    allChip.className = 'filter-chip' + (selectedRoutine === 'ALL' ? ' active' : '');
    allChip.textContent = '전체 (' + History.getAll().length + ')';
    allChip.onclick = () => setFilter('ALL');
    row.appendChild(allChip);

    const all = History.getAll();
    names.forEach(name => {
      const cnt = all.filter(r => (r.routineName || '이름 없음') === name).length;
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'filter-chip' + (selectedRoutine === name ? ' active' : '');
      chip.textContent = name + ' (' + cnt + ')';
      chip.onclick = () => setFilter(selectedRoutine === name ? 'ALL' : name);
      row.appendChild(chip);
    });
  }

  // ── 요약 카드 ──────────────────────────────────────
  function renderSummaryCards() {
    const records = getFiltered();
    const streak = calcStreak(records);
    const thisWeek = getThisWeekDates();
    const weekRecords = records.filter(r => thisWeek.includes(r.date));
    const totalDays = new Set(records.map(r => r.date)).size;
    const totalSets = records.reduce((s, r) => s + (r.completedSets || 0), 0);

    document.getElementById('statStreak').textContent = streak;
    document.getElementById('statWeekCount').textContent = weekRecords.length;
    document.getElementById('statTotalDays').textContent = totalDays;
    document.getElementById('statTotalSets').textContent = totalSets;

    const subBar = document.getElementById('statSubBar');
    if (!subBar) return;
    if (!records.length) {
      subBar.innerHTML = '<span>기록이 쌓이면 평균 시간·완료율·누적 볼륨이 표시돼요.</span>';
      return;
    }
    const avgMin = Math.round(records.reduce((s, r) => s + (r.durationMin || 0), 0) / records.length);
    const avgPct = Math.round(
      records.reduce((s, r) => s + (r.totalSets > 0 ? Math.min(100, (r.completedSets / r.totalSets) * 100) : 0), 0) /
      records.length
    );
    const totalVol = records.reduce(
      (s, r) => s + (r.exercises || []).reduce((es, e) => es + (e.volume || 0), 0),
      0
    );
    subBar.innerHTML =
      '<span>평균 <strong>' + avgMin + '분</strong></span>' +
      '<span>평균 완료율 <strong>' + avgPct + '%</strong></span>' +
      (totalVol > 0 ? '<span>누적 볼륨 <strong>' + totalVol.toLocaleString() + 'kg</strong></span>' : '<span>총 <strong>' + records.length + '회</strong></span>');
  }

  function calcStreak(records) {
    if (!records.length) return 0;
    const today = new Date(); today.setHours(0, 0, 0, 0);
    let streak = 0, d = new Date(today);
    const dates = new Set(records.map(r => r.date));
    while (true) {
      const key = localDateStr(d);
      if (!dates.has(key)) {
        if (streak === 0 && d.getTime() === today.getTime()) { d.setDate(d.getDate() - 1); continue; }
        break;
      }
      streak++;
      d.setDate(d.getDate() - 1);
    }
    return streak;
  }

  // ── 루틴별 누적 현황 카드 ───────────────────────────
  function renderRoutineBreakdown() {
    const wrap = document.getElementById('routineBreakdownList');
    if (!wrap) return;
    const all = History.getAll();
    if (!all.length) {
      wrap.innerHTML = '<div class="empty-state" style="padding:14px 10px;">운동을 완료하면 루틴별 누적 통계가 자동으로 정리됩니다.</div>';
      return;
    }

    const map = {};
    all.forEach(r => {
      const name = r.routineName || '이름 없음';
      if (!map[name]) {
        map[name] = { name, count: 0, sets: 0, totalSets: 0, duration: 0, volume: 0, lastDate: r.date };
      }
      const g = map[name];
      g.count += 1;
      g.sets += r.completedSets || 0;
      g.totalSets += r.totalSets || 0;
      g.duration += r.durationMin || 0;
      g.volume += (r.exercises || []).reduce((s, e) => s + (e.volume || 0), 0);
      if (r.date > g.lastDate) g.lastDate = r.date;
    });

    const rows = Object.values(map).sort((a, b) => b.count - a.count || b.lastDate.localeCompare(a.lastDate));
    wrap.innerHTML = '';

    rows.forEach(g => {
      const avgMin = Math.round(g.duration / g.count);
      const pct = g.totalSets > 0 ? Math.min(100, Math.round((g.sets / g.totalSets) * 100)) : 0;
      const isSelected = selectedRoutine === g.name;
      const card = document.createElement('div');
      card.className = 'routine-stat-card' + (isSelected ? ' active' : '');
      card.innerHTML =
        '<div class="routine-stat-top">' +
          '<span class="routine-stat-name">' + escHtml(g.name) + '</span>' +
          '<span class="routine-stat-last">' + escHtml(relativeDaysLabel(g.lastDate)) + '</span>' +
        '</div>' +
        '<div class="routine-stat-metrics">' +
          '<span><strong>' + g.count + '회</strong></span>' +
          '<span>' + g.sets + '세트</span>' +
          '<span>평균 ' + avgMin + '분</span>' +
          '<span style="margin-left:auto;color:' + (pct >= 100 ? 'var(--success)' : 'var(--accent)') + ';font-weight:700;">' + pct + '%</span>' +
        '</div>' +
        '<div class="history-progress-bar"><div style="width:' + pct + '%;background:' + (pct >= 100 ? 'var(--success)' : 'var(--accent)') + '"></div></div>' +
        (g.volume > 0 ? '<div class="routine-stat-vol">누적 볼륨 ' + g.volume.toLocaleString() + 'kg</div>' : '');
      card.onclick = () => setFilter(isSelected ? 'ALL' : g.name);
      wrap.appendChild(card);
    });
  }

  function relativeDaysLabel(dateStr) {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const d = new Date(dateStr + 'T00:00:00');
    const diff = Math.round((today - d) / 86400000);
    if (diff <= 0) return '오늘';
    if (diff === 1) return '어제';
    if (diff < 30) return diff + '일 전';
    return (d.getMonth() + 1) + '/' + d.getDate();
  }

  function localDateStr(d) {
    const pad = n => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function getThisWeekDates() {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const day = today.getDay();
    const monday = new Date(today); monday.setDate(today.getDate() - (day === 0 ? 6 : day - 1));
    const dates = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(monday); d.setDate(monday.getDate() + i);
      dates.push(localDateStr(d));
    }
    return dates;
  }

  // ── 주간/월간 차트 (SVG) ───────────────────────────
  function renderChart() {
    const mode = document.querySelector('.chart-tab.active')?.dataset.mode || 'week';
    if (mode === 'week') renderWeekChart();
    else renderMonthChart();
  }

  function renderWeekChart() {
    const records = getFiltered();
    const dates = getThisWeekDates();
    const labels = ['월', '화', '수', '목', '금', '토', '일'];
    const values = dates.map(d => records.filter(r => r.date === d).reduce((s, r) => s + r.completedSets, 0));
    const suffix = selectedRoutine === 'ALL' ? '' : ' · ' + selectedRoutine;
    drawBarChart(labels, values, '이번 주 완료 세트' + suffix);
  }

  function renderMonthChart() {
    const records = getFiltered();
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const labels = [], values = [];
    for (let i = 29; i >= 0; i--) {
      const d = new Date(today); d.setDate(today.getDate() - i);
      const key = localDateStr(d);
      const dayRecords = records.filter(r => r.date === key);
      labels.push(i % 7 === 0 || i === 0 ? (d.getMonth() + 1) + '/' + d.getDate() : '');
      values.push(dayRecords.reduce((s, r) => s + r.completedSets, 0));
    }
    const suffix = selectedRoutine === 'ALL' ? '' : ' · ' + selectedRoutine;
    drawBarChart(labels, values, '최근 30일 완료 세트' + suffix);
  }

  function drawBarChart(labels, values, title) {
    const container = document.getElementById('chartContainer');
    const max = Math.max(...values, 1);
    const W = container.clientWidth || 340, H = 170;
    const padL = 28, padR = 8, padT = 36, padB = 28;
    const barW = Math.floor((W - padL - padR) / labels.length);
    const gap = Math.max(2, Math.floor(barW * 0.2));
    const bw = Math.max(2, barW - gap);
    const chartH = H - padT - padB;

    let svg = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">`;
    svg += `<text x="${W / 2}" y="14" text-anchor="middle" font-size="11" fill="var(--muted)">${escHtml(title)}</text>`;
    for (let i = 0; i <= 3; i++) {
      const y = padT + chartH - (chartH * i / 3);
      const val = Math.round(max * i / 3);
      svg += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="var(--border)" stroke-width="1"/>`;
      if (val > 0) svg += `<text x="${padL - 4}" y="${y + 4}" text-anchor="end" font-size="9" fill="var(--muted)">${val}</text>`;
    }
    values.forEach((v, i) => {
      const x = padL + i * barW + gap / 2;
      const bh = Math.max(0, (v / max) * chartH);
      const y = padT + chartH - bh;
      const fill = v > 0 ? 'var(--accent)' : 'var(--surface2)';
      svg += `<rect x="${x}" y="${y}" width="${bw}" height="${bh}" rx="3" fill="${fill}" opacity="0.88"/>`;
      if (v > 0) svg += `<text x="${x + bw / 2}" y="${y - 4}" text-anchor="middle" font-size="9" fill="var(--accent)">${v}</text>`;
      if (labels[i]) svg += `<text x="${x + bw / 2}" y="${H - 4}" text-anchor="middle" font-size="9" fill="var(--muted)">${labels[i]}</text>`;
    });
    svg += '</svg>';
    container.innerHTML = svg;
  }

  // ── 히스토리 목록 ──────────────────────────────────
  function renderHistoryList() {
    const list = document.getElementById('historyList');
    const records = getFiltered();

    if (!records.length) {
      list.innerHTML = '<div class="empty-state">아직 완료된 운동이 없습니다.<br>첫 운동을 시작해보세요!</div>';
      return;
    }

    const groups = {};
    records.forEach(r => {
      if (!groups[r.date]) groups[r.date] = [];
      groups[r.date].push(r);
    });

    list.innerHTML = '';
    Object.keys(groups).sort((a, b) => b.localeCompare(a)).slice(0, 30).forEach(date => {
      const dateEl = document.createElement('div');
      dateEl.className = 'history-date-header';
      dateEl.textContent = formatDate(date);
      list.appendChild(dateEl);

      groups[date].forEach(r => {
        const item = document.createElement('div');
        item.className = 'history-item';
        const completionPct = r.totalSets > 0 ? Math.round((r.completedSets / r.totalSets) * 100) : 0;
        const totalVol = (r.exercises || []).reduce((s, e) => s + (e.volume || 0), 0);
        item.innerHTML =
          '<div class="history-item-top">' +
            '<span class="history-routine-name">' + escHtml(r.routineName) + '</span>' +
            '<span class="history-duration">' + r.durationMin + '분</span>' +
            '<button class="history-del-btn" title="기록 삭제">×</button>' +
          '</div>' +
          '<div class="history-item-meta">' +
            '<span>' + r.completedSets + '/' + r.totalSets + '세트</span>' +
            (totalVol > 0 ? '<span>볼륨 ' + totalVol.toLocaleString() + 'kg</span>' : '') +
            '<span class="history-pct" style="color:' + (completionPct >= 100 ? 'var(--success)' : 'var(--muted)') + '">' + completionPct + '%</span>' +
          '</div>' +
          '<div class="history-progress-bar"><div style="width:' + completionPct + '%;background:' + (completionPct >= 100 ? 'var(--success)' : 'var(--accent)') + '"></div></div>';
        item.querySelector('.history-del-btn').addEventListener('click', e => {
          e.stopPropagation();
          const doDelete = () => {
            History.delete(r.id);
            render();
            if (window.showToast) showToast('기록이 삭제되었습니다.');
          };
          if (window.showConfirm) showConfirm('"' + r.routineName + '" (' + r.date + ') 기록을 삭제할까요?', doDelete, '삭제');
          else doDelete();
        });
        item.onclick = () => showRecordDetail(r);
        list.appendChild(item);
      });
    });
  }

  // ── 기록 상세 ──────────────────────────────────────
  function showRecordDetail(record) {
    const sheet = document.getElementById('recordDetailSheet');
    const overlay = document.getElementById('recordDetailSheetOverlay');
    const pct = record.totalSets > 0 ? Math.round((record.completedSets / record.totalSets) * 100) : 0;
    document.getElementById('detailRoutineName').textContent = record.routineName;
    document.getElementById('detailDate').textContent = formatDate(record.date) + ' · ' + record.durationMin + '분 · ' + pct + '% 완료';
    const exList = document.getElementById('detailExList');
    exList.innerHTML = '';
    (record.exercises || []).forEach(ex => {
      const item = document.createElement('div');
      item.className = 'detail-ex-item';
      const vol = ex.volume > 0 ? ex.weight + 'kg × ' + ex.reps + '회 × ' + ex.setsCompleted + '세트 = ' + ex.volume + 'kg' : ex.setsCompleted + '/' + ex.sets + '세트';
      item.innerHTML =
        '<span class="detail-ex-name">' + escHtml(ex.name) + '</span>' +
        '<span class="detail-ex-vol ' + (ex.setsCompleted >= ex.sets ? 'done' : '') + '">' + vol + '</span>';
      exList.appendChild(item);
    });
    overlay.classList.add('open'); sheet.classList.add('open');
    document.body.style.overflow = 'hidden';
  }

  function closeRecordDetail() {
    document.getElementById('recordDetailSheet').classList.remove('open');
    document.getElementById('recordDetailSheetOverlay').classList.remove('open');
    document.body.style.overflow = '';
  }

  function formatDate(dateStr) {
    const d = new Date(dateStr + 'T00:00:00');
    const days = ['일', '월', '화', '수', '목', '금', '토'];
    return (d.getMonth() + 1) + '월 ' + d.getDate() + '일 (' + days[d.getDay()] + ')';
  }

  return { render, renderChart, closeRecordDetail, setFilter };
})();
