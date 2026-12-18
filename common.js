const APP = 'advent26-';
// Конфигурация WebRTC (используется и ведущим, и игроками).
// STUN помогает устройствам найти свой "внешний" адрес, TURN — это запасной
// ретранслятор на случай совсем строгих сетей/роутеров с NAT.
const ICE = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:global.stun.twilio.com:3478' },
    { urls: ['turn:openrelay.metered.ca:80', 'turn:openrelay.metered.ca:443', 'turn:openrelay.metered.ca:443?transport=tcp'], username: 'openrelayproject', credential: 'openrelayproject' },
    { urls: ['turn:relay1.expressturn.com:3478'], username: 'ef3POPNFXBBQQAX8BC', credential: 'MXtjYIyHzpKjLrQB' }
  ]
};
const $ = (s, e = document) => e.querySelector(s);
const $$ = (s, e = document) => [...e.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => Math.round(n).toLocaleString('ru-RU');
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0;[a[i], a[j]] = [a[j], a[i]]; } return a; };
const rnd = (a, b) => a + Math.random() * (b - a);

function toast(t, ms = 2500) {
  const old = $('#toast'); if (old) old.remove();
  const d = document.createElement('div'); d.id = 'toast'; d.textContent = t; document.body.appendChild(d);
  setTimeout(() => d.remove(), ms);
}

function startSnow() {
  const c = $('#snow'), x = c.getContext('2d'); let W, H;
  const rs = () => { W = c.width = innerWidth; H = c.height = innerHeight; }; rs(); addEventListener('resize', rs);
  const N = Math.min(170, Math.floor(innerWidth / 8)), fl = [];
  for (let i = 0; i < N; i++) fl.push({ x: Math.random() * W, y: Math.random() * H, r: rnd(.6, 3), s: rnd(.3, 1.2), d: rnd(0, 6.28) });
  (function f() {
    x.clearRect(0, 0, W, H); x.fillStyle = 'rgba(255,255,255,.85)';
    for (const p of fl) {
      p.y += p.s; p.d += .01; p.x += Math.sin(p.d) * .4;
      if (p.y > H) { p.y = -5; p.x = Math.random() * W; }
      x.beginPath(); x.arc(p.x, p.y, p.r, 0, 6.283); x.fill();
    }
    requestAnimationFrame(f);
  })();
}

let _parts = [], _run = false;
function confetti(n = 140, ox, oy) {
  const c = $('#fx'), x = c.getContext('2d'); c.width = innerWidth; c.height = innerHeight;
  const cols = ['#ef476f', '#ffd166', '#06d6a0', '#4cc9f0', '#fff', '#ff9f1c'];
  ox = ox ?? innerWidth / 2; oy = oy ?? innerHeight * .4;
  for (let i = 0; i < n; i++) {
    const a = rnd(0, 6.283), v = rnd(4, 17);
    _parts.push({ x: ox, y: oy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 6, w: rnd(6, 12), h: rnd(4, 8), c: cols[i % cols.length], r: rnd(0, 6), vr: rnd(-.3, .3), life: 0 });
  }
  if (_run) return; _run = true;
  (function f() {
    x.clearRect(0, 0, c.width, c.height);
    _parts = _parts.filter(p => p.y < c.height + 30 && p.life < 240);
    for (const p of _parts) {
      p.vy += .25; p.vx *= .99; p.x += p.vx; p.y += p.vy; p.r += p.vr; p.life++;
      x.save(); x.translate(p.x, p.y); x.rotate(p.r); x.fillStyle = p.c; x.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); x.restore();
    }
    if (_parts.length) requestAnimationFrame(f); else { _run = false; x.clearRect(0, 0, c.width, c.height); }
  })();
}

function countUp(el, to, dur = 1200, from = 0) {
  const t0 = performance.now();
  (function f(t) {
    const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
    el.textContent = fmt(from + (to - from) * e); if (k < 1) requestAnimationFrame(f);
  })(t0);
}
