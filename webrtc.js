// ============================================================
//  webrtc.js — "знакомство" устройств через Firebase Firestore
//  ------------------------------------------------------------
//  Раньше сайт пользовался бесплатным общим сервером PeerJS
//  (0.peerjs.com), чтобы ноутбук и телефоны нашли друг друга.
//  Этот сервер время от времени отдаёт 403 и рвёт соединение —
//  почините его настройками клиента нельзя, он просто недоступен.
//
//  Поэтому эту роль "справочной" теперь играет Firebase Firestore —
//  сервис Google, который заводится в твоём собственном бесплатном
//  проекте (см. README.md, раздел «Настройка Firebase»).
//
//  ВАЖНО: Firestore используется ТОЛЬКО чтобы один раз обменяться
//  служебными "визитками" WebRTC (SDP + ICE-кандидаты) — это пара
//  килобайт текста на каждого игрока. Сами рисунки, ставки и прочий
//  трафик игры идут напрямую между устройствами (peer-to-peer),
//  Firebase их не видит и не хранит.
// ============================================================

let _fbApp = null, _db = null;
function fbDb() {
  if (_db) return { db: _db, err: null };
  if (typeof firebase === 'undefined') return { db: null, err: 'не загрузился Firebase SDK (заблокирован интернетом или блокировщиком рекламы?)' };
  if (!window.FIREBASE_CONFIG || !FIREBASE_CONFIG.apiKey || /ВСТАВЬ/.test(FIREBASE_CONFIG.apiKey)) {
    return { db: null, err: 'не заполнен файл firebase-config.js — см. инструкцию в README.md' };
  }
  try {
    _fbApp = firebase.apps.length ? firebase.app() : firebase.initializeApp(FIREBASE_CONFIG);
    _db = firebase.firestore();
    return { db: _db, err: null };
  } catch (e) { return { db: null, err: 'ошибка инициализации Firebase: ' + (e && e.message || e) }; }
}

// Обёртка над RTCPeerConnection/RTCDataChannel с мини-API в духе PeerJS
// (.open, .send(obj), .on('open'|'data'|'close', cb)) — остальной код
// сайта (host.js/play.js) работает с этим объектом и ничего не знает
// про Firebase или сырой WebRTC.
function _wrapConn(pc) {
  const w = { open: false, _h: {} };
  w.on = (ev, cb) => { (w._h[ev] = w._h[ev] || []).push(cb); };
  const emit = (ev, a) => { (w._h[ev] || []).forEach(cb => { try { cb(a); } catch (e) { console.error(e); } }); };
  w.send = obj => { try { if (w.ch && w.ch.readyState === 'open') w.ch.send(JSON.stringify(obj)); } catch (e) { } };
  w.close = () => { try { w.ch && w.ch.close(); } catch (e) { } try { pc.close(); } catch (e) { } };
  w._wireChannel = ch => {
    w.ch = ch;
    ch.onopen = () => { w.open = true; emit('open'); };
    ch.onmessage = e => { try { emit('data', JSON.parse(e.data)); } catch (err) { } };
    ch.onclose = () => { if (w.open) { w.open = false; emit('close'); } };
    ch.onerror = () => { };
  };
  pc.onconnectionstatechange = () => {
    if (['failed', 'closed', 'disconnected'].includes(pc.connectionState) && w.open) { w.open = false; emit('close'); }
  };
  return w;
}

function _cleanupDoc(ref) {
  ['hostCandidates', 'guestCandidates'].forEach(sub => {
    ref.collection(sub).get().then(qs => qs.forEach(d => d.ref.delete().catch(() => { }))).catch(() => { });
  });
  ref.delete().catch(() => { });
}

// ---- ВЕДУЩИЙ: слушает подключения гостей ----
// onConn(connWrapper) вызывается для каждого нового гостя (аналог
// peer.on('connection', ...) из PeerJS). onStatus(msg, isError) сообщает
// о состоянии связи с Firestore (null msg = всё ок).
// Возвращает функцию остановки слежения.
function hostListen(roomCode, iceConfig, onConn, onStatus) {
  const { db, err } = fbDb();
  if (!db) { onStatus && onStatus(err, true); return () => { }; }
  const col = db.collection('rooms').doc(roomCode).collection('joins');
  const seen = new Set();
  let stopped = false;
  const unsub = col.onSnapshot(snap => {
    if (stopped) return;
    onStatus && onStatus(null, false);
    snap.docChanges().forEach(ch => {
      if (ch.type !== 'added') return;
      if (seen.has(ch.doc.id)) return; seen.add(ch.doc.id);
      handleJoin(ch.doc);
    });
  }, e => { if (!stopped) onStatus && onStatus(humanizeFbError(e), true); });

  function handleJoin(doc) {
    const data = doc.data(); if (!data || !data.offer) return;
    const pc = new RTCPeerConnection(iceConfig);
    const conn = _wrapConn(pc);
    pc.ondatachannel = e => conn._wireChannel(e.channel);
    const hostCandCol = doc.ref.collection('hostCandidates');
    pc.onicecandidate = e => { if (e.candidate) hostCandCol.add(e.candidate.toJSON()).catch(() => { }); };
    pc.setRemoteDescription(new RTCSessionDescription(data.offer))
      .then(() => pc.createAnswer())
      .then(answer => pc.setLocalDescription(answer).then(() => answer))
      .then(answer => doc.ref.update({ answer: { type: answer.type, sdp: answer.sdp } }))
      .catch(e => console.error('Ошибка подготовки ответа WebRTC', e));
    doc.ref.collection('guestCandidates').onSnapshot(s => {
      s.docChanges().forEach(c2 => { if (c2.type === 'added') pc.addIceCandidate(new RTCIceCandidate(c2.doc.data())).catch(() => { }); });
    });
    onConn(conn);
    setTimeout(() => _cleanupDoc(doc.ref), 60000); // служебные данные знакомства больше не нужны
  }
  return () => { stopped = true; try { unsub(); } catch (e) { } };
}

// ---- ИГРОК: подключается к ведущему ----
// Возвращает функцию отмены (остановить ожидание, закрыть соединение).
function playerJoin(roomCode, iceConfig, onConn, onStatus) {
  const { db, err } = fbDb();
  if (!db) { onStatus && onStatus(err, true); return () => { }; }
  const docRef = db.collection('rooms').doc(roomCode).collection('joins').doc();
  const pc = new RTCPeerConnection(iceConfig);
  const channel = pc.createDataChannel('game');
  const conn = _wrapConn(pc); conn._wireChannel(channel);
  let answered = false, stopped = false;
  const watchdog = setTimeout(() => { if (!conn.open && !stopped) onStatus && onStatus('не удалось установить соединение (таймаут)', true); }, 15000);
  pc.onicecandidate = e => { if (e.candidate) docRef.collection('guestCandidates').add(e.candidate.toJSON()).catch(() => { }); };
  pc.createOffer()
    .then(offer => pc.setLocalDescription(offer).then(() => offer))
    .then(offer => docRef.set({ offer: { type: offer.type, sdp: offer.sdp }, ts: Date.now() }))
    .catch(e => { onStatus && onStatus('ошибка подготовки предложения: ' + (e && e.message || e), true); });
  const unsub1 = docRef.onSnapshot(snap => {
    const data = snap.data();
    if (data && data.answer && !answered) {
      answered = true;
      pc.setRemoteDescription(new RTCSessionDescription(data.answer)).catch(e => { onStatus && onStatus('ошибка применения ответа: ' + (e && e.message || e), true); });
    }
  }, e => { if (!stopped) onStatus && onStatus(humanizeFbError(e), true); });
  const unsub2 = docRef.collection('hostCandidates').onSnapshot(s => {
    s.docChanges().forEach(c => { if (c.type === 'added') pc.addIceCandidate(new RTCIceCandidate(c.doc.data())).catch(() => { }); });
  });
  conn.on('open', () => { clearTimeout(watchdog); onStatus && onStatus(null, false); });
  onConn(conn);
  return () => {
    stopped = true; clearTimeout(watchdog);
    try { unsub1(); } catch (e) { } try { unsub2(); } catch (e) { }
    try { conn.close(); } catch (e) { }
    _cleanupDoc(docRef);
  };
}

function humanizeFbError(e) {
  const code = e && e.code;
  if (code === 'permission-denied') return 'Firestore запрещает доступ — проверь правила безопасности (см. README.md)';
  if (code === 'unavailable') return 'Firestore недоступен (нет сети?)';
  return (e && e.message) || String(e);
}
