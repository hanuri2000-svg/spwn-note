/* Statistics are calculated from saved journal entries only. No network or storage writes. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.JournalStats = api;
})(typeof window === 'object' ? window : globalThis, function () {
  'use strict';
  const RACES = { P: '프로토스', T: '테란', Z: '저그', R: '랜덤 / 모름' };
  const TABS = [['opponent', '상대별'], ['map', '맵별'], ['race', '종족별'], ['build', '빌드별'], ['type', '유형별'], ['month', '월별']];
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const normalize = value => String(value ?? '').normalize('NFKC').replace(/\s+/g, '').toLowerCase();
  const day = (now = Date.now()) => new Date(Number(now) + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const sorted = rows => rows.slice().sort((a, b) => b.date.localeCompare(a.date) || Number(b.created || 0) - Number(a.created || 0));
  const valid = rows => (Array.isArray(rows) ? rows : []).filter(row => row && ['W', 'L'].includes(row.result) && /^\d{4}-\d{2}-\d{2}$/.test(row.date));
  function summarize(rows) {
    const games = rows.length, wins = rows.filter(row => row.result === 'W').length;
    return { games, wins, losses: games - wins, winRate: games ? Math.round(wins / games * 1000) / 10 : 0 };
  }
  function overview(matches, date = day()) {
    const rows = sorted(valid(matches));
    const monday = new Date(date + 'T00:00:00Z');
    monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
    const weekStart = monday.toISOString().slice(0, 10);
    const result = rows[0]?.result || null;
    let count = 0;
    for (const row of rows) { if (row.result !== result) break; count++; }
    return { today: summarize(rows.filter(row => row.date === date)), week: summarize(rows.filter(row => row.date >= weekStart && row.date <= date)), month: summarize(rows.filter(row => row.date.startsWith(date.slice(0, 7)))), overall: summarize(rows), streak: { result, count } };
  }
  function groups(matches, key, query = '') {
    const map = new Map();
    for (const row of sorted(valid(matches))) {
      const value = key === 'month' ? row.date.slice(0, 7) : String(row[key] || '미입력').trim() || '미입력';
      const id = key === 'opponent' ? normalize(value) : value;
      if (!map.has(id)) map.set(id, { label: key === 'race' ? RACES[value] || value : value, rows: [] });
      map.get(id).rows.push(row);
    }
    if (key === 'race') for (const race of Object.keys(RACES)) if (!map.has(race)) map.set(race, { label: RACES[race], rows: [] });
    let result = Array.from(map, ([id, group]) => ({ key: id, label: group.label, ...summarize(group.rows) }));
    if (key === 'opponent') return query.trim() ? result.filter(row => normalize(row.label).includes(normalize(query))) : result.slice(0, 20);
    if (key === 'month') return result.sort((a, b) => b.key.localeCompare(a.key));
    return result.sort((a, b) => b.games - a.games);
  }
  const rate = row => row.games ? `${row.winRate}%` : '—';
  const record = row => `${row.wins}승 ${row.losses}패`;
  function metric(key, title, value, sub) {
    return `<div class="metric" data-journal-metric="${key}"><div class="metric-title">${title}</div><strong>${value}</strong><small>${escape(sub)}</small></div>`;
  }
  function table(rows) {
    if (!rows.length) return '<p class="stat-note">저장된 경기 중 해당하는 전적이 없어요.</p>';
    return '<div class="table-wrap"><table><thead><tr><th>구분</th><th>경기 수</th><th>승</th><th>패</th><th>승률</th><th>승률 그래프</th></tr></thead><tbody>' + rows.map(row => `<tr><td>${escape(row.label)}</td><td>${row.games}판</td><td>${row.wins}</td><td>${row.losses}</td><td>${rate(row)}</td><td><div class="bar-track"><div class="bar-fill" style="width:${row.winRate}%"></div></div></td></tr>`).join('') + '</tbody></table></div>';
  }
  // Keep the selected breakdown/search when a saved record changes.
  let selected = 'race', query = '';
  function mount(host, options = {}) {
    if (!host) return;
    const matches = valid(options.matches), name = String(options.name || '').trim(), date = day();
    const totals = overview(matches, date);
    host.classList.add('journal-statistics');
    host.innerHTML = `<div class="section-top journal-heading"><h2>나의 통계</h2><button type="button" class="btn primary" data-new-record>＋ 경기 기록</button></div><p class="stat-note journal-source" role="status">${name ? escape(name) + '님의 ' : ''}저장된 경기 기록을 기준으로 집계합니다. · ${date}</p><div class="metrics">${metric('today','오늘의 전적',`${totals.today.wins}<small>승</small> ${totals.today.losses}<small>패</small>`,`${totals.today.games}경기`)}${metric('month','이번 달 승률',rate(totals.month),`${totals.month.games}경기 · ${record(totals.month)}`)}${metric('streak','현재 연속 기록',totals.streak.count ? `${totals.streak.count}<small>${totals.streak.result === 'W' ? '연승' : '연패'}</small>` : '0<small>경기</small>','최근 저장 경기 기준')}${metric('overall','전체 경기',`${totals.overall.games}<small>판</small>`,`${record(totals.overall)} · 승률 ${rate(totals.overall)}`)}</div><p class="stat-note journal-week" data-journal-week>이번 주 ${totals.week.games}경기 · ${record(totals.week)} · 승률 ${rate(totals.week)}</p><div class="section-top"><h2>상세 전적</h2><span class="date-label">저장된 경기 전체</span></div><div class="segmented" role="group" aria-label="상세 전적 구분">${TABS.map(([key,label])=>`<button type="button" data-journal-tab="${key}">${label}</button>`).join('')}</div><div class="panel journal-stat-panel"><div data-journal-search></div><div data-journal-table></div></div><p class="stat-note">스폰·래더·연습·CK·기타 등 일지에 저장된 경기만 포함하며, 휴지통의 기록은 집계에서 제외합니다.</p>`;
    host.querySelector('[data-new-record]').addEventListener('click', () => options.onNew?.());
    const search = host.querySelector('[data-journal-search]'), output = host.querySelector('[data-journal-table]');
    function drawTable() { output.innerHTML = table(groups(matches, selected, selected === 'opponent' ? query : '')); }
    function detail() {
      host.querySelectorAll('[data-journal-tab]').forEach(btn => { const active = btn.dataset.journalTab === selected; btn.classList.toggle('selected', active); btn.setAttribute('aria-pressed', String(active)); });
      search.innerHTML = selected === 'opponent' ? `<form class="journal-rival-form"><label>상대 선수 이름<input name="opponent" maxlength="60" autocomplete="off" list="journal-opponents" value="${escape(query)}" placeholder="기록된 상대 이름 검색"></label><button type="submit" class="btn small">상대 검색</button><button type="button" class="btn small" data-clear>초기화</button></form><datalist id="journal-opponents">${[...new Set(matches.map(row => row.opponent))].filter(Boolean).map(name=>`<option value="${escape(name)}"></option>`).join('')}</datalist><p class="stat-note">최근 경기 순으로 20명까지 표시해요. 그 외 상대는 이름으로 검색할 수 있어요.</p>` : '';
      if (selected === 'opponent') {
        const form = search.querySelector('form'), input = form.elements.opponent;
        form.addEventListener('submit', event => { event.preventDefault(); query = input.value.trim(); drawTable(); });
        search.querySelector('[data-clear]').addEventListener('click', () => { query = ''; input.value = ''; drawTable(); });
      }
      drawTable();
    }
    host.querySelectorAll('[data-journal-tab]').forEach(btn => btn.addEventListener('click', () => { selected = btn.dataset.journalTab; detail(); }));
    detail();
  }
  return { day, summarize, overview, groups, mount };
});
