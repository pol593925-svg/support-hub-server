'use strict';

const { teamOf } = require('./work-team');

module.exports = function install({ app, mongoose, User, Team, authenticate }) {
  const schema = new mongoose.Schema({
    team: { type: String, required: true, trim: true, maxlength: 60, index: true },
    dolphinProfile: { type: String, required: true, trim: true, maxlength: 160 },
    chatName: { type: String, required: true, trim: true, maxlength: 160 },
    summary: { type: String, required: true, trim: true, maxlength: 1200 },
    createdBy: { type: String, required: true, lowercase: true, index: true },
    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now }
  }, { versionKey: false, collection: 'weekendreports' });
  schema.index({ team: 1, updatedAt: -1 });
  const Report = mongoose.models.SupportHubWeekendReport || mongoose.model('SupportHubWeekendReport', schema);
  const OWNER = 'fifflaren';
  const fail = (res, status, message) => res.status(status).json({ success: false, message });
  const bearer = req => String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const safeRow = row => ({ id: String(row._id), team: row.team, dolphinProfile: row.dolphinProfile, chatName: row.chatName,
    summary: row.summary, createdBy: row.createdBy, createdAt: row.createdAt, updatedAt: row.updatedAt });
  const escapeRegex = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  async function activeUser(req) {
    const user = await authenticate(bearer(req));
    return user && !user.isBanned && !user.offboardedAt ? user : null;
  }
  async function allowedTeam(user, requested) {
    const name = String(requested || teamOf(user) || '').trim();
    if (!name || name.length > 60) return '';
    if (user.username.toLowerCase() === OWNER) {
      return await Team.findOne({ name: new RegExp('^' + escapeRegex(name) + '$', 'i') }) || name.toLowerCase() === teamOf(user) ? name : '';
    }
    if (String(user.role) === 'admin') {
      const own = await Team.findOne({ name: new RegExp('^' + escapeRegex(name) + '$', 'i'), adminUsername: user.username.toLowerCase() });
      if (own) return own.name;
      if (name.toLowerCase() === teamOf(user) && await Team.findOne({ name: new RegExp('^' + escapeRegex(name) + '$', 'i') })) return name;
      return '';
    }
    return name.toLowerCase() === teamOf(user) ? name : '';
  }
  function clean(req) {
    const value = req.body || {};
    const dolphinProfile = typeof value.dolphinProfile === 'string' ? value.dolphinProfile.trim() : '';
    const chatName = typeof value.chatName === 'string' ? value.chatName.trim() : '';
    const summary = typeof value.summary === 'string' ? value.summary.trim() : '';
    if (!dolphinProfile || dolphinProfile.length > 160 || !chatName || chatName.length > 160 || !summary || summary.length > 1200)
      return null;
    return { dolphinProfile, chatName, summary };
  }
  async function mayEdit(user, row) {
    if (row.createdBy === user.username.toLowerCase() || user.username.toLowerCase() === OWNER) return true;
    if (user.role !== 'admin') return false;
    return !!(await allowedTeam(user, row.team));
  }

  app.get('/api/weekend-report', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      const user = await activeUser(req);
      if (!user) return fail(res, 401, 'Войди в Leads Hub заново.');
      const team = await allowedTeam(user, req.query.team);
      if (!team) return fail(res, 403, 'Отчёт доступен только участникам своей команды.');
      const entries = await Report.find({ team: new RegExp('^' + escapeRegex(team) + '$', 'i') }).sort({ updatedAt: -1, _id: -1 }).limit(1000).lean();
      return res.json({ success: true, team, canManage: user.role === 'admin' || user.username.toLowerCase() === OWNER,
        entries: entries.map(safeRow) });
    } catch { return fail(res, 503, 'Не удалось загрузить отчёт выходных.'); }
  });

  app.post('/api/weekend-report', async (req, res) => {
    try {
      const user = await activeUser(req);
      if (!user) return fail(res, 401, 'Войди в Leads Hub заново.');
      const team = await allowedTeam(user, req.body?.team);
      if (!team) return fail(res, 403, 'Нельзя добавлять записи в эту команду.');
      const fields = clean(req);
      if (!fields) return fail(res, 400, 'Заполни профиль Dolphin, имя чата и краткую информацию.');
      const entry = await Report.create({ ...fields, team, createdBy: user.username.toLowerCase() });
      return res.status(201).json({ success: true, entry: safeRow(entry) });
    } catch { return fail(res, 503, 'Не удалось сохранить запись отчёта.'); }
  });

  app.patch('/api/weekend-report/:id', async (req, res) => {
    try {
      const user = await activeUser(req);
      if (!user) return fail(res, 401, 'Войди в Leads Hub заново.');
      if (!mongoose.Types.ObjectId.isValid(req.params.id)) return fail(res, 400, 'Запись не найдена.');
      const entry = await Report.findById(req.params.id);
      if (!entry || !(await allowedTeam(user, entry.team))) return fail(res, 404, 'Запись не найдена.');
      if (!(await mayEdit(user, entry))) return fail(res, 403, 'Редактировать запись может её автор или администратор команды.');
      const fields = clean(req);
      if (!fields) return fail(res, 400, 'Заполни профиль Dolphin, имя чата и краткую информацию.');
      Object.assign(entry, fields, { updatedAt: new Date() });
      await entry.save();
      return res.json({ success: true, entry: safeRow(entry) });
    } catch { return fail(res, 503, 'Не удалось обновить запись.'); }
  });

  app.delete('/api/weekend-report/:id', async (req, res) => {
    try {
      const user = await activeUser(req);
      if (!user) return fail(res, 401, 'Войди в Leads Hub заново.');
      if (!mongoose.Types.ObjectId.isValid(req.params.id)) return fail(res, 400, 'Запись не найдена.');
      const entry = await Report.findById(req.params.id);
      if (!entry || !(await allowedTeam(user, entry.team))) return fail(res, 404, 'Запись не найдена.');
      if (!(await mayEdit(user, entry))) return fail(res, 403, 'Удалить запись может её автор или администратор команды.');
      await entry.deleteOne();
      return res.json({ success: true, id: String(entry._id) });
    } catch { return fail(res, 503, 'Не удалось удалить запись.'); }
  });
};
