'use strict';

const { teamOf } = require('./work-team');

module.exports = function install({ io, User, Team, actor }) {
  const nsp = io.of('/team-calls');
  const ADMIN_ROOM = 'admin-tlov';
  const normalize = value => String(value || '').trim().toLowerCase();
  const roomName = team => 'team:' + team;
  const publicMember = socket => ({
    id: socket.id,
    username: socket.data.identity.username,
    role: socket.data.identity.role,
    microphone: socket.data.microphone === true,
    sharing: socket.data.sharing === true
  });
  const membersIn = team => [...nsp.sockets.values()]
    .filter(socket => socket.connected && socket.data.callRoom === team)
    .map(publicMember);

  async function availableTeams() {
    const [teams, savedTeams] = await Promise.all([
      User.distinct('team', { isBanned: { $ne: true }, offboardedAt: null }),
      Team ? Team.find({}, { name: 1 }).lean() : []
    ]);
    const names = new Map();
    for (const value of teams) {
      const display = String(value || '').trim();
      if (display) names.set(normalize(display), display);
    }
    for (const row of savedTeams) {
      const display = String(row.name || '').trim();
      if (display) names.set(normalize(display), display);
    }
    const owner = await User.findOne({ username: 'fifflaren', isBanned: { $ne: true }, offboardedAt: null }, { team: 1 });
    if (owner) {
      const display = teamOf(owner);
      if (display) names.set(normalize(display), display);
    }
    return [...names.entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  }

  function leave(socket) {
    const team = socket.data.callRoom;
    if (!team) return;
    socket.data.callRoom = '';
    socket.data.microphone = false;
    socket.data.sharing = false;
    socket.leave(roomName(team));
    socket.to(roomName(team)).emit('call-participant-left', { id: socket.id });
    socket.to(roomName(team)).emit('call-participant-state', { id: socket.id, microphone: false, sharing: false });
  }

  nsp.use(async (socket, next) => {
    try {
      const user = await actor(socket.handshake.auth?.token);
      if (!user) return next(new Error('Сессия недействительна. Войди снова.'));
      socket.data.identity = {
        username: String(user.username || '').toLowerCase(),
        role: String(user.role || 'user'),
        team: teamOf(user)
      };
      next();
    } catch {
      next(new Error('Не удалось проверить доступ к созвону.'));
    }
  });

  nsp.on('connection', socket => {
    socket.on('call-rooms-list', async (payload, ack) => {
      // Older desktop clients send an empty payload before the acknowledgement callback.
      if (typeof payload === 'function') ack = payload;
      try {
        const identity = socket.data.identity;
        const teams = ['admin', 'head'].includes(identity.role)
          ? await availableTeams()
          : (identity.team ? [{ id: identity.team, name: identity.team }] : []);
        const result = teams.map(team => ({
          ...team,
          participants: membersIn(team.id)
        }));
        if (['admin', 'head'].includes(identity.role)) result.push({ id: ADMIN_ROOM, name: 'ТЛОВ', adminOnly: true, participants: membersIn(ADMIN_ROOM) });
        if (typeof ack === 'function') ack({ success: true, teams: result });
      } catch {
        if (typeof ack === 'function') ack({ success: false, message: 'Не удалось загрузить комнаты.' });
      }
    });

    socket.on('call-room-join', async (payload, ack) => {
      try {
        const wanted = normalize(payload?.team);
        const identity = socket.data.identity;
        if (!wanted) return typeof ack === 'function' && ack({ success: false, message: 'Выбери комнату.' });
        if (wanted === ADMIN_ROOM && !['admin', 'head'].includes(identity.role))
          return typeof ack === 'function' && ack({ success: false, message: 'Комната «ТЛОВ» доступна только администраторам и head.' });
        const globalTeamsAccess = ['admin', 'head'].includes(identity.role);
        if (wanted !== ADMIN_ROOM && !globalTeamsAccess && wanted !== identity.team)
          return typeof ack === 'function' && ack({ success: false, message: 'Можно подключиться только к созвону своей команды.' });
        if (wanted !== ADMIN_ROOM && globalTeamsAccess) {
          const teams = await availableTeams();
          if (!teams.some(team => team.id === wanted))
            return typeof ack === 'function' && ack({ success: false, message: 'Эта команда больше недоступна.' });
        }
        leave(socket);
        socket.data.callRoom = wanted;
        socket.data.microphone = false;
        socket.data.sharing = false;
        await socket.join(roomName(wanted));
        const others = membersIn(wanted).filter(member => member.id !== socket.id);
        if (typeof ack === 'function') ack({ success: true, team: wanted, participants: others });
        socket.to(roomName(wanted)).emit('call-participant-joined', publicMember(socket));
      } catch {
        if (typeof ack === 'function') ack({ success: false, message: 'Не удалось подключиться к созвону.' });
      }
    });

    socket.on('call-room-leave', () => leave(socket));

    socket.on('call-member-state', payload => {
      const team = socket.data.callRoom;
      if (!team || !payload || typeof payload !== 'object') return;
      if (typeof payload.microphone === 'boolean') socket.data.microphone = payload.microphone;
      if (typeof payload.sharing === 'boolean') socket.data.sharing = payload.sharing;
      socket.to(roomName(team)).emit('call-participant-state', {
        id: socket.id,
        microphone: socket.data.microphone === true,
        sharing: socket.data.sharing === true
      });
    });

    socket.on('call-signal', payload => {
      const team = socket.data.callRoom;
      const target = nsp.sockets.get(String(payload?.to || ''));
      const signal = payload?.signal;
      if (!team || !target || target.data.callRoom !== team || !signal || typeof signal !== 'object') return;
      const type = signal.type;
      if (!['offer', 'answer', 'ice'].includes(type)) return;
      if (type === 'ice' && (!signal.candidate || typeof signal.candidate !== 'object')) return;
      if (type !== 'ice' && (typeof signal.sdp !== 'string' || signal.sdp.length > 250000)) return;
      target.emit('call-signal', { from: socket.id, signal });
    });

    socket.on('disconnect', () => leave(socket));
  });

  return { namespace: nsp };
};
