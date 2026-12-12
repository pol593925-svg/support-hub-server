'use strict';

(() => {
  const ipc = (() => {
    try { return require('electron').ipcRenderer; }
    catch { return { invoke: async () => null }; }
  })();
  const $ = id => document.getElementById(id);
  let config = null, socket = null, rooms = [], selectedTeam = '', selfId = '', inRoom = false;
  let microphone = null, screen = null;
  const participants = new Map();
  const peers = new Map();
  const node = (tag, text, cls) => { const el = document.createElement(tag); if (text !== undefined) el.textContent = text; if (cls) el.className = cls; return el; };
  const isAdmin = () => config?.role === 'admin' || String(config?.username || '').toLowerCase() === 'fifflaren';
  const canSelectAnyTeam = () => isAdmin() || config?.role === 'head';
  const currentTeam = () => String(config?.team || '').trim().toLowerCase();
  function status(text) { const el = $('teamCallStatus'); if (el) el.textContent = text || ''; }
  function connection(text, online = false) { const el = $('teamCallConnection'); if (el) { el.textContent = text; el.classList.toggle('is-online', online); } }
  function emitAck(name, payload = {}) {
    return new Promise((resolve, reject) => {
      if (!socket?.connected) return reject(Error('Нет соединения с сервером созвона.'));
      socket.timeout(8000).emit(name, payload, (error, reply) => {
        if (error) return reject(Error('Сервер созвона не ответил.'));
        if (!reply?.success) return reject(Error(reply?.message || 'Не удалось выполнить действие.'));
        resolve(reply);
      });
    });
  }
  function updateLiveBadge() {
    const active = rooms.filter(room => (room.participants || []).length > 0).length;
    const badge = $('teamCallLiveCount');
    const tab = $('teamCallTabBtn');
    if (badge) badge.textContent = active ? '· ' + active + ' активн.' : '';
    if (tab) tab.classList.toggle('has-live', active > 0);
    const workTab = document.querySelector('.desk-work-tab[data-work-tab="teamcalls"]');
    if (workTab) {
      let workBadge = workTab.querySelector('.team-call-work-badge');
      if (active && !workBadge) { workBadge = node('span', undefined, 'team-call-work-badge'); workTab.append(workBadge); }
      if (workBadge) { workBadge.textContent = active ? String(active) : ''; workBadge.hidden = !active; }
    }
  }
  function renderRoomPicker() {
    const select = $('teamCallTeamSelect');
    const field = $('teamCallTeamField');
    const hint = $('teamCallTeamHint');
    if (!select || !field || !hint) return;
    field.hidden = !canSelectAnyTeam();
    hint.hidden = canSelectAnyTeam();
    const previous = selectedTeam;
    select.replaceChildren();
    for (const room of rooms) {
      const option = node('option', room.name);
      option.value = room.id;
      select.append(option);
    }
    if (canSelectAnyTeam()) {
      if (!rooms.length) {
        select.append(node('option', 'Нет доступных команд'));
        select.disabled = true;
        selectedTeam = '';
      } else {
        select.disabled = false;
        selectedTeam = rooms.some(room => room.id === previous) ? previous : rooms[0].id;
        select.value = selectedTeam;
      }
    } else {
      selectedTeam = currentTeam();
      select.value = selectedTeam;
      $('teamCallRoomName').textContent = rooms.find(room => room.id === selectedTeam)?.name || config?.team || 'Команда не назначена';
    }
    paintRoom();
    updateLiveBadge();
  }
  function selectedRoom() { return rooms.find(room => room.id === selectedTeam); }
  function paintRoom() {
    const room = selectedRoom();
    const title = $('teamCallRoomName');
    if (title && canSelectAnyTeam()) title.textContent = room?.name || 'Выбери команду';
    const dot = $('teamCallRoomDot');
    if (dot) dot.hidden = !((room?.participants || []).length || inRoom);
    renderParticipants();
  }
  function renderParticipants() {
    const list = $('teamCallParticipants');
    const count = $('teamCallMemberCount');
    if (!list || !count) return;
    const rows = [...participants.values()];
    if (inRoom && selfId) rows.unshift({ id: selfId, username: config?.username, microphone: !!microphone?.getAudioTracks().some(track => track.enabled), sharing: !!screen });
    count.textContent = String(rows.length);
    list.replaceChildren();
    if (!rows.length) list.append(node('p', 'В комнате пока никого нет.', 'team-call-empty'));
    for (const person of rows) {
      const row = node('div', undefined, 'team-call-person');
      const avatar = node('span', Array.from(person.username || '?')[0].toUpperCase(), 'team-call-avatar');
      const info = node('div', undefined, 'team-call-person-info');
      info.append(node('strong', (person.username || 'Участник') + (person.id === selfId ? ' · ты' : '')));
      info.append(node('small', person.sharing ? 'Показывает экран' : person.microphone ? 'Микрофон включён' : 'В комнате'));
      row.append(avatar, info, node('span', person.microphone ? '●' : '○', person.microphone ? 'team-call-mic-on' : 'team-call-mic-off'));
      list.append(row);
    }
    const button = $('teamCallJoin');
    if (button) button.hidden = inRoom;
    $('teamCallLeave').hidden = !inRoom;
    $('teamCallControls').hidden = !inRoom;
  }
  function renderStreams() {
    const stage = $('teamCallStreams');
    if (!stage) return;
    stage.replaceChildren();
    const live = [...peers.entries()];
    if (!inRoom || !live.length) {
      const welcome = node('div', undefined, 'team-call-welcome');
      welcome.append(node('span', '▣'), node('strong', inRoom ? 'Ты в комнате' : 'Рабочее пространство команды'));
      welcome.append(node('small', inRoom ? 'Подключившиеся сотрудники появятся здесь.' : 'Экран появится только после того, как участник сам нажмёт «Поделиться экраном».'));
      stage.append(welcome);
    }
    for (const [id, state] of live) {
      const tile = node('article', undefined, 'team-call-tile');
      const video = node('video');
      video.autoplay = true; video.playsInline = true; video.muted = true;
      video.srcObject = state.stream;
      const hasVideo = state.stream.getVideoTracks().some(track => track.readyState === 'live');
      video.hidden = !hasVideo;
      const placeholder = node('div', undefined, 'team-call-screen-placeholder');
      placeholder.append(node('span', Array.from(state.member.username || '?')[0].toUpperCase()), node('small', state.member.sharing ? 'Подключаем экран…' : 'Экран не включён'));
      placeholder.hidden = hasVideo;
      const audio = node('audio'); audio.autoplay = true; audio.srcObject = state.stream;
      const footer = node('div', undefined, 'team-call-tile-footer');
      footer.append(node('strong', state.member.username || 'Участник'), node('span', state.member.sharing ? 'ЭКРАН' : state.member.microphone ? 'ГОЛОС' : 'В КОМНАТЕ'));
      tile.append(video, placeholder, audio, footer); stage.append(tile);
    }
    const hint = $('teamCallStageHint');
    if (hint) hint.textContent = live.length ? live.length + ' участников в комнате' : inRoom ? 'Ожидаем участников' : 'После подключения здесь появятся участники';
  }
  function updateMember(member) {
    if (!member?.id || member.id === selfId) return;
    participants.set(member.id, { ...(participants.get(member.id) || {}), ...member });
    const peer = peers.get(member.id); if (peer) peer.member = participants.get(member.id);
    renderParticipants();
    renderStreams();
  }
  function removePeer(id) {
    const state = peers.get(id);
    if (state) { state.pc.ontrack = null; state.pc.close(); state.stream.getTracks().forEach(track => track.stop()); }
    peers.delete(id); participants.delete(id); renderParticipants(); renderStreams();
  }
  function sendSignal(id, signal) {
    if (socket?.connected && inRoom) socket.emit('call-signal', { to: id, signal });
  }
  function chooseSource(sources) {
    if (!sources.length) return Promise.resolve(null);
    let dialog = document.getElementById('teamCallSourcePicker');
    if (!dialog) {
      dialog = document.createElement('dialog'); dialog.id = 'teamCallSourcePicker'; dialog.className = 'team-call-source-dialog';
      document.body.append(dialog);
    }
    dialog.replaceChildren();
    const heading = node('div', undefined, 'team-call-source-head');
    const title = node('div'); title.append(node('strong', 'Выбери, чем поделиться'), node('small', 'Будет виден только выбранный экран или окно.'));
    const close = node('button', 'Отмена', 'team-call-source-cancel'); close.type = 'button';
    heading.append(title, close);
    const grid = node('div', undefined, 'team-call-source-grid');
    for (const source of sources) {
      const button = node('button', undefined, 'team-call-source'); button.type = 'button';
      const image = node('img'); image.src = source.thumbnail; image.alt = ''; image.loading = 'lazy';
      button.append(image, node('span', source.name));
      button.onclick = () => { dialog.close(); dialog.dispatchEvent(new CustomEvent('picked', { detail: source })); };
      grid.append(button);
    }
    dialog.append(heading, grid);
    return new Promise(resolve => {
      const picked = event => { cleanup(); resolve(event.detail || null); };
      const cancelled = () => { cleanup(); resolve(null); };
      const cleanup = () => { dialog.removeEventListener('picked', picked); dialog.removeEventListener('cancel', cancelled); close.onclick = null; };
      dialog.addEventListener('picked', picked, { once: true });
      dialog.addEventListener('cancel', cancelled, { once: true });
      close.onclick = () => { dialog.close(); dialog.dispatchEvent(new CustomEvent('picked', { detail: null })); };
      dialog.showModal();
    });
  }
  function ensurePeer(member) {
    if (!member?.id || member.id === selfId) return null;
    if (peers.has(member.id)) return peers.get(member.id);
    participants.set(member.id, { ...(participants.get(member.id) || {}), ...member });
    const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
    const state = {
      pc,
      member: participants.get(member.id),
      stream: new MediaStream(),
      audio: pc.addTransceiver('audio', { direction: 'sendrecv' }),
      video: pc.addTransceiver('video', { direction: 'sendrecv' }),
      polite: String(config?.username || '').localeCompare(String(member.username || ''), 'en') > 0,
      makingOffer: false, ignoreOffer: false, settingAnswer: false, pendingIce: []
    };
    peers.set(member.id, state);
    const micTrack = microphone?.getAudioTracks()[0];
    const screenTrack = screen?.getVideoTracks()[0];
    if (micTrack) state.audio.sender.replaceTrack(micTrack).catch(() => {});
    if (screenTrack) state.video.sender.replaceTrack(screenTrack).catch(() => {});
    pc.onicecandidate = event => { if (event.candidate) sendSignal(member.id, { type: 'ice', candidate: event.candidate.toJSON() }); };
    pc.ontrack = event => {
      if (!state.stream.getTracks().includes(event.track)) state.stream.addTrack(event.track);
      event.track.onended = renderStreams;
      renderParticipants(); renderStreams();
    };
    pc.onnegotiationneeded = async () => {
      try {
        state.makingOffer = true;
        await pc.setLocalDescription();
        sendSignal(member.id, { type: pc.localDescription.type, sdp: pc.localDescription.sdp });
      } catch (error) { status('Не удалось согласовать медиапоток: ' + error.message); }
      finally { state.makingOffer = false; }
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed') status('Нет прямого медиасоединения с ' + (state.member.username || 'участником') + '. Проверь сеть или TURN-сервер.');
      if (pc.connectionState === 'connected') status('Соединение установлено.');
    };
    renderParticipants(); renderStreams();
    return state;
  }
  async function handleSignal(message) {
    if (!inRoom || !message?.from || !message.signal) return;
    const member = participants.get(message.from);
    if (!member) return;
    const state = ensurePeer(member), pc = state.pc, signal = message.signal;
    try {
      if (signal.type === 'ice') {
        if (pc.remoteDescription) await pc.addIceCandidate(signal.candidate);
        else state.pendingIce.push(signal.candidate);
        return;
      }
      const collision = signal.type === 'offer' && (state.makingOffer || pc.signalingState !== 'stable');
      state.ignoreOffer = !state.polite && collision;
      if (state.ignoreOffer) return;
      state.settingAnswer = signal.type === 'answer';
      if (collision && state.polite) await pc.setLocalDescription({ type: 'rollback' });
      await pc.setRemoteDescription({ type: signal.type, sdp: signal.sdp });
      state.settingAnswer = false;
      for (const candidate of state.pendingIce.splice(0)) await pc.addIceCandidate(candidate);
      if (signal.type === 'offer') {
        await pc.setLocalDescription();
        sendSignal(message.from, { type: 'answer', sdp: pc.localDescription.sdp });
      }
    } catch (error) {
      state.settingAnswer = false;
      if (!state.ignoreOffer) status('Проблема соединения с участником. Попробуй подключиться ещё раз.');
    }
  }
  async function loadRooms() {
    try {
      const reply = await emitAck('call-rooms-list');
      rooms = reply.teams || [];
      renderRoomPicker();
      connection('Сервер на связи', true);
      if (!rooms.length) status('К аккаунту пока не привязана команда.');
      else if (!inRoom) status(canSelectAnyTeam() ? 'Выбери комнату и подключись.' : 'Подключись к созвону своей команды.');
    } catch (error) { connection('Нет связи с сервером', false); status(error.message); }
  }
  async function joinRoom() {
    if (inRoom || !selectedTeam) return;
    const button = $('teamCallJoin'); button.disabled = true;
    status('Подключаемся к комнате…');
    try {
      const reply = await emitAck('call-room-join', { team: selectedTeam });
      inRoom = true; selfId = socket.id;
      participants.clear(); peers.clear();
      for (const person of reply.participants || []) participants.set(person.id, person);
      $('teamCallRoomName').textContent = selectedRoom()?.name || reply.team;
      $('teamCallRoomDot').hidden = false;
      status('Ты в созвоне. Микрофон и экран выключены.');
      renderParticipants(); renderStreams();
      for (const person of reply.participants || []) ensurePeer(person);
      rooms = rooms.map(room => room.id === reply.team ? { ...room, participants: [...(room.participants || []), { id: selfId }] } : room);
      updateLiveBadge();
    } catch (error) { status(error.message); }
    finally { button.disabled = false; }
  }
  async function leaveRoom() {
    if (!inRoom) return;
    await stopShare(false);
    await setMicrophone(false, false);
    socket?.emit('call-room-leave');
    for (const id of [...peers.keys()]) removePeer(id);
    participants.clear(); inRoom = false; selfId = '';
    renderParticipants(); renderStreams(); paintRoom();
    status('Ты вышел из созвона.');
    await loadRooms();
  }
  async function setMicrophone(enabled, showStatus = true) {
    const button = $('teamCallMic');
    try {
      if (enabled) {
        if (!microphone) microphone = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false });
        const track = microphone.getAudioTracks()[0];
        if (!track) throw Error('Микрофон не найден.');
        track.enabled = true;
        for (const state of peers.values()) await state.audio.sender.replaceTrack(track);
        button.textContent = 'Выключить микрофон'; button.setAttribute('aria-pressed', 'true');
        if (showStatus) status('Микрофон включён.');
      } else {
        if (microphone) { microphone.getTracks().forEach(track => track.stop()); microphone = null; }
        for (const state of peers.values()) await state.audio.sender.replaceTrack(null).catch(() => {});
        button.textContent = 'Включить микрофон'; button.setAttribute('aria-pressed', 'false');
        if (showStatus) status('Микрофон выключен.');
      }
      if (inRoom) socket.emit('call-member-state', { microphone: !!microphone });
      renderParticipants();
    } catch (error) { if (showStatus) status('Не удалось включить микрофон: ' + error.message); }
  }
  async function stopShare(showStatus = true) {
    if (screen) { screen.getTracks().forEach(track => track.stop()); screen = null; }
    for (const state of peers.values()) await state.video.sender.replaceTrack(null).catch(() => {});
    const button = $('teamCallShare');
    button.textContent = 'Поделиться экраном'; button.setAttribute('aria-pressed', 'false');
    ipc.invoke('team-call:end-capture').catch(() => {});
    if (inRoom) socket?.emit('call-member-state', { sharing: false });
    renderParticipants();
    if (showStatus) status('Демонстрация экрана остановлена.');
  }
  async function startShare() {
    if (!inRoom || screen) return;
    try {
      if (config?.web) {
        screen = await navigator.mediaDevices.getDisplayMedia({ audio: false, video: { frameRate: { ideal: 15, max: 20 }, width: { ideal: 1600 }, height: { ideal: 900 } } });
      } else {
        const sources = await ipc.invoke('team-call:sources');
        const source = await chooseSource(sources || []);
        if (!source) { await ipc.invoke('team-call:end-capture').catch(() => {}); status('Демонстрация отменена.'); return; }
        screen = await navigator.mediaDevices.getUserMedia({ audio: false, video: { mandatory: {
          chromeMediaSource: 'desktop', chromeMediaSourceId: source.id,
          maxWidth: 1600, maxHeight: 900, maxFrameRate: 15
        } } });
      }
      const track = screen.getVideoTracks()[0];
      if (!track) throw Error('Источник экрана не выбран.');
      track.contentHint = 'detail';
      track.onended = () => { if (screen) stopShare(); };
      for (const state of peers.values()) await state.video.sender.replaceTrack(track);
      $('teamCallShare').textContent = 'Остановить показ'; $('teamCallShare').setAttribute('aria-pressed', 'true');
      socket.emit('call-member-state', { sharing: true });
      status('Ты показываешь экран. Останови трансляцию в любой момент.');
      renderParticipants();
    } catch (error) {
      if (screen) await stopShare(false);
      else ipc.invoke('team-call:end-capture').catch(() => {});
      status(error.name === 'NotAllowedError' ? 'Демонстрация отменена или запрещена.' : 'Не удалось начать демонстрацию: ' + error.message);
    }
  }
  function bindEvents() {
    $('teamCallTeamSelect').onchange = event => {
      if (inRoom) leaveRoom();
      selectedTeam = event.target.value;
      paintRoom();
    };
    $('teamCallJoin').onclick = joinRoom;
    $('teamCallLeave').onclick = leaveRoom;
    $('teamCallMic').onclick = () => setMicrophone(!microphone);
    $('teamCallShare').onclick = () => screen ? stopShare() : startShare();
    $('teamCallTabBtn').addEventListener('click', () => loadRooms());
    $('logoutBtn')?.addEventListener('click', stop);
  }
  function start(options) {
    stop();
    config = options;
    if (!config?.token || !config?.io) return;
    rooms = []; selectedTeam = currentTeam();
    bindEvents();
    connection('Подключаемся…', false);
    socket = config.io(config.server + '/team-calls', { auth: { token: config.token }, transports: ['websocket', 'polling'] });
    socket.on('connect', () => { connection('Сервер на связи', true); loadRooms(); });
    socket.on('connect_error', error => { connection('Нет связи с сервером', false); status(error.message || 'Не удалось подключиться.'); });
    socket.on('disconnect', () => {
      if (screen) screen.getTracks().forEach(track => track.stop());
      if (microphone) microphone.getTracks().forEach(track => track.stop());
      screen = microphone = null;
      ipc.invoke('team-call:end-capture').catch(() => {});
      $('teamCallMic').textContent = 'Включить микрофон'; $('teamCallMic').setAttribute('aria-pressed', 'false');
      $('teamCallShare').textContent = 'Поделиться экраном'; $('teamCallShare').setAttribute('aria-pressed', 'false');
      if (inRoom) {
        for (const id of [...peers.keys()]) removePeer(id);
        participants.clear(); inRoom = false; selfId = ''; renderParticipants(); renderStreams();
      }
      connection('Соединение прервано', false);
      status('Связь с созвоном прервалась. Подключись снова.');
    });
    socket.on('call-participant-joined', person => { updateMember(person); loadRooms(); });
    socket.on('call-participant-left', person => { removePeer(person?.id); loadRooms(); });
    socket.on('call-participant-state', state => {
      const person = participants.get(state?.id);
      if (!person) return;
      Object.assign(person, { microphone: state.microphone === true, sharing: state.sharing === true });
      const peer = peers.get(state.id); if (peer) peer.member = person;
      renderParticipants(); renderStreams();
    });
    socket.on('call-signal', handleSignal);
  }
  function stop() {
    if (inRoom) socket?.emit('call-room-leave');
    inRoom = false;
    if (screen) screen.getTracks().forEach(track => track.stop());
    ipc.invoke('team-call:end-capture').catch(() => {});
    if (microphone) microphone.getTracks().forEach(track => track.stop());
    microphone = screen = null;
    for (const state of peers.values()) state.pc.close();
    peers.clear(); participants.clear(); selfId = '';
    socket?.disconnect(); socket = null; config = null;
  }
  window.HubTeamCallsApp = { start, stop, refresh: loadRooms };
})();
