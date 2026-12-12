'use strict';

const { teamOf } = require('./work-team');

module.exports = function install({ app, User, Team, authenticate }) {
  const OWNER = 'fifflaren';
  const bearer = req => String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const fail = (res, status, message) => res.status(status).json({ success: false, message });
  const row = user => ({
    username: user.username, role: user.role || 'user', team: user.team || '',
    position: user.position || '', isMuted: !!user.isMuted, isBanned: !!user.isBanned,
    avatar: user.avatar || ''
  });

  app.get('/api/team-management/users', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      const admin = await authenticate(bearer(req));
      if (!admin || admin.role !== 'admin') return fail(res, 403, 'Управление командой доступно администраторам.');
      const owner = admin.username.toLowerCase() === OWNER;
      const team = teamOf(admin);
      const [users, teams] = await Promise.all([
        User.find({ offboardedAt: null }, { password: 0 }).sort({ team: 1, username: 1 }).lean(),
        owner ? Team.find().sort({ name: 1 }).lean() : Team.find({ $or: [{ adminUsername: admin.username.toLowerCase() }, { name: team }] }).sort({ name: 1 }).lean()
      ]);
      const visibleTeams = owner ? teams : teams;
      const allowedNames = new Set(visibleTeams.map(item => String(item.name || '').toLowerCase()));
      const visibleUsers = owner ? users : users.filter(user => user.role === 'admin'
        ? String(user.username).toLowerCase() === admin.username.toLowerCase()
        : allowedNames.has(String(user.team || '').toLowerCase()));
      return res.json({ success: true, owner, team, users: visibleUsers.map(row),
        teams: visibleTeams.map(item => ({ name: item.name, adminUsername: item.adminUsername || item.name.toLowerCase() })) });
    } catch {
      return fail(res, 503, 'Не удалось загрузить команду.');
    }
  });

  app.patch('/api/team-management/users/:username/team', async (req, res) => {
    try {
      const admin = await authenticate(bearer(req));
      if (!admin || admin.role !== 'admin') return fail(res, 403, 'Нет прав администратора.');
      const targetName = String(req.params.username || '').trim().toLowerCase();
      const teamName = String(req.body?.team || '').trim();
      if (!targetName || targetName === OWNER) return fail(res, 400, 'Эту учётную запись нельзя переназначить.');
      const owner = admin.username.toLowerCase() === OWNER;
      const target = await User.findOne({ username: targetName, isBanned: { $ne: true }, offboardedAt: null });
      if (!target) return fail(res, 404, 'Сотрудник не найден.');
      const team = await Team.findOne({ name: new RegExp('^' + teamName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'i') });
      if (!team) return fail(res, 404, 'Команда не найдена.');
      if (!owner) {
        const manager = String(team.adminUsername || team.name).toLowerCase();
        const isManagedTeam = manager === admin.username.toLowerCase() || String(team.name).toLowerCase() === teamOf(admin);
        const targetTeamManaged = String(target.team || '').toLowerCase() === teamOf(admin) ||
          !!(target.team && await Team.findOne({ adminUsername: admin.username.toLowerCase(), name: target.team }));
        if (!isManagedTeam || !targetTeamManaged || target.role === 'admin')
          return fail(res, 403, 'Можно управлять только сотрудниками своих команд.');
      }
      if (target.role === 'admin') return fail(res, 400, 'Нельзя переназначить аккаунт администратора.');
      target.team = team.name;
      await target.save();
      return res.json({ success: true, user: row(target) });
    } catch {
      return fail(res, 503, 'Не удалось назначить команду.');
    }
  });

  app.post('/api/team-management/teams', async (req, res) => {
    try {
      const admin = await authenticate(bearer(req));
      if (!admin || admin.username.toLowerCase() !== OWNER) return fail(res, 403, 'Команды создаёт Fifflaren.');
      const name = String(req.body?.name || '').trim().replace(/\s+/g, ' ');
      const adminUsername = String(req.body?.adminUsername || '').trim().toLowerCase();
      if (!name || name.length > 60 || !/^[\p{L}\p{N} ._()'-]+$/u.test(name))
        return fail(res, 400, 'Название команды: 1–60 символов, без спецсимволов.');
      if (!/^[a-z0-9_.-]{2,32}$/.test(adminUsername)) return fail(res, 400, 'Выбери администратора команды.');
      const manager = await User.findOne({ username: adminUsername, role: 'admin', isBanned: { $ne: true }, offboardedAt: null });
      if (!manager) return fail(res, 404, 'Активный администратор не найден.');
      const existing = await Team.findOne({ name: new RegExp('^' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'i') });
      if (existing) return fail(res, 409, 'Команда с таким названием уже существует.');
      const team = await Team.create({ name, adminUsername });
      return res.status(201).json({ success: true, team: { name: team.name, adminUsername } });
    } catch {
      return fail(res, 503, 'Не удалось создать команду.');
    }
  });

  app.patch('/api/team-management/users/:username/role', async (req, res) => {
    try {
      const admin = await authenticate(bearer(req));
      if (!admin || admin.username.toLowerCase() !== OWNER) return fail(res, 403, 'Ролями управляет Fifflaren.');
      const targetName = String(req.params.username || '').trim().toLowerCase();
      const role = req.body?.role;
      if (!targetName || targetName === OWNER || !['admin', 'head', 'user'].includes(role))
        return fail(res, 400, 'Выбери сотрудника и допустимую роль.');
      const target = await User.findOne({ username: targetName, isBanned: { $ne: true }, offboardedAt: null });
      if (!target) return fail(res, 404, 'Сотрудник не найден.');
      if (role === 'admin') {
        target.role = 'admin'; target.team = targetName;
        await Team.updateOne({ name: targetName }, { $set: { adminUsername: targetName }, $setOnInsert: { name: targetName } }, { upsert: true });
      } else if (role === 'head') {
        if (target.role === 'admin' && await Team.exists({ adminUsername: targetName }))
          return fail(res, 409, 'Сначала переназначь команды этого администратора.');
        target.role = 'head';
      } else {
        if (target.role === 'admin') {
          const ownedTeams = await Team.find({ adminUsername: targetName }, { name: 1 }).lean();
          const names = [...new Set([targetName, ...ownedTeams.map(item => item.name)].filter(Boolean))];
          await User.updateMany({ team: { $in: names }, username: { $ne: targetName } }, { $set: { team: OWNER } });
          if (targetName !== OWNER) {
            await Team.deleteMany({ adminUsername: targetName });
            await Team.deleteOne({ name: targetName });
          }
          target.team = OWNER;
        }
        target.role = 'user';
      }
      await target.save();
      return res.json({ success: true, user: row(target) });
    } catch {
      return fail(res, 503, 'Не удалось изменить роль сотрудника.');
    }
  });
};
