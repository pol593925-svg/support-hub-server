'use strict';

(() => {
  const $ = id => document.getElementById(id);
  let config = null, donors = [];
  const node = (tag, text, cls) => { const el = document.createElement(tag); if (text !== undefined) el.textContent = text; if (cls) el.className = cls; return el; };
  async function api(path, init = {}) {
    const current = config;
    if (!current?.token) throw Error('Войди в Leads Hub заново.');
    const response = await fetch(current.server + path, {
      ...init,
      headers: { Authorization: 'Bearer ' + current.token, 'Content-Type': 'application/json', ...(init.headers || {}) },
      signal: AbortSignal.timeout(15000)
    });
    const data = await response.json();
    if (current !== config) throw Error('Аккаунт изменился. Открой вкладку заново.');
    if (!response.ok || !data.success) throw Error(data.message || 'Не удалось выполнить запрос.');
    return data;
  }
  function safeInstagram(value) {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && ['instagram.com', 'www.instagram.com'].includes(url.hostname.toLowerCase()) ? url.href : '';
    } catch { return ''; }
  }
  function renderAdmin() {
    const list = $('donorAdminList'), query = $('donorSearch').value.trim().toLowerCase();
    list.replaceChildren();
    const visible = donors.filter(row => !query || [row.username, row.team, row.legend].some(value => String(value || '').toLowerCase().includes(query)));
    if (!visible.length) list.append(node('p', 'Профили по запросу не найдены.', 'donor-empty'));
    for (const row of visible) {
      const card = node('article', undefined, 'donor-person-card');
      const head = node('div', undefined, 'donor-person-head');
      const avatar = node('span', Array.from(row.username || '?')[0].toUpperCase(), 'donor-avatar');
      const identity = node('div', undefined, 'donor-person-identity');
      identity.append(node('strong', row.username));
      identity.append(node('small', [row.role === 'admin' ? 'Администратор' : 'Сотрудник', row.team || 'Без команды'].join(' · ')));
      head.append(avatar, identity);
      card.append(head);
      const href = safeInstagram(row.instagramUrl);
      if (href) { const link = node('a', row.instagramUrl, 'donor-instagram-link'); link.href = href; link.target = '_blank'; link.rel = 'noopener noreferrer'; card.append(link); }
      else card.append(node('span', 'Ссылка Instagram не добавлена', 'donor-missing'));
      if (row.legend) card.append(node('p', row.legend, 'donor-person-legend'));
      else card.append(node('p', 'Легенда пока не заполнена.', 'donor-person-legend donor-muted'));
      if (row.updatedAt) card.append(node('small', 'Обновлено ' + new Intl.DateTimeFormat('ru', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(row.updatedAt)), 'donor-updated'));
      list.append(card);
    }
    $('donorAdminStatus').textContent = 'Профилей: ' + visible.length + ' из ' + donors.length;
  }
  async function loadMine() {
    const data = await api('/api/donor');
    $('donorInstagram').value = data.donor.instagramUrl || '';
    $('donorLegend').value = data.donor.legend || '';
    $('donorCharCount').textContent = data.donor.legend.length + ' / 2000';
    $('donorSavedAt').textContent = data.donor.updatedAt
      ? 'Сохранено ' + new Intl.DateTimeFormat('ru', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(data.donor.updatedAt))
      : 'Пока не сохранено';
  }
  async function loadAdmin() {
    const data = await api('/api/admin/donors'); donors = data.donors || []; renderAdmin();
  }
  async function save(event) {
    event.preventDefault();
    const button = $('donorForm').querySelector('[type=submit]');
    const status = $('donorStatus');
    button.disabled = true; status.textContent = 'Сохраняем…';
    try {
      const data = await api('/api/donor', { method: 'PUT', body: JSON.stringify({ instagramUrl: $('donorInstagram').value, legend: $('donorLegend').value }) });
      $('donorInstagram').value = data.donor.instagramUrl || '';
      $('donorLegend').value = data.donor.legend || '';
      $('donorSavedAt').textContent = 'Сохранено ' + new Intl.DateTimeFormat('ru', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(data.donor.updatedAt));
      status.textContent = 'Профиль сохранён.';
      if (config?.role === 'admin' || String(config?.username).toLowerCase() === 'fifflaren') await loadAdmin();
    } catch (error) { status.textContent = error.message; }
    finally { button.disabled = false; }
  }
  function start(options) {
    config = options;
    donors = [];
    const admin = config?.role === 'admin' || String(config?.username).toLowerCase() === 'fifflaren';
    $('donorAdminPanel').hidden = !admin;
    $('donorForm').onsubmit = save;
    $('donorLegend').oninput = () => { $('donorCharCount').textContent = $('donorLegend').value.length + ' / 2000'; };
    $('donorSearch').oninput = renderAdmin;
    $('donorStatus').textContent = '';
    loadMine().catch(error => { $('donorStatus').textContent = error.message; });
    if (admin) loadAdmin().catch(error => { $('donorAdminStatus').textContent = error.message; });
  }
  window.HubDonor = { start };
})();
