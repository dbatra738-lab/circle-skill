'use strict';
/* SkillCircle – single-file front end linked to Google Sheets + Apps Script OTP verification,
   with localStorage caching and offline/demo fallback. */

const SHEET_API_URL = 'https://script.google.com/macros/s/AKfycbxz5rOfHFkSEhdDGkJQig9nZkXaupdTF7wFkRxPuxTeyNMC5JRDvoWJVv817mHLwULw-g/exec'; // Paste your deployed .../exec URL here
const API_SECRET = "circle-skill-8f2b91c47ad3e6f5a9017b4d2c8e5f31";

async function apiCall(action, data = {}) {
  const response = await fetch(API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "text/plain;charset=utf-8"
    },
    body: JSON.stringify({
      action,
      secret: API_SECRET,
      ...data
    })
  });

  return response.json();
}
const TABLES = ['workers', 'reviews', 'users', 'messages', 'groupMessages'];
const LOCAL_ONLY_TABLES = ['sessions', 'codes'];

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[c]));
const safe = s => {
  s = String(s).trim();
  return /^[=+\-@]/.test(s) ? "'" + s : s;
};
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
const SKILLS = {
  Carpenter: '🪚', Plumber: '🔧', Electrician: '💡', Painter: '🎨',
  Mason: '🧱', Mechanic: '⚙️', Gardener: '🌱', Tailor: '🧵', Tutor: '📚', Other: '⭐'
};
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE = /^\+?[0-9 ()-]{7,18}$/;

let me = null, map = null, markers = {}, tileLayer = null, selfie = '', stream = null;
let tabAuth = 'login', pending = null, mt = 'dm', cur = null, draft = null;
let syncTimer = null;
const dirtyTables = new Set();

const cache = {
  get: k => {
    try { return JSON.parse(localStorage.getItem('sc_' + k)) || []; }
    catch (e) { return []; }
  },
  set: (k, v) => {
    try { localStorage.setItem('sc_' + k, JSON.stringify(v)); }
    catch (e) {}
  }
};

function hasSheetApi() {
  return typeof SHEET_API_URL === 'string' && /^https:\/\/script\.google\.com\/macros\/s\/.+\/exec$/.test(SHEET_API_URL.trim());
}

async function apiPost(payload) {
  const res = await fetch(SHEET_API_URL.trim(), {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload)
  });
  if (!res.ok) throw new Error(`Server error (${res.status})`);
  const json = await res.json();
  if (!json) throw new Error('Invalid server response.');
  return json;
}

async function pullFromSheet() {
  if (!hasSheetApi()) return false;
  const url = `${SHEET_API_URL.trim()}?action=all&_=${Date.now()}`;
  const res = await fetch(url, { method: 'GET' });
  if (!res.ok) throw new Error(`Sheet read failed (${res.status})`);
  const json = await res.json();
  if (!json || !json.ok || !json.data) throw new Error(json?.error || 'Invalid sheet response');
  TABLES.forEach(t => {
    if (Array.isArray(json.data[t])) cache.set(t, json.data[t]);
  });
  return true;
}

async function flushDirtyTables() {
  if (!hasSheetApi() || !dirtyTables.size) return;
  const batch = [...dirtyTables];
  dirtyTables.clear();
  for (const table of batch) {
    try {
      const json = await apiPost({ action: 'syncTable', table, items: cache.get(table) });
      if (!json.ok) throw new Error(json.error || 'Sheet write rejected');
    } catch (err) {
      dirtyTables.add(table);
      console.warn(`Sync pending for ${table}:`, err.message);
    }
  }
}

function scheduleSheetSync(table) {
  if (!hasSheetApi() || !TABLES.includes(table)) return;
  dirtyTables.add(table);
  clearTimeout(syncTimer);
  syncTimer = setTimeout(flushDirtyTables, 250);
}

const db = {
  get: k => cache.get(k),
  set: (k, v) => {
    cache.set(k, v);
    if (TABLES.includes(k)) scheduleSheetSync(k);
  }
};

async function hash(s, salt) {
  const t = salt + ':' + s;
  if (crypto.subtle) {
    const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t));
    return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
  }
  let h = 5381;
  for (const c of t) h = (h * 33 ^ c.charCodeAt(0)) >>> 0;
  return String(h);
}

function toast(msg, err, ms = 4000) {
  const t = document.createElement('div');
  t.className = 'toast' + (err ? ' err' : '');
  t.textContent = msg;
  $('#toasts').append(t);
  setTimeout(() => t.remove(), ms);
}
const fail = m => { throw new Error(m); };
const when = ts => new Date(ts).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const stars = n => '★'.repeat(Math.round(n)) + '☆'.repeat(5 - Math.round(n));

/* ---------- seed demo data ---------- */
function seed() {
  if (localStorage.getItem('sc_seeded')) return;
  if (cache.get('workers').length) {
    localStorage.setItem('sc_seeded', '1');
    return;
  }
  const w = (name, skill, area, lat, lng, exp, price, desc) => ({
    id: uid(), name, skill,
    email: name.split(' ')[0].toLowerCase() + '@example.com',
    phone: '+91 98765 43210', area, lat, lng, exp, price, desc,
    selfie: '', created: Date.now()
  });
  const ws = [
    w('Harpreet Singh', 'Carpenter', 'Model Town, Ludhiana', 30.9005, 75.8573, '10+ years', 500, 'Custom wardrobes, doors and kitchen cabinets.'),
    w('Ravi Kumar', 'Plumber', 'Sarabha Nagar, Ludhiana', 30.8990, 75.8340, '5–10 years', 300, 'Leak repairs, bathroom fittings and water tanks.'),
    w('Anita Sharma', 'Electrician', 'BRS Nagar, Ludhiana', 30.8700, 75.8400, '3–5 years', 400, 'Wiring, fans, inverters and safety checks.'),
    w('Gurpreet Kaur', 'Painter', 'Civil Lines, Ludhiana', 30.9060, 75.8480, '1–3 years', 0, 'Interior and exterior painting with clean finish.')
  ];
  ws[3].price = '';
  db.set('workers', ws);
  db.set('reviews', [
    { id: uid(), workerId: ws[0].id, email: 'sample1@example.com', job: 'seed-1', rating: 5, comment: 'Built our wardrobe on time and it looks great.', ts: Date.now() - 864e5 },
    { id: uid(), workerId: ws[1].id, email: 'sample2@example.com', job: 'seed-2', rating: 4, comment: 'Fixed the leak quickly. Fair price.', ts: Date.now() - 432e5 }
  ]);
  localStorage.setItem('sc_seeded', '1');
}

/* ---------- auth & OTP verification ---------- */
async function loadSession() {
  const tok = localStorage.getItem('sc_token');
  me = null;
  if (!tok) return;

  if (hasSheetApi()) {
    try {
      const res = await apiPost({ action: 'validateSession', token: tok });
      if (res.ok && res.user) {
        me = res.user;
        const users = cache.get('users');
        if (!users.some(u => u.email === me.email)) cache.set('users', [...users, me]);
        return;
      }
      localStorage.removeItem('sc_token');
      return;
    } catch (e) {
      const cachedUser = cache.get('users').find(u => u.email === localStorage.getItem('sc_last_email'));
      if (cachedUser) me = cachedUser;
      return;
    }
  }

  const sess = cache.get('sessions').find(s => s.exp > Date.now() && s.id === tok.split('.')[0]);
  if (sess && await hash(tok, sess.salt) === sess.h) {
    me = cache.get('users').find(u => u.email === sess.email) || null;
  }
  if (!me) localStorage.removeItem('sc_token');
}

async function sendCode(f) {
  const email = f.email.value.trim().toLowerCase();
  if (!EMAIL.test(email)) fail('Enter a valid email address.');

  const sendBtn = $('#sendCode');
  const prevLabel = sendBtn.textContent;
  sendBtn.disabled = true;
  sendBtn.textContent = 'Sending code…';

  try {
    if (hasSheetApi()) {
      await flushDirtyTables();
      const payload = { action: 'sendOtp', mode: tabAuth, email };
      if (tabAuth === 'signup') {
        const name = f.name.value.trim(), phone = f.phone.value.trim(), type = f.type.value;
        if (name.length < 2) fail('Enter your name.');
        if (!PHONE.test(phone)) fail('Enter a valid phone number.');
        if (type === 'professional' && !db.get('workers').some(w => w.email === email)) {
          fail('Professionals must first list a skill using this same email.');
        }
        payload.name = name;
        payload.phone = phone;
        payload.type = type;
      }
      const res = await apiPost(payload);
      if (!res.ok) fail(res.error || 'Could not send verification code.');
      pending = email;
      $('#codeNote').textContent = res.message || `We emailed a 6-digit code to ${email}. It expires in 10 minutes.`;
    } else {
      const user = db.get('users').find(u => u.email === email);
      let info = null;
      if (tabAuth === 'login') {
        if (!user) fail('No account for this email. Create one first.');
      } else {
        if (user) fail('An account with this email already exists. Log in instead.');
        const name = f.name.value.trim(), phone = f.phone.value.trim(), type = f.type.value;
        if (name.length < 2) fail('Enter your name.');
        if (!PHONE.test(phone)) fail('Enter a valid phone number.');
        if (type === 'professional' && !db.get('workers').some(w => w.email === email)) {
          fail('Professionals must first list a skill using this same email.');
        }
        info = { name: safe(name), phone, type };
      }
      const codes = cache.get('codes'), old = codes.find(c => c.email === email);
      if (old && Date.now() - old.sent < 60000) {
        fail(`Wait ${Math.ceil((60000 - (Date.now() - old.sent)) / 1000)}s before requesting a new code.`);
      }
      const code = String(100000 + crypto.getRandomValues(new Uint32Array(1))[0] % 900000), salt = uid();
      cache.set('codes', [...codes.filter(c => c.email !== email), {
        email, salt, h: await hash(code, salt), exp: Date.now() + 6e5, tries: 0, sent: Date.now(), info
      }]);
      pending = email;
      $('#codeNote').textContent = `Demo mode (connect SHEET_API_URL to email codes): your code is ${code}. Expires in 10 minutes.`;
    }

    $('#authForm').hidden = true;
    $('.tabs', $('#authModal')).hidden = true;
    $('#codeForm').hidden = false;
    $('#codeIn').value = '';
    $('#codeIn').focus();
  } finally {
    sendBtn.disabled = false;
    sendBtn.textContent = prevLabel;
  }
}

async function verify() {
  const codeVal = $('#codeIn').value.trim();
  if (!/^\d{6}$/.test(codeVal)) fail('Enter the 6-digit verification code.');

  const verifyBtn = $('#codeForm button.primary');
  const prevLabel = verifyBtn.textContent;
  verifyBtn.disabled = true;
  verifyBtn.textContent = 'Verifying…';

  try {
    if (hasSheetApi()) {
      const res = await apiPost({ action: 'verifyOtp', email: pending, code: codeVal });
      if (!res.ok) fail(res.error || 'Verification failed.');
      localStorage.setItem('sc_token', res.token);
      localStorage.setItem('sc_last_email', res.user.email);
      me = res.user;
      const users = cache.get('users').filter(u => u.email !== me.email);
      cache.set('users', [...users, me]);
    } else {
      const codes = cache.get('codes'), c = codes.find(x => x.email === pending);
      if (!c) fail('Request a new code.');
      if (Date.now() > c.exp) fail('This code has expired. Request a new one.');
      if (c.tries >= 5) fail('Too many attempts. Request a new code.');
      if (await hash(codeVal, c.salt) !== c.h) {
        c.tries++;
        cache.set('codes', codes);
        fail(`Incorrect code. ${5 - c.tries} attempts left.`);
      }
      cache.set('codes', codes.filter(x => x !== c));
      let users = db.get('users'), u = users.find(x => x.email === c.email);
      if (!u) {
        u = { id: uid(), email: c.email, ...c.info, created: Date.now() };
        db.set('users', [...users, u]);
      }
      const id = uid(), secret = uid() + uid(), salt = uid(), tok = id + '.' + secret;
      cache.set('sessions', [...cache.get('sessions').filter(s => s.exp > Date.now()), {
        id, salt, h: await hash(tok, salt), email: u.email, exp: Date.now() + 7 * 864e5
      }]);
      localStorage.setItem('sc_token', tok);
      localStorage.setItem('sc_last_email', u.email);
      me = u;
    }

    closeAuth();
    renderAll();
    toast(`Welcome, ${me.name}. You are logged in.`);
  } finally {
    verifyBtn.disabled = false;
    verifyBtn.textContent = prevLabel;
  }
}

async function logout() {
  const tok = localStorage.getItem('sc_token');
  if (tok) {
    if (hasSheetApi()) {
      apiPost({ action: 'logout', token: tok }).catch(() => {});
    } else {
      cache.set('sessions', cache.get('sessions').filter(s => s.id !== tok.split('.')[0]));
    }
  }
  localStorage.removeItem('sc_token');
  localStorage.removeItem('sc_last_email');
  me = null;
  cur = null;
  draft = null;
  renderAll();
  toast('You are logged out.');
}

function openAuth(t = 'login') {
  tabAuth = t;
  $('#authModal').hidden = false;
  $('#authForm').hidden = false;
  $('#codeForm').hidden = true;
  $('.tabs', $('#authModal')).hidden = false;
  setAuthTab(t);
}
function closeAuth() { $('#authModal').hidden = true; }
function setAuthTab(t) {
  tabAuth = t;
  $$('[data-at]').forEach(b => b.classList.toggle('on', b.dataset.at === t));
  $('#signFields').hidden = t !== 'signup';
  $('#sendCode').textContent = t === 'login' ? 'Email me a code' : 'Create account and email code';
}

function renderAuth() {
  const a = $('#authArea');
  if (!me) {
    a.innerHTML = '<button class="btn sm" data-a="login">Log in</button> <button class="btn primary sm" data-a="signup">Sign up</button>';
    return;
  }
  const ini = me.name.split(/\s+/).map(x => x[0]).join('').slice(0, 2).toUpperCase();
  a.innerHTML = `<div class="acct"><button class="avatar" id="avBtn" aria-label="Account menu">${esc(ini)}</button></div>`;
  $('#avBtn').onclick = e => {
    e.stopPropagation();
    const old = $('.menu');
    if (old) return old.remove();
    $('.acct').insertAdjacentHTML('beforeend', `<div class="menu"><b>${esc(me.name)}</b><small>${esc(me.email)} · ${esc(me.type)}</small><button class="btn sm" id="outBtn">Log out</button></div>`);
    $('#outBtn').onclick = logout;
  };
}

/* ---------- discovery ---------- */
const avg = id => {
  const r = db.get('reviews').filter(x => x.workerId === id);
  return { n: r.length, a: r.length ? r.reduce((s, x) => s + x.rating, 0) / r.length : 0 };
};

function renderStats() {
  const w = db.get('workers');
  $('#stPros').textContent = w.length;
  $('#stSkills').textContent = new Set(w.map(x => x.skill)).size;
  $('#stRev').textContent = db.get('reviews').length;
}

function renderCards() {
  const q = $('#q').value.trim().toLowerCase(), sk = $('#skillF').value, sort = $('#sortF').value;
  let ws = db.get('workers').filter(w =>
    (!sk || w.skill === sk) &&
    (!q || [w.name, w.skill, w.area, w.desc].join(' ').toLowerCase().includes(q))
  );
  ws = ws.map(w => ({ ...w, ...avg(w.id) })).sort((a, b) =>
    sort === 'name' ? a.name.localeCompare(b.name) : b.a - a.a || b.n - a.n
  );
  $('#cards').innerHTML = ws.length ? ws.map(w => `<article class="card"><div class="ic">${SKILLS[w.skill] || '⭐'}</div>
    <h3>${esc(w.name)} ${w.n ? '' : '<span class="pill new">New</span>'}</h3>
    <div class="meta"><span class="pill">${esc(w.skill)}</span><span class="pill">${esc(w.area)}</span><span class="pill">${esc(w.exp)}</span></div>
    <p>${esc(w.desc)}</p><p><b>${w.price ? 'From ₹' + esc(w.price) : 'Contact for pricing'}</b></p>
    <div>${w.n ? `<span class="stars">${stars(w.a)}</span> ${w.a.toFixed(1)} (${w.n} review${w.n > 1 ? 's' : ''})` : '<span class="note">No reviews yet</span>'}</div>
    <div class="acts"><button class="btn primary sm" data-msg="${w.id}">Message professional</button><button class="btn sm" data-rev="${w.id}">Review after hiring</button>${w.lat != null ? `<button class="btn sm" data-map="${w.id}">View on map</button>` : ''}</div></article>`).join('')
    : '<p class="empty">No professionals match. Try a different search or list your own skill.</p>';
}

function renderSelects() {
  const opts = Object.keys(SKILLS).map(s => `<option>${s}</option>`).join('');
  $('#skillF').innerHTML = '<option value="">All skills</option>' + opts;
  $('#regSkill').innerHTML = opts;
  const v = $('#revWorker').value;
  $('#revWorker').innerHTML = '<option value="">Choose…</option>' + db.get('workers').map(w => `<option value="${w.id}">${esc(w.name)} – ${esc(w.skill)}</option>`).join('');
  $('#revWorker').value = v;
}

function renderReviews() {
  const ws = db.get('workers');
  const r = db.get('reviews').sort((a, b) => b.ts - a.ts).slice(0, 20);
  $('#revList').innerHTML = r.length ? r.map(x => {
    const w = ws.find(w => w.id === x.workerId);
    return `<div class="rev"><b>${esc(w ? w.name : 'Professional')}</b> <span class="stars">${stars(x.rating)}</span><p>${esc(x.comment)}</p><small>${when(x.ts)}</small></div>`;
  }).join('') : '<p class="empty">No reviews yet. Be the first after your job is done.</p>';
}

/* ---------- map ---------- */
function initMap() {
  map = L.map('map').setView([30.9, 75.85], 11);
  setTiles();
}
const MAPTILER_KEY = 'hF4JXG71gFyrrUMuzxJz'; // get a free key at https://cloud.maptiler.com/account/keys/
function setTiles() {
  if (!map) return;
  if (tileLayer) tileLayer.remove();
  const d = document.documentElement.dataset.theme === 'dark';
  tileLayer = L.tileLayer(`https://api.maptiler.com/maps/${d ? 'streets-v2-dark' : 'streets-v2'}/{z}/{x}/{y}.png?key=${MAPTILER_KEY}`, {
    attribution: '<a href="https://www.maptiler.com/copyright/" target="_blank" rel="noopener">© MapTiler</a> <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a>',
    tileSize: 512, zoomOffset: -1, minZoom: 1, maxZoom: 19, crossOrigin: true
  }).addTo(map);
}
function renderMap() {
  if (!map) return;
  Object.values(markers).forEach(m => m.remove());
  markers = {};
  db.get('workers').filter(w => w.lat != null).forEach(w => {
    const a = avg(w.id);
    markers[w.id] = L.marker([w.lat, w.lng]).addTo(map).bindPopup(`<b>${esc(w.name)}</b><br>${esc(w.skill)} · ${esc(w.area)}<br>${a.n ? stars(a.a) + ' ' + a.a.toFixed(1) : 'New'}`);
  });
}

/* ---------- registration ---------- */
async function geocode(q) {
  const r = await fetch('https://nominatim.openstreetmap.org/search?format=json&limit=1&q=' + encodeURIComponent(q));
  const j = await r.json();
  return j[0] ? { lat: +j[0].lat, lng: +j[0].lon } : null;
}

let detected = null;
$('#detect').onclick = () => {
  if (!navigator.geolocation) return toast('Location is not supported by this browser.', true);
  toast('Detecting your location…');
  navigator.geolocation.getCurrentPosition(async p => {
    detected = { lat: p.coords.latitude, lng: p.coords.longitude };
    let addr = `${detected.lat.toFixed(4)}, ${detected.lng.toFixed(4)}`;
    try {
      const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&zoom=14&lat=${detected.lat}&lon=${detected.lng}`);
      const j = await r.json();
      if (j.display_name) addr = j.display_name.split(',').slice(0, 3).join(',').trim();
    } catch (e) {}
    $('#regForm').area.value = addr;
    toast('Location added.');
  }, () => toast('Location permission was denied. Type your service area instead.', true), { timeout: 10000 });
};

$('#camOn').onclick = async () => {
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } });
  } catch (e) {
    return toast('Camera unavailable. Allow camera access and try again.', true);
  }
  const v = $('#cam');
  v.srcObject = stream;
  v.hidden = false;
  $('#selfieImg').hidden = true;
  $('#camOn').hidden = true;
  $('#snap').hidden = false;
  $('#retake').hidden = true;
};

function stopCam() {
  stream && stream.getTracks().forEach(t => t.stop());
  stream = null;
  $('#cam').hidden = true;
}

$('#snap').onclick = () => {
  const v = $('#cam'), c = document.createElement('canvas'), w = 240, h = Math.round(w * (v.videoHeight || 3) / (v.videoWidth || 4));
  c.width = w;
  c.height = h;
  c.getContext('2d').drawImage(v, 0, 0, w, h);
  selfie = c.toDataURL('image/jpeg', 0.5);
  stopCam();
  $('#selfieImg').src = selfie;
  $('#selfieImg').hidden = false;
  $('#snap').hidden = true;
  $('#retake').hidden = false;
  toast('Selfie captured.');
};

$('#retake').onclick = () => {
  selfie = '';
  $('#selfieImg').hidden = true;
  $('#retake').hidden = true;
  $('#camOn').click();
};

$('#regForm').onsubmit = async e => {
  e.preventDefault();
  const f = e.target;
  try {
    const name = f.name.value.trim(), email = f.email.value.trim().toLowerCase(), phone = f.phone.value.trim(),
      area = f.area.value.trim(), desc = f.desc.value.trim(), price = f.price.value.trim();
    if (name.length < 2) fail('Enter your full name.');
    if (!EMAIL.test(email)) fail('Enter a valid email address.');
    if (!PHONE.test(phone)) fail('Enter a valid phone number.');
    if (area.length < 3) fail('Enter your service area.');
    if (desc.length < 10) fail('Describe your service in at least 10 characters.');
    if (price && (!(+price >= 0) || +price > 1e6)) fail('Enter a valid charge, or leave it blank.');
    if (!selfie) fail('Take a selfie for identity verification.');
    if (!f.consent.checked) fail('Tick the consent box to publish.');
    if (db.get('workers').some(w => w.email === email)) fail('A listing with this email already exists.');
    let pos = detected;
    if (!pos) { try { pos = await geocode(area); } catch (x) {} }
    db.set('workers', [...db.get('workers'), {
      id: uid(), name: safe(name), skill: f.skill.value, email, phone, area: safe(area),
      lat: pos ? pos.lat : null, lng: pos ? pos.lng : null, exp: f.exp.value,
      price: price ? Math.round(+price) : '', desc: safe(desc), selfie, created: Date.now()
    }]);
    await flushDirtyTables();
    f.reset();
    selfie = '';
    detected = null;
    $('#selfieImg').hidden = true;
    $('#retake').hidden = true;
    $('#camOn').hidden = false;
    renderAll();
    toast(pos ? 'Your listing is live and on the map.' : 'Listing published. We could not find the location, so it is not on the map.');
    location.hash = '#discover';
  } catch (x) {
    toast(x.message, true);
  }
};

/* ---------- reviews ---------- */
$('#revForm').onsubmit = async e => {
  e.preventDefault();
  const f = e.target;
  try {
    const w = db.get('workers').find(x => x.id === f.worker.value), email = f.email.value.trim().toLowerCase(),
      job = f.job.value.trim().toLowerCase(), rating = Number(f.rating.value), comment = f.comment.value.trim();
    if (!w) fail('Choose the professional you hired.');
    if (!EMAIL.test(email)) fail('Enter a valid email address.');
    if (!job) fail('Enter a job reference.');
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) fail('Rating must be a whole number from 1 to 5.');
    if (comment.length < 5) fail('Write a short comment.');
    if (w.email === email) fail('You cannot review your own listing.');
    if (db.get('reviews').some(r => r.workerId === w.id && r.job === job)) fail('This job reference was already used for this professional.');
    db.set('reviews', [...db.get('reviews'), {
      id: uid(), workerId: w.id, email, job, rating, comment: safe(comment), ts: Date.now()
    }]);
    await flushDirtyTables();
    f.reset();
    renderAll();
    toast('Thanks. Your review is published.');
  } catch (x) {
    toast(x.message, true);
  }
};

/* ---------- messaging ---------- */
const myWorkerIds = () => db.get('workers').filter(w => w.email === me.email).map(w => w.id);
const myWorker = () => db.get('workers').find(w => w.email === me.email);

function convs() {
  if (!me) return [];
  const ws = db.get('workers'), us = db.get('users'), convMap = {};
  const ids = me.type === 'professional' ? myWorkerIds() : null;
  db.get('messages').forEach(m => {
    if (me.type === 'client' ? m.clientEmail !== me.email : !ids.includes(m.workerId)) return;
    const k = m.workerId + '|' + m.clientEmail;
    if (!convMap[k] || m.ts > convMap[k].ts) {
      convMap[k] = { key: k, workerId: m.workerId, clientEmail: m.clientEmail, last: m.text, ts: m.ts };
    }
  });
  if (draft && me.type === 'client') {
    const k = draft + '|' + me.email;
    if (!convMap[k]) convMap[k] = { key: k, workerId: draft, clientEmail: me.email, last: '', ts: Date.now() };
  }
  return Object.values(convMap).map(c => {
    const w = ws.find(x => x.id === c.workerId), u = us.find(x => x.email === c.clientEmail);
    return { ...c, title: me.type === 'client' ? (w ? w.name : 'Professional') : (u ? u.name : c.clientEmail), sub: w ? w.skill : '' };
  }).sort((a, b) => b.ts - a.ts);
}

function renderMessages() {
  const sec = $('#messages');
  sec.hidden = !me;
  $('#navMsg').hidden = !me;
  $('#grpTab').hidden = !(me && me.type === 'professional');
  if (!me) return;
  if (mt === 'dm') {
    const cs = convs();
    $('#convList').innerHTML = cs.length
      ? cs.map(c => `<button class="conv ${cur === c.key ? 'on' : ''}" data-conv="${esc(c.key)}"><b>${esc(c.title)}</b> <small>${esc(c.sub)} · ${esc(c.last || 'No messages yet')}</small><small>${c.last ? when(c.ts) : ''}</small></button>`).join('')
      : '<p class="empty">No conversations yet. Use “Message professional” on a card to start one.</p>';
    const c = cs.find(x => x.key === cur);
    $('#winHead').textContent = c ? `${c.title} · ${c.sub}` : 'Select a conversation';
    drawBubbles(c ? db.get('messages').filter(m => m.workerId + '|' + m.clientEmail === cur).map(m => ({ ...m, name: '' })) : [], !!c);
  } else {
    const ws = db.get('workers'), mine = myWorker(), skills = [...new Set(ws.map(w => w.skill))];
    $('#convList').innerHTML = skills.map(s => `<button class="conv ${cur === s ? 'on' : ''}" data-grp="${s}"><b>${SKILLS[s] || ''} ${esc(s)}</b><small>${new Set(ws.filter(w => w.skill === s).map(w => w.email)).size} member(s)${mine && mine.skill === s ? ' · your group' : ' · locked'}</small></button>`).join('');
    const ok = cur && mine && mine.skill === cur;
    $('#winHead').textContent = ok ? `${cur} group` : 'Select your skill group';
    drawBubbles(ok ? db.get('groupMessages').filter(m => m.skill === cur).map(m => ({ ...m, name: m.name })) : [], ok);
  }
}

function drawBubbles(list, open) {
  const b = $('#bubbles'), atEnd = b.scrollHeight - b.scrollTop - b.clientHeight < 60, sig = list.length + '|' + cur;
  b.innerHTML = list.length
    ? list.map(m => `<div class="b ${m.from === me.email ? 'me' : ''}">${mt === 'grp' && m.from !== me.email ? `<small>${esc(m.name)}</small>` : ''}${esc(m.text)}<small>${when(m.ts)}</small></div>`).join('')
    : (open ? '<p class="empty">Say hello to start the conversation.</p>' : '');
  $('#sendForm').hidden = !open;
  if (atEnd || b.dataset.sig !== sig) b.scrollTop = b.scrollHeight;
  b.dataset.sig = sig;
}

$('#sendForm').onsubmit = e => {
  e.preventDefault();
  const text = $('#msgIn').value.trim();
  if (!text || !me) return;
  if (text.length > 2000) return toast('Messages can be up to 2,000 characters.', true);
  if (mt === 'dm') {
    const [workerId, clientEmail] = cur.split('|');
    if (me.type === 'client' && clientEmail !== me.email) return toast('Not allowed.', true);
    if (me.type === 'professional' && !myWorkerIds().includes(workerId)) return toast('Not allowed.', true);
    db.set('messages', [...db.get('messages'), { id: uid(), workerId, clientEmail, from: me.email, text: safe(text), ts: Date.now() }]);
    draft = null;
  } else {
    const w = myWorker();
    if (!w || w.skill !== cur) return toast('You can only post in your own skill group.', true);
    db.set('groupMessages', [...db.get('groupMessages'), { id: uid(), skill: cur, from: me.email, name: me.name, text: safe(text), ts: Date.now() }]);
  }
  $('#msgIn').value = '';
  renderMessages();
};

$('#convList').onclick = e => {
  const c = e.target.closest('[data-conv]'), g = e.target.closest('[data-grp]');
  if (c) cur = c.dataset.conv;
  if (g) {
    const w = me && myWorker();
    if (!w || w.skill !== g.dataset.grp) return toast('You can only join your own skill group.', true);
    cur = g.dataset.grp;
  }
  renderMessages();
};

$$('[data-mt]').forEach(b => b.onclick = () => {
  mt = b.dataset.mt;
  cur = null;
  $$('[data-mt]').forEach(x => x.classList.toggle('on', x === b));
  renderMessages();
});

async function refreshFromBackend(showNotice = false) {
  try {
    const synced = await pullFromSheet();
    await loadSession();
    renderAll();
    if (showNotice) {
      toast(synced ? 'Synced latest data from Google Sheets.' : 'Listings refreshed.');
    }
  } catch (err) {
    if (showNotice) toast('Showing cached data (Google Sheets sync unavailable).', true);
  }
}

setInterval(async () => {
  if (document.hidden) return;
  await flushDirtyTables();
  if (me && !$('#messages').hidden) {
    await refreshFromBackend(false);
  }
}, 8000);

window.addEventListener('beforeunload', () => {
  if (hasSheetApi() && dirtyTables.size && navigator.sendBeacon) {
    dirtyTables.forEach(table => {
      const payload = JSON.stringify({ action: 'syncTable', table, items: cache.get(table) });
      navigator.sendBeacon(SHEET_API_URL.trim(), payload);
    });
  }
});

/* ---------- events & chrome ---------- */
function openMenu(o) {
  $('#side').classList.toggle('on', o);
  $('#scrim').classList.toggle('on', o);
}
$('#menuBtn').onclick = () => openMenu(true);
$('#closeMenu').onclick = $('#scrim').onclick = () => openMenu(false);
$('#side').onclick = e => { if (e.target.matches('a')) openMenu(false); };
document.addEventListener('keydown', e => { if (e.key === 'Escape') { openMenu(false); closeAuth(); } });
document.addEventListener('click', () => { const m = $('.menu'); if (m) m.remove(); });
$('#themeBtn').onclick = () => {
  const d = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = d;
  localStorage.setItem('sc_theme', d);
  setTiles();
};
$('#authArea').onclick = e => { const a = e.target.dataset.a; if (a) openAuth(a); };
$('#authModal').onclick = e => { if (e.target === e.currentTarget || e.target.matches('[data-close]')) closeAuth(); };
$$('[data-at]').forEach(b => b.onclick = () => setAuthTab(b.dataset.at));
$('#authForm').onsubmit = async e => { e.preventDefault(); try { await sendCode(e.target); } catch (x) { toast(x.message, true); } };
$('#codeForm').onsubmit = async e => { e.preventDefault(); try { await verify(); } catch (x) { toast(x.message, true); } };
$('#back').onclick = () => openAuth(tabAuth);
['q', 'skillF', 'sortF'].forEach(i => $('#' + i).addEventListener('input', renderCards));
$('#refresh').onclick = async () => { await flushDirtyTables(); await refreshFromBackend(true); };

$('#cards').onclick = e => {
  const t = e.target.closest('button');
  if (!t) return;
  if (t.dataset.msg) {
    if (!me) { toast('Log in to message a professional.'); return openAuth('login'); }
    if (me.type !== 'client') return toast('Use a client account to start a chat.', true);
    mt = 'dm';
    $$('[data-mt]').forEach(x => x.classList.toggle('on', x.dataset.mt === 'dm'));
    draft = t.dataset.msg;
    cur = draft + '|' + me.email;
    renderMessages();
    location.hash = '#messages';
  }
  if (t.dataset.rev) {
    $('#revWorker').value = t.dataset.rev;
    location.hash = '#reviews';
    $('#revForm').email.focus({ preventScroll: true });
  }
  if (t.dataset.map) {
    const w = db.get('workers').find(x => x.id === t.dataset.map);
    $('#mapSec').scrollIntoView();
    map.flyTo([w.lat, w.lng], 15);
    markers[w.id] && markers[w.id].openPopup();
  }
};

function renderAll() {
  renderAuth();
  renderStats();
  renderSelects();
  renderCards();
  renderReviews();
  renderMap();
  renderMessages();
}

(async () => {
  initMap();
  try {
    await pullFromSheet();
  } catch (e) {
    seed();
  }
  if (!cache.get('workers').length) seed();
  await loadSession();
  renderAll();
  if (location.hash === '#messages' && !me) location.hash = '#home';
})();
