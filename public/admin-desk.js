/* Owner desk. Existing administrator controls are moved, never replaced or cloned. */
(function () {
  'use strict';

  const $ = id => document.getElementById(id);
  const tabs = [
    ['overview', 'Обзор', 'grid'], ['employees', 'Сотрудники', 'people'],
    ['access', 'Аккаунты', 'shield'], ['radio', 'Радио', 'radio'],
    ['cinema', 'Кино', 'film'], ['tools', 'Инструменты', 'sliders'],
    ['reports', 'Отчёты', 'chart']
  ];
  const paths = {
    grid: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
    people: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M16 3a4 4 0 0 1 0 8 M22 21v-2a4 4 0 0 0-3-3.87 M13 7a4 4 0 1 1-8 0a4 4 0 0 1 8 0',
    shield: 'M12 3 3 7v6c0 5 9 9 9 9s9-4 9-9V7z M8 12l3 3 5-6',
    phone: 'M5 3h5l2 5-3 2c1 3 2 4 5 5l2-3 5 2v5c0 3-6 2-10-1S2 7 3 4z',
    coin: 'M21 12a9 9 0 1 1-18 0a9 9 0 0 1 18 0 M12 6v12 M16 8H10a2 2 0 0 0 0 4h4a2 2 0 0 1 0 4H8',
    radio: 'M4 7a10 10 0 0 0 0 10 M7 9a6 6 0 0 0 0 6 M20 7a10 10 0 0 1 0 10 M17 9a6 6 0 0 1 0 6 M12 3v9 M9 21l3-9 3 9 M10 17h4',
    film: 'M3 4h18v16H3z M3 8h18 M8 4v4 M16 4v4 M8 20v-4 M16 20v-4 M3 16h18',
    sliders: 'M4 7h5 M13 7h7 M4 17h9 M17 17h3 M9 4v6 M13 14v6',
    chart: 'M4 3v18h17 M8 16v-4 M13 16V7 M18 16V4',
    network: 'M8 3h8v5H8z M3 16h6v5H3z M15 16h6v5h-6z M12 8v5 M6 16v-3h12v3',
    arrow: 'M4 12h16 M14 6l6 6-6 6',
    refresh: 'M20 7v5h-5 M4 17v-5h5 M6 6a8 8 0 0 1 13 3 M18 18a8 8 0 0 1-13-3',
    check: 'M4 12l5 5L20 6',
    monitor: 'M3 4h18v13H3z M12 17v4 M8 21h8',
    clock: 'M21 12a9 9 0 1 1-18 0a9 9 0 0 1 18 0 M12 6v6l4 2'
  };
  let session = null, root, currentTab = 'overview', owner = false, mounted = false;
  let epoch = 0, sequence = 0, activeFetch = null, refreshTimer = null, timer = null;
  let dashboard = null, state = 'idle', lastUpdated = null, socket = null, socketHandlers = [];
  const panes = new Map(), tabButtons = new Map();
  let structureDrawer = null;

  function node(tag, text, className) {
    const element = document.createElement(tag);
    if (text !== undefined) element.textContent = text;
    if (className) element.className = className;
    return element;
  }
  function icon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none'); svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.65'); svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round'); svg.setAttribute('aria-hidden', 'true');
    svg.classList.add('ad-icon');
    const path = document.createElementNS(svg.namespaceURI, 'path');
    path.setAttribute('d', paths[name] || paths.grid); svg.append(path); return svg;
  }
  function button(label, handler, options = {}) {
    const result = node('button', undefined, 'ad-button' + (options.className ? ' ' + options.className : ''));
    result.type = 'button';
    if (options.id) result.id = options.id;
    if (options.action) result.dataset.adminAction = options.action;
    if (options.icon) result.append(icon(options.icon));
    result.append(node('span', label));
    result.addEventListener('click', handler);
    return result;
  }
  function message(text, isError = false) {
    if (!$('adminDeskStatus')) return;
    $('adminDeskStatus').textContent = text;
    $('adminDeskStatus').classList.toggle('is-error', isError);
  }
  function isVisible(element) {
    return !!element && !element.hidden && !element.disabled && element.style.display !== 'none';
  }
  function originalButton(id) {
    const target = $(id);
    if (!isVisible(target)) return false;
    target.click(); return true;
  }
  async function access() {
    if (!owner) return false;
    message('Проверяем права доступа…');
    try {
      if (!owner || !session) return false;
      open('access');
      message(''); return true;
    } catch (error) { message(error.message || 'Не удалось открыть управление доступами.', true); return false; }
  }
  function launch(kind) {
    let opened = false;
    if (kind === 'radio') opened = originalButton('radioTabButton');
    else if (kind === 'cinema') opened = originalButton('cinemaButton');
    else if (kind === 'devices') opened = originalButton('adminOpenOfficeDevices');
    if (!opened) message('Этот раздел ещё не готов. Проверь подключение и повтори.', true);
    return opened;
  }
  function panelHead(title, description, action) {
    const head = node('div', undefined, 'ad-panel-head');
    const copy = node('div'); copy.append(node('h2', title), node('p', description)); head.append(copy);
    if (action) head.append(action); return head;
  }
  function empty(text) {
    const element = node('div', undefined, 'ad-empty');
    element.append(icon('clock'), node('p', text)); return element;
  }
  function card(title, description, content, action) {
    const result = node('section', undefined, 'ad-panel'); result.append(panelHead(title, description, action));
    if (content) result.append(content); return result;
  }
  function stat(label, key, symbol, hint, featured = false) {
    const result = node('div', undefined, 'ad-stat' + (featured ? ' ad-stat-featured' : ''));
    const copy = node('div', undefined, 'ad-stat-copy');
    const value = node('strong', '—'); value.dataset.adminStat = key;
    const note = node('span', hint, 'ad-stat-note'); note.dataset.adminStatNote = key;
    copy.append(node('span', label, 'ad-stat-label'), value, note);
    const artwork = node('span', undefined, 'ad-stat-icon'); artwork.append(icon(symbol));
    result.append(copy, artwork); return result;
  }
  function ownerOnly(element) { element.dataset.adminOwner = 'true'; return element; }
  function makeStructureDrawer() {
    const backdrop = node('div', undefined, 'ad-tree-backdrop'); backdrop.hidden = true;
    backdrop.addEventListener('click', event => { if (event.target === backdrop) closeStructure(); });
    const drawer = node('aside', undefined, 'ad-tree-drawer'); drawer.setAttribute('role', 'dialog');
    drawer.setAttribute('aria-modal', 'true'); drawer.setAttribute('aria-labelledby', 'adminDeskTreeTitle');
    const head = node('header', undefined, 'ad-tree-head');
    const title = node('div'); title.append(node('span', 'КОМАНДЫ И ДОСТУПЫ', 'ad-eyebrow'), node('h2', 'Структура', '')); title.lastChild.id = 'adminDeskTreeTitle';
    const close = button('Закрыть', closeStructure, {icon: 'check', className: 'ad-tree-close'}); close.setAttribute('aria-label', 'Закрыть структуру');
    head.append(title, close);
    const status = node('p', 'Загружаем команды…', 'ad-tree-status'); status.id = 'adminDeskTreeStatus'; status.setAttribute('role', 'status');
    const tree = node('div', undefined, 'ad-tree-list'); tree.id = 'adminDeskTreeList';
    drawer.append(head, status, tree); backdrop.append(drawer); root.append(backdrop); structureDrawer = backdrop;
    document.addEventListener('keydown', event => { if (event.key === 'Escape' && !structureDrawer?.hidden) closeStructure(); });
  }
  function closeStructure() {
    if (!structureDrawer) return;
    structureDrawer.hidden = true;
    $('adminDeskStructure')?.setAttribute('aria-expanded', 'false');
    $('adminDeskStructure')?.focus();
  }
  function renderStructure(data) {
    const list = $('adminDeskTreeList'); list.replaceChildren();
    const people = Array.isArray(data.users) ? data.users : [];
    const teams = Array.isArray(data.teams) ? data.teams : [];
    const admins = people.filter(person => person.role === 'admin').sort((a, b) => a.username.localeCompare(b.username));
    if (!admins.length) list.append(empty('Администраторы пока не добавлены.'));
    for (const admin of admins) {
      const username = String(admin.username || '');
      const managedTeams = teams.filter(team => String(team.adminUsername || team.name || '').toLowerCase() === username.toLowerCase());
      const teamNames = new Set(managedTeams.map(team => String(team.name || '')).filter(Boolean));
      if (!teamNames.size && admin.team) teamNames.add(String(admin.team));
      const members = people.filter(person => person.role !== 'admin' && teamNames.has(String(person.team || '')));
      const branch = node('details', undefined, 'ad-tree-admin'); branch.open = !!data.owner;
      const summary = node('summary', undefined, 'ad-tree-summary'); summary.append(avatar(username), node('strong', username));
      summary.append(node('span', managedTeams.length + ' команд' + (managedTeams.length === 1 ? 'а' : ''), 'ad-tree-count'));
      branch.append(summary);
      const nested = node('div', undefined, 'ad-tree-branches');
      if (!managedTeams.length) {
        const team = node('section', undefined, 'ad-tree-team'); team.append(node('div', 'Команда ' + (admin.team || username), 'ad-tree-team-name'));
        team.append(node('p', 'В команде пока нет сотрудников.', 'ad-tree-empty')); nested.append(team);
      } else for (const teamInfo of managedTeams) {
        const teamName = String(teamInfo.name || 'Команда');
        const team = node('section', undefined, 'ad-tree-team');
        const title = node('div', undefined, 'ad-tree-team-title'); title.append(node('strong', teamName), node('span', String(members.filter(person => String(person.team || '') === teamName).length), 'ad-tree-count'));
        team.append(title);
        const teamMembers = members.filter(person => String(person.team || '') === teamName);
        if (!teamMembers.length) team.append(node('p', 'В команде пока нет сотрудников.', 'ad-tree-empty'));
        else {
          const memberList = node('ul', undefined, 'ad-tree-members');
          for (const person of teamMembers) { const item = node('li'); item.append(avatar(person.username), node('span', person.username)); memberList.append(item); }
          team.append(memberList);
        }
        nested.append(team);
      }
      branch.append(nested); list.append(branch);
    }
    const staffCount = people.filter(person => person.role !== 'admin').length;
    $('adminDeskTreeStatus').textContent = admins.length + ' администратор' + (admins.length === 1 ? '' : admins.length < 5 ? 'а' : 'ов') + ' · ' + staffCount + ' сотрудников';
  }
  async function openStructure() {
    if (!session || session.role !== 'admin' || !structureDrawer) return;
    structureDrawer.hidden = false; $('adminDeskStructure')?.setAttribute('aria-expanded', 'true'); $('adminDeskTreeStatus').textContent = 'Загружаем команды…';
    $('adminDeskTreeList').replaceChildren(); structureDrawer.querySelector('.ad-tree-close')?.focus();
    try {
      const captured = session;
      const response = await fetch(String(captured.server || '').replace(/\/$/, '') + '/api/team-management/users', {
        headers: {Authorization: 'Bearer ' + captured.token}, cache: 'no-store', signal: AbortSignal.timeout(12000)
      });
      const data = await response.json();
      if (captured !== session) return;
      if (!response.ok || !data.success) throw new Error(data.message || 'Не удалось загрузить структуру команды.');
      renderStructure(data);
    } catch (error) {
      $('adminDeskTreeStatus').textContent = error.message || 'Не удалось загрузить структуру команды.';
    }
  }
  async function loadTeamManagers() {
    const select = $('adminDeskTeamManager');
    if (!owner || !session) return;
    const captured = session;
    try {
      const response = await fetch(String(captured.server || '').replace(/\/$/, '') + '/api/team-management/users', {
        headers: {Authorization: 'Bearer ' + captured.token}, cache: 'no-store', signal: AbortSignal.timeout(12000)
      });
      const data = await response.json();
      if (captured !== session) return;
      if (!response.ok || !data.success) throw new Error(data.message || 'Не удалось загрузить администраторов.');
      if (select) select.replaceChildren();
      const activeAdmins = (data.users || []).filter(user => user.role === 'admin');
      if (select && !activeAdmins.length) select.append(new Option('Сначала назначь администратора', ''));
      for (const admin of activeAdmins) {
        const owned = (data.teams || []).filter(team => String(team.adminUsername || team.name).toLowerCase() === String(admin.username).toLowerCase());
        if (select) select.append(new Option(admin.username + (owned.length ? ' · команд: ' + owned.length : ''), admin.username));
      }
      const personSelect = $('adminDeskRoleUser');
      personSelect?.replaceChildren(new Option('Выбери сотрудника', ''));
      for (const person of (data.users || []).filter(user => user.username.toLowerCase() !== 'fifflaren').sort((a, b) => a.username.localeCompare(b.username))) {
        const option = new Option(person.username + ' · ' + (person.team || 'без команды') + ' · ' + person.role, person.username);
        option.dataset.role = person.role; personSelect?.add(option);
      }
      $('adminDeskTeamManagerStatus').textContent = 'Выбери администратора, который будет видеть заявки этой команды.';
    } catch (error) {
      $('adminDeskTeamManagerStatus').textContent = error.message || 'Не удалось загрузить администраторов.';
    }
  }
  async function createTeam(event) {
    event.preventDefault();
    const form = $('adminDeskTeamForm'), submit = form?.querySelector('[type="submit"]');
    const status = $('adminDeskTeamManagerStatus');
    if (!owner || !session || !form || !submit) return;
    const name = $('adminDeskTeamName').value.trim(), adminUsername = $('adminDeskTeamManager').value;
    if (!name || !adminUsername) { status.textContent = 'Укажи название и администратора команды.'; return; }
    submit.disabled = true; status.textContent = 'Создаём команду…';
    try {
      const response = await fetch(String(session.server || '').replace(/\/$/, '') + '/api/team-management/teams', {
        method: 'POST', headers: {Authorization: 'Bearer ' + session.token, 'Content-Type': 'application/json'},
        body: JSON.stringify({name, adminUsername}), signal: AbortSignal.timeout(12000)
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || 'Не удалось создать команду.');
      $('adminDeskTeamName').value = '';
      status.textContent = 'Команда «' + data.team.name + '» создана и назначена администратору ' + data.team.adminUsername + '.';
      loadTeamManagers(); window.loadAdminUsers?.();
      if (!structureDrawer?.hidden) openStructure();
    } catch (error) { status.textContent = error.message || 'Не удалось создать команду.'; }
    finally { submit.disabled = false; }
  }
  function makeTeamForm() {
    const panel = node('section', undefined, 'ad-panel ad-team-create');
    panel.append(panelHead('Создать команду вручную', 'Укажи название и администратора, которому будут приходить заявки команды.'));
    const form = node('form', undefined, 'ad-team-create-form'); form.id = 'adminDeskTeamForm';
    const nameLabel = node('label', 'Название команды'); nameLabel.htmlFor = 'adminDeskTeamName';
    const name = node('input'); name.id = 'adminDeskTeamName'; name.name = 'teamName'; name.maxLength = 60; name.placeholder = 'Например, Команда Север'; name.required = true;
    const managerLabel = node('label', 'Администратор'); managerLabel.htmlFor = 'adminDeskTeamManager';
    const manager = node('select'); manager.id = 'adminDeskTeamManager'; manager.name = 'adminUsername'; manager.required = true;
    const submit = node('button', 'Создать команду', 'ad-button ad-primary'); submit.type = 'submit';
    const status = node('p', 'Загружаем администраторов…', 'ad-team-create-status'); status.id = 'adminDeskTeamManagerStatus'; status.setAttribute('role', 'status');
    form.append(nameLabel, name, managerLabel, manager, submit); form.addEventListener('submit', createTeam);
    panel.append(form, status); return ownerOnly(panel);
  }
  async function changeRole(event) {
    event.preventDefault();
    const username = $('adminDeskRoleUser')?.value, role = $('adminDeskRoleValue')?.value;
    const status = $('adminDeskRoleStatus'), submit = $('adminDeskRoleForm')?.querySelector('[type="submit"]');
    if (!owner || !session || !username || !submit) { if (status) status.textContent = 'Выбери сотрудника и роль.'; return; }
    if (role === 'user' && $('adminDeskRoleUser').selectedOptions[0]?.textContent.includes('· admin') &&
        !window.confirm('Снять роль администратора? Его команды и сотрудники будут переведены к Fifflaren.')) return;
    submit.disabled = true; status.textContent = 'Сохраняем роль…';
    try {
      const response = await fetch(String(session.server || '').replace(/\/$/, '') + '/api/team-management/users/' + encodeURIComponent(username) + '/role', {
        method: 'PATCH', headers: { Authorization: 'Bearer ' + session.token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ role }), signal: AbortSignal.timeout(12000)
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || 'Не удалось изменить роль.');
      status.textContent = role === 'admin' ? 'Назначен администратором. Команда «' + data.user.team + '» доступна при регистрации.' :
        role === 'head' ? 'Назначен head: доступны все командные созвоны и «ТЛОВ».' : 'Назначен сотрудником.';
      loadTeamManagers();
      if (!structureDrawer?.hidden) openStructure();
    } catch (error) { status.textContent = error.message || 'Не удалось изменить роль.'; }
    finally { submit.disabled = false; }
  }
  function makeRoleForm() {
    const panel = node('section', undefined, 'ad-panel ad-team-create');
    panel.append(panelHead('Назначить роль сотруднику', 'Новый аккаунт сначала регистрируется, затем здесь ему можно выдать доступ.'));
    const form = node('form', undefined, 'ad-team-create-form'); form.id = 'adminDeskRoleForm';
    const personLabel = node('label', 'Сотрудник'); personLabel.htmlFor = 'adminDeskRoleUser';
    const person = node('select'); person.id = 'adminDeskRoleUser'; person.required = true; person.append(new Option('Загружаем сотрудников…', ''));
    const roleLabel = node('label', 'Роль'); roleLabel.htmlFor = 'adminDeskRoleValue';
    const role = node('select'); role.id = 'adminDeskRoleValue'; role.required = true;
    role.append(new Option('Сотрудник · только своя команда', 'user'), new Option('Администратор · своя команда и новые регистрации', 'admin'), new Option('Head · все созвоны и «ТЛОВ»', 'head'));
    person.onchange = () => { const selectedRole = person.selectedOptions[0]?.dataset.role; if (selectedRole) role.value = selectedRole; };
    const submit = node('button', 'Сохранить роль', 'ad-button ad-primary'); submit.type = 'submit';
    const status = node('p', 'Загружаем сотрудников…', 'ad-team-create-status'); status.id = 'adminDeskRoleStatus'; status.setAttribute('role', 'status');
    form.append(personLabel, person, roleLabel, role, submit); form.addEventListener('submit', changeRole);
    panel.append(form, status); return ownerOnly(panel);
  }
  function makeOverview() {
    const pane = panes.get('overview');
    const stats = node('div', undefined, 'ad-stats');
    stats.append(stat('Заявки по номерам и сайтам', 'pendingNetwork', 'network', 'Ожидают решения'),
      stat('Сотрудники онлайн', 'onlineEmployees', 'people', 'Подключены к Leads Hub', true));
    const grid = node('div', undefined, 'ad-overview-grid');
    const queue = node('div', undefined, 'ad-requests'); queue.id = 'adminDeskRequests';
    const requestsPanel = card('Требуют решения', 'Запросы номеров и сайтов', queue,
      button('Открыть канбан', () => window.HubLeads?.open(), {icon: 'arrow', className: 'ad-link'}));
    const queueFooter = node('div', undefined, 'ad-panel-foot');
    const freshness = node('span', 'Ожидаем данные', 'ad-badge'); freshness.id = 'adminDeskFreshness';
    const queueNote = node('span', 'Список обновляется автоматически'); queueNote.id = 'adminDeskRequestNote';
    queueFooter.append(queueNote, freshness); requestsPanel.append(queueFooter);
    const staff = node('div', undefined, 'ad-staff'); staff.id = 'adminDeskStaff';
    const staffPanel = card('Команда сейчас', 'Сотрудники и работа с лидами', staff, button('Все сотрудники', () => open('employees'), {icon: 'arrow', className: 'ad-link'}));
    const staffFooter = node('div', undefined, 'ad-panel-foot');
    const staffNote = node('span', 'Доступ можно выдать каждому отдельно'); staffNote.id = 'adminDeskStaffNote';
    staffFooter.append(staffNote, button('Настроить', access, {icon: 'arrow', action: 'access', className: 'ad-link'}));
    staffPanel.append(staffFooter);
    const main = node('div', undefined, 'ad-overview-main'); main.append(requestsPanel, staffPanel);
    const aside = node('aside', undefined, 'ad-overview-aside');
    function shortcut(title, description, symbol, label, handler, action, featured = false) {
      const box = node('section', undefined, 'ad-shortcut' + (featured ? ' ad-shortcut-featured' : ''));
      const head = node('div', undefined, 'ad-shortcut-head'); head.append(node('h2', title), icon(symbol));
      box.append(head, node('p', description), button(label, handler, {icon: 'arrow', action, className: featured ? 'ad-primary' : ''}));
      return box;
    }
    aside.append(
      shortcut('Аккаунты команды', 'Управляй аккаунтами сотрудников и рабочими браузерами.', 'shield', 'Открыть аккаунты', access, 'access'),
      shortcut('Радио команды', 'Медиатека, очередь сотрудников и управление общим эфиром.', 'radio', 'Открыть радио', () => launch('radio'), 'radio', true)
    );
    grid.append(main, aside);
    pane.append(stats, grid);
  }
  function makeLaunchPane(id, title, description, symbol, label, handler) {
    const hero = node('section', undefined, 'ad-launch');
    const artwork = node('span', undefined, 'ad-launch-icon'); artwork.append(icon(symbol));
    const text = node('div', undefined, 'ad-launch-copy');
    text.append(node('span', 'РАБОЧИЙ РАЗДЕЛ', 'ad-eyebrow'), node('h2', title), node('p', description));
    hero.append(artwork, text, button(label, handler, {action: id, icon: 'arrow', className: 'ad-primary'}));
    panes.get(id).append(hero);
  }
  function sectionGroup(id, title, description) {
    const pane = panes.get(id);
    const existing = pane.querySelector('.ad-section-grid');
    if (existing) return existing;
    const heading = node('div', undefined, 'ad-section-title');
    heading.append(node('h2', title), node('p', description));
    const grid = node('div', undefined, 'ad-section-grid'); pane.append(heading, grid); return grid;
  }
  function mount() {
    if (mounted) return true;
    const host = $('tab-admin'), old = host?.querySelector(':scope > .admin-card');
    if (!host || !old) return false;
    // Preserve the original node identities: several controls have listeners and inline handlers.
    const originalChildren = [...old.children];
    root = node('div', undefined, 'admin-desk'); root.id = 'adminDesk';
    const heading = node('header', undefined, 'ad-heading');
    const copy = node('div');
    copy.append(node('span', 'РАБОЧЕЕ ПРОСТРАНСТВО / УПРАВЛЕНИЕ', 'ad-eyebrow'), node('h1', 'Обзор команды'),
      node('p', 'Обращения, сотрудники и решения — в одном месте.'));
    const actions = node('div', undefined, 'ad-heading-actions');
    const ownerLabel = ownerOnly(node('span', 'Только для владельца', 'ad-owner-label'));
    actions.append(button('Канбан', () => window.HubLeads?.open(), {icon: 'network'}), button('Структура', openStructure, {id: 'adminDeskStructure', icon: 'people'}), ownerLabel, ownerOnly(button('Обновить', () => refresh(), {id: 'adminDeskRefresh', icon: 'refresh'})),
      ownerOnly(button('Управление доступами', access, {id: 'adminDeskManageAccess', action: 'access', icon: 'shield', className: 'ad-primary'})));
    heading.append(copy, actions);
    const rail = node('aside', undefined, 'ad-rail');
    const monogram = node('span', 'fi', 'ad-rail-brand'); monogram.setAttribute('aria-hidden', 'true');
    const nav = node('div', undefined, 'ad-tabs'); nav.setAttribute('role', 'tablist'); nav.setAttribute('aria-label', 'Администрирование'); nav.setAttribute('aria-orientation', 'vertical');
    rail.append(monogram, nav);
    for (const [id, label, symbol] of tabs) {
      const target = node('section', undefined, 'ad-pane');
      target.id = 'adminDeskPane-' + id; target.dataset.adminPanel = id;
      target.setAttribute('role', 'tabpanel'); target.setAttribute('aria-labelledby', 'adminDeskTab-' + id);
      target.hidden = true; panes.set(id, target);
      const tab = button(label, () => open(id), {icon: symbol, className: 'ad-tab'});
      tab.id = 'adminDeskTab-' + id; tab.dataset.adminPane = id;
      tab.setAttribute('role', 'tab'); tab.setAttribute('aria-controls', target.id);
      tab.setAttribute('aria-selected', 'false'); tab.tabIndex = -1;
      tabButtons.set(id, tab); nav.append(tab);
    }
    nav.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
      const items = [...tabButtons.values()].filter(item => !item.hidden);
      const at = items.indexOf(document.activeElement); if (at < 0) return;
      event.preventDefault();
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (at + (['ArrowRight', 'ArrowDown'].includes(event.key) ? 1 : -1) + items.length) % items.length;
      open(items[next].dataset.adminPane); items[next].focus();
    });
    const status = node('p', '', 'ad-status'); status.id = 'adminDeskStatus'; status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
    root.append(rail, heading, status, ...panes.values());
    makeStructureDrawer();
    makeOverview();
    makeLaunchPane('access', 'Аккаунты и рабочие браузеры', 'Управляй аккаунтами сотрудников и запросами для рабочих сайтов.', 'shield', 'Открыть аккаунты', access);
    makeLaunchPane('radio', 'Командное радио', 'Общая очередь, медиатека и управление эфиром. Откроется действующий пульт радио с текущими треками.', 'radio', 'Открыть радио', () => launch('radio'));
    makeLaunchPane('cinema', 'Кинотеатр команды', 'Фильмы, расписание и настройки кинозала доступны в существующем пульте. Воспроизведение продолжится с текущего момента.', 'film', 'Открыть кинозал', () => launch('cinema'));
    const employeeGrid = sectionGroup('employees', 'Сотрудники Fifflaren', 'Участники команды и доступная техника.');
    const accessGrid = sectionGroup('access', 'Аккаунты и рабочие браузеры', 'Действия с аккаунтами и запросы сотрудникам.');
    const toolsGrid = sectionGroup('tools', 'Инструменты управления', 'Уведомления, справочник, задачи и игровые начисления.');
    const reportsGrid = sectionGroup('reports', 'Отчёты и события', 'Показатели сотрудников, история и результаты запросов.');
    employeeGrid.prepend(makeRoleForm(), makeTeamForm());
    for (const child of originalChildren) {
      if (child.tagName === 'H3') { child.hidden = true; old.append(child); continue; }
      if (child.id === 'adminOpenOfficeDevices') {
        const deviceCard = node('section', undefined, 'ad-device-card');
        deviceCard.append(icon('monitor'), node('h3', 'Техника команды'), node('p', 'Компьютеры сотрудников и их состояние.'), child);
        child.dataset.adminAction = 'devices'; child.classList.add('ad-original-button'); employeeGrid.append(deviceCard); continue;
      }
      if (child.id === 'ownerAccess') { accessGrid.append(child); continue; }
      if (child.querySelector('#adminTeamName, #adminTeamAddBtn')) { child.hidden = true; old.append(child); continue; }
      if (child.querySelector('#adminUsersList')) { employeeGrid.append(child); continue; }
      if (child.querySelector('#adminStatsBox, #adminEventsBox, #adminDnoBox, #adminShotsBox')) { reportsGrid.append(child); continue; }
      toolsGrid.append(child);
    }
    // Retain the old wrapper for compatibility with any code that references it.
    old.classList.add('ad-legacy-wrapper'); old.hidden = true;
    host.prepend(root);
    $('adminTabBtn')?.addEventListener('click', () => { if (owner) refresh(); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden && isActive() && owner) refresh(); });
    mounted = true; return true;
  }
  function setOwnerUI() {
    if (!root) return;
    root.querySelectorAll('[data-admin-owner]').forEach(item => { item.hidden = !owner; });
    for (const id of ['overview', 'access']) tabButtons.get(id).hidden = !owner;
    root.dataset.owner = owner ? 'true' : 'false';
  }
  function open(id = 'overview') {
    if (!session || session.role !== 'admin' || !mount()) return false;
    if (!panes.has(id) || ((!owner) && ['overview', 'access'].includes(id))) id = 'employees';
    currentTab = id;
    for (const [key, pane] of panes) pane.hidden = key !== id;
    for (const [key, tab] of tabButtons) {
      tab.classList.toggle('active', key === id); tab.setAttribute('aria-selected', key === id ? 'true' : 'false'); tab.tabIndex = key === id ? 0 : -1;
    }
    if (owner && id === 'employees') loadTeamManagers();
    if (owner && id === 'overview' && (!lastUpdated || Date.now() - lastUpdated > 15000)) refresh();
    return true;
  }
  const finite = value => typeof value === 'number' && Number.isFinite(value) && value >= 0;
  const count = value => finite(value) ? value.toLocaleString('ru-RU') : '—';
  function stamp(value) {
    const parsed = new Date(value); if (!Number.isFinite(parsed.getTime())) return '';
    return parsed.toLocaleString('ru-RU', {day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'});
  }
  function avatar(username, number = 0) {
    return node('span', String(username || '?').trim().slice(0, 1).toUpperCase() || '?', 'ad-avatar ad-tone-' + (number % 4));
  }
  function requestRow(request, index) {
    const details = ['Сеть компании', 'network', 'ad-badge-amber'];
    const row = node('article', undefined, 'ad-request'); row.dataset.adminRequest = String(request.id || '');
    const artwork = node('span', undefined, 'ad-request-icon'); artwork.append(icon(details[1]));
    const text = node('div', undefined, 'ad-request-body');
    const title = request.title || 'Заявка сотрудника';
    const byline = node('div', undefined, 'ad-byline');
    byline.append(avatar(request.username, index), node('span', request.username || 'Сотрудник'));
    const createdAt = stamp(request.createdAt); if (createdAt) byline.append(node('span', '·'), node('time', createdAt));
    text.append(node('span', details[0], 'ad-badge ' + details[2]), node('h3', title), byline);
    const action = button('Открыть', () => originalButton('networkTabBtn'), {className: 'ad-request-action'});
    action.dataset.requestKind = 'network'; row.append(artwork, text, action); return row;
  }
  function renderQueue(id, filter = () => true) {
    const list = $(id); if (!list) return; list.replaceChildren();
    if (state === 'loading' && !dashboard) { list.append(empty('Загружаем заявки…')); return; }
    if (state === 'error' || !dashboard) { list.append(empty('Заявки недоступны. Нажми «Обновить», чтобы повторить.')); return; }
    if (!Array.isArray(dashboard.requests)) { list.append(empty('Сервер не вернул список заявок.')); return; }
    const source = dashboard.requests.filter(filter), requests = id === 'adminDeskRequests' ? source.slice(0, 3) : source;
    if (!requests.length) {
      const stats = dashboard.stats || {}, expected = stats.pendingNetwork || 0;
      list.append(empty(expected > 0 ? 'Эти заявки не попали в последние записи сводки. Открой полный список выше.' : 'Заявок, ожидающих решения, нет.')); return;
    }
    requests.forEach((request, index) => list.append(requestRow(request, index)));
  }
  function render() {
    if (!root) return;
    const data = dashboard?.stats || {};
    for (const element of root.querySelectorAll('[data-admin-stat]')) element.textContent = state === 'error' ? '—' : count(data[element.dataset.adminStat]);
    const onlineNote = root.querySelector('[data-admin-stat-note="onlineEmployees"]');
    onlineNote.textContent = state !== 'error' && finite(data.totalEmployees) ? 'Из ' + count(data.totalEmployees) + ' сотрудников' : 'Подключены к Leads Hub';
    renderQueue('adminDeskRequests', row => row.kind === 'network');
    const staff = $('adminDeskStaff'); staff.replaceChildren();
    if (state === 'loading' && !dashboard) staff.append(empty('Загружаем сотрудников…'));
    else if (state === 'error' || !dashboard) staff.append(empty('Статусы сотрудников недоступны.'));
    else if (!Array.isArray(dashboard.employees)) staff.append(empty('Сервер не вернул список сотрудников.'));
    else if (!dashboard.employees.length) staff.append(empty('Сотрудники пока не добавлены.'));
    else dashboard.employees.slice(0, 4).forEach((employee, index) => {
      const row = node('div', undefined, 'ad-staff-row'); row.append(avatar(employee.username, index));
      const person = node('div', undefined, 'ad-person');
      person.append(node('b', employee.username || 'Сотрудник'), node('small', String(employee.username || '').toLowerCase() === 'fifflaren' ? 'Владелец Leads Hub' : 'Участник команды'));
      const online = employee.online === true;
      row.append(person, node('span', typeof employee.online !== 'boolean' ? 'Статус неизвестен' : online ? 'В сети' : 'Не в сети', 'ad-badge' + (online ? ' ad-badge-green' : ''))); staff.append(row);
    });
    const shownStaff = state === 'ready' && Array.isArray(dashboard?.employees) ? Math.min(4, dashboard.employees.length) : 0;
    $('adminDeskStaffNote').textContent = shownStaff && finite(data.totalEmployees) ? 'Показаны ' + shownStaff + ' из ' + count(data.totalEmployees) + ' сотрудников' : 'Доступ можно выдать каждому отдельно';
    const shownRequests = state === 'ready' && Array.isArray(dashboard?.requests) ? Math.min(3, dashboard.requests.length) : 0;
    const pendingKeys = ['pendingNetwork'];
    const totalRequests = pendingKeys.every(key => finite(data[key])) ? pendingKeys.reduce((sum, key) => sum + data[key], 0) : null;
    $('adminDeskRequestNote').textContent = shownRequests && totalRequests > shownRequests ? 'Последние ' + shownRequests + ' из ' + count(totalRequests) + ' заявок' : 'Список обновляется автоматически';
    const fresh = $('adminDeskFreshness'); fresh.classList.toggle('ad-badge-green', state === 'ready');
    fresh.textContent = state === 'loading' ? 'Обновляем…' : state === 'error' ? 'Нет данных' : state === 'ready' ? 'Обновлено в ' + new Date(lastUpdated).toLocaleTimeString('ru-RU', {hour: '2-digit', minute: '2-digit'}) : 'Ожидаем данные';
    $('adminDeskRefresh').disabled = state === 'loading';
  }
  function isActive() { return $('tab-admin')?.classList.contains('active') || $('tab-admin')?.style.display === 'flex'; }
  async function refresh() {
    if (!owner || !session || !mounted || document.hidden) return false;
    if (activeFetch) return activeFetch.promise;
    const captured = session, identity = epoch, seq = ++sequence, controller = new AbortController();
    state = 'loading'; render(); message('');
    const promise = (async () => {
      const timeout = setTimeout(() => controller.abort(), 12000);
      try {
        const response = await fetch(String(captured.server || '').replace(/\/$/, '') + '/api/owner/dashboard', {headers: {Authorization: 'Bearer ' + captured.token}, cache: 'no-store', signal: controller.signal});
        const body = await response.json();
        if (!response.ok || body.success !== true) throw new Error(body.error || body.message || 'Не удалось загрузить панель. Попробуй обновить.');
        if (body.isOwner !== true) throw new Error('Панель владельца недоступна для этого аккаунта.');
        if (identity !== epoch || captured !== session || seq !== sequence) return false;
        dashboard = body; state = 'ready'; lastUpdated = Date.now(); render(); return true;
      } catch (error) {
        if (identity !== epoch || captured !== session || seq !== sequence) return false;
        dashboard = null; lastUpdated = null; state = 'error'; render();
        message(error.name === 'AbortError' ? 'Сервер не ответил вовремя. Проверь подключение и нажми «Обновить».' : error.message || 'Не удалось загрузить данные.', true);
        return false;
      } finally {
        clearTimeout(timeout); if (identity === epoch && seq === sequence) activeFetch = null;
      }
    })();
    activeFetch = {promise, controller}; return promise;
  }
  function scheduleRefresh() {
    if (!owner) return; clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => { if (isActive() && !document.hidden) refresh(); }, 400);
  }
  function subscribe(next) {
    if (socket && typeof socket.off === 'function') socketHandlers.forEach(([event, handler]) => socket.off(event, handler));
    socketHandlers = []; socket = next;
    if (!socket?.on) return;
    for (const event of ['connect', 'update_chat_users']) {
      const handler = scheduleRefresh; socket.on(event, handler); socketHandlers.push([event, handler]);
    }
  }
  function stop() {
    epoch++; sequence++; clearInterval(timer); clearTimeout(refreshTimer); activeFetch?.controller.abort(); activeFetch = null;
    session = null; owner = false; dashboard = null; lastUpdated = null; state = 'idle'; subscribe(null);
    if (mounted) { setOwnerUI(); render(); root.hidden = true; }
  }
  function start(config) {
    stop();
    if (!config || config.role !== 'admin' || !config.username || !config.token) return false;
    session = config; owner = String(config.username).trim().toLowerCase() === 'fifflaren';
    if (!mount()) return false;
    root.hidden = false; setOwnerUI(); open(owner ? 'overview' : 'employees');
    if (owner) {
      refresh(); timer = setInterval(() => { if (isActive() && !document.hidden) refresh(); }, 30000);
    }
    return true;
  }
  window.HubAdminDesk = {start, stop, open, refresh, subscribe};
})();
