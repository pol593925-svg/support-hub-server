'use strict';

module.exports = function install({ app, mongoose, User, authenticate }) {
  const schema = new mongoose.Schema({
    username: { type: String, required: true, unique: true, lowercase: true, index: true },
    instagramUrl: { type: String, default: '', maxlength: 500 },
    legend: { type: String, default: '', maxlength: 2000 },
    updatedAt: { type: Date, default: Date.now }
  }, { versionKey: false });
  const DonorProfile = mongoose.models.SupportHubDonorProfile || mongoose.model('SupportHubDonorProfile', schema);
  const fail = (res, status, message) => res.status(status).json({ success: false, message });
  const bearer = req => String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const cleanLegend = value => typeof value === 'string' ? value.trim().slice(0, 2000) : '';
  function cleanInstagram(value) {
    const raw = typeof value === 'string' ? value.trim() : '';
    if (!raw) return '';
    if (raw.length > 500) return null;
    let url;
    try { url = new URL(/^https?:\/\//i.test(raw) ? raw : 'https://' + raw); } catch { return null; }
    if (url.protocol !== 'https:' || !['instagram.com', 'www.instagram.com'].includes(url.hostname.toLowerCase()) || url.username || url.password)
      return null;
    url.hash = '';
    return url.href;
  }
  function row(user, profile) {
    return {
      username: String(user.username || '').toLowerCase(),
      role: user.role || 'user', team: user.team || '',
      instagramUrl: profile?.instagramUrl || '', legend: profile?.legend || '',
      updatedAt: profile?.updatedAt || null
    };
  }

  app.get('/api/donor', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      const user = await authenticate(bearer(req));
      if (!user) return fail(res, 401, 'Войди в Leads Hub заново.');
      const profile = await DonorProfile.findOne({ username: user.username.toLowerCase() }).lean();
      return res.json({ success: true, donor: row(user, profile) });
    } catch {
      return fail(res, 503, 'Не удалось загрузить профиль донора.');
    }
  });

  app.put('/api/donor', async (req, res) => {
    try {
      const user = await authenticate(bearer(req));
      if (!user) return fail(res, 401, 'Войди в Leads Hub заново.');
      const instagramUrl = cleanInstagram(req.body?.instagramUrl);
      const legend = cleanLegend(req.body?.legend);
      if (instagramUrl === null) return fail(res, 400, 'Вставь ссылку формата https://instagram.com/username.');
      if (typeof req.body?.legend !== 'string' || req.body.legend.length > 2000)
        return fail(res, 400, 'Легенда должна быть не длиннее 2000 символов.');
      const profile = await DonorProfile.findOneAndUpdate(
        { username: user.username.toLowerCase() },
        { $set: { instagramUrl, legend, updatedAt: new Date() } },
        { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
      ).lean();
      return res.json({ success: true, donor: row(user, profile) });
    } catch {
      return fail(res, 503, 'Не удалось сохранить профиль донора.');
    }
  });

  app.get('/api/admin/donors', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      const user = await authenticate(bearer(req));
      if (!user || user.role !== 'admin') return fail(res, 403, 'Список доноров доступен администраторам.');
      const people = await User.find({ isBanned: { $ne: true }, offboardedAt: null }, { username: 1, role: 1, team: 1 }).sort({ team: 1, username: 1 }).lean();
      const profiles = await DonorProfile.find({ username: { $in: people.map(person => person.username.toLowerCase()) } }).lean();
      const byName = new Map(profiles.map(profile => [String(profile.username).toLowerCase(), profile]));
      return res.json({ success: true, donors: people.map(person => row(person, byName.get(String(person.username).toLowerCase()))) });
    } catch {
      return fail(res, 503, 'Не удалось загрузить список доноров.');
    }
  });
};
