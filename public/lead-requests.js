'use strict';

document.addEventListener('DOMContentLoaded', () => {
  const row = document.querySelector('.terra-shift-actions') || document.querySelector('.desk-call-actions');
  if (!row || document.getElementById('leadRequestActions')) return;
  const actions = document.createElement('div'); actions.id = 'leadRequestActions'; actions.className = 'lead-request-actions';

  function dialog(id, title, type) {
    const modal = document.createElement('dialog'); modal.id = id; modal.className = 'hub-work-dialog lead-request-dialog';
    const heading = document.createElement('h2'); heading.textContent = title;
    const close = document.createElement('button'); close.type = 'button'; close.className = 'hub-work-close'; close.textContent = '✕'; close.setAttribute('aria-label', 'Закрыть'); close.onclick = () => modal.close();
    const form = document.createElement('form');
    const status = document.createElement('p'); status.className = 'lead-form-status'; status.setAttribute('role', 'status');
    const submit = document.createElement('button'); submit.type = 'submit'; submit.className = 'submit-btn green'; submit.textContent = 'Отправить заявку';
    let fields;
    if (type === 'number') {
      const label = document.createElement('label'), input = document.createElement('input');
      label.textContent = 'Номер'; label.htmlFor = 'leadNumberRequestValue';
      input.id = 'leadNumberRequestValue'; input.type = 'text'; input.maxLength = 200; input.autocomplete = 'off'; input.required = true; input.placeholder = 'Вставь номер';
      fields = [{ name: 'number', input }]; form.append(label, input);
    } else {
      const siteLabel = document.createElement('label'), site = document.createElement('input');
      siteLabel.textContent = 'Какой сайт нужен'; siteLabel.htmlFor = 'leadSiteRequestName';
      site.id = 'leadSiteRequestName'; site.type = 'text'; site.maxLength = 200; site.required = true; site.placeholder = 'Название сайта';
      const detailsLabel = document.createElement('label'), details = document.createElement('textarea');
      detailsLabel.textContent = 'Что именно нужно'; detailsLabel.htmlFor = 'leadSiteRequestDetails';
      details.id = 'leadSiteRequestDetails'; details.maxLength = 1500; details.required = true; details.rows = 4; details.placeholder = 'Опиши, что нужно для работы с сайтом';
      fields = [{ name: 'siteName', input: site }, { name: 'details', input: details }]; form.append(siteLabel, site, detailsLabel, details);
    }
    form.append(status, submit); modal.append(close, heading, form); document.body.append(modal);
    const clear = () => { status.textContent = ''; submit.disabled = false; for (const field of fields) field.input.readOnly = false; };
    modal.addEventListener('close', () => { clear(); actions.querySelector('[data-dialog="' + id + '"]')?.focus({ preventScroll: true }); });
    form.addEventListener('input', () => { status.textContent = ''; });
    form.onsubmit = async event => {
      event.preventDefault(); if (!form.reportValidity() || submit.disabled) return;
      const payload = { requestType: type, requestId: crypto.randomUUID() };
      for (const field of fields) payload[field.name] = field.input.value.trim();
      if (Object.values(payload).some(value => typeof value === 'string' && !value)) { status.textContent = 'Заполни поле перед отправкой.'; return; }
      submit.disabled = true; for (const field of fields) field.input.readOnly = true; status.textContent = 'Отправляем заявку…';
      try {
        await window.HubLeads.submitRequest(payload);
        status.textContent = 'Заявка отправлена. Решение появится в «Мои заявки».';
        for (const field of fields) field.input.value = '';
        setTimeout(() => { if (modal.open) modal.close(); }, 450);
      } catch (error) { status.textContent = error.message; submit.disabled = false; for (const field of fields) field.input.readOnly = false; }
    };
    return { modal, fields };
  }

  const number = dialog('leadNumberRequestDialog', 'Запросить номер', 'number');
  const site = dialog('leadSiteRequestDialog', 'Запросить сайт', 'site');
  for (const [title, id, target] of [['Запросить номер', 'openLeadNumberRequest', number], ['Запросить сайт', 'openLeadSiteRequest', site]]) {
    const button = document.createElement('button'); button.id = id; button.type = 'button'; button.className = 'terra-action lead-request-action'; button.textContent = title; button.dataset.dialog = target.modal.id;
    button.onclick = () => { if (!target.modal.open) target.modal.showModal(); target.fields[0].input.focus(); };
    actions.append(button);
  }
  row.append(actions);
});
