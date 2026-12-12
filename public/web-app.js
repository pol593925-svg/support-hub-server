/* Browser entry point for Leads Hub. This file intentionally loads only work features. */
(() => {
  'use strict';
  const SERVER = location.origin;
  const $ = id => document.getElementById(id);
  let account = null, socket = null, scareTimer = 0, scareUrl = '';
  document.body.classList.add('terra', 'personal-desk');
  if ($('screenWatchNotice')) $('screenWatchNotice').textContent = 'Leads Hub · защищённое рабочее пространство';
  if ($('watchOverlay')) $('watchOverlay').remove();

  const browserIpc = {
    async invoke(name, payload) {
      if (name === 'auth-profile') {
        try {
          const saved = JSON.parse(localStorage.getItem('leads-hub-web-session') || 'null');
          return saved?.token ? { version: 'Web', profile: { username: saved.username } } : { version: 'Web' };
        } catch { return { version: 'Web' }; }
      }
      if (name === 'auth-session-read') {
        try { return JSON.parse(localStorage.getItem('leads-hub-web-session') || 'null'); } catch { return null; }
      }
      if (name === 'auth-save') {
        try { localStorage.setItem('leads-hub-web-session', JSON.stringify({ username: payload?.username, token: payload?.callsToken })); return { saved: true }; }
        catch { return { saved: false }; }
      }
      if (name === 'auth-forget') { localStorage.removeItem('leads-hub-web-session'); return { saved: true }; }
      return null;
    },
    send() { return undefined; }
  };

  function authHeaders() { return { Authorization: 'Bearer ' + account.token }; }
  async function loadTeams() {
    const select = $('authTeam');
    if (!select) return;
    try {
      const response = await fetch('/api/teams', { cache: 'no-store' });
      const result = await response.json();
      const teams = result.teams || [];
      select.replaceChildren(new Option('— Выбери команду —', ''));
      for (const team of teams) select.add(new Option(team.name, team.name));
      select.style.display = teams.length ? 'block' : 'none';
    } catch { select.style.display = 'none'; }
  }
  async function loadTeamRoster() {
    const box = $('hqContainer'); if (!box) return;
    try {
      const response = await fetch('/api/teams', { cache: 'no-store' }), data = await response.json();
      box.replaceChildren();
      for (const team of data.teams || []) {
        const column = document.createElement('section'); column.className = 'team-column';
        const heading = document.createElement('h4'); heading.textContent = '🏴 ' + team.name; column.append(heading);
        const list = document.createElement('ul'); list.className = 'team-list';
        for (const username of team.users || []) {
          const item = document.createElement('li'); item.dataset.nick = username;
          const dot = document.createElement('span'); dot.className = 'status-dot'; dot.title = (window.__leadOnlineUsers || []).some(name => name.toLowerCase() === username.toLowerCase()) ? 'В сети' : 'Не в сети';
          dot.classList.toggle('online', dot.title === 'В сети'); item.append(document.createTextNode(username + ' '), dot); list.append(item);
        }
        if (!list.children.length) { const empty = document.createElement('li'); empty.textContent = 'пусто'; list.append(empty); }
        column.append(list); box.append(column);
      }
      if (!box.children.length) box.textContent = 'Команд пока нет.';
    } catch { box.textContent = 'Не удалось загрузить состав команды.'; }
  }
  function setUser(username) {
    if ($('userNick')) $('userNick').value = username;
    localStorage.setItem('global_worker_nick', username);
    localStorage.setItem('support_hub_user', username);
    document.querySelectorAll('.tabs .tab-btn').forEach(button => {
      if (!['shift', 'leadsqueue', 'weekendreport', 'teamcalls', 'radio', 'donor', 'dating', 'hq', 'admin'].includes(button.dataset.tab)) button.hidden = true;
    });
    if (account?.role === 'admin') $('adminTabBtn').style.display = 'inline-block';
  }
  function startShift() {
    if (!account) return;
    const current = JSON.parse(localStorage.getItem('leads_hub_shift_state') || '{}');
    const active = Boolean(current.isWorking && current.startTimeMs);
    const start = active ? current.startTimeMs : 0;
    const count = active ? Number(current.count || 0) : 0;
    const startText = active ? current.startTimeStr : '';
    const state = { isWorking: active, startTimeMs: start, startTimeStr: startText, count };
    const update = () => {
      const seconds = Math.max(0, Math.floor((Date.now() - start) / 1000));
      $('timerDisplay').textContent = [Math.floor(seconds / 3600), Math.floor(seconds % 3600 / 60), seconds % 60].map(value => String(value).padStart(2, '0')).join(':');
    };
    const persist = () => localStorage.setItem('leads_hub_shift_state', JSON.stringify(state));
    const apply = active => {
      $('startBtn').hidden = active; $('startBtn').style.display = active ? 'none' : 'inline-block';
      $('stopBtn').hidden = !active; $('stopBtn').style.display = active ? 'inline-block' : 'none';
      $('counterBox').style.opacity = active ? '1' : '.5'; $('counterBox').style.pointerEvents = active ? 'auto' : 'none';
    };
    apply(state.isWorking); $('countDisplay').textContent = String(count); if (state.isWorking) update(); else $('timerDisplay').textContent = '00:00:00';
    if (window.__leadShiftTimer) clearInterval(window.__leadShiftTimer);
    if (state.isWorking) window.__leadShiftTimer = setInterval(update, 1000);
    $('startBtn').onclick = () => {
      if (state.isWorking) return;
      state.isWorking = true; state.startTimeMs = Date.now(); state.startTimeStr = new Date().toLocaleTimeString('ru-RU'); state.count = 0;
      $('countDisplay').textContent = '0'; apply(true); persist(); update(); window.__leadShiftTimer = setInterval(update, 1000);
    };
    $('stopBtn').onclick = async () => {
      if (!state.isWorking) return;
      state.isWorking = false; clearInterval(window.__leadShiftTimer); apply(false);
      const elapsed = Date.now() - state.startTimeMs, duration = `${Math.floor(elapsed / 3600000)} ч. ${Math.floor(elapsed % 3600000 / 60000)} мин.`;
      const report = `Отчёт по смене\nСотрудник: ${account.username}\nНачало: ${state.startTimeStr}\nКонец: ${new Date().toLocaleTimeString('ru-RU')}\nДлительность: ${duration}\nВзаимных лидов: ${state.count}`;
      $('reportBox').textContent = report; $('reportBox').style.display = 'block'; $('copyBtn').hidden = false; $('copyBtn').style.display = 'inline-block';
      try { await fetch('/api/events', { method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ user: account.username, type: 'shift', start: state.startTimeStr, duration, mutualLeads: state.count }) }); } catch {}
      localStorage.removeItem('leads_hub_shift_state');
    };
    $('addOneBtn').onclick = async () => {
      const number = $('leadNumberInput').value.trim(), sourceWebsite = $('leadSourceInput').value.trim(), note = $('leadNoteInput').value.trim();
      if (!state.isWorking) return;
      if (!number || !sourceWebsite) { $('leadStatus').textContent = 'Укажи номер лида и сайт, откуда он пришёл.'; return; }
      $('addOneBtn').disabled = true; $('leadStatus').textContent = 'Сохраняем…';
      try {
        await window.HubLeads.submitMutualLead({ number, sourceWebsite, note, requestId: crypto.randomUUID() });
        state.count++; $('countDisplay').textContent = String(state.count); persist();
        $('leadNumberInput').value = $('leadSourceInput').value = $('leadNoteInput').value = '';
        $('leadStatus').textContent = 'Взаимный лид добавлен.';
      } catch (error) { $('leadStatus').textContent = error.message; }
      finally { $('addOneBtn').disabled = false; }
    };
    $('resetShiftBtn').onclick = () => {
      if (window.__leadShiftTimer) clearInterval(window.__leadShiftTimer);
      state.isWorking = false; state.count = 0; localStorage.removeItem('leads_hub_shift_state');
      $('timerDisplay').textContent = '00:00:00'; $('countDisplay').textContent = '0'; $('reportBox').style.display = 'none'; $('copyBtn').hidden = true; $('copyBtn').style.display = 'none'; apply(false);
    };
    $('copyBtn').onclick = () => navigator.clipboard?.writeText($('reportBox').textContent);
  }
  function makeScareOverlay() {
    const overlay = document.createElement('div');
    overlay.id = 'webScareOverlay'; overlay.setAttribute('role', 'dialog'); overlay.setAttribute('aria-modal', 'true'); overlay.setAttribute('aria-label', 'Скример');
    overlay.innerHTML = '<button type="button" data-close aria-label="Закрыть">×</button><button type="button" data-sound hidden>🔊 Включить звук</button><img alt=""><audio src="moan.mp3" loop preload="auto"></audio>';
    Object.assign(overlay.style, { position: 'fixed', inset: '0', zIndex: '2147483647', display: 'none', background: '#000', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' });
    const image = overlay.querySelector('img'), audio = overlay.querySelector('audio'), sound = overlay.querySelector('[data-sound]'), closeButton = overlay.querySelector('[data-close]');
    Object.assign(image.style, { width: '100%', height: '100%', objectFit: 'contain' });
    Object.assign(closeButton.style, { position: 'absolute', top: '18px', right: '18px', zIndex: '1', width: '44px', height: '44px', border: '1px solid #aaa', borderRadius: '50%', background: '#171717', color: '#fff', fontSize: '24px', cursor: 'pointer' });
    Object.assign(sound.style, { position: 'absolute', left: '18px', top: '18px', zIndex: '1', padding: '12px 16px', border: '1px solid #aaa', borderRadius: '9px', background: '#171717', color: '#fff', cursor: 'pointer' });
    const close = () => { overlay.style.display = 'none'; image.removeAttribute('src'); audio.pause(); audio.currentTime = 0; sound.hidden = true; clearTimeout(scareTimer); document.removeEventListener('keydown', onEscape); };
    const onEscape = event => { if (event.key === 'Escape') close(); };
    overlay.addEventListener('click', close);
    closeButton.addEventListener('click', event => { event.stopPropagation(); close(); });
    sound.addEventListener('click', event => { event.stopPropagation(); audio.play().then(() => { sound.hidden = true; }).catch(() => {}); });
    document.body.append(overlay);
    return dataUrl => {
      if (!/^data:image\/(?:png|jpeg|webp|gif);base64,/.test(dataUrl || '')) return;
      image.src = dataUrl; overlay.style.display = 'flex'; document.addEventListener('keydown', onEscape);
      audio.currentTime = 0; sound.hidden = true; audio.play().catch(() => { sound.hidden = false; });
      clearTimeout(scareTimer); scareTimer = setTimeout(close, 15000);
    };
  }
  function bindScareTools() {
    const choose = $('adminScareFile'), preview = $('adminScarePreview'), button = $('adminScareBtn'), status = $('adminScareStatus'), target = $('adminScareTarget');
    if (!choose || !button) return;
    const scareSection = button.closest('.admin-section');
    if (scareSection) scareSection.hidden = account?.role !== 'admin' && account?.username.toLowerCase() !== 'fifflaren';
    const show = makeScareOverlay();
    choose.addEventListener('change', () => {
      const file = choose.files?.[0]; scareUrl = '';
      if (!file) return;
      if (!file.type.startsWith('image/') || file.size > 8 * 1024 * 1024) { status.textContent = 'Выбери изображение до 8 МБ.'; choose.value = ''; return; }
      const reader = new FileReader(); reader.onload = () => { scareUrl = String(reader.result || ''); preview.src = scareUrl; preview.style.display = 'block'; }; reader.readAsDataURL(file);
    });
    button.addEventListener('click', () => {
      if (!account || !['admin', 'fifflaren'].includes(account.role === 'admin' ? 'admin' : account.username.toLowerCase())) return;
      if (!socket?.connected) { status.textContent = 'Нет соединения с сервером.'; return; }
      if (!scareUrl) { status.textContent = 'Сначала выбери изображение.'; return; }
      const who = target?.value || 'all';
      if (!window.confirm(`Показать скример ${who === 'all' ? 'всем сотрудникам с открытым сайтом' : 'сотруднику ' + who}?`)) return;
      socket.emit('admin_scare', { token: account.token, target: who, dataUrl: scareUrl });
      status.textContent = 'Отправлено. Скример увидят пользователи с открытым сайтом.';
      choose.value = ''; preview.removeAttribute('src'); preview.style.display = 'none'; scareUrl = '';
    });
    socket?.on('show_scare', payload => show(payload?.dataUrl));
    (async () => {
      try {
        const response = await fetch('/api/teams', { cache: 'no-store' }), data = await response.json();
        const owner = account?.username.toLowerCase() === 'fifflaren';
        const teams = (data.teams || []).filter(team => owner || String(team.adminUsername || '').toLowerCase() === account?.username.toLowerCase() || String(team.name || '').toLowerCase() === account?.team.toLowerCase());
        const users = [...new Set(teams.flatMap(team => team.users || []))].sort((a, b) => a.localeCompare(b));
        target.replaceChildren(new Option(owner ? '🌍 Всем сотрудникам' : 'Выбери сотрудника', owner ? 'all' : ''));
        for (const username of users) target.add(new Option(username, username));
      } catch {}
    })();
  }
  async function enter(data) {
    account = { username: data.username, role: data.role || 'user', team: data.team || '', token: data.callsToken, server: SERVER, io, web: true };
    setUser(data.username);
    window.HubLeads.start(account);
    window.HubRadio?.start(account);
    window.HubTeamCallsApp?.start(account);
    window.HubDonor?.start(account);
    window.HubWeekendReport?.start(account);
    window.HubAdminDesk?.start({ username: account.username, role: account.role, token: account.token, server: SERVER });
    startShift();
    loadTeamRoster();
    socket?.disconnect(); socket = io(SERVER, { reconnectionAttempts: Infinity, transports: ['websocket', 'polling'] });
    window.HubAdminDesk?.subscribe(socket);
    socket.on('connect', () => { socket.emit('join_chat', { username: account.username, token: account.token }); window.HubLeads.subscribe(socket); });
    socket.on('update_chat_users', users => { window.__leadOnlineUsers = users || []; loadTeamRoster(); });
    socket.on('connect_error', () => { const el = $('leadQueueStatus'); if (el) el.textContent = 'Соединение с лентой прервано. Попробуй обновить страницу.'; });
    bindScareTools();
    $('logoutBtn')?.addEventListener('click', async () => { await window.HubLogin.signOut(); location.reload(); });
    document.dispatchEvent(new Event('hub:work-ready'));
  }

  document.addEventListener('DOMContentLoaded', () => {
    const tabs = document.querySelector('.tabs');
    tabs?.addEventListener('click', event => {
      const button = event.target.closest('.tab-btn[data-tab]');
      if (!button || button.hidden || button.style.display === 'none') return;
      const id = button.dataset.tab;
      tabs.querySelectorAll('.tab-btn').forEach(item => item.classList.toggle('active', item === button));
      document.querySelectorAll('.content').forEach(item => { item.classList.remove('active'); item.style.display = 'none'; });
      const page = $('tab-' + id);
      if (page) { page.classList.add('active'); page.style.display = 'flex'; }
      document.body.dataset.hubPage = id;
      if (id === 'leadsqueue') window.HubLeads?.loadQueue();
      if (id === 'teamcalls') window.HubTeamCallsApp?.refresh();
      if (id === 'admin') window.HubAdminDesk?.refresh();
      window.HubWorkspace?.refresh();
    });
    loadTeams();
    window.HubLogin.mount({ server: SERVER, ipc: browserIpc, onAuthenticated: enter });
  }, { once: true });
  window.addEventListener('pagehide', () => { socket?.disconnect(); window.HubTeamCallsApp?.stop(); window.HubRadio?.stop(); });
})();
