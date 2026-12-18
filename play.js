// ================= ТЕЛЕФОН ИГРОКА =================
// Связь: WebRTC, "знакомство" устройств через Firebase (см. webrtc.js). Работает из любой сети.
const view = $('#view'), statusEl = $('#status');
startSnow();
const hostCode = (new URLSearchParams(location.search).get('h') || '').toUpperCase();
let pid = localStorage.getItem(APP + 'pid');
if (!pid) { pid = Math.random().toString(36).slice(2, 10) + Date.now().toString(36); localStorage.setItem(APP + 'pid', pid); }
let name = localStorage.getItem(APP + 'name') || '';
let conn, unjoin, netT, S = {};
const EMO = ['🎄', '⛄', '🎅', '🦌', '🎁', '⭐', '🔔'];
let connAttempts = 0;

function status(t, err) {
  statusEl.style.display = t ? 'block' : 'none';
  statusEl.style.background = err ? '#ef476f' : '#ff9f1c'; statusEl.style.color = err ? '#fff' : '#000';
  if (t) statusEl.innerHTML = t + (err ? ' <button id="sretry" style="margin-left:8px;padding:2px 10px;border-radius:8px;border:0;font-weight:700">Повторить</button>' : '');
  if (err) { const b = document.getElementById('sretry'); if (b) b.onclick = () => { connAttempts = 0; connBackoff = 1500; connect(); }; }
}

// ---------- вход ----------
function renderName() {
  if (!hostCode) {
    view.innerHTML = `<div class="center"><div class="bigem">📷</div><h1 class="title" style="font-size:2.4rem">Отсканируй QR-код</h1><div class="sub">Наведи камеру на QR-код на экране проектора</div></div>`; return;
  }
  view.innerHTML = `<div class="center"><div class="bigem">🎄</div><h1 class="title" style="font-size:2.6rem">Новогодний Адвент</h1>
    <div class="sub">Как тебя зовут?</div>
    <input type="text" id="nm" maxlength="16" placeholder="Твоё имя" value="${esc(name)}" autocomplete="off">
    <button class="btn gold" id="go" style="width:100%">Играть ✨</button></div>`;
  const go = () => {
    const v = $('#nm').value.trim(); if (!v) { toast('Введи имя 🙂'); return; }
    name = v; localStorage.setItem(APP + 'name', name); sessionStorage.setItem(APP + 'joined', '1'); connect();
  };
  $('#go').onclick = go; $('#nm').onkeydown = e => { if (e.key === 'Enter') go(); };
}

// ---------- сеть ----------
function connect() {
  connAttempts++;
  status(connAttempts > 2 ? `Подключаемся… (попытка ${connAttempts})` : 'Подключаемся…');
  renderWait('Подключаемся к игре…');
  if (unjoin) { try { unjoin(); } catch (e) { } }
  clearTimeout(netT);
  unjoin = playerJoin(hostCode, ICE, c => {
    conn = c;
    conn.on('open', () => { connAttempts = 0; clearTimeout(netT); status(null); tx({ t: 'join', pid, name }); });
    conn.on('data', onData);
    conn.on('close', () => { status('Связь потеряна, переподключаемся…'); scheduleRetry(); });
  }, (err, isErr) => {
    if (isErr) { status(`⚠️ Нет связи с сервером (${esc(err)})`, true); scheduleRetry(); }
  });
}
function scheduleRetry() { clearTimeout(netT); netT = setTimeout(connect, 2500); }
const tx = m => { try { conn && conn.open && conn.send(m); } catch (e) { } };

function onData(d) {
  if (!d || !d.t) return;
  if (d.t === 'hi') { name = d.name; localStorage.setItem(APP + 'name', name); }
  else if (d.t === 'lobby') renderLobbyP();
  else if (d.t === 'wait') renderWait(d.msg);
  else if (d.t === 'draw') renderDraw(d);
  else if (d.t === 'collect') { if (S.submit) S.submit(); }
  else if (d.t === 'auc') renderAuc(d);
  else if (d.t === 'err') { toast(d.msg); navigator.vibrate && navigator.vibrate(80); }
  else if (d.t === 'final') renderFinal(d);
}

// ---------- простые экраны ----------
function resetMode() { clearInterval(S.tint); S = { mode: null }; }
function renderLobbyP() {
  resetMode();
  view.innerHTML = `<div class="center"><div class="bigem">🎅</div><h1 class="title" style="font-size:2.6rem">Привет, ${esc(name)}!</h1>
    <div class="sub">Ты в игре 🎉<br>Ждём, когда ведущий начнёт…</div>
    <button class="btn ghost" id="chg" style="margin-top:10px">✏️ Сменить имя</button></div>`;
  $('#chg').onclick = () => { sessionStorage.removeItem(APP + 'joined'); try { unjoin && unjoin(); } catch (e) { } conn = null; renderName(); };
}
function renderWait(msg) {
  resetMode();
  view.innerHTML = `<div class="center"><div class="bigem">${EMO[Math.random() * EMO.length | 0]}</div><div class="sub" style="font-size:1.3rem;color:#fff">${esc(msg || 'Ждём…')}</div></div>`;
}

// ---------- ИГРА 1: РИСОВАНИЕ ----------
const COLORS = ['#111111', '#ffffff', '#ef476f', '#ff7b00', '#ffd166', '#06d6a0', '#118ab2', '#7b2cbf', '#8b5a2b', '#ff9ecd', '#2d6a4f', '#9aa0a6'];
function renderDraw(d) {
  resetMode(); S.mode = 'draw'; S.sent = false;
  const full = d.part === 'full', CH = full ? 600 : 300;
  const label = d.part === 'top' ? '⬆️ ВЕРХНЯЯ часть' : d.part === 'bottom' ? '⬇️ НИЖНЯЯ часть' : '⭐ Целиком';
  const dot = d.part === 'top' ? 'bottom' : d.part === 'bottom' ? 'top' : null;
  const guide = dot ? `<span style="position:absolute;left:0;right:0;${dot}:0;border-top:3px dashed rgba(239,71,111,.85);pointer-events:none"></span><span style="position:absolute;left:50%;transform:translateX(-50%);${dot}:-9px;width:18px;height:18px;border-radius:50%;background:#ef476f;box-shadow:0 0 12px #ef476f;pointer-events:none"></span>` : '';
  const hint = d.part === 'top' ? '🔴 Красная точка внизу — стык с напарником. Дотяни линии до края!' : d.part === 'bottom' ? '🔴 Красная точка вверху — стык с напарником. Начинай от края!' : 'Рисуй на всём холсте';
  view.innerHTML = `<div class="dtop"><span class="pill">Раунд ${d.round}/${d.total}</span><span class="pill" id="tl">⏱</span>${d.partner ? `<span class="pill">🤝 ${esc(d.partner)}</span>` : ''}</div>
    <div class="tbar"><div id="tb"></div></div>
    <div class="glass task">${label} · <b>«${esc(d.subject)}»</b><br>${esc(d.task)}</div>
    <div class="cvwrap"><div style="position:relative;width:100%"><canvas id="cv" width="400" height="${CH}" style="width:100%"></canvas>${guide}</div><div class="edge" style="text-align:center">${hint}</div></div>
    <div class="tools" id="cols">${COLORS.map((c, i) => `<button class="sw ${i === 0 ? 'on' : ''}" data-c="${c}" style="background:${c}"></button>`).join('')}</div>
    <div class="tools"><button class="tb" data-s="3">✏️</button><button class="tb on" data-s="8">🖊️</button><button class="tb" data-s="18">🖌️</button><button class="tb" id="undo">↩️</button><button class="tb" id="clr">🗑️</button></div>
    <button class="btn green" id="done" style="width:100%">✅ Готово!</button>`;
  const cv = $('#cv'), x = cv.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height); x.lineCap = 'round'; x.lineJoin = 'round';
  let col = COLORS[0], sz = 8, drawing = false, last = null, hist = [];
  const pos = e => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * cv.width / r.width, y: (e.clientY - r.top) * cv.height / r.height }; };
  const snap = () => { hist.push(x.getImageData(0, 0, cv.width, cv.height)); if (hist.length > 25) hist.shift(); };
  cv.addEventListener('pointerdown', e => {
    if (S.sent) return; e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch (x2) { }
    snap(); drawing = true; last = pos(e); x.fillStyle = col; x.beginPath(); x.arc(last.x, last.y, sz / 2, 0, 6.283); x.fill();
  });
  cv.addEventListener('pointermove', e => {
    if (!drawing || S.sent) return; e.preventDefault(); const p = pos(e);
    x.strokeStyle = col; x.lineWidth = sz; x.beginPath(); x.moveTo(last.x, last.y); x.lineTo(p.x, p.y); x.stroke(); last = p;
  });
  const up = () => { drawing = false; };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up); cv.addEventListener('pointerleave', up);
  $$('#cols .sw').forEach(b => b.onclick = () => { $$('#cols .sw').forEach(s => s.classList.remove('on')); b.classList.add('on'); col = b.dataset.c; });
  $$('[data-s]').forEach(b => b.onclick = () => { $$('[data-s]').forEach(s => s.classList.remove('on')); b.classList.add('on'); sz = +b.dataset.s; });
  $('#undo').onclick = () => { const h = hist.pop(); if (h && !S.sent) x.putImageData(h, 0, 0); };
  $('#clr').onclick = () => { if (S.sent) return; snap(); x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height); };
  S.submit = () => {
    if (S.sent) return; S.sent = true; clearInterval(S.tint);
    tx({ t: 'draw', img: cv.toDataURL('image/jpeg', .82) });
    view.innerHTML = `<div class="center"><div class="bigem">✅</div><div class="sub" style="font-size:1.4rem;color:#fff">Готово! Ждём остальных ✨</div></div>`;
    navigator.vibrate && navigator.vibrate(40);
  };
  $('#done').onclick = S.submit;
  const end = performance.now() + d.seconds * 1000, total = d.seconds * 1000;
  S.tint = setInterval(() => {
    const left = Math.max(0, end - performance.now()), s = Math.ceil(left / 1000), tl = $('#tl'), tb = $('#tb');
    if (!tl) return; tl.textContent = '⏱ ' + Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); tb.style.width = (left / total * 100) + '%';
    if (left <= 0) S.submit();
  }, 250);
}

// ---------- ИГРА 2: АУКЦИОН ----------
function renderAuc(d) {
  if (S.mode !== 'auc') {
    resetMode(); S.mode = 'auc'; S.price = null; S.wasLead = false;
    view.innerHTML = `<div class="dtop"><span class="pill">🪙 <b id="co">0</b></span><span class="pill" id="lotn"></span></div>
      <div class="glass mylot"><div class="em" id="lem"></div><div class="nm" id="lnm"></div><div class="pr" id="lpr"></div><div id="ldr" style="min-height:1.6em;font-weight:600"></div></div>
      <div class="tbar"><div id="atb"></div></div><div class="stg" id="stg" style="text-align:center"></div>
      <div class="bids" id="bids"></div><div class="inv" id="inv"></div>`;
    S.tint = setInterval(() => {
      const b = $('#atb'); if (!b || !S.a) return;
      if (S.a.paused || S.a.selling) return;
      const left = Math.max(0, S.end - performance.now()); b.style.width = Math.min(100, left / (S.a.gap * 10)) + '%';
    }, 100);
  }
  const prev = S.a; S.a = d; S.end = performance.now() + d.left * 1000;
  $('#co').textContent = fmt(d.coins); $('#lotn').textContent = `Лот ${d.n}/${d.total}`;
  $('#lem').textContent = d.em; $('#lnm').textContent = d.nm;
  const pr = $('#lpr'); pr.textContent = fmt(d.price) + ' 🪙';
  if (S.price !== null && S.price !== d.price) { pr.classList.remove('bump'); void pr.offsetWidth; pr.classList.add('bump'); }
  S.price = d.price;
  $('#ldr').innerHTML = d.lead ? '<span class="mine">👑 Ты лидируешь!</span>' : d.leaderName ? `<span class="lose">Лидирует ${esc(d.leaderName)}</span>` : '<span style="color:var(--muted)">Ставок пока нет</span>';
  if (S.wasLead && !d.lead && d.leaderName && !d.selling) navigator.vibrate && navigator.vibrate([100, 60, 100]);
  S.wasLead = d.lead;
  let stg = ['', 'Раз!', 'Два!'][d.knock] || '';
  if (d.paused) stg = '⏸ Пауза';
  if (d.selling && d.res) {
    if (d.res.unsold) stg = 'Лот не продан 🥲';
    else if (d.res.mine) { stg = '🎉 Он твой!'; if (!prev || !prev.selling) { confetti(120); navigator.vibrate && navigator.vibrate([80, 40, 200]); } }
    else stg = `Продано: ${d.res.name} за ${fmt(d.res.price)}`;
  }
  $('#stg').textContent = stg;
  const dis = d.selling || d.paused, incs = [50, 100, 200, 500];
  $('#bids').innerHTML = (!d.leaderName ? `<button class="btn gold wide" data-a="${d.price}" ${dis || d.price > d.coins ? 'disabled' : ''}>Взять за ${fmt(d.price)}</button>` : '')
    + incs.map(i => `<button class="btn" data-a="${d.price + i}" ${dis || d.lead || d.price + i > d.coins ? 'disabled' : ''}>+${i}</button>`).join('');
  $$('#bids .btn').forEach(b => b.onclick = () => { tx({ t: 'bid', amt: +b.dataset.a }); navigator.vibrate && navigator.vibrate(25); });
  $('#inv').innerHTML = d.items.map(i => `<span class="chip">${i.em} ${esc(i.nm)} · −${fmt(i.paid)}</span>`).join('');
}

// ---------- финал ----------
function renderFinal(d) {
  resetMode(); S.mode = 'final';
  const medal = d.rank === 1 ? '🥇' : d.rank === 2 ? '🥈' : d.rank === 3 ? '🥉' : '🎄';
  view.innerHTML = `<div class="center"><div class="bigem">${medal}</div><h1 class="title" style="font-size:2.4rem">${d.rank} место из ${d.n}</h1>
    <div class="sub">Итого: <b style="color:var(--gold)">${fmt(d.total)}</b> 🪙<br>(монет осталось: ${fmt(d.coins)})</div>
    <div class="glass mylot" style="width:100%">${d.items.length ? d.items.map(i => `<div class="irow" style="animation:none"><span class="e">${i.em}</span><span class="n">${esc(i.nm)}<br><small style="color:var(--muted)">куплено за ${fmt(i.paid)}</small></span><span class="pl ${i.value >= i.paid ? 'pos' : 'neg'}">${fmt(i.value)}</span></div>`).join('') : 'Ты ничего не купил 🙈'}</div></div>`;
  if (d.rank <= 3) { confetti(200); setTimeout(() => confetti(150), 1200); }
}

// ---------- старт ----------
if (hostCode && name && sessionStorage.getItem(APP + 'joined')) connect(); else renderName();
