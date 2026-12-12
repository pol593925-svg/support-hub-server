'use strict';

(() => {
  const $ = id => document.getElementById(id);
  let config = null, entries = [], editing = '', canManage = false, teams = [];
  const node = (tag, text, cls) => { const el = document.createElement(tag); if (text !== undefined) el.textContent = text; if (cls) el.className = cls; return el; };
  const isAdmin = () => config?.role === 'admin' || String(config?.username).toLowerCase() === 'fifflaren';
  function teamName() { return $('weekendReportTeam')?.value || config?.team || config?.username || ''; }
  async function api(path, init = {}) {
    const current = config;
    if (!current?.token) throw Error('Войди в Leads Hub заново.');
    const response = await fetch(current.server + path, {
      ...init,
      headers: { Authorization: 'Bearer ' + current.token, 'Content-Type': 'application/json', ...(init.headers || {}) },
      cache: 'no-store', signal: AbortSignal.timeout(15000)
    });
    const data = await response.json();
    if (current !== config) throw Error('Аккаунт изменился. Открой отчёт заново.');
    if (!response.ok || !data.success) throw Error(data.message || 'Не удалось выполнить запрос.');
    return data;
  }
  function clearForm() {
    editing = ''; $('weekendReportForm').reset(); $('weekendReportForm').dataset.editId = '';
    $('weekendReportFormTitle').textContent = 'Добавить строку'; $('weekendReportSave').textContent = 'Добавить';
    $('weekendReportCancel').hidden = true; $('weekendReportFormStatus').textContent = '';
  }
  function beginEdit(row) {
    editing = row.id; $('weekendReportForm').dataset.editId = row.id;
    $('weekendReportProfile').value = row.dolphinProfile; $('weekendReportChat').value = row.chatName;
    $('weekendReportSummary').value = row.summary; $('weekendReportFormTitle').textContent = 'Изменить строку';
    $('weekendReportSave').textContent = 'Сохранить'; $('weekendReportCancel').hidden = false;
    $('weekendReportFormStatus').textContent = 'Автор: ' + row.createdBy; $('weekendReportProfile').focus();
  }
  function render() {
    const tbody = $('weekendReportRows'); tbody.replaceChildren();
    $('weekendReportTeamName').textContent = 'Команда «' + teamName() + '»';
    $('weekendReportCount').textContent = 'Записей: ' + entries.length;
    if (!entries.length) {
      const tr = node('tr'), td = node('td', 'Здесь пока нет записей. Добавь первую строку отчёта.', 'weekend-report-empty'); td.colSpan = 3; tr.append(td); tbody.append(tr); return;
    }
    for (const row of entries) {
      const tr = node('tr'), profile = node('td'), chat = node('td'), info = node('td');
      profile.append(node('strong', row.dolphinProfile), node('small', 'Автор: ' + row.createdBy));
      chat.append(node('strong', row.chatName));
      info.append(node('p', row.summary));
      if (row.createdAt) info.append(node('small', new Intl.DateTimeFormat('ru', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(row.updatedAt || row.createdAt))));
      if (canManage || String(row.createdBy).toLowerCase() === String(config?.username).toLowerCase()) {
        const actions = node('div', undefined, 'weekend-report-row-actions');
        const edit = node('button', 'Изменить'), remove = node('button', 'Удалить');
        edit.type = remove.type = 'button'; edit.onclick = () => beginEdit(row); remove.onclick = () => deleteEntry(row);
        actions.append(edit, remove); info.append(actions);
      }
      tr.append(profile, chat, info); tbody.append(tr);
    }
  }
  async function load() {
    if (!config) return;
    $('weekendReportListStatus').textContent = 'Обновляем записи…';
    try {
      const data = await api('/api/weekend-report?team=' + encodeURIComponent(teamName()));
      entries = data.entries || []; canManage = !!data.canManage; render();
      $('weekendReportListStatus').textContent = 'Все участники этой команды видят общий список.';
    } catch (error) { $('weekendReportListStatus').textContent = error.message; }
  }
  async function loadTeams() {
    const field = $('weekendReportTeamField'), select = $('weekendReportTeam');
    if (!isAdmin()) { field.hidden = true; return; }
    field.hidden = false;
    try {
      const data = await api('/api/team-management/users');
      teams = data.teams || [];
      if (!teams.some(item => String(item.name).toLowerCase() === String(config.team || '').toLowerCase()) && config.team)
        teams.push({ name: config.team, adminUsername: String(config.username).toLowerCase() });
      select.replaceChildren();
      if (!teams.length && config.team) teams.push({ name: config.team, adminUsername: String(config.username).toLowerCase() });
      for (const team of teams) select.append(new Option(team.name, team.name));
      if (config.team && teams.some(item => item.name === config.team)) select.value = config.team;
    } catch (error) { $('weekendReportListStatus').textContent = error.message; }
  }
  async function save(event) {
    event.preventDefault();
    const button = $('weekendReportSave'), status = $('weekendReportFormStatus');
    button.disabled = true; status.textContent = 'Сохраняем…';
    const body = JSON.stringify({ team: teamName(), dolphinProfile: $('weekendReportProfile').value,
      chatName: $('weekendReportChat').value, summary: $('weekendReportSummary').value });
    try {
      const data = await api(editing ? '/api/weekend-report/' + encodeURIComponent(editing) : '/api/weekend-report',
        { method: editing ? 'PATCH' : 'POST', body });
      if (editing) entries = entries.map(row => row.id === editing ? data.entry : row);
      else entries = [data.entry, ...entries];
      clearForm(); render(); $('weekendReportFormStatus').textContent = 'Запись сохранена и видна команде.';
    } catch (error) { status.textContent = error.message; }
    finally { button.disabled = false; }
  }
  async function deleteEntry(row) {
    if (!window.confirm('Удалить запись «' + row.chatName + '»?')) return;
    try { await api('/api/weekend-report/' + encodeURIComponent(row.id), { method: 'DELETE' });
      entries = entries.filter(item => item.id !== row.id); render(); $('weekendReportListStatus').textContent = 'Запись удалена.';
      if (editing === row.id) clearForm();
    } catch (error) { $('weekendReportListStatus').textContent = error.message; }
  }
  function start(options) {
    config = options; entries = []; canManage = false; teams = [];
    $('weekendReportForm').onsubmit = save; $('weekendReportCancel').onclick = clearForm;
    $('weekendReportRefresh').onclick = load; $('weekendReportTeam').onchange = () => { clearForm(); load(); };
    $('weekendReportListStatus').textContent = '';
    loadTeams().then(load).catch(error => { $('weekendReportListStatus').textContent = error.message; });
  }
  function stop() { config = null; entries = []; clearForm(); }
  window.HubWeekendReport = { start, stop, refresh: load };
})();
