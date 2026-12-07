'use strict';

const crypto = require('crypto');
const { teamOf } = require('./work-team');
const { avatar, authorsFor } = require('./call-authors');

const OWNER = 'fifflaren';
const REQUEST_STATUSES = new Set(['pending', 'done', 'rejected']);
const validRequestId = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{16,128}$/.test(value);
const clean = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const requestRow = event => ({
  id: String(event._id), user: event.user, createdAt: event.createdAt,
  requestType: event.data.requestType, number: event.data.number || '',
  siteName: event.data.siteName || '', details: event.data.details || '',
  status: REQUEST_STATUSES.has(event.data.reviewStatus) ? event.data.reviewStatus : 'pending',
  version: event.data.reviewVersion || 0
});
const leadRow = event => ({
  id: String(event._id), user: event.user, createdAt: event.createdAt,
  number: event.data.number, sourceWebsite: event.data.sourceWebsite,
  note: event.data.note || ''
});

module.exports = function install({ app, io, User, Event, actor, calendar, ownerTeam }) {
  const subscribers = new Map();
  const fail = (res, code, message) => res.status(code).json({ success: false, message });

  io.on('connection', socket => {
    socket.on('leads_subscribe', async token => {
      try {
        if (await actor(token) && socket.connected !== false) subscribers.set(socket.id, { socket, token });
      } catch {}
    });
    socket.on('leads_unsubscribe', () => subscribers.delete(socket.id));
    socket.on('disconnect', () => subscribers.delete(socket.id));
  });

  async function emitToUsers(event, kind) {
    const author = await User.findOne({ username: event.user }, { avatar: 1 });
    const row = kind === 'mutual' ? leadRow(event) : requestRow(event);
    row.avatar = avatar(author?.avatar);
    for (const [id, entry] of subscribers) {
      try {
        const user = await actor(entry.token);
        if (!user) { subscribers.delete(id); continue; }
        const name = user.username.toLowerCase();
        if (kind === 'mutual') {
          if (teamOf(user) === event.data.teamAtSubmission && (name === OWNER || name === event.user))
            entry.socket.emit('mutual_lead_created', row);
        } else if (name === event.user || name === OWNER) {
          entry.socket.emit(name === OWNER ? 'lead_request_created' : 'lead_request_updated', row);
        }
      } catch { subscribers.delete(id); }
    }
  }

  app.post('/api/leads', async (req, res) => {
    let id, user, requestId;
    try {
      user = await actor(String(req.headers.authorization || '').replace(/^Bearer /, ''));
      if (!user) return fail(res, 401, 'Войди в Leads Hub заново.');
      const team = teamOf(user), owner = await ownerTeam();
      if (!team || team !== owner) return fail(res, 403, 'Добавлять взаимные лиды могут сотрудники команды.');
      const number = clean(req.body.number, 200);
      const sourceWebsite = clean(req.body.sourceWebsite, 200);
      const note = clean(req.body.note, 1000);
      requestId = req.body.requestId;
      if (!number || !sourceWebsite || !validRequestId(requestId))
        return fail(res, 400, 'Укажи номер, сайт-источник и повтори отправку.');
      const username = user.username.toLowerCase();
      id = crypto.createHash('sha256').update('mutual-lead\0' + username + '\0' + requestId).digest('hex').slice(0, 24);
      const event = new Event({ _id: id, user: username, type: 'mutual_lead', date: calendar().day,
        data: { number, sourceWebsite, note, teamAtSubmission: team } });
      await event.save();
      const row = { ...leadRow(event), avatar: avatar(user.avatar) };
      await emitToUsers(event, 'mutual');
      return res.status(201).json({ success: true, lead: row, replayed: false });
    } catch (error) {
      if (error?.code === 11000 && id && user) {
        try {
          const event = await Event.findOne({ _id: id, type: 'mutual_lead', user: user.username.toLowerCase() });
          if (event) return res.json({ success: true, lead: { ...leadRow(event), avatar: avatar(user.avatar) }, replayed: true });
        } catch {}
      }
      return fail(res, 503, 'Не удалось сохранить взаимный лид. Повтори отправку.');
    }
  });

  app.get('/api/leads/team', async (req, res) => {
    res.set?.('Cache-Control', 'no-store');
    try {
      const user = await actor(String(req.headers.authorization || '').replace(/^Bearer /, ''));
      if (!user) return fail(res, 401, 'Войди в Leads Hub заново.');
      const team = teamOf(user), owner = await ownerTeam();
      if (!team || team !== owner) return fail(res, 403, 'Лента лидов доступна команде.');
      const page = Math.max(0, Math.floor(Number(req.query.page) || 0)), limit = 100;
      const filter = { type: 'mutual_lead', 'data.teamAtSubmission': team,
        ...(user.username.toLowerCase() === OWNER ? {} : { user: user.username.toLowerCase() }) };
      const [events, total] = await Promise.all([
        Event.find(filter).sort({ createdAt: -1, _id: -1 }).skip(page * limit).limit(limit),
        Event.countDocuments(filter)
      ]);
      res.json({ success: true, leads: events.map(leadRow), authors: await authorsFor(User, events), total,
        hasMore: (page + 1) * limit < total });
    } catch { fail(res, 503, 'Не удалось загрузить ленту взаимных лидов.'); }
  });

  app.post('/api/lead-requests', async (req, res) => {
    let id, user, requestId, input;
    try {
      user = await actor(String(req.headers.authorization || '').replace(/^Bearer /, ''));
      if (!user) return fail(res, 401, 'Войди в Leads Hub заново.');
      const team = teamOf(user), owner = await ownerTeam();
      if (!team || team !== owner) return fail(res, 403, 'Заявки доступны сотрудникам команды.');
      requestId = req.body.requestId;
      const requestType = req.body.requestType;
      input = requestType === 'number'
        ? { number: clean(req.body.number, 200), siteName: '', details: '' }
        : requestType === 'site'
          ? { number: '', siteName: clean(req.body.siteName, 200), details: clean(req.body.details, 1500) }
          : null;
      if (!input || !validRequestId(requestId) || (requestType === 'number' && !input.number) ||
          (requestType === 'site' && (!input.siteName || !input.details)))
        return fail(res, 400, 'Заполни поля заявки и повтори отправку.');
      const username = user.username.toLowerCase();
      id = crypto.createHash('sha256').update('lead-request\0' + username + '\0' + requestId).digest('hex').slice(0, 24);
      const at = new Date();
      const data = { requestType, ...input, teamAtSubmission: team, reviewStatus: 'pending',
        reviewVersion: 0, reviewHistory: [{ action: 'submitted', by: username, at }] };
      const event = new Event({ _id: id, user: username, type: 'lead_request', date: calendar().day, createdAt: at, data });
      await event.save();
      await emitToUsers(event, 'request');
      return res.status(201).json({ success: true, request: { ...requestRow(event), avatar: avatar(user.avatar) }, replayed: false });
    } catch (error) {
      if (error?.code === 11000 && id && user) {
        try {
          const event = await Event.findOne({ _id: id, type: 'lead_request', user: user.username.toLowerCase() });
          if (event) return res.json({ success: true, request: { ...requestRow(event), avatar: avatar(user.avatar) }, replayed: true });
        } catch {}
      }
      return fail(res, 503, 'Не удалось отправить заявку. Повтори попытку.');
    }
  });

  app.get('/api/lead-requests/mine', async (req, res) => {
    res.set?.('Cache-Control', 'no-store');
    try {
      const user = await actor(String(req.headers.authorization || '').replace(/^Bearer /, ''));
      if (!user) return fail(res, 401, 'Войди в Leads Hub заново.');
      const page = Math.max(0, Math.floor(Number(req.query.page) || 0)), limit = 100;
      const filter = { type: 'lead_request', user: user.username.toLowerCase() };
      const [events, total] = await Promise.all([
        Event.find(filter).sort({ createdAt: -1, _id: -1 }).skip(page * limit).limit(limit),
        Event.countDocuments(filter)
      ]);
      res.json({ success: true, requests: events.map(requestRow), total, hasMore: (page + 1) * limit < total });
    } catch { fail(res, 503, 'Не удалось загрузить твои заявки.'); }
  });

  app.get('/api/owner/lead-requests', async (req, res) => {
    res.set?.('Cache-Control', 'no-store');
    try {
      const user = await actor(String(req.headers.authorization || '').replace(/^Bearer /, ''));
      if (!user || user.username.toLowerCase() !== OWNER) return fail(res, 403, 'Очередь заявок доступна только Fifflaren.');
      const page = Math.max(0, Math.floor(Number(req.query.page) || 0)), limit = 100;
      const filter = { type: 'lead_request' };
      const [events, total] = await Promise.all([
        Event.find(filter).sort({ createdAt: -1, _id: -1 }).skip(page * limit).limit(limit),
        Event.countDocuments(filter)
      ]);
      res.json({ success: true, requests: events.map(requestRow), authors: await authorsFor(User, events), total,
        hasMore: (page + 1) * limit < total });
    } catch { fail(res, 503, 'Не удалось загрузить очередь заявок.'); }
  });

  app.patch('/api/owner/lead-requests/:id', async (req, res) => {
    try {
      const user = await actor(String(req.headers.authorization || '').replace(/^Bearer /, ''));
      if (!user || user.username.toLowerCase() !== OWNER) return fail(res, 403, 'Менять статус заявок может только Fifflaren.');
      const { status, version } = req.body;
      if (!['done', 'rejected'].includes(status) || !Number.isInteger(version) || version < 0 || !/^[a-f0-9]{24}$/i.test(req.params.id))
        return fail(res, 400, 'Выбери решение по заявке.');
      const at = new Date();
      const event = await Event.findOneAndUpdate({ _id: req.params.id, type: 'lead_request',
        'data.reviewStatus': 'pending', 'data.reviewVersion': version },
      { $set: { 'data.reviewStatus': status, 'data.reviewedAt': at, 'data.reviewedBy': OWNER },
        $inc: { 'data.reviewVersion': 1 },
        $push: { 'data.reviewHistory': { action: 'review', by: OWNER, at, status } } }, { new: true });
      if (!event) return fail(res, 409, 'Заявка уже обработана или изменилась. Обнови список.');
      await emitToUsers(event, 'request');
      return res.json({ success: true, request: requestRow(event) });
    } catch { return fail(res, 503, 'Не удалось сохранить решение. Повтори попытку.'); }
  });
};
