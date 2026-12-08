'use strict';
/* SkillCircle assistant – fully offline, rule-based. No server, no API, no network calls.
   It reads the same localStorage data as the site so its answers stay current. */
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const read = k => { try { return JSON.parse(localStorage.getItem('sc_' + k)) || []; } catch (e) { return []; } };
  const SKILLS = ['Carpenter', 'Plumber', 'Electrician', 'Painter', 'Mason', 'Mechanic', 'Gardener', 'Tailor', 'Tutor'];
  const btn = $('#chatbotBtn');
  if (!btn) return;
  btn.removeAttribute('onclick');

  /* ---------- UI ---------- */
  const panel = document.createElement('section');
  panel.className = 'bot'; panel.id = 'botPanel'; panel.hidden = true;
  panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'SkillCircle assistant');
  panel.innerHTML = `
    <header class="bot-head"><div><b>SkillCircle Assistant</b><small>Works offline · instant answers</small></div>
      <button class="icon-btn" type="button" id="botClose" aria-label="Close chat">×</button></header>
    <div class="bot-log" id="botLog" aria-live="polite"></div>
    <div class="bot-chips" id="botChips"></div>
    <form class="bot-form" id="botForm"><input id="botIn" maxlength="200" placeholder="Ask me anything about the site" autocomplete="off" aria-label="Your question"><button class="btn primary sm">Send</button></form>`;
  document.body.append(panel);
  const log = $('#botLog'), chips = $('#botChips'), input = $('#botIn');

  const say = (text, who = 'bot') => {
    const d = document.createElement('div'); d.className = 'bm ' + (who === 'me' ? 'me' : 'from-bot'); d.textContent = text;
    log.append(d); log.scrollTop = log.scrollHeight; return d;
  };
  const setChips = list => {
    chips.replaceChildren();
    list.forEach(c => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'chip'; b.textContent = c.label;
      b.onclick = () => c.go ? goTo(c.go) : c.fn ? c.fn() : ask(c.ask || c.label);
      chips.append(b);
    });
  };
  const goTo = hash => {
    panel.hidden = true; btn.textContent = '✦ Chat with us';
    const el = $(hash); if (el) { el.hidden = false; el.scrollIntoView({ behavior: 'smooth' }); history.replaceState(null, '', hash); }
  };

  /* ---------- knowledge ---------- */
  const MAIN = [
    { label: 'Find a professional', ask: 'how do I find a professional' },
    { label: 'List my skill', ask: 'how do I list my skill' },
    { label: 'Leave a review', ask: 'how do I leave a review' },
    { label: 'Messaging', ask: 'how do I message someone' },
  ];
  const stats = () => {
    const w = read('workers'), r = read('reviews');
    return { pros: w.length, skills: [...new Set(w.map(x => x.skill))], reviews: r.length, w };
  };
  const loggedIn = () => !!(window.me || (typeof me !== 'undefined' && me));

  const INTENTS = [
    { id: 'greet', re: /\b(hi|hello|hey|namaste|good (morning|afternoon|evening))\b/, a: () => ({ t: 'Hello! I can help you find a professional, list your own skill, post a review or use messaging. What would you like to do?', c: MAIN }) },
    { id: 'thanks', re: /\b(thanks|thank you|thx|great|awesome|perfect)\b/, a: () => ({ t: 'You are welcome! Anything else I can help with?', c: MAIN }) },
    { id: 'bye', re: /\b(bye|goodbye|see you)\b/, a: () => ({ t: 'Goodbye! Come back any time.', c: [] }) },
    { id: 'about', re: /\b(what is|about|skillcircle|how does (this|it|the site) work|purpose)\b/, a: () => ({ t: 'SkillCircle connects you with trusted local professionals such as carpenters, plumbers and electricians. You can browse listings, message people directly, and read reviews from neighbours. Professionals can list their skills for free.', c: MAIN }) },
    { id: 'find', re: /\b(find|search|hire|look(ing)? for|need (a|an)|discover|browse|professional|worker)\b/, a: () => {
        const s = stats();
        return { t: `Go to Discover, then search by name, skill, area or description, filter by skill, and sort by rating. There are currently ${s.pros} professional${s.pros === 1 ? '' : 's'} listed.`, c: [{ label: 'Open Discover', go: '#discover' }, { label: 'Which skills are available?', ask: 'which skills are available' }] };
      } },
    { id: 'skills', re: /\b(skills?|services?|categories|types|trades)\b.*\b(available|offer|list|have|there)\b|\b(which|what) (skills?|services?)\b/, a: () => {
        const s = stats(), have = s.skills.length ? s.skills.join(', ') : 'none yet';
        return { t: `Skills you can list: ${SKILLS.join(', ')}, or Other. Skills with listings right now: ${have}.`, c: [{ label: 'Open Discover', go: '#discover' }] };
      } },
    { id: 'list', re: /\b(list|offer|register|sign ?up as|become|join as|publish|my skill|my service|earn|work as|add my)\b/, a: () => ({ t: 'To list your skill: 1) open List a Skill, 2) enter your name, skill, email, phone and service area, 3) describe your service, 4) take a selfie for identity verification, 5) tick the confirmation box and press Publish. Your selfie is never shown publicly.', c: [{ label: 'Open List a Skill', go: '#list' }, { label: 'Is my selfie private?', ask: 'is my selfie safe' }, { label: 'Detect my location', ask: 'how does location detection work' }] }) },
    { id: 'selfie', re: /\b(selfie|camera|photo|verification|verify|identity)\b/, a: () => ({ t: 'The selfie is used only to verify your identity. It is never shown on public listings. Allow camera access when your browser asks, press Open camera, then Take selfie. You can retake it if needed.', c: [{ label: 'Open List a Skill', go: '#list' }] }) },
    { id: 'location', re: /\b(location|detect|gps|area|map|pin|address|near(by| me)?)\b/, a: () => ({ t: 'In List a Skill, press Detect my current location to fill in your service area. The Community map shows approximate pins only, never exact home addresses. On a listing card you can use the map button to jump to that professional on the map.', c: [{ label: 'Open the map', go: '#mapSec' }] }) },
    { id: 'review', re: /\b(review|rating|rate|feedback|stars?|comment)\b/, a: () => ({ t: 'To leave a review: choose the professional you hired, enter your email, a unique job reference (for example kitchen-tap-12), a rating and a comment. The same job reference cannot be reused for the same professional, which keeps reviews honest.', c: [{ label: 'Open Reviews', go: '#reviews' }] }) },
    { id: 'message', re: /\b(message|messages|chat|talk|contact|reach|dm|conversation|group)\b/, a: () => loggedIn()
        ? { t: 'Open Messages from the menu. Private chats are one-to-one with a professional or client, and professionals also get skill groups. Please never share passwords or financial details in chat.', c: [{ label: 'Open Messages', go: '#messages' }] }
        : { t: 'You need to be logged in to message anyone. Log in or create an account, then use the message button on a professional\'s card. Please never share passwords or financial details in chat.', c: [{ label: 'Log in', fn: () => openAuthSafe('login') }, { label: 'Create account', fn: () => openAuthSafe('signup') }] } },
    { id: 'account', re: /\b(log ?in|sign ?in|sign ?up|account|register|password|otp|code|verify email)\b/, a: () => ({ t: 'There is no password. Enter your email and we send you a six-digit code to log in. When creating an account choose Client (you need services) or Professional (you offer services). Professionals must first list a skill using the same email.', c: [{ label: 'Log in', fn: () => openAuthSafe('login') }, { label: 'Create account', fn: () => openAuthSafe('signup') }] }) },
    { id: 'price', re: /\b(price|cost|charge|fee|rate card|pay|payment|₹|rupee|how much|free)\b/, a: () => ({ t: 'Professionals may add a typical charge in rupees to their listing, and you can see it on their card. Final prices are agreed directly between you and the professional. Listing a skill on SkillCircle is free.', c: [{ label: 'Open Discover', go: '#discover' }] }) },
    { id: 'safety', re: /\b(safe|safety|trust|trusted|scam|privacy|private|secure|data|fraud)\b/, a: () => ({ t: 'Professionals verify their identity with a selfie that is never public, reviews need a unique job reference, and the map shows approximate areas only. Never share passwords or financial details in chat, and agree on the work and price before the job starts.', c: MAIN }) },
    { id: 'theme', re: /\b(dark|light|theme|mode|night)\b/, a: () => ({ t: 'Use the ◐ button at the top right to switch between dark and light mode. I can do it for you.', c: [{ label: 'Switch theme', fn: () => { $('#themeBtn') && $('#themeBtn').click(); say('Done, the theme has been switched.'); } }] }) },
    { id: 'stats', re: /\b(how many|number of|stats|statistics|count|total)\b/, a: () => {
        const s = stats();
        return { t: `Right now: ${s.pros} professional${s.pros === 1 ? '' : 's'}, ${s.skills.length} skill type${s.skills.length === 1 ? '' : 's'} and ${s.reviews} review${s.reviews === 1 ? '' : 's'}.`, c: MAIN };
      } },
    { id: 'refresh', re: /\b(refresh|reload|update|not showing|missing listing|new listing)\b/, a: () => ({ t: 'Press Refresh listings at the top of Discover to reload the latest professionals.', c: [{ label: 'Open Discover', go: '#discover' }] }) },
    { id: 'help', re: /\b(help|support|problem|issue|not working|error|bug)\b/, a: () => ({ t: 'I can guide you through finding a professional, listing a skill, logging in, reviews and messaging. Pick a topic below or type your question.', c: MAIN }) },
  ];

  const openAuthSafe = t => { panel.hidden = true; btn.textContent = '✦ Chat with us'; typeof openAuth === 'function' ? openAuth(t) : goTo('#home'); };

  /* skill-name lookup: "plumber", "any electricians near me?" */
  const skillIntent = q => {
    const hit = SKILLS.find(s => new RegExp('\\b' + s.toLowerCase() + 's?\\b').test(q));
    if (!hit) return null;
    const list = stats().w.filter(w => w.skill === hit);
    const t = list.length
      ? `There ${list.length === 1 ? 'is 1' : 'are ' + list.length} ${hit.toLowerCase()}${list.length === 1 ? '' : 's'} listed. I can filter Discover for you.`
      : `No ${hit.toLowerCase()}s are listed yet. You can check back later, or offer this skill yourself.`;
    return { t, c: list.length ? [{ label: `Show ${hit}s`, fn: () => showSkill(hit) }, ...MAIN.slice(0, 2)] : [{ label: 'List a Skill', go: '#list' }, ...MAIN.slice(0, 1)] };
  };
  const showSkill = hit => {
    const f = $('#skillF');
    if (f) { f.value = hit; ['input', 'change'].forEach(ev => f.dispatchEvent(new Event(ev, { bubbles: true }))); }
    goTo('#discover');
  };

  /* ---------- engine ---------- */
  const norm = s => s.toLowerCase().replace(/[^\p{L}\p{N}₹\s]/gu, ' ').replace(/\s+/g, ' ').trim();
  const reply = raw => {
    const q = norm(raw);
    if (!q) return null;
    const direct = INTENTS.filter(i => i.id === 'greet' || i.id === 'thanks' || i.id === 'bye').find(i => i.re.test(q) && q.split(' ').length <= 4);
    if (direct) return direct.a();
    const sk = skillIntent(q);
    if (sk && !/\b(list|register|become|offer)\b/.test(q)) return sk;
    const scored = INTENTS.map(i => {
      const m = q.match(new RegExp(i.re.source, 'g'));
      return { i, n: m ? m.length : 0 };
    }).filter(x => x.n).sort((a, b) => b.n - a.n);
    if (scored.length) return scored[0].i.a();
    return { t: 'Sorry, I did not quite get that. I can help with finding professionals, listing a skill, login, reviews, messaging, maps and safety. Try one of these:', c: MAIN };
  };

  let busy = false;
  function ask(text) {
    if (busy) return;
    say(text, 'me');
    const r = reply(text);
    if (!r) return;
    busy = true; chips.replaceChildren();
    const dots = say('…');
    setTimeout(() => { dots.remove(); say(r.t); setChips(r.c || MAIN); busy = false; }, 350);
  }

  /* ---------- wiring ---------- */
  const open = () => {
    panel.hidden = false; btn.textContent = '× Close chat'; btn.setAttribute('aria-expanded', 'true');
    if (!log.children.length) { say('Hi! I am the SkillCircle assistant. I work offline and can help you around the site. What do you need?'); setChips(MAIN); }
    input.focus();
  };
  const close = () => { panel.hidden = true; btn.textContent = '✦ Chat with us'; btn.setAttribute('aria-expanded', 'false'); };
  btn.setAttribute('aria-expanded', 'false'); btn.setAttribute('aria-controls', 'botPanel');
  btn.onclick = () => panel.hidden ? open() : close();
  $('#botClose').onclick = () => { close(); btn.focus(); };
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !panel.hidden) close(); });
  $('#botForm').onsubmit = e => { e.preventDefault(); const v = input.value.trim(); if (!v) return; input.value = ''; ask(v); };
})();
