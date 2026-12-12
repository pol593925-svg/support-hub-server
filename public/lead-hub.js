'use strict';

(() => {
  const $ = id => document.getElementById(id);
  const labels = { pending: 'Новые', in_progress: 'В работе', done: 'Сделаны', rejected: 'Отклонены' };
  let session = null, personal = [], queue = [], mutual = [], owner = false, queuePage = 0;
  let personalPage = 0, queueMore = false, personalMore = false;
  const authors = new Map();
  const node = (tag, text, cls) => {
    const el = document.createElement(tag);
    if (text !== undefined) el.textContent = text;
    if (cls) el.className = cls;
    return el;
  };
  const remember = data => {
    for (const [name, profile] of Object.entries(data?.authors || {})) authors.set(name.toLowerCase(), profile?.avatar || '');
    for (const row of [...(data?.leads || []), ...(data?.requests || []), ...(data?.request ? [data.request] : []), ...(data?.lead ? [data.lead] : [])])
      if (Object.prototype.hasOwnProperty.call(row, 'avatar')) authors.set(String(row.user || '').toLowerCase(), row.avatar || '');
  };
  async function api(path, init = {}) {
    const current = session;
    if (!current?.token) throw Error('Войди в Leads Hub заново.');
    const response = await fetch(current.server + path, {
      ...init,
      headers: { Authorization: 'Bearer ' + current.token, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(15000)
    });
    const data = await response.json();
    if (current !== session) throw Error('Аккаунт изменился. Открой список заново.');
    if (!response.ok || !data.success) throw Error(data.message || 'Не удалось выполнить запрос.');
    remember(data);
    return data;
  }
  function initials(name) { return Array.from(String(name || '?').trim())[0]?.toUpperCase() || '?'; }
  function authorLine(row) {
    const line = node('div', undefined, 'lead-author');
    const avatar = node('span', undefined, 'lead-avatar');
    const image = authors.get(String(row.user || '').toLowerCase()) || row.avatar || '';
    if (/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(image) && image.length < 400000) {
      const img = node('img'); img.src = image; img.alt = ''; img.width = 32; img.height = 32;
      img.onerror = () => { avatar.replaceChildren(document.createTextNode(initials(row.user))); };
      avatar.append(img);
    } else avatar.textContent = initials(row.user);
    line.append(avatar, node('strong', row.user || 'Сотрудник'));
    line.append(node('small', new Intl.DateTimeFormat('ru', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(row.createdAt))));
    return line;
  }
  async function reviewRequest(row, next, message, buttons = []) {
    try {
      const data = await api('/api/owner/lead-requests/' + encodeURIComponent(row.id), {
        method: 'PATCH', body: JSON.stringify({ status: next, version: row.version || 0 })
      });
      queue = queue.map(item => item.id === row.id ? data.request : item);
      renderQueue(); loadMine().catch(() => {});
      if (message) message.textContent = 'Решение отправлено сотруднику.';
    } catch (error) {
      if (message) message.textContent = error.message;
      else $('leadQueueStatus').textContent = error.message;
      for (const button of buttons) button.disabled = false;
      throw error;
    }
  }
  function renderRequest(row, review = false) {
    const article = node('article', undefined, 'lead-request-entry lead-kanban-card');
    const activeRequest = ['pending', 'in_progress'].includes(row.status || 'pending');
    article.draggable = review && activeRequest; article.dataset.requestId = row.id;
    const title = row.requestType === 'site' ? 'Запрос сайта' : 'Запрос номера';
    const status = labels[row.status] || labels.pending;
    article.append(authorLine(row));
    const heading = node('div', undefined, 'lead-request-heading');
    heading.append(node('strong', title), node('span', status, 'lead-status lead-status-' + (row.status || 'pending')));
    article.append(heading);
    if (row.requestType === 'site') {
      article.append(node('p', row.siteName, 'lead-request-value'));
      article.append(node('p', row.details, 'lead-request-details'));
    } else article.append(node('p', row.number, 'lead-request-value'));
    if (review && activeRequest) {
      const actions = node('div', undefined, 'lead-review-actions');
      const buttons = [];
      if (row.status !== 'in_progress') buttons.push([node('button', 'В работу', 'lead-action-progress'), 'in_progress']);
      buttons.push([node('button', 'Сделан', 'submit-btn green'), 'done'], [node('button', 'Отклонён', 'submit-btn red'), 'rejected']);
      const message = node('small', undefined, 'lead-review-message');
      for (const [button, next] of buttons) {
        button.type = 'button';
        button.onclick = async () => {
          if (button.disabled) return;
          for (const [action] of buttons) action.disabled = true;
          message.textContent = 'Сохраняем статус…';
          reviewRequest(row, next, message, buttons.map(([action]) => action)).catch(() => {});
        };
        actions.append(button);
      }
      actions.append(message); article.append(actions);
    }
    return article;
  }
  function renderMine() {
    const list = $('myLeadRequestsList'); if (!list) return;
    list.replaceChildren();
    if (!personal.length) list.append(node('p', 'Твои заявки и решения появятся здесь.', 'lead-empty'));
    for (const row of personal) list.append(renderRequest(row));
    $('myLeadRequestsStatus').textContent = 'Заявок: ' + (personal.length + (personalMore ? ' +' : ''));
    $('myLeadRequestsMore').hidden = !personalMore;
  }
  function renderQueue() {
    const list = $('leadRequestsQueue'); if (!list) return;
    const rows = owner ? queue : personal;
    list.replaceChildren();
    const states = [
      { id: 'pending', title: 'Новые' },
      { id: 'in_progress', title: 'В работе' },
      { id: 'done', title: 'Сделаны' },
      { id: 'rejected', title: 'Отклонены' }
    ];
    for (const state of states) {
      const column = node('section', undefined, 'lead-kanban-column lead-kanban-column-' + state.id);
      const cards = rows.filter(row => (row.status || 'pending') === state.id);
      const heading = node('div', undefined, 'lead-kanban-head');
      heading.append(node('span', state.title), node('span', String(cards.length), 'lead-kanban-count'));
      const drop = node('div', undefined, 'lead-kanban-drop');
      if (!cards.length) drop.append(node('p', 'Перетащи сюда заявку', 'lead-kanban-empty'));
      for (const row of cards) {
        const card = renderRequest(row, owner);
        if (card.draggable) {
          card.addEventListener('dragstart', event => { event.dataTransfer.setData('text/plain', row.id); event.dataTransfer.effectAllowed = 'move'; card.classList.add('is-dragging'); });
          card.addEventListener('dragend', () => card.classList.remove('is-dragging'));
        }
        drop.append(card);
      }
      if (owner && state.id !== 'pending') {
        column.addEventListener('dragover', event => { event.preventDefault(); column.classList.add('is-drop-target'); });
        column.addEventListener('dragleave', event => { if (!column.contains(event.relatedTarget)) column.classList.remove('is-drop-target'); });
        column.addEventListener('drop', event => {
          event.preventDefault(); column.classList.remove('is-drop-target');
          const row = queue.find(item => item.id === event.dataTransfer.getData('text/plain'));
          if (!row || !['pending', 'in_progress'].includes(row.status || 'pending')) return;
          if (row.status === state.id) return;
          reviewRequest(row, state.id, null).catch(() => {});
        });
      }
      column.append(heading, drop); list.append(column);
    }
    $('leadQueueHeading').textContent = 'Обзор и канбан запросов';
    $('leadQueueDescription').textContent = owner ? 'Перемещай новые заявки в «В работе», затем отмечай «Сделаны» или «Отклонены».' : 'Твои заявки и решения по ним собраны по этапам.';
    const waiting = queue.filter(row => ['pending', 'in_progress'].includes(row.status || 'pending')).length;
    $('leadQueueStatus').textContent = owner ? 'Ожидают решения: ' + waiting + ' · новых: ' + queue.filter(row => (row.status || 'pending') === 'pending').length + ' · всего: ' + queue.length : 'Моих заявок: ' + personal.length;
    const count = state => rows.filter(row => (row.status || 'pending') === state).length;
    $('leadQueueTotalCount').textContent = rows.length;
    $('leadQueueNewCount').textContent = count('pending');
    $('leadQueueProgressCount').textContent = count('in_progress');
    $('leadQueueDoneCount').textContent = count('done');
    $('leadQueueRejectedCount').textContent = count('rejected');
    $('leadQueueMore').hidden = !queueMore;
  }
  function renderMutual() {
    const list = $('teamLeadList'); if (!list) return;
    list.replaceChildren();
    if (!mutual.length) list.append(node('p', 'Добавленные взаимные лиды появятся здесь.', 'lead-empty'));
    for (const row of mutual) {
      const article = node('article', undefined, 'mutual-lead-entry');
      article.append(authorLine(row));
      article.append(node('strong', 'Номер: ' + row.number));
      article.append(node('p', 'Сайт: ' + row.sourceWebsite));
      if (row.note) article.append(node('p', row.note));
      list.append(article);
    }
  }
  async function loadMine(append = false) {
    if (!session) return;
    const page = append ? personalPage + 1 : 0;
    const data = await api('/api/lead-requests/mine?page=' + page);
    personalPage = page; personalMore = data.hasMore;
    personal = append ? personal.concat(data.requests) : data.requests; renderMine(); if (!owner) renderQueue();
  }
  async function loadQueue(append = false) {
    if (!session || !owner) return;
    const page = append ? queuePage + 1 : 0;
    $('leadQueueStatus').textContent = 'Загружаем очередь…';
    try {
      const data = await api('/api/owner/lead-requests?page=' + page);
      queuePage = page; queueMore = data.hasMore;
      queue = append ? queue.concat(data.requests) : data.requests; renderQueue();
    } catch (error) { $('leadQueueStatus').textContent = error.message; }
  }
  async function loadMutual() {
    if (!session) return;
    const data = await api('/api/leads/team?page=0'); mutual = data.leads; renderMutual();
  }
  async function submitMutualLead(fields) {
    const data = await api('/api/leads', { method: 'POST', body: JSON.stringify(fields) });
    if (data.lead) { mutual = [data.lead, ...mutual.filter(row => row.id !== data.lead.id)]; renderMutual(); }
    return data;
  }
  async function submitRequest(fields) {
    const data = await api('/api/lead-requests', { method: 'POST', body: JSON.stringify(fields) });
    if (data.request) { personal = [data.request, ...personal.filter(row => row.id !== data.request.id)]; renderMine(); if (!owner) renderQueue(); }
    return data;
  }
  function start(config) {
    session = config; owner = config.role === 'admin' || String(config.username).toLowerCase() === 'fifflaren';
    notify = config.notify || (() => {});
    personal = []; mutual = []; queue = []; personalPage = queuePage = 0; personalMore = queueMore = false;
    const leadHeading = document.querySelector('#teamLeadFeed h3');
    if (leadHeading) leadHeading.textContent = owner ? 'Взаимные лиды сотрудников' : 'Мои взаимные лиды';
    $('leadQueueTabBtn').hidden = false;
    renderMine(); renderMutual(); if (owner) renderQueue();
    loadMine().catch(error => { $('myLeadRequestsStatus').textContent = error.message; });
    loadMutual().catch(error => { $('teamLeadList').textContent = error.message; });
    if (owner) loadQueue().catch(() => {});
    $('myLeadRequestsRefresh').onclick = () => loadMine().catch(() => {});
    $('myLeadRequestsMore').onclick = () => loadMine(true).catch(() => {});
    $('teamLeadRefresh').onclick = () => loadMutual().catch(() => {});
    $('leadQueueRefresh').onclick = () => (owner ? loadQueue() : loadMine()).catch(() => {});
    $('leadQueueMore').onclick = () => loadQueue(true).catch(() => {});
    if (owner) setTimeout(() => window.HubWorkspace?.open('leadsqueue'), 0);
  }
  function subscribe(socket) {
    if (!socket) return;
    const join = () => { if (session?.token) socket.emit('leads_subscribe', session.token); };
    if (socket.__leadsBound) { join(); return; }
    socket.__leadsBound = true;
    join(); socket.on('connect', join);
    socket.on('mutual_lead_created', row => {
      if (!session || !row?.id) return;
      remember({ lead: row }); mutual = [row, ...mutual.filter(item => item.id !== row.id)].slice(0, 100); renderMutual();
    });
    socket.on('lead_request_created', row => {
      if (!session || !owner || !row?.id) return;
      remember({ request: row }); queue = [row, ...queue.filter(item => item.id !== row.id)]; renderQueue();
      configNotify({ title: 'Новая заявка · ' + row.user, text: row.requestType === 'site' ? row.siteName : row.number });
    });
    socket.on('lead_request_updated', row => {
      if (!session || !row?.id) return;
      remember({ request: row }); personal = [row, ...personal.filter(item => item.id !== row.id)]; renderMine(); if (!owner) renderQueue();
      if (owner) { queue = [row, ...queue.filter(item => item.id !== row.id)]; renderQueue(); }
      configNotify({ title: 'Решение по заявке', text: (row.requestType === 'site' ? row.siteName : row.number) + ' · ' + (labels[row.status] || '') });
    });
  }
  let notify = () => {};
  function configNotify(payload) { try { notify(payload); } catch {} }
  function open() { $('leadQueueTabBtn').click(); (owner ? loadQueue() : loadMine()).catch(() => {}); }
  window.HubLeads = { start, subscribe, submitMutualLead, submitRequest, loadQueue, open, setNotify(fn) { notify = fn || (() => {}); } };
})();
