// ================= ЭКРАН ВЕДУЩЕГО (проектор) =================
// Связь: WebRTC, "знакомство" устройств через Firebase (см. webrtc.js). Телефоны могут быть в ЛЮБЫХ сетях.
const stage = $('#stage'), bar = $('#bar');
const H = { players: {}, phase: 'lobby', timers: [], ready: false };
let onNext = null, onPrev = null;
const EM = ['🎅', '🤶', '🧝', '⛄', '🦌', '🎄', '⭐', '🎁', '🔔', '🍪', '🧦', '❄️'];
const BOTN = ['Аня', 'Борис', 'Вика', 'Глеб', 'Даша', 'Егор', 'Жанна', 'Зоя', 'Илья', 'Катя', 'Лев', 'Мила'];
startSnow();

const setT = (fn, ms) => { const t = setTimeout(fn, ms); H.timers.push(t); return t; };
const setI = (fn, ms) => { const t = setInterval(fn, ms); H.timers.push(t); return t; };
const clearT = () => { H.timers.forEach(t => { clearTimeout(t); clearInterval(t); }); H.timers = []; };
const all = () => Object.values(H.players);
const active = () => all().filter(p => p.bot || p.online);

let AC;
function beep(f = 600, d = .12, type = 'triangle', v = .15, delay = 0) {
  try {
    AC = AC || new (window.AudioContext || window.webkitAudioContext)();
    const o = AC.createOscillator(), g = AC.createGain(), t0 = AC.currentTime + delay;
    o.type = type; o.frequency.value = f; g.gain.value = v; o.connect(g); g.connect(AC.destination);
    o.start(t0); g.gain.exponentialRampToValueAtTime(.0001, t0 + d); o.stop(t0 + d);
  } catch (e) { }
}
const fanfare = () => [523, 659, 784, 1047].forEach((f, i) => beep(f, .25, 'triangle', .15, i * .12));

function setBar(list) {
  bar.innerHTML = '';
  list.forEach(b => {
    const e = document.createElement('button'); e.className = 'btn ' + (b.cls || 'ghost'); e.textContent = b.l; e.onclick = b.fn; bar.appendChild(e);
  });
}
function showOverlay(html, ms, cb) {
  const el = document.createElement('div'); el.className = 'overlay'; el.innerHTML = html; document.body.appendChild(el);
  setT(() => { el.remove(); cb && cb(); }, ms);
  return el;
}

// ---------- сеть ----------
function genCode() { const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let s = ''; for (let i = 0; i < 4; i++) s += a[Math.random() * a.length | 0]; return s; }
H.netMsg = '● Подключаемся к серверу связи…'; H.netColor = 'var(--gold)'; H.netErr = false;
function setNet(txt, color, err, retryFn) {
  H.netMsg = txt; H.netColor = color; H.netErr = !!err;
  const n = $('#net'); if (n) { n.innerHTML = txt; n.style.color = color; }
  const b = $('#netretry'); if (b) { b.style.display = err ? 'inline-block' : 'none'; if (retryFn) b.onclick = retryFn; }
}
function startHostNet() {
  H.code = localStorage.getItem(APP + 'code') || genCode();
  localStorage.setItem(APP + 'code', H.code);
  if (H.unsub) { try { H.unsub(); } catch (e) { } }
  H.ready = false; setNet('● Подключаемся к серверу связи…', 'var(--gold)', false);
  H.unsub = hostListen(H.code, ICE, conn => {
    conn.on('data', d => onMsg(conn, d));
    conn.on('close', () => onClose(conn));
  }, (err, isErr) => {
    if (isErr) {
      H.ready = false;
      setNet(`⚠️ ${esc(err)} <button id="netretry" class="btn ghost" style="padding:4px 12px;font-size:.75rem;margin-left:6px">Повторить сейчас</button>`, 'var(--red)', true, startHostNet);
      clearTimeout(H.netT); H.netT = setTimeout(startHostNet, 8000);
    } else if (!H.ready) {
      H.ready = true; clearTimeout(H.netT); setNet('● Онлайн', 'var(--green)', false);
    } else {
      setNet('● Онлайн', 'var(--green)', false);
    }
  });
}
function joinUrl() { const u = new URL('play.html', location.href); u.search = ''; u.hash = ''; return u.href + '?h=' + H.code; }

const send = (c, m) => { try { c && c.open && c.send(m); } catch (e) { } };
const sendP = (p, m) => p && p.conn && send(p.conn, m);
const bcast = m => all().forEach(p => sendP(p, m));

function onMsg(c, d) {
  if (!d || !d.t) return;
  if (d.t === 'join') {
    const name = String(d.name || 'Гость').trim().slice(0, 16) || 'Гость';
    let p = H.players[d.pid];
    if (!p) p = H.players[d.pid] = { id: d.pid, name, coins: 1000, items: [], done: false };
    else p.name = name;
    p.conn = c; p.online = true; c._pid = d.pid;
    send(c, { t: 'hi', name: p.name });
    sendState(p); lobbyList(); return;
  }
  const p = H.players[c._pid]; if (!p) return;
  if (d.t === 'draw' && H.phase === 'draw' && H.drawers && H.drawers.includes(p) && !p.done) {
    p.img = d.img; p.done = true; markDone(); maybeFinish();
  } else if (d.t === 'bid') {
    const e = placeBid(p, +d.amt); if (e) sendP(p, { t: 'err', msg: e });
  }
}
function onClose(c) { const p = H.players[c._pid]; if (p && p.conn === c) { p.online = false; lobbyList(); } }

function sendState(p) {
  const ph = H.phase;
  if (ph === 'lobby') sendP(p, { t: 'lobby' });
  else if (ph === 'draw' && p.task && !p.done) sendP(p, { ...p.task, seconds: Math.max(1, Math.round((H.drawEnd - Date.now()) / 1000)) });
  else if (ph === 'draw') sendP(p, { t: 'wait', msg: p.task ? 'Готово! Ждём остальных ✨' : 'Раунд идёт — присоединишься к аукциону 🎁' });
  else if (ph === 'auc') pushAuc(p);
  else if (ph === 'final' && p.final != null) sendFinal(p);
  else sendP(p, { t: 'wait', msg: 'Смотри на экран 👀' });
}

// ---------- лобби ----------
function renderLobby() {
  clearT(); document.querySelectorAll('.overlay').forEach(e => e.remove());
  H.phase = 'lobby'; H.a = null; bcast({ t: 'lobby' });
  const url = joinUrl(); let svg = '';
  try { const q = qrcode(0, 'M'); q.addData(url); q.make(); svg = q.createSvgTag({ cellSize: 6, margin: 0, scalable: true }); } catch (e) { svg = '<p style="color:#000">Ошибка QR</p>'; }
  const warn = location.protocol === 'file:' ? '<div style="color:var(--red);font-weight:600">⚠️ Открыт как файл! Нужна ссылка GitHub Pages</div>' : '';
  stage.innerHTML = `<div class="screen">
  <h1 class="title">🎄 Новогодний Адвент 🎁</h1>
  <div class="lobby">
    <div class="glass qrcard">
      <div class="sub">Наведи камеру телефона на QR-код</div>
      <div class="qrbox">${svg}</div>
      <div class="code">${H.code}</div>
      <div class="small">${esc(url)}</div>${warn}
      <div class="small" id="net" style="color:var(--gold)">● Подключаемся к серверу связи…</div><button id="netretry" class="btn ghost" style="display:none;padding:4px 12px;font-size:.75rem;margin-top:4px">Повторить сейчас</button>
      <div class="small" style="color:var(--muted)">Если тут красная ошибка про Firebase/Firestore — проверь, что заполнен firebase-config.js (см. README.md). Если ошибка другая — попробуй VPN или сменить сеть и на ноутбуке, и на телефонах.</div>
    </div>
    <div class="right">
      <div class="sub" id="cnt"></div>
      <div class="glass plist" id="plist"><div class="sub" id="empty" style="width:100%;padding:30px">Ждём игроков… сканируйте QR-код 📱</div></div>
      <div class="games">
        <div class="glass gcard"><h3>🎨 Рисуем вдвоём</h3>
          <p>Случайные пары: один рисует верх, другой — низ. Потом всё складывается в журнал.</p>
          <div class="opts">
            <label>Раундов<select id="o-rounds"><option>1</option><option>2</option><option selected>3</option><option>4</option><option>5</option></select></label>
            <label>Время<select id="o-secs"><option value="60">1:00</option><option value="90">1:30</option><option value="120" selected>2:00</option><option value="150">2:30</option><option value="180">3:00</option></select></label>
            <label>Пары<select id="o-mode"><option value="same">те же</option><option value="new">новые каждый раунд</option></select></label>
          </div>
          <button class="btn" id="g1">Начать рисование ▶</button></div>
        <div class="glass gcard"><h3>🔨 Аукцион подарков</h3>
          <p>У всех по 1000 монет. Покупай лоты, а в конце узнаем их настоящую цену!</p>
          <div class="opts">
            <label>Лотов<select id="o-mult"><option value="1">1 на игрока</option><option value="1.5" selected>1.5 на игрока</option><option value="2">2 на игрока</option></select></label>
            <label>Пауза между «стуками»<select id="o-gap"><option value="3">3 сек</option><option value="5" selected>5 сек</option><option value="8">8 сек</option><option value="10">10 сек</option><option value="15">15 сек</option></select></label>
          </div>
          <button class="btn gold" id="g2">Начать аукцион ▶</button></div>
      </div>
    </div>
  </div></div>`;
  $('#g1').onclick = startDraw; $('#g2').onclick = startAuction;
  setNet(H.netMsg, H.netColor, H.netErr, H.netErr ? startHostNet : null);
  onNext = onPrev = null;
  setBar([
    { l: '🤖 +5 тест-ботов', fn: () => { for (let i = 0; i < 5; i++) { const id = 'bot' + (Object.keys(H.players).length + 1) + i; H.players[id] = { id, bot: true, name: '🤖 ' + BOTN[Math.random() * BOTN.length | 0], coins: 1000, items: [] }; } lobbyList(); } },
    { l: '🧹 Убрать отключённых', fn: () => { all().forEach(p => { if (!p.online && !p.bot) delete H.players[p.id]; }); lobbyList(); } },
    { l: '⛶ Полный экран', fn: () => document.documentElement.requestFullscreen && document.documentElement.requestFullscreen() }
  ]);
  lobbyList();
}
function lobbyList() {
  const el = $('#plist'); if (!el || H.phase !== 'lobby') return;
  $$('[data-id]', el).forEach(c => { if (!H.players[c.dataset.id]) c.remove(); });
  all().forEach(p => {
    let c = el.querySelector(`[data-id="${p.id}"]`);
    if (!c) { c = document.createElement('div'); c.className = 'chip'; c.dataset.id = p.id; c.innerHTML = `<i>${EM[Math.random() * EM.length | 0]}</i><span></span>`; el.appendChild(c); beep(700 + Math.random() * 300, .08, 'sine', .1); }
    c.querySelector('span').textContent = p.name; c.classList.toggle('off', !p.bot && !p.online);
  });
  const n = active().length; $('#empty').style.display = all().length ? 'none' : 'block';
  $('#cnt').textContent = n ? `В игре: ${n} 🎉` : '';
}

// ---------- ИГРА 1: РИСОВАНИЕ ----------
function startDraw() {
  if (active().length < 2) return toast('Нужно минимум 2 игрока 🙂');
  H.d = { rounds: +$('#o-rounds').value, secs: +$('#o-secs').value, reshuffle: $('#o-mode').value === 'new', round: 0, results: [], pairs: null };
  all().forEach(p => { p.task = null; p.done = false; });
  roundIntro();
}
function makePairs() {
  const ps = shuffle(active()), out = [];
  for (let i = 0; i < ps.length; i += 2) out.push({ a: ps[i], b: ps[i + 1] || null, subs: shuffle(SUBJECTS) });
  return out;
}
function roundIntro() {
  clearT(); H.phase = 'drawIntro'; const d = H.d;
  if (!d.pairs || (d.reshuffle && d.round > 0)) d.pairs = makePairs();
  d.cur = d.pairs.map((pr, i) => {
    const flip = d.round % 2 === 1 && !!pr.b;
    return { pr, s: pr.subs[d.round % pr.subs.length], top: flip ? pr.b : pr.a, bot: flip ? pr.a : pr.b, idx: i };
  });
  all().forEach(p => sendP(p, { t: 'wait', msg: 'Смотри на экран — там твоя пара! 👀' }));
  const card = (c, i) => c.pr.b
    ? `<div class="glass pair" style="animation-delay:${i * .18}s"><div class="pn">${esc(c.top.name)}<b>+</b>${esc(c.bot.name)}</div><div class="pr">«${esc(c.s.name)}»<br>${esc(c.top.name)} — верх · ${esc(c.bot.name)} — низ</div></div>`
    : `<div class="glass pair solo" style="animation-delay:${i * .18}s"><div class="pn">${esc(c.top.name)} ⭐</div><div class="pr">Остался без пары — рисует «${esc(c.s.name)}» целиком!</div></div>`;
  stage.innerHTML = `<div class="screen"><h1 class="title">Раунд ${d.round + 1} из ${d.rounds}</h1>
    <div class="sub" style="margin-bottom:2vh">${d.round === 0 || d.reshuffle ? 'Вот как вы разбились по парам! 🎲' : 'Рисуем дальше — теперь роли поменялись! 🔄'}</div>
    <div class="pairs">${d.cur.map(card).join('')}</div></div>`;
  fanfare(); confetti(60);
  onNext = startRound; onPrev = null;
  setBar([{ l: 'Старт раунда ▶', cls: 'gold', fn: startRound }, { l: '🏠 В меню', fn: renderLobby }]);
}
function botImg(w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.lineCap = 'round'; x.lineWidth = 8;
  for (let i = 0; i < 7; i++) { x.strokeStyle = ['#2d6a4f', '#ef476f', '#ffd166', '#118ab2', '#8b5a2b'][i % 5]; x.beginPath(); x.moveTo(rnd(20, w - 20), rnd(0, h)); x.quadraticCurveTo(rnd(0, w), rnd(0, h), rnd(20, w - 20), rnd(0, h)); x.stroke(); }
  return c.toDataURL('image/jpeg', .7);
}
function startRound() {
  clearT(); H.phase = 'draw'; const d = H.d; H.fin = false; H.collecting = false;
  all().forEach(p => { p.task = null; p.done = false; p.img = null; });
  d.cur.forEach(c => {
    const mk = (p, part, partner) => {
      p.task = { t: 'draw', round: d.round + 1, total: d.rounds, part, subject: c.s.name, partner: partner ? partner.name : null,
        task: part === 'full' ? `Нарисуй «${c.s.name}» целиком!` : `Нарисуй ${part === 'top' ? c.s.top : c.s.bottom}` };
    };
    if (!c.pr.b) mk(c.top, 'full', null); else { mk(c.top, 'top', c.bot); mk(c.bot, 'bottom', c.top); }
  });
  H.drawers = d.cur.flatMap(c => [c.top, c.bot].filter(Boolean));
  H.drawEnd = Date.now() + d.secs * 1000;
  H.drawers.forEach(p => {
    sendP(p, { ...p.task, seconds: d.secs });
    if (p.bot) setT(() => { p.img = botImg(400, p.task.part === 'full' ? 600 : 300); p.done = true; markDone(); maybeFinish(); }, rnd(d.secs * .3, d.secs * .85) * 1000);
  });
  all().filter(p => !H.drawers.includes(p)).forEach(p => sendP(p, { t: 'wait', msg: 'Раунд идёт — присоединишься к аукциону 🎁' }));
  stage.innerHTML = `<div class="screen"><h1 class="title">Рисуем! ✏️ Раунд ${d.round + 1}/${d.rounds}</h1>
    <div class="timer"><div class="ring"><svg viewBox="0 0 200 200"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#06d6a0"/><stop offset="1" stop-color="#ef476f"/></linearGradient></defs>
    <circle class="bg" cx="100" cy="100" r="90"/><circle class="fg" id="fg" cx="100" cy="100" r="90" stroke-dasharray="565.5" stroke-dashoffset="0"/></svg><div class="num" id="tnum"></div></div>
    <div class="sub">Смотри в телефон 📱 Готовы: <b id="dc">0</b> из ${H.drawers.length}</div>
    <div class="done-list" id="dl">${H.drawers.map(p => `<span class="chip" data-id="${p.id}">${esc(p.name)}</span>`).join('')}</div></div></div>`;
  onNext = null; onPrev = null;
  setBar([{ l: '⏭ Закончить раунд сейчас', fn: () => { H.drawEnd = Date.now(); } }, { l: '🏠 В меню', fn: renderLobby }]);
  H.tick = setI(tick, 250); tick();
}
function tick() {
  const left = Math.max(0, (H.drawEnd - Date.now()) / 1000), fg = $('#fg'), nm = $('#tnum'); if (!fg) return;
  fg.style.strokeDashoffset = 565.5 * (1 - left / H.d.secs);
  const s = Math.ceil(left); nm.textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  if (left <= 0 && !H.collecting) collect();
}
function collect() {
  H.collecting = true; H.drawers.forEach(p => { if (!p.done) sendP(p, { t: 'collect' }); });
  setT(finalizeRound, 3500);
}
function markDone() {
  if (!H.drawers) return; let n = 0;
  H.drawers.forEach(p => { if (p.done) { n++; const c = $(`#dl [data-id="${p.id}"]`); if (c && !c.classList.contains('ok')) { c.classList.add('ok'); beep(900, .08, 'sine', .1); } } });
  const dc = $('#dc'); if (dc) dc.textContent = n;
}
function maybeFinish() { if (H.phase === 'draw' && !H.fin && H.drawers.every(p => p.done)) setT(finalizeRound, H.collecting ? 200 : 900); }
async function compose(c) {
  const cv = document.createElement('canvas'); cv.width = 400; cv.height = 600; const x = cv.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, 400, 600);
  const put = (src, y, h) => new Promise(r => { if (!src) return r(); const i = new Image(); i.onload = () => { x.drawImage(i, 0, y, 400, h); r(); }; i.onerror = r; i.src = src; });
  if (!c.pr.b) await put(c.top.img, 0, 600); else { await put(c.top.img, 0, 300); await put(c.bot.img, 300, 300); }
  return cv.toDataURL('image/jpeg', .9);
}
async function finalizeRound() {
  if (H.fin) return; H.fin = true; clearT(); const d = H.d;
  stage.innerHTML = `<div class="screen"><div class="timer"><div class="bigem" style="font-size:7rem;animation:float 1.5s infinite">🎨</div><h2 class="title">Собираем рисунки…</h2></div></div>`;
  setBar([]);
  for (const c of d.cur) d.results.push({ round: d.round + 1, subject: c.s.name, names: c.pr.b ? [c.top.name, c.bot.name] : [c.top.name], img: await compose(c) });
  d.round++;
  if (d.round < d.rounds) roundIntro(); else openGallery();
}
function openGallery() {
  clearT(); H.phase = 'gallery'; bcast({ t: 'wait', msg: 'Журнал на экране! Смотри 📖' });
  H.g = { i: 0, items: [{ cover: true }, ...H.d.results] };
  renderGallery(1); fanfare(); confetti(120);
  onNext = () => gal(1); onPrev = () => gal(-1);
  setBar([{ l: '◀', fn: () => gal(-1) }, { l: '▶', cls: 'gold', fn: () => gal(1) }, { l: '💾 Сохранить', fn: saveCur }, { l: '🏠 В меню', fn: renderLobby }]);
}
function gal(dir) { const g = H.g, n = Math.max(0, Math.min(g.items.length - 1, g.i + dir)); if (n === g.i) return; g.i = n; renderGallery(dir); beep(500, .1, 'sine', .08); }
function renderGallery(dir) {
  const g = H.g, it = g.items[g.i], cls = dir >= 0 ? 'in-r' : 'in-l', tot = g.items.length - 1;
  const page = it.cover
    ? `<div class="page cover ${cls}"><div class="em">📖🎄</div><h1>Журнал новогодних шедевров</h1><p>${tot} рисунков · листай →</p></div>`
    : `<div class="page ${cls}"><div class="ph"><span>Раунд ${it.round}</span><span>Страница ${g.i} / ${tot}</span></div><img src="${it.img}"><div class="cap"><h3>«${esc(it.subject)}»</h3><p>${it.names.map(esc).join(' + ')}</p></div></div>`;
  stage.innerHTML = `<div class="screen"><div class="mag"><button class="nav" onclick="gal(-1)">‹</button>${page}<button class="nav" onclick="gal(1)">›</button></div></div>`;
  $('.page').style.height = '74vh';
}
function saveCur() { const it = H.g.items[H.g.i]; if (!it.img) return; const a = document.createElement('a'); a.href = it.img; a.download = 'risunok-' + H.g.i + '.jpg'; a.click(); }

// ---------- ИГРА 2: АУКЦИОН ----------
const disp = c => c.mystery ? { em: '🎁', nm: 'Секретный бокс' } : { em: c.em, nm: c.nm };
function startAuction() {
  const ps = active(); if (ps.length < 1) return toast('Пока нет игроков');
  const mult = +$('#o-mult').value, gap = +$('#o-gap').value;
  let count = Math.max(3, Math.ceil(ps.length * mult));
  if (count > LOTS.length) { toast(`В lots.js всего ${LOTS.length} лотов — добавь ещё!`, 4000); count = LOTS.length; }
  all().forEach(p => { p.coins = 1000; p.items = []; p.final = null; });
  const lots = shuffle(LOTS).slice(0, count).map(([em, nm, base]) => {
    const mystery = Math.random() < .18, v = Math.round(base * (mystery ? rnd(.5, 5) : rnd(1.3, 3.4)) / 10) * 10;
    return { em, nm, base, value: Math.max(10, v), mystery };
  });
  H.a = { queue: lots, total: count, gap, sold: 0, n: 0, paused: false, cur: null, leader: null, price: 0, knock: 0, selling: false, feed: [], res: null };
  H.phase = 'auc'; clearT(); onNext = onPrev = null; setBar([]);
  all().forEach(p => sendP(p, { t: 'wait', msg: 'Аукцион сейчас начнётся! 🔨' }));
  fanfare();
  showOverlay(`<div class="box"><div class="em">🔨</div><div class="big">Аукцион!</div><div class="sub">У каждого по 1000 монет · лотов: ${count}</div></div>`, 3200, nextLot);
}
function nextLot() {
  const a = H.a; clearT();
  if (!a.queue.length) return endAuction();
  a.cur = a.queue.shift(); a.n++; a.price = a.cur.base; a.leader = null; a.knock = 0; a.selling = false; a.feed = []; a.res = null;
  a.tNext = Date.now() + a.gap * 1000; a.last = Date.now();
  renderAuction(); pushAll();
  setI(aTick, 100); setI(botBid, 1600);
  setBar([
    { l: a.paused ? '▶ Продолжить' : '⏸ Пауза', fn: togglePause },
    { l: '⏭ Продать сейчас', fn: () => { if (!H.a.selling) sell(); } },
    { l: '🏠 В меню', fn: renderLobby }
  ]);
}
function togglePause() { H.a.paused = !H.a.paused; setBar([{ l: H.a.paused ? '▶ Продолжить' : '⏸ Пауза', fn: togglePause }, { l: '⏭ Продать сейчас', fn: () => { if (!H.a.selling) sell(); } }, { l: '🏠 В меню', fn: renderLobby }]); updateAuc(); pushAll(); }
function renderAuction() {
  const a = H.a, d = disp(a.cur);
  stage.innerHTML = `<div class="screen"><div class="auc">
    <div class="glass lotcard"><div class="lotn">Лот ${Math.min(a.n, a.total)} из ${a.total}</div><div class="em">${d.em}</div><div class="nm">${esc(d.nm)}</div>
      <div class="price" id="price">${fmt(a.price)}</div><div style="color:var(--muted)">монет</div>
      <div class="leader" id="leader"></div><div class="knocks" id="knocks"><span>🔨</span><span>🔨</span><span>🔨</span></div>
      <div class="cd"><div id="cdb" style="width:100%"></div></div><div class="banner" id="banner"></div></div>
    <div class="side"><div class="glass feed" id="feed"></div><div class="glass feed" style="flex:0 0 auto" id="rich"></div></div></div></div>`;
  updateAuc();
}
function updateAuc(bump) {
  const a = H.a; if (!a || !a.cur || !$('#price')) return;
  const pr = $('#price'); pr.textContent = fmt(a.price);
  if (bump) { pr.classList.remove('bump'); void pr.offsetWidth; pr.classList.add('bump'); }
  $('#leader').innerHTML = a.leader ? `👑 ${esc(a.leader.name)}` : 'Ждём первую ставку…';
  $$('#knocks span').forEach((s, i) => s.classList.toggle('on', i < a.knock));
  $('#banner').textContent = a.paused ? '⏸ Пауза' : ['', 'Раз!', 'Два!'][a.knock] || '';
  $('#feed').innerHTML = '<h4>Ставки</h4>' + a.feed.map(f => `<div class="row"><span>${esc(f.n)}</span><b>${fmt(f.v)}</b></div>`).join('');
  const rich = all().sort((x, y) => y.coins - x.coins).slice(0, 4);
  $('#rich').innerHTML = '<h4>Самые богатые</h4>' + rich.map(p => `<div class="row"><span>${esc(p.name)}</span><b>${fmt(p.coins)}</b></div>`).join('');
}
function aTick() {
  const a = H.a; if (!a || a.selling) return;
  const now = Date.now(), dt = now - a.last; a.last = now;
  if (a.paused) { a.tNext += dt; return; }
  const left = a.tNext - now, cb = $('#cdb'); if (cb) cb.style.width = Math.max(0, Math.min(100, left / (a.gap * 10))) + '%';
  if (left <= 0) {
    a.knock++;
    if (a.knock < 3) { a.tNext = now + a.gap * 1000; beep(a.knock === 1 ? 330 : 260, .3, 'square', .12); updateAuc(); pushAll(); }
    else sell();
  }
}
function botBid() {
  const a = H.a; if (!a || a.selling || a.paused || !a.cur) return;
  const bots = all().filter(p => p.bot && p !== a.leader); if (!bots.length) return;
  const b = bots[Math.random() * bots.length | 0], lim = Math.min(b.coins, a.cur.value * rnd(.6, 1.1));
  const amt = a.price + (a.leader ? [50, 50, 100, 200][Math.random() * 4 | 0] : 0);
  if (amt <= lim && Math.random() < .55) placeBid(b, amt);
}
function placeBid(p, amt) {
  const a = H.a;
  if (!a || H.phase !== 'auc' || a.selling || a.paused || !a.cur) return 'Сейчас нельзя';
  if (a.leader === p) return 'Ты уже лидируешь 😎';
  amt = Math.round(amt);
  if (!(a.leader ? amt > a.price : amt >= a.price)) return 'Ставка слишком мала';
  if (amt > p.coins) return 'Не хватает монет';
  a.price = amt; a.leader = p; a.knock = 0; a.tNext = Date.now() + a.gap * 1000;
  a.feed.unshift({ n: p.name, v: amt }); a.feed = a.feed.slice(0, 7);
  updateAuc(true); pushAll(); beep(880, .1, 'triangle', .12);
  return null;
}
function sell() {
  const a = H.a, c = a.cur; a.selling = true; clearT(); const d = disp(c);
  if (a.leader) {
    const p = a.leader; p.coins -= a.price; p.items.push({ em: c.em, nm: c.nm, mystery: c.mystery, paid: a.price, value: c.value }); a.sold++;
    a.res = { win: true, p, name: p.name, price: a.price };
    fanfare(); confetti(170); pushAll();
    showOverlay(`<div class="box"><div class="em">${d.em}</div><div class="big">Продано!</div><div style="font-size:clamp(1.6rem,3.5vw,2.8rem)">${esc(p.name)} забирает за <b style="color:var(--gold)">${fmt(a.price)}</b></div></div>`, 3600, nextLot);
  } else {
    if (!c.retry) { c.retry = true; a.queue.push(c); }
    a.res = { unsold: true }; beep(200, .5, 'sawtooth', .1); pushAll();
    showOverlay(`<div class="box"><div class="em">🥲</div><div class="big" style="font-size:clamp(2.5rem,7vw,6rem)">Никто не взял</div><div class="sub">${c.retry && a.queue.includes(c) ? 'Лот вернётся в конце аукциона' : ''}</div></div>`, 2800, nextLot);
  }
}
function pushAuc(p) {
  const a = H.a; if (!a || !a.cur) return sendP(p, { t: 'wait', msg: 'Аукцион сейчас начнётся! 🔨' });
  const d = disp(a.cur);
  sendP(p, { t: 'auc', em: d.em, nm: d.nm, n: Math.min(a.n, a.total), total: a.total, price: a.price, lead: a.leader === p, leaderName: a.leader ? a.leader.name : null,
    coins: p.coins, knock: a.knock, gap: a.gap, left: Math.max(0, (a.tNext - Date.now()) / 1000), paused: a.paused, selling: a.selling,
    res: a.res ? { win: !!a.res.win, unsold: !!a.res.unsold, name: a.res.name, price: a.res.price, mine: a.res.p === p } : null,
    items: p.items.map(i => ({ em: i.mystery ? '🎁' : i.em, nm: i.mystery ? 'Секретный бокс' : i.nm, paid: i.paid })) });
}
const pushAll = () => all().forEach(p => !p.bot && pushAuc(p));

// ---------- РАЗВЯЗКА ----------
function endAuction() {
  clearT(); H.phase = 'reveal';
  all().forEach(p => { p.final = p.coins + p.items.reduce((s, i) => s + i.value, 0); sendP(p, { t: 'wait', msg: 'Аукцион окончен! Смотри на экран — узнаём цену подарков 🎁' }); });
  H.r = { order: all().sort((a, b) => a.final - b.final), i: -1 };
  fanfare(); confetti(150);
  stage.innerHTML = `<div class="screen"><div class="timer"><div class="bigem" style="font-size:9rem;animation:float 2s infinite">🎁</div><h1 class="title">Аукцион окончен!</h1><div class="sub">Теперь узнаем, сколько на самом деле стоят ваши покупки…<br>Побеждает тот, у кого больше всего монет + стоимость подарков.</div></div></div>`;
  onNext = revealNext; onPrev = null;
  setBar([{ l: 'Раскрыть ▶', cls: 'gold', fn: revealNext }, { l: '🏠 В меню', fn: renderLobby }]);
}
function revealNext() {
  const r = H.r; r.i++;
  if (r.i < r.order.length) renderReveal();
  else if (r.i === r.order.length) podium();
  else renderLobby();
}
function renderReveal() {
  const r = H.r, p = r.order[r.i], place = r.order.length - r.i;
  const rows = p.items.length ? p.items.map((it, k) => {
    const diff = it.value - it.paid;
    return `<div class="irow" style="animation-delay:${.4 + k * .6}s"><span class="e">${it.em}</span><span class="n">${esc(it.nm)}${it.mystery ? ' <small>(секретный бокс)</small>' : ''}<br><small style="color:var(--muted)">куплено за ${fmt(it.paid)}</small></span><span class="pl ${diff >= 0 ? 'pos' : 'neg'}">стоит ${fmt(it.value)} (${diff >= 0 ? '+' : ''}${fmt(diff)})</span></div>`;
  }).join('') : '<div class="irow"><span class="n">Ничего не купил 🙈</span></div>';
  const board = r.order.slice(0, r.i + 1).sort((a, b) => b.final - a.final).map((q, k) => `<div class="row"><span class="r">${k + 1}</span><span class="n">${esc(q.name)}</span><b>${fmt(q.final)}</b></div>`).join('');
  stage.innerHTML = `<div class="screen"><div class="reveal">
    <div class="glass pcard"><h2>${place}. ${esc(p.name)}</h2><div class="sub" style="text-align:left">Осталось монет: <b>${fmt(p.coins)}</b></div>${rows}
    <div class="tot"><span>Итого (монеты + подарки)</span><b id="ct">0</b></div></div>
    <div class="glass board"><h3 style="font-size:1.8rem;margin-bottom:10px">Таблица</h3>${board}</div></div></div>`;
  setT(() => { const ct = $('#ct'); if (ct) { countUp(ct, p.final, 1600); beep(660, .3); } }, 400 + p.items.length * 600);
  beep(440, .15);
}
function podium() {
  H.phase = 'final'; clearT();
  const top = [...H.r.order].reverse().slice(0, 3), hs = [300, 220, 170];
  const slot = (p, k) => p ? `<div class="pod" style="animation-delay:${k === 0 ? 1.2 : k === 1 ? .4 : .1}s">${k === 0 ? '<div class="crown">👑</div>' : ''}<div class="nm">${esc(p.name)}</div><div class="sc">${fmt(p.final)}</div><div class="bar" style="height:${hs[k]}px">${k + 1}</div></div>` : '';
  stage.innerHTML = `<div class="screen"><h1 class="title">🏆 Победители 🏆</h1><div class="podium">${slot(top[1], 1)}${slot(top[0], 0)}${slot(top[2], 2)}</div></div>`;
  all().forEach(p => sendFinal(p));
  setT(() => { fanfare(); confetti(200); }, 1300);
  for (let i = 1; i < 7; i++) setT(() => confetti(110, rnd(200, innerWidth - 200), rnd(150, 400)), 1300 + i * 1400);
  onNext = revealNext; onPrev = null;
  setBar([{ l: '🏠 В меню', cls: 'gold', fn: renderLobby }]);
}
function sendFinal(p) {
  const sorted = [...all()].sort((a, b) => b.final - a.final);
  sendP(p, { t: 'final', rank: sorted.indexOf(p) + 1, n: sorted.length, total: p.final, coins: p.coins, items: p.items.map(i => ({ em: i.em, nm: i.nm, paid: i.paid, value: i.value })) });
}

// ---------- клавиатура ----------
addEventListener('keydown', e => {
  if (/SELECT|INPUT|TEXTAREA/.test(e.target.tagName)) return;
  if ((e.key === ' ' || e.key === 'ArrowRight') && onNext) { e.preventDefault(); onNext(); }
  else if (e.key === 'ArrowLeft' && onPrev) onPrev();
  else if (e.key === 'f' || e.key === 'F') { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(); }
});

startHostNet();
renderLobby();
