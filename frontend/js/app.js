/* =====================================================================
   RISK & RISE — application script (full-stack build)
   ---------------------------------------------------------------------
   The original prototype kept every piece of state in localStorage and
   generated its content from hard-coded arrays. This version keeps the
   same screens, markup, wording and interaction design, but:

     • authentication, profile, assessment, learning, portfolio,
       transactions, market events, gamification and teams all live in
       PostgreSQL and are reached through the REST API (js/api.js);
     • only genuine UI preferences (language, text size, reduced motion,
       companion panel, notifications) stay in localStorage;
     • assessment questions, lessons, crises, scenarios, assets and
       market events are fetched from the backend, never hard-coded here.

   Educational simulation. Virtual money only.
   ===================================================================== */
const $ = id => document.getElementById(id);
const API = window.RRApi;
const AR = window.RR_AR || {};

/* =================== CLIENT-SIDE UI PREFERENCES ONLY =================== */
/* Language / text size / motion are legitimate device preferences.
   Everything else moved to the database. */
const PREFS = {
  read() {
    try { return JSON.parse(localStorage.getItem('rr_prefs') || '{}') || {}; }
    catch (e) { return {}; }
  },
  write(v) { try { localStorage.setItem('rr_prefs', JSON.stringify(v)); } catch (e) {} }
};
let prefs = Object.assign(
  { notif: true, companion: true, reduceMotion: false, textSize: 'md', lang: 'en', langChosen: false },
  PREFS.read()
);
function savePrefs() { PREFS.write(prefs); }

/* =========================== SERVER-BACKED STATE ======================= */
/* A read-model of what the backend holds. Never the source of truth: every
   mutation goes through the API and the result is copied back in here. */
let state = {
  lang: prefs.lang || 'en',
  langChosen: !!prefs.langChosen,
  user: null,
  profile: null,
  xp: 0, coins: 0, streak: 0, decisions: 0,
  assessment: null,
  journey: [0, 1, 2, 3, 4],
  lessonProgress: 0,
  unlocked: { 2: true, 3: false, 4: false },
  crisisChoices: {},
  scenarioChoices: [],
  simUnlockAnnounced: false
};

/* content fetched from the backend */
let quizQ = [];
let lessons = [];
let journeyLessons = [];
let crises = [];
let scenarios = [];
let assetList = [];
let marketStatus = null;
let portfolio = null;
let rewardsData = null;
let achievementsData = [];
let teamsData = { teams: [], my_team: null, best: null, why: '', disclaimer: '' };

/* ================================ I18N ================================ */
function tr(s) {
  if (!s) return s;
  if ((state.lang || 'en') !== 'ar') return s;
  const key = ('' + s).trim();
  return AR[key] != null ? AR[key] : s;
}
function atr(en) { return (state.lang === 'ar' && AR[en] != null) ? AR[en] : en; }

function applyLang(lang) {
  state.lang = lang;
  prefs.lang = lang; prefs.langChosen = state.langChosen; savePrefs();

  const app = $('app'); if (app) app.setAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');

  document.querySelectorAll('[data-i18n]').forEach(el => {
    if (el.getAttribute('data-en') == null) el.setAttribute('data-en', el.textContent.trim());
    const en = el.getAttribute('data-en');
    el.textContent = lang === 'ar' ? (AR[en] != null ? AR[en] : en) : en;
  });
  document.querySelectorAll('[data-lang]').forEach(b =>
    b.classList.toggle('on', !!state.langChosen && b.getAttribute('data-lang') === lang));

  // The Start button must stay CLICKABLE even before a language is chosen.
  // It used to carry the `disabled` attribute, and `.btn[disabled]` sets
  // pointer-events:none — so the click never reached startQuiz() and the user
  // got no feedback at all. Now it is only dimmed, and startQuiz() explains.
  const sb = $('start-btn'), hint = $('lang-hint');
  if (sb) {
    sb.removeAttribute('disabled');
    sb.classList.toggle('awaiting-pick', !state.langChosen);
    sb.setAttribute('aria-describedby', 'lang-hint');
  }
  if (hint) hint.style.display = state.langChosen ? 'none' : 'block';
  const lv = $('set-lang-val'); if (lv) lv.textContent = lang === 'ar' ? 'العربية' : 'English';
  const sq = $('seqmap'); if (sq) sq.setAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');

  try {
    document.title = lang === 'ar'
      ? 'المخاطر والصعود — تطبيق آيفون (رحلة من 7 مراحل)'
      : 'Risk & Rise — iPhone App (7-Stage Journey)';
  } catch (e) {}

  // re-render whatever is on screen so generated content follows the language
  try { syncHub(); } catch (e) {}
  try { scRender(); } catch (e) {}
  try { renderCrisisCards(); } catch (e) {}
  try { if (cur === 's1-quiz') renderQ(); } catch (e) {}
  try { if (cur === 's3-stage') openCrisis(activeCrisis); } catch (e) {}
  try { if (cur === 's5-insights') openInsights(); } catch (e) {}
  try { if (cur === 's8-leader') renderLeaderboard(); } catch (e) {}
  try { if (cur === 's10-market') refreshMarket(); } catch (e) {}
  try { if (cur === 's10-portfolio') openPortfolio(); } catch (e) {}
  try { if (cur === 's11-teams') openTeams(); } catch (e) {}
  try { syncLangPill(); } catch (e) {}
  try { if (typeof authMode !== 'undefined' && $('auth-title')) setAuthMode(authMode); } catch (e) {}
  try { if (providerConfig) applyProviderConfig(); } catch (e) {}

  // remember the preference on the server too, so it follows the user, and
  // re-fetch the content the backend localises (lessons and assessment
  // questions are stored bilingually and served in the requested language).
  if (API.isAuthed()) {
    API.users.update({ preferred_language: lang }).catch(() => {});
    reloadLocalizedContent(lang);
  }
}

let localizedLoad = null;
function reloadLocalizedContent(lang) {
  if (localizedLoad === lang) return;
  localizedLoad = lang;
  Promise.all([
    API.learning.list(lang).catch(() => null),
    API.assessment.questions(lang).catch(() => null),
    API.users.profile(lang).catch(() => null)
  ]).then(out => {
    if (state.lang !== lang) return;          // the user switched again meanwhile
    if (out[0]) {
      journeyLessons = out[0].journey || journeyLessons;
      lessons = out[0].lessons || lessons;
      state.lessonProgress = (out[0].progress && out[0].progress.journey_completed) || state.lessonProgress;
    }
    if (out[1]) quizQ = out[1].questions || quizQ;
    if (out[2] && out[2].assessment) state.assessment = out[2].assessment;
    try { syncHub(); } catch (e) {}
    try { if (cur === 's1-quiz') renderQ(); } catch (e) {}
    try { if (cur === 's2-lesson' && activeLesson) openLesson({ id: activeLesson.id }); } catch (e) {}
  }).finally(() => { localizedLoad = null; });
}
function setLang(lang) { applyLang(lang); toast(lang === 'ar' ? 'تم التبديل إلى العربية' : 'Switched to English'); }
function chooseLang(lang) {
  const first = !state.langChosen;
  state.langChosen = true;
  applyLang(lang);
  toast(lang === 'ar' ? (first ? 'تم اختيار العربية' : 'تم التبديل إلى العربية')
                      : (first ? 'English selected' : 'Switched to English'));
  if (cur === 's9-lang') setTimeout(() => go('s9-settings'), 260);
}

/* ============================= NAVIGATION ============================= */
const noFab = ['s-onb', 's-about', 's-auth', 's0-splash', 's1-intro', 's1-quiz', 's1-result', 's3-sim'];
let cur = 's0-splash', splashT, coachReturn = 's6-home';

function go(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('on'));
  const el = $(id); if (!el) return;
  el.classList.add('on'); el.scrollTop = 0; cur = id;
  const inApp = !noFab.includes(id);
  $('tabbar').style.display = inApp ? 'flex' : 'none';
  $('coachfab').style.display = (inApp && prefs.companion !== false) ? 'grid' : 'none';
  updateSeq(id);
}
function showTabbar() {
  $('tabbar').style.display = 'flex';
  $('coachfab').style.display = prefs.companion !== false ? 'grid' : 'none';
}
function setTab(t) {
  document.querySelectorAll('.tab').forEach(x => x.classList.remove('on'));
  const el = $(t); if (el) el.classList.add('on');
}
const stageOf = {
  's1-intro': 1, 's1-quiz': 1, 's1-result': 1, 's2-hub': 2, 's2-lesson': 2, 's2-complete': 2,
  's3-select': 3, 's3-stage': 3, 's3-debrief': 3, 's3-sim': 3, 's4-home': 4, 's5-insights': 5,
  's6-home': 6, 's7-bank': 7, 's8-leader': 6, 's9-settings': 6, 's9-lang': 6,
  's10-market': 3, 's10-asset': 3, 's10-portfolio': 3, 's11-teams': 6
};
function updateSeq(id) {
  if (id === 's0-splash') { document.querySelectorAll('#seqmap span').forEach(s => s.classList.remove('act')); return; }
  const st = stageOf[id] || 1;
  document.querySelectorAll('#seqmap span').forEach(s => s.classList.toggle('act', +s.dataset.st === st));
}

let tT;
function toast(m) {
  const t = $('toast'); if (!t) return;
  t.textContent = m; t.classList.add('on');
  clearTimeout(tT); tT = setTimeout(() => t.classList.remove('on'), 2600);
}
/** Turns any API error into a friendly toast (never a stack trace). */
function apiFail(err, fallback) {
  const msg = (err && err.message) || fallback || 'Something went wrong.';
  toast(msg);
  if (err && err.code === 'NETWORK') console.warn('[api] network error:', err.message);
  return null;
}

const stateHTML = (icon, text, cls) =>
  '<div class="state ' + (cls || '') + '"><span class="big">' + icon + '</span>' + text + '</div>';
const skeleton = n => new Array(n || 3).fill('<div class="skel"></div>').join('');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g,
  c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const signed = n => (Number(n) >= 0 ? '+' : '−') + money(Math.abs(Number(n) || 0));
const plClass = n => (Number(n) > 0 ? 'pos' : Number(n) < 0 ? 'negc' : '');

/* ======================== CELEBRATION HELPERS ========================= */
function burstConfetti(anchor, opts) {
  opts = opts || {};
  if (prefs.reduceMotion) return;
  const host = opts.host || $('app') || document.body;
  const colors = ['#6E8BFF', '#9D7BFF', '#2FD9E6', '#2ED3A0', '#F6B23C', '#F04E6B'];
  const n = opts.count || 16;
  let ox = 50, oy = 30;
  try {
    if (anchor && anchor.getBoundingClientRect && host.getBoundingClientRect) {
      const a = anchor.getBoundingClientRect(), h = host.getBoundingClientRect();
      ox = ((a.left + a.width / 2) - h.left) / h.width * 100;
      oy = ((a.top + a.height / 2) - h.top) / h.height * 100;
    }
  } catch (e) {}
  for (let i = 0; i < n; i++) {
    const p = document.createElement('div');
    p.className = 'confetti';
    const ang = (Math.PI * (0.2 + Math.random() * 0.6)) * (Math.random() < .5 ? -1 : 1);
    const dist = 60 + Math.random() * 90;
    p.style.left = ox + '%'; p.style.top = oy + '%';
    p.style.background = colors[i % colors.length];
    p.style.setProperty('--dx', (Math.cos(ang) * dist) + 'px');
    p.style.setProperty('--dy', (Math.sin(ang) * dist - 40) + 'px');
    p.style.setProperty('--rot', (Math.random() * 540 - 270) + 'deg');
    p.style.animationDelay = (Math.random() * 0.08) + 's';
    if (Math.random() < .5) p.style.borderRadius = '50%';
    host.appendChild(p);
    setTimeout(() => p.remove(), 1200);
  }
}
function countUp(el, from, to, dur, prefix) {
  prefix = prefix || '';
  if (prefs.reduceMotion) { el.textContent = prefix + to; return; }
  const t0 = performance.now();
  function step(t) {
    const k = Math.min(1, (t - t0) / dur); const e = 1 - Math.pow(1 - k, 3);
    el.textContent = prefix + Math.round(from + (to - from) * e);
    if (k < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}
function playLessonCelebration(xp, coins) {
  const stage = $('lc-anim');
  if (stage && !prefs.reduceMotion) { stage.classList.remove('play'); void stage.offsetWidth; stage.classList.add('play'); }
  const xpEl = $('lc-xp'); if (xpEl) countUp(xpEl, 0, xp || 0, 700, '+');
  const coinEl = $('lc-coins-n'); if (coinEl) countUp(coinEl, 0, coins || 0, 700, '+');
  setTimeout(() => burstConfetti($('lc-trophy'), { count: 22 }), 120);
}

/* ================================ AUTH ================================
   Real backend authentication: bcrypt-hashed passwords, JWT sessions,
   protected routes. Nothing is validated only in the browser.            */
let authMode = 'signup';

function isValidEmail(e) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((e || '').trim()); }
function setAuthError(msg) { const el = $('auth-err'); if (el) el.textContent = msg || ''; }
function clearAuthError() {
  setAuthError('');
  ['auth-email', 'auth-pass', 'auth-confirm', 'auth-name'].forEach(id => { const el = $(id); if (el) el.classList.remove('bad'); });
}
function markBad(id) { const el = $(id); if (el) el.classList.add('bad'); }
function currentUser() { return state.user; }

function setAuthMode(mode) {
  authMode = mode;
  const signup = mode === 'signup';
  $('auth-title').textContent = atr('Start Your Investment Journey');
  $('auth-sub').textContent = atr('Learn investing through AI-powered guidance, risk simulations, and interactive financial education.');
  $('auth-google-label').textContent = atr('Continue with Google');
  const chev = state.lang === 'ar' ? '‹' : '›';
  $('auth-submit').textContent = (signup ? atr('Create account') : atr('Sign in')) + '  ' + chev;
  $('auth-confirm-field').style.display = signup ? '' : 'none';
  const nameEl = $('auth-name');
  const nameField = nameEl && nameEl.parentElement;
  if (nameField) nameField.style.display = signup ? '' : 'none';
  $('auth-forgot').style.display = signup ? 'none' : 'block';
  $('auth-toggle-text').textContent = signup ? atr('Already have an account?') : atr("Don't have an account?");
  $('auth-toggle-btn').textContent = signup ? atr('Sign in') : atr('Create account');
  $('auth-pass').setAttribute('autocomplete', signup ? 'new-password' : 'current-password');
  clearAuthError();
}
function toggleAuthMode() { setAuthMode(authMode === 'signup' ? 'signin' : 'signup'); }

function syncLangPill() {
  const lang = state.lang || 'en';
  document.querySelectorAll('#auth-langpill button').forEach(b =>
    b.classList.toggle('on', b.getAttribute('data-plang') === lang));
}
function authSetLang(lang) {
  state.langChosen = true;
  applyLang(lang);
  setAuthMode(authMode);
  syncLangPill();
}

let authBusy = false;
async function submitAuth() {
  if (authBusy) return;
  const email = ($('auth-email').value || '').trim().toLowerCase();
  const pass = $('auth-pass').value || '';
  clearAuthError();

  if (!isValidEmail(email)) { markBad('auth-email'); setAuthError(atr('Please enter a valid email address.')); return; }
  if (pass.length < 6) { markBad('auth-pass'); setAuthError(atr('Password must be at least 6 characters.')); return; }
  if (authMode === 'signup' && pass !== ($('auth-confirm').value || '')) {
    markBad('auth-confirm'); setAuthError(atr('Passwords do not match.')); return;
  }

  const btn = $('auth-submit');
  const original = btn.textContent;
  authBusy = true; btn.disabled = true; btn.style.opacity = '.7';
  btn.textContent = atr('Loading…');

  try {
    let res;
    if (authMode === 'signup') {
      const name = ($('auth-name').value || '').trim() || email.split('@')[0];
      res = await API.auth.register({ name: name, email: email, password: pass, preferred_language: state.lang });
    } else {
      res = await API.auth.login({ email: email, password: pass });
    }
    await onAuthSuccess(res, authMode === 'signup' ? 'Account created' : 'Signed in');
  } catch (err) {
    if (err.code === 'EMAIL_TAKEN' || err.code === 'NO_ACCOUNT') markBad('auth-email');
    else if (err.code === 'BAD_PASSWORD') markBad('auth-pass');
    setAuthError(err.message);
  } finally {
    authBusy = false; btn.disabled = false; btn.style.opacity = '';
    btn.textContent = original;
  }
}

async function onAuthSuccess(res, msg) {
  state.user = res.user;
  applyProfile(res.profile);
  ['auth-email', 'auth-pass', 'auth-confirm', 'auth-name'].forEach(id => { const el = $(id); if (el) el.value = ''; });
  clearAuthError();
  toast(atr(msg));
  await loadEverything();
  enterJourney();
}

/* ======================= FEDERATED SIGN-IN (Google) =======================
   The provider SDK gives the browser an ID token. That token is the ONLY
   thing sent to our backend, which verifies it against Google's public keys
   before trusting a single claim in it. No provider secret is ever present
   in this file, and the browser never decides who the user is.              */

let providerConfig = null;
let gsiReady = false;

/** Load a third-party script once. Resolves false if it cannot be fetched. */
function loadScript(src) {
  return new Promise(resolve => {
    if (document.querySelector('script[data-src="' + src + '"]')) return resolve(true);
    const el = document.createElement('script');
    el.src = src; el.async = true; el.defer = true;
    el.setAttribute('data-src', src);
    el.onload = () => resolve(true);
    el.onerror = () => resolve(false);
    document.head.appendChild(el);
  });
}

/** Ask the backend which sign-in methods this deployment actually offers. */
async function loadProviderConfig() {
  try {
    providerConfig = await API.auth.providers();
  } catch (err) {
    providerConfig = { google: { enabled: false }, password_reset: { enabled: true } };
  }
  applyProviderConfig();
  return providerConfig;
}

function applyProviderConfig() {
  const g = $('auth-google-btn'), divider = $('auth-social-divider');
  const gOn = !!(providerConfig && providerConfig.google && providerConfig.google.enabled);

  // A provider this deployment has not configured is shown dimmed/disabled
  // (see .auth-social.unavailable in style.css) rather than hidden outright —
  // hiding it entirely made it look removed instead of "not set up yet", and
  // the button's own click handler already explains itself with a toast
  // ("Google sign-in is not configured on this server.") instead of trying
  // and failing silently.
  if (g) { g.classList.toggle('unavailable', !gOn); g.title = gOn ? '' : atr('Google sign-in is not configured on this server.'); g.style.display = ''; }
  if (divider) divider.style.display = '';

  if (gOn) initGoogle();
}

/* ------------------------------- Google -------------------------------- */

async function initGoogle() {
  if (gsiReady || !providerConfig.google.client_id) return;
  const okLoad = await loadScript('https://accounts.google.com/gsi/client');
  if (!okLoad || !window.google || !google.accounts || !google.accounts.id) return;

  google.accounts.id.initialize({
    client_id: providerConfig.google.client_id,
    callback: onGoogleCredential,
    auto_select: false,
    cancel_on_tap_outside: true,
    itp_support: true
  });

  // Google's own button is required for One Tap / FedCM in several browsers.
  const mount = $('google-btn-mount');
  if (mount) {
    mount.style.display = 'flex';
    try {
      google.accounts.id.renderButton(mount, {
        theme: 'filled_black', size: 'large', shape: 'pill',
        text: 'continue_with', width: 280,
        locale: state.lang === 'ar' ? 'ar' : 'en'
      });
      // our styled button becomes redundant once Google renders its own
      const ours = $('auth-google-btn');
      if (ours) ours.style.display = 'none';
    } catch (e) { mount.style.display = 'none'; }
  }
  gsiReady = true;
}

/** Called by Google Identity Services with a signed ID token. */
async function onGoogleCredential(response) {
  if (!response || !response.credential) return;
  await completeFederatedSignIn(
    () => API.auth.google(response.credential),
    'Google', $('auth-google-btn'));
}

function signInWithGoogle() {
  if (!providerConfig || !providerConfig.google.enabled) {
    toast(atr('Google sign-in is not configured on this server.'));
    return;
  }
  if (!gsiReady || !window.google || !google.accounts || !google.accounts.id) {
    toast(state.lang === 'ar'
      ? 'تعذّر تحميل تسجيل الدخول عبر Google. تحقّق من اتصالك.'
      : 'Google sign-in could not load. Check your connection and try again.');
    return;
  }
  // Ask Google to show its prompt; the credential arrives at onGoogleCredential.
  google.accounts.id.prompt();
}

/* ------------------------- shared completion --------------------------- */

let federatedBusy = false;
async function completeFederatedSignIn(call, label, btn) {
  if (federatedBusy) return;
  federatedBusy = true;
  const original = btn ? btn.innerHTML : '';
  if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spin"></span><span>' + atr('Signing you in…') + '</span>'; }
  setAuthError('');
  try {
    const res = await call();
    state.user = res.user;
    applyProfile(res.profile);
    clearAuthError();
    toast(res.account_created
      ? (state.lang === 'ar' ? 'تم إنشاء حسابك عبر ' + label : 'Account created with ' + label)
      : (state.lang === 'ar' ? 'تم تسجيل الدخول عبر ' + label : 'Signed in with ' + label));
    await loadEverything();
    enterJourney();
  } catch (err) {
    setAuthError(err.message);
    toast(err.message);
  } finally {
    federatedBusy = false;
    if (btn) { btn.disabled = false; btn.innerHTML = original; }
  }
}

/** Remove sensitive query parameters from the address bar without reloading. */
function stripQueryParams(names) {
  try {
    const url = new URL(location.href);
    names.forEach(n => url.searchParams.delete(n));
    history.replaceState({}, '', url.pathname + (url.searchParams.toString() ? '?' + url.searchParams : '') + url.hash);
  } catch (e) { /* ignore */ }
}

/* ============================ FORGOT PASSWORD ===========================
   The response is identical whether or not the address has an account, so
   this screen must never imply that an email exists.                        */

function openForgotPassword() {
  const panel = $('auth-forgot-panel'), main = $('auth-main');
  if (!panel || !main) return;
  main.hidden = true;
  panel.hidden = false;
  $('forgot-err').textContent = '';
  $('forgot-note').hidden = true;
  const guess = ($('auth-email').value || '').trim();
  if (guess) $('forgot-email').value = guess;
  setTimeout(() => { const el = $('forgot-email'); if (el) el.focus(); }, 60);
}
function closeForgotPassword() {
  const panel = $('auth-forgot-panel'), main = $('auth-main');
  if (panel) panel.hidden = true;
  if (main) main.hidden = false;
}
/* kept for compatibility with the original handler name */
function forgotPassword() { openForgotPassword(); }

let forgotBusy = false;
async function submitForgotPassword() {
  if (forgotBusy) return;
  const email = ($('forgot-email').value || '').trim().toLowerCase();
  const err = $('forgot-err'), note = $('forgot-note'), btn = $('forgot-submit');
  err.textContent = '';
  note.hidden = true;

  if (!isValidEmail(email)) {
    err.textContent = atr('Please enter a valid email address.');
    return;
  }

  forgotBusy = true;
  const label = btn.textContent;
  btn.disabled = true; btn.style.opacity = '.7'; btn.textContent = atr('Loading…');
  try {
    const res = await API.auth.forgotPassword(email, state.lang);
    note.classList.remove('err');
    note.hidden = false;
    note.textContent = res.message;

    // Development convenience: with no SMTP configured the backend returns the
    // link so the flow can still be walked end to end.
    if (res.dev_reset_link) {
      const a = document.createElement('a');
      a.href = res.dev_reset_link;
      a.textContent = state.lang === 'ar' ? 'فتح رابط إعادة التعيين (وضع التطوير)' : 'Open reset link (development mode)';
      note.appendChild(document.createElement('br'));
      note.appendChild(a);
    }
  } catch (e) {
    err.textContent = e.message;
  } finally {
    forgotBusy = false;
    btn.disabled = false; btn.style.opacity = ''; btn.textContent = label;
  }
}

/* ============================ RESET PASSWORD ============================ */

let resetToken = null;

function clearResetError() {
  const el = $('reset-err'); if (el) el.textContent = '';
  ['reset-pass', 'reset-confirm'].forEach(id => { const x = $(id); if (x) x.classList.remove('bad'); });
}

/** Open the reset screen if the URL carries a token from the emailed link. */
async function consumeResetLink() {
  let token;
  try { token = new URLSearchParams(location.search).get('reset_token'); } catch (e) { return false; }
  if (!token) return false;

  resetToken = token;
  stripQueryParams(['reset_token']);        // keep it out of history and referrers
  $('tabbar').style.display = 'none';
  $('coachfab').style.display = 'none';
  go('s-reset');

  try {
    const check = await API.auth.checkResetToken(token);
    const form = $('reset-form'), bad = $('reset-invalid');
    if (check.valid) {
      form.hidden = false; bad.hidden = true;
      setTimeout(() => { const el = $('reset-pass'); if (el) el.focus(); }, 80);
    } else {
      form.hidden = true; bad.hidden = false;
      $('reset-invalid-msg').textContent = check.reason === 'expired'
        ? (state.lang === 'ar'
          ? 'انتهت صلاحية رابط إعادة التعيين. اطلب رابطاً جديداً.'
          : 'This reset link has expired. Please request a new one.')
        : (state.lang === 'ar'
          ? 'رابط إعادة التعيين غير صالح أو تم استخدامه. اطلب رابطاً جديداً.'
          : 'This reset link is not valid or has already been used. Please request a new one.');
    }
  } catch (err) {
    $('reset-form').hidden = true;
    $('reset-invalid').hidden = false;
    $('reset-invalid-msg').textContent = err.message;
  }
  return true;
}

let resetBusy = false;
async function submitResetPassword() {
  if (resetBusy || !resetToken) return;
  const pass = $('reset-pass').value || '';
  const confirm = $('reset-confirm').value || '';
  const err = $('reset-err');
  clearResetError();

  if (pass.length < 6) {
    $('reset-pass').classList.add('bad');
    err.textContent = atr('Password must be at least 6 characters.');
    return;
  }
  if (pass !== confirm) {
    $('reset-confirm').classList.add('bad');
    err.textContent = atr('Passwords do not match.');
    return;
  }

  const btn = $('reset-submit');
  const label = btn.textContent;
  resetBusy = true; btn.disabled = true; btn.style.opacity = '.7'; btn.textContent = atr('Loading…');
  try {
    const res = await API.auth.resetPassword(resetToken, pass, confirm, state.lang);
    resetToken = null;
    state.user = res.user;
    applyProfile(res.profile);
    toast(res.message);
    await loadEverything();
    enterJourney();
  } catch (e) {
    err.textContent = e.message;
    if (e.code === 'RESET_TOKEN_INVALID' || e.code === 'RESET_TOKEN_EXPIRED') {
      $('reset-form').hidden = true;
      $('reset-invalid').hidden = false;
      $('reset-invalid-msg').textContent = e.message;
    }
  } finally {
    resetBusy = false; btn.disabled = false; btn.style.opacity = ''; btn.textContent = label;
  }
}

async function signOut() {
  try { await API.auth.logout(); } catch (e) {}
  state.user = null; state.profile = null;
  setAuthMode('signin');
  syncLangPill();
  $('tabbar').style.display = 'none'; $('coachfab').style.display = 'none';
  go('s-auth');
  toast(atr('Signed out'));
}
function goAuth() {
  setAuthMode(API.isAuthed() ? 'signin' : 'signup');
  syncLangPill();
  $('tabbar').style.display = 'none'; $('coachfab').style.display = 'none';
  go('s-auth');
}

/* ============================ PROFILE SYNC ============================ */
function applyProfile(p) {
  if (!p) return;
  state.profile = Object.assign({}, state.profile, p);
  const q = state.profile;
  state.xp = q.xp; state.coins = q.coins; state.streak = q.streak; state.decisions = q.decisions;
  if (q.preferred_language && q.preferred_language !== state.lang && !state.langChosen) {
    state.langChosen = true;
    applyLang(q.preferred_language);
  }
  const n = $('set-name'), e = $('set-email');
  if (n) n.textContent = q.name || '—';
  if (e) e.textContent = q.email || '—';
  const bp = $('bank-points'); if (bp) bp.textContent = Math.round((q.xp || 0) / 10).toLocaleString();
  const rs = $('rw-streak'); if (rs) rs.textContent = q.streak || 0;
  const c = $('coins'); if (c) c.textContent = Number(q.coins || 0).toLocaleString();
}

function streakLabel() {
  const n = state.streak || 1;
  if (state.lang === 'ar') return '🔥 ' + (n === 1 ? 'يوم واحد متتالٍ' : n + ' أيام متتالية');
  return '🔥 ' + n + '-day streak';
}

/* ====================== BOOT / CONTENT LOADING ======================== */
function enterJourney() {
  if (state.assessment) { syncHub(); showTabbar(); go('s2-hub'); setTab('t-learn'); }
  else go('s1-intro');
}
function afterLanding() {
  if (cur !== 's0-splash') return;
  clearTimeout(splashT);
  if (API.isAuthed() && state.user) enterJourney();
  else if (!prefs.onboarded) go('s-about');
  else goAuth();
}
function startSplash() { go('s0-splash'); clearTimeout(splashT); splashT = setTimeout(afterLanding, 2800); }
function landingTap() { afterLanding(); }
function skipSplash() { afterLanding(); }
function enterApp() { state.unlocked[2] = true; syncHub(); showTabbar(); go('s2-hub'); setTab('t-learn'); }

/* onboarding carousel */
let onbIndex = 0;
function onbRender() {
  const track = $('onb-track'); if (!track) return;
  const rtl = (state.lang === 'ar');
  track.style.transform = 'translateX(' + (rtl ? '' : '-') + (onbIndex * 33.3333) + '%)';
  document.querySelectorAll('#onb-track .onb-slide').forEach((s, i) => s.classList.toggle('act', i === onbIndex));
  document.querySelectorAll('#onb-dots span').forEach((d, i) => d.classList.toggle('on', i === onbIndex));
  const lbl = $('onb-cta-label');
  if (lbl) {
    const last = onbIndex === 2; const en = last ? 'Get Started' : 'Continue';
    lbl.setAttribute('data-en', en);
    lbl.textContent = (state.lang === 'ar' && AR[en] != null) ? AR[en] : en;
  }
}
function startOnboarding() { onbIndex = 0; go('s-onb'); onbRender(); }
function onbGo(i) { onbIndex = Math.max(0, Math.min(2, i)); onbRender(); }
function onbNext() { if (onbIndex < 2) onbGo(onbIndex + 1); else go('s-about'); }
function onbSkip() { go('s-about'); }
function startJourney() { prefs.onboarded = true; savePrefs(); goAuth(); }

(function () {
  let x0 = null, y0 = null, drag = false;
  function start(e) { const t = e.touches ? e.touches[0] : e; x0 = t.clientX; y0 = t.clientY; drag = true; }
  function end(e) {
    if (!drag || x0 == null) return; drag = false;
    const t = e.changedTouches ? e.changedTouches[0] : e;
    const dx = t.clientX - x0, dy = t.clientY - y0;
    if (Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(dy)) {
      const fwd = (state.lang === 'ar') ? dx > 0 : dx < 0;
      if (fwd) onbNext(); else onbGo(onbIndex - 1);
    }
    x0 = y0 = null;
  }
  document.addEventListener('DOMContentLoaded', function () {
    const v = $('onb-view'); if (!v) return;
    v.addEventListener('touchstart', start, { passive: true });
    v.addEventListener('touchend', end, { passive: true });
    v.addEventListener('mousedown', start); v.addEventListener('mouseup', end);
  });
})();

/** Pull everything this user owns from the backend. */
async function loadEverything() {
  const lang = state.lang;
  try {
    const results = await Promise.all([
      API.users.profile(lang),
      API.learning.list(lang),
      API.crises.list(),
      API.scenarios.list(),
      API.assessment.questions(lang)
    ]);
    const prof = results[0], learn = results[1], cr = results[2], sc = results[3], quest = results[4];

    applyProfile(prof.profile);
    state.assessment = prof.assessment || null;

    journeyLessons = learn.journey || [];
    lessons = learn.lessons || [];
    state.lessonProgress = (learn.progress && learn.progress.journey_completed) || 0;

    crises = cr.crises || [];
    state.crisisChoices = {};
    crises.forEach(c => { if (c.completed) state.crisisChoices[c.id] = c.choice; });

    scenarios = sc.scenarios || [];
    scOrder = scenarios.map((_, i) => i).sort(() => Math.random() - 0.5); scP = 0;

    quizQ = quest.questions || [];

    // stage unlocks are derived from real progress, not from local flags
    state.unlocked[2] = true;
    state.unlocked[3] = state.lessonProgress >= 1;
    state.unlocked[4] = crises.some(c => c.completed);
    applyStageLocks();

    try { const s = await API.users.streak(); if (s && s.streak != null) state.streak = s.streak; } catch (e) {}

    syncHub();
    await syncRewards();
    scRender();
    renderCrisisCards();
  } catch (err) {
    apiFail(err, 'Could not load your Risk & Rise data.');
  }
}

function applyStageLocks() {
  [['t-crises', 3], ['t-scen', 4]].forEach(pair => {
    const t = $(pair[0]); if (!t) return;
    const unlocked = !!state.unlocked[pair[1]];
    t.classList.toggle('locked', !unlocked);
    const lock = t.querySelector('.lock');
    if (unlocked && lock) lock.remove();
    if (!unlocked && !lock) {
      const s = document.createElement('span'); s.className = 'lock'; s.textContent = '🔒';
      t.insertBefore(s, t.firstChild);
    }
  });
}
function unlockStage(n) { state.unlocked[n] = true; applyStageLocks(); }
function tabGo(tab, screen, stage) {
  if (!state.unlocked[stage]) {
    toast(stage === 3 ? tr('Complete a lesson to unlock Crises') : tr('Survive a crisis to unlock AI Scenarios'));
    return;
  }
  if (screen === 's3-select') renderCrisisCards();
  go(screen); setTab(tab);
}

/* ====================== STAGE 1 · ASSESSMENT ========================== */
let qi = 0, qAnswers = [];

let quizLoading = false;

/**
 * Start the assessment.
 *
 * The button is never inert: if a language has not been chosen yet we say so
 * and draw attention to the picker instead of silently swallowing the click.
 * Every failure path shows the user something — a dead button with no feedback
 * is the worst possible outcome here.
 */
async function startQuiz() {
  if (quizLoading) return;

  if (!state.langChosen) {
    toast(tr('Select a language to continue'));
    const pick = document.querySelector('#s1-intro .langpick');
    if (pick) {
      pick.classList.remove('needs-pick'); void pick.offsetWidth; pick.classList.add('needs-pick');
      pick.scrollIntoView({ behavior: prefs.reduceMotion ? 'auto' : 'smooth', block: 'center' });
    }
    return;
  }

  if (!quizQ.length) {
    const btn = $('start-btn');
    const label = btn ? btn.textContent : '';
    quizLoading = true;
    if (btn) { btn.disabled = true; btn.style.opacity = '.7'; btn.textContent = atr('Loading…'); }
    try {
      const r = await API.assessment.questions(state.lang);
      quizQ = (r && Array.isArray(r.questions)) ? r.questions : [];
      if (!quizQ.length) {
        // reached the server, but it has no questions to give
        toast(state.lang === 'ar'
          ? 'لا توجد أسئلة تقييم في قاعدة البيانات. شغّل: npm run seed'
          : 'The server returned no assessment questions. Run `npm run seed` in backend/.');
        return;
      }
    } catch (err) {
      apiFail(err, 'Could not load the assessment questions.');
      return;                       // never navigate to an empty quiz screen
    } finally {
      quizLoading = false;
      if (btn) { btn.disabled = false; btn.style.opacity = ''; btn.textContent = label; }
    }
  }

  qi = 0; qAnswers = [];
  go('s1-quiz');
  renderQ();
}

function renderQ() {
  // Defensive: never leave the user on a blank quiz screen.
  if (!Array.isArray(quizQ) || !quizQ.length) {
    toast(state.lang === 'ar' ? 'تعذّر تحميل الأسئلة.' : 'Assessment questions could not be loaded.');
    go('s1-intro');
    return;
  }
  const q = quizQ[qi];
  if (!q || !Array.isArray(q.options) || !q.options.length) {
    toast(state.lang === 'ar' ? 'سؤال غير صالح من الخادم.' : 'The server sent a malformed question.');
    go('s1-intro');
    return;
  }
  const qLbl = state.lang === 'ar'
    ? ('سؤال ' + (qi + 1) + ' من ' + quizQ.length)
    : ('Question ' + (qi + 1) + ' of ' + quizQ.length);
  $('q-domain').textContent = qLbl + ' · ' + (state.lang === 'ar' ? q.domain_ar : q.domain_en);
  $('q-title').textContent = state.lang === 'ar' ? q.question_ar : q.question_en;
  $('q-visual').innerHTML = q.visual === 'chart'
    ? '<div class="card" style="margin-top:14px;padding:14px 16px;background:linear-gradient(180deg,#16283c,#101e2e)"><div class="row"><span class="negc" style="font-family:var(--disp);font-weight:700;font-size:22px">-20%</span><span style="color:var(--tx2);font-size:11px">' + tr('portfolio drawdown') + '</span></div><svg viewBox="0 0 240 46" style="width:100%;height:44px;margin-top:6px"><polyline points="0,8 30,12 55,10 85,20 110,16 140,30 170,26 200,40 240,44" fill="none" stroke="#f04e6b" stroke-width="2"/></svg></div>'
    : '';
  $('q-dots').innerHTML = quizQ.map((_, k) => '<i class="' + (k < qi ? 'done' : '') + '"></i>').join('');
  $('q-opts').innerHTML = q.options.map((o, k) =>
    '<div class="opt" onclick="quizAnswer(' + k + ',this)"><div class="k">' + String.fromCharCode(65 + k) + '</div><div>' +
    esc(state.lang === 'ar' ? o.text_ar : o.text_en) + '</div></div>').join('');
  $('q-ai').style.display = 'none'; $('q-next').style.display = 'none';
  $('q-next').textContent = qi === quizQ.length - 1
    ? (state.lang === 'ar' ? 'عرض نتيجتي ›' : 'See my result ›')
    : (state.lang === 'ar' ? 'التالي ›' : 'Next ›');
}

/* The correct answer is never present in the page: the backend scores it. */
async function quizAnswer(k, el) {
  if ($('q-next').style.display === 'flex') return;
  const q = quizQ[qi], o = q.options[k];
  document.querySelectorAll('#q-opts .opt').forEach(op => { op.style.pointerEvents = 'none'; });
  qAnswers[qi] = { question_id: q.id, answer: o.key };
  try {
    const res = await API.assessment.check(q.id, o.key, state.lang);
    el.classList.add(res.is_correct ? 'right' : 'wrong');
    $('q-aitxt').textContent = res.feedback;
  } catch (err) {
    el.classList.add('sel');
    $('q-aitxt').textContent = state.lang === 'ar' ? q.feedback.right_ar : q.feedback.right_en;
  }
  $('q-ai').style.display = 'flex'; $('q-next').style.display = 'flex';
}
function quizNext() { if (qi < quizQ.length - 1) { qi++; renderQ(); } else { finishQuiz(); } }

async function finishQuiz() {
  const btn = $('q-next');
  btn.disabled = true;
  try {
    const res = await API.assessment.submit(qAnswers, state.lang);
    const r = res.result;
    state.assessment = r;
    state.journey = r.journey;
    applyProfile({ xp: res.xp, coins: res.coins, risk_level: res.risk_level });

    $('res-skill').innerHTML = r.score + '<span style="font-size:11px;color:var(--tx2)">/100</span>';
    $('res-arc').setAttribute('stroke-dashoffset', 264 - (264 * r.score / 100));
    $('res-tier').textContent = tr(r.investment_profile) + ' · ' + r.risk_profile_label;
    $('res-note').textContent = r.note;
    $('res-risk').textContent = r.risk_awareness;
    $('res-riskbar').style.width = r.risk_awareness + '%';

    await refreshLearning();
    $('res-path').textContent = pathSummary();

    if ((res.achievements_unlocked || []).length) {
      const a = res.achievements_unlocked[0];
      setTimeout(() => toast('🏅 ' + (state.lang === 'ar' ? a.name_ar : a.name_en)), 900);
    }
    go('s1-result');
  } catch (err) {
    apiFail(err, 'Could not save your assessment.');
  } finally {
    btn.disabled = false;
  }
}

function pathSummary() {
  const names = journeyLessons.map(l => l.topic);
  const tail = state.lang === 'ar'
    ? ['الأزمات التاريخية', 'الاستثمار المُحاكى', 'تدريب الذكاء الاصطناعي']
    : ['Historical Crises', 'Simulated Investing', 'AI Coaching'];
  const all = names.concat(tail);
  return state.lang === 'ar'
    ? ('خارطة طريقك: ' + all.join(' ← ') + '.')
    : ('Your roadmap: ' + all.join(' → ') + '.');
}

/* ======================== STAGE 2 · LEARNING ========================== */
let activeLesson = null, activePos = 0, curMq = null, mqCorrect = null;

async function refreshLearning() {
  const learn = await API.learning.list(state.lang);
  journeyLessons = learn.journey || [];
  lessons = learn.lessons || [];
  state.lessonProgress = (learn.progress && learn.progress.journey_completed) || 0;
  if (state.lessonProgress >= 1 && !state.unlocked[3]) unlockStage(3);
  syncHub();
  return learn;
}

function journeyWhy() {
  const a = state.assessment;
  if (!a || !a.dimensions) return tr("Complete the assessment and I'll build a path around your weakest areas first.");
  const p = a.dimensions, names = journeyLessons.map(l => l.topic);
  const lo = v => v < 45, hi = v => v >= 70;
  const drivers = [];
  if (state.lang === 'ar') {
    if (lo(p.knowledge)) drivers.push('معرفتك الاستثمارية ما زالت في البداية');
    else if (hi(p.knowledge)) drivers.push('معرفتك الاستثمارية قوية');
    if (lo(p.riskFit)) drivers.push(p.riskTol < 50 ? 'ميلك إلى تجنّب المخاطرة بشدة' : 'ميلك إلى تحمّل مخاطرة مرتفعة');
    if (lo(p.decision)) drivers.push('قراراتك تميل إلى الانفعال أكثر من التحليل');
    else if (hi(p.decision)) drivers.push('قراراتك منهجية ومتّزنة');
    if (lo(p.volatility)) drivers.push('تفاعلك مع تقلّبات السوق يحتاج إلى ضبط');
    if (p.overconf >= 25) drivers.push('ثقتك تسبق معرفتك قليلاً');
    if (lo(p.divers)) drivers.push('فهمك للتنويع يحتاج إلى تعزيز');
    const why = drivers.length ? drivers.slice(0, 3).join('، ') : 'نتائجك متوازنة عبر المحاور الستة';
    return 'حلّلتُ إجاباتك الست معاً — المعرفة، وتحمّل المخاطر، وأسلوب القرار، والثقة، والتفاعل مع التقلّب، واحتياجات التعلّم. لأن ' + why + '، بدأتُ مسارك بـ' + (names[0] || '') + ' ثم ' + (names[1] || '') + '، وتركتُ ' + (names[names.length - 1] || '') + ' لاحقاً لتبني عليه. بعد الدروس تأتي الأزمات التاريخية ثم الاستثمار المُحاكى ثم تدريب الذكاء الاصطناعي.';
  }
  if (lo(p.knowledge)) drivers.push('your investment knowledge is still early-stage');
  else if (hi(p.knowledge)) drivers.push('your investment knowledge is strong');
  if (lo(p.riskFit)) drivers.push(p.riskTol < 50 ? 'you lean strongly risk-averse' : 'you lean toward high risk-taking');
  if (lo(p.decision)) drivers.push('your decisions lean emotional rather than analytical');
  else if (hi(p.decision)) drivers.push('your decision-making is methodical');
  if (lo(p.volatility)) drivers.push('your reaction to volatility needs work');
  if (p.overconf >= 25) drivers.push('your confidence runs ahead of your knowledge');
  if (lo(p.divers)) drivers.push('your grasp of diversification is thin');
  const why = drivers.length ? drivers.slice(0, 3).join(', ') : 'your results are balanced across all six dimensions';
  return 'I analysed all six answers together — knowledge, risk tolerance, decision style, confidence, volatility reaction and learning needs. Because ' + why + ', I start you on ' + (names[0] || '') + ', then ' + (names[1] || '') + ', and hold ' + (names[names.length - 1] || '') + ' until later so you build up to it. After the lessons come Historical Crises, Simulated Investing, then AI Coaching.';
}

function syncHub() {
  if (!$('hub-level')) return;
  const a = state.assessment;
  if (a) $('hub-level').textContent = (state.lang === 'ar' ? 'المستوى ' : 'Level ') + (1 + state.lessonProgress) + ' · ' + tr(a.investment_profile);
  const sEl = $('hub-streak'); if (sEl) sEl.textContent = streakLabel();
  const c = $('coins'); if (c) c.textContent = Number(state.coins || 0).toLocaleString();

  const p = state.lessonProgress, total = journeyLessons.length || 5;
  const nodes = $('lesson-nodes');
  if (!journeyLessons.length) { nodes.innerHTML = skeleton(4); return; }

  nodes.innerHTML = journeyLessons.map((l, pos) => {
    const done = !!l.completed, open = !done && pos === p, locked = !done && pos > p;
    const cls = 'node' + (open ? ' rec' : '') + (locked ? ' lock' : '');
    const flag = open ? '<span class="pill gold recflag">★ ' + tr('Next') + '</span>' : '';
    const sub = done ? '<small class="pos">' + tr('Completed') + ' ✓</small>'
      : (locked ? '<small>' + tr('Locked') + ' 🔒</small>' : '<small>' + esc(l.title) + '</small>');
    const click = locked ? "toast('" + tr('Complete earlier lessons first').replace(/'/g, '') + "')" : 'openLessonAt(' + pos + ')';
    const bar = done ? 100 : 0;
    return '<div class="' + cls + '" onclick="' + click + '">' + flag +
      '<div class="ic" style="background:rgba(63,193,214,.15)">' + l.icon + '</div><h4>' + esc(l.topic) + '</h4>' + sub +
      '<div class="bar" style="margin-top:8px;height:5px"><i style="width:' + bar + '%"></i></div></div>';
  }).join('');

  $('hub-next').textContent = p >= total ? tr('All lessons complete 🎉') : (journeyLessons[p] ? journeyLessons[p].title : '');
  $('hub-progress').textContent = p + '/' + total;
  $('hub-progbar').style.width = Math.round(p / total * 100) + '%';
  $('hub-why').textContent = journeyWhy();
}

function openNextLesson() {
  const next = journeyLessons.findIndex(l => !l.completed);
  if (next < 0) { toast(tr("You've completed every lesson!")); return; }
  openLessonAt(next);
}
function openLessonAt(pos) { activePos = pos; openLesson(journeyLessons[pos]); }

async function openLesson(lessonRef) {
  if (!lessonRef) return;
  go('s2-lesson');
  $('les-title').textContent = atr('Loading…');
  try {
    const l = await API.learning.detail(lessonRef.id, state.lang);
    activeLesson = l; mqCorrect = null;
    $('les-topic').textContent = (state.lang === 'ar' ? 'المرحلة 2 · ' : 'Stage 2 · ') + l.topic;
    $('les-title').textContent = l.title;
    $('les-hero').textContent = l.icon;
    $('les-head').textContent = l.head;
    $('les-body').textContent = l.body;
    $('les-personal').textContent = l.personal;

    const pool = l.quiz || [];
    curMq = pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
    if (curMq) {
      $('mq-q').textContent = curMq.question;
      $('mq-opts').innerHTML = curMq.options.map((o, k) =>
        '<div class="opt" onclick="mqAnswer(' + k + ',this)"><div class="k">' + String.fromCharCode(65 + k) + '</div><div>' + esc(o.text) + '</div></div>').join('');
    } else { $('mq-q').textContent = ''; $('mq-opts').innerHTML = ''; }
    $('mq-ai').style.display = 'none'; $('mq-next').style.display = 'none';

    $('ex-prompt').textContent = l.exercise_prompt;
    [['sl1', 60], ['sl2', 25], ['sl3', 15]].forEach(pair => { $(pair[0]).value = pair[1]; });
    refreshAlloc();
  } catch (err) {
    apiFail(err, 'Could not open that lesson.');
    go('s2-hub');
  }
}

function mqAnswer(k, el) {
  if ($('mq-next').style.display === 'flex') return;
  if (!curMq) return;
  const correct = !!curMq.options[k].correct;
  mqCorrect = correct;
  document.querySelectorAll('#mq-opts .opt').forEach(o => { o.style.pointerEvents = 'none'; });
  el.classList.add(correct ? 'right' : 'wrong');
  $('mq-txt').textContent = correct ? curMq.right : curMq.wrong;
  $('mq-ai').style.display = 'flex'; $('mq-next').style.display = 'flex';
}

const ALLOC_SL = ['sl1', 'sl2', 'sl3'], ALLOC_DISP = ['v1', 'v2', 'v3'], ALLOC_NAME = ['Tech Stocks', 'Bonds', 'Gold'];
function alloc(i) {
  const vals = ALLOC_SL.map(id => +$(id).value);
  const nv = vals[i];
  const others = [0, 1, 2].filter(x => x !== i);
  const rem = 100 - nv;
  const so = vals[others[0]] + vals[others[1]];
  let a, b;
  if (so <= 0) { a = Math.round(rem / 2); b = rem - a; }
  else { a = Math.round(rem * (vals[others[0]] / so)); b = rem - a; }
  vals[others[0]] = a; vals[others[1]] = b;
  ALLOC_SL.forEach((id, k) => { $(id).value = vals[k]; });
  refreshAlloc();
}
function refreshAlloc() {
  const vals = ALLOC_SL.map(id => +$(id).value);
  ALLOC_DISP.forEach((id, k) => { $(id).textContent = vals[k] + '%'; });
  const total = vals[0] + vals[1] + vals[2];
  const tEl = $('alloc-total');
  tEl.textContent = (state.lang === 'ar' ? 'إجمالي التوزيع: ' : 'Total Allocation: ') + total + '%';
  tEl.style.color = total === 100 ? '#2ed3a0' : '#f04e6b';
  const sub = $('ex-submit');
  const okTotal = total === 100;
  sub.disabled = !okTotal; sub.style.opacity = okTotal ? '1' : '.5'; sub.style.pointerEvents = okTotal ? 'auto' : 'none';

  const maxW = Math.max.apply(null, vals), maxI = vals.indexOf(maxW), zeros = vals.filter(v => v === 0).length;
  const ar = state.lang === 'ar';
  let msg;
  if (!okTotal) msg = ar ? ('توزيعك يساوي ' + total + '%. عدّل المؤشرات ليصبح إجمالي المحفظة 100% بالضبط.') : ('Your allocations add up to ' + total + '%. Adjust the sliders so the portfolio totals exactly 100%.');
  else if (maxW >= 60) msg = ar ? (maxW + '% في ' + tr(ALLOC_NAME[maxI]) + ' تركّز مرتفع — هبوطه سيضرب معظم محفظتك. قلّصه نحو 40% لمزيج أكثر توازناً وأقل مخاطرة.') : (maxW + '% in ' + ALLOC_NAME[maxI] + ' is concentrated — a fall there would hit most of your portfolio. Trim toward ~40% for a more balanced, lower-risk mix.');
  else if (zeros > 0) msg = tr('One asset is at 0%. Holding all three cushions you better — when one falls, the others soften the blow.');
  else if (maxW <= 45) msg = tr('Nicely balanced — no single asset dominates, which is exactly what limits the damage from any one falling.');
  else msg = tr('Reasonable spread. No asset is dangerously concentrated; you could balance a little further if you want.');
  $('ex-txt').textContent = msg;
}

async function completeLesson() {
  const total = ALLOC_SL.reduce((s, id) => s + (+$(id).value), 0);
  if (total !== 100) { toast(tr('Total allocation must equal 100%')); return; }
  if (!activeLesson) return;

  const btn = $('ex-submit');
  btn.disabled = true; btn.style.opacity = '.6';
  try {
    const res = await API.learning.complete(activeLesson.id, {
      quiz_correct: mqCorrect,
      allocation: { stocks: +$('sl1').value, bonds: +$('sl2').value, gold: +$('sl3').value },
      lang: state.lang
    });

    applyProfile({ xp: res.xp, coins: res.coins, streak: res.streak });
    $('lc-topic').textContent = activeLesson.topic;

    const wasLocked = !state.unlocked[3];
    await refreshLearning();
    const firstDone = wasLocked && state.lessonProgress >= 1;
    if (firstDone) {
      unlockStage(3);
      $('lc-unlock').style.display = 'block';
      $('lc-cta').setAttribute('onclick', "renderCrisisCards();go('s3-select');setTab('t-crises')");
      $('lc-cta').textContent = tr('Try a crisis simulation') + ' ›';
    } else {
      $('lc-unlock').style.display = 'none';
      $('lc-cta').setAttribute('onclick', "go('s2-hub')");
      $('lc-cta').textContent = tr('Continue journey') + ' ›';
    }

    const nextL = res.next_lesson ? res.next_lesson.topic : null;
    $('lc-next').textContent = state.lang === 'ar'
      ? (nextL ? ('عمل رائع في ' + activeLesson.topic + '. التالي: ' + nextL + ' — وهو التالي في مسارك المخصّص.')
               : 'أكملت مسارك المخصّص بالكامل. حان وقت تطبيقه في الأزمات والسيناريوهات!')
      : (nextL ? ('Nice work on ' + activeLesson.topic + '. Next up: ' + nextL + ' — next in your personalized path.')
               : "You've completed your full personalized path. Time to apply it in the crises and scenarios!");

    if ((res.achievements_unlocked || []).length) {
      const a = res.achievements_unlocked[0];
      setTimeout(() => toast('🏅 ' + (state.lang === 'ar' ? a.name_ar : a.name_en)), 1400);
    }

    await syncRewards();
    go('s2-complete');
    setTimeout(() => playLessonCelebration(res.xp_awarded, res.coins_awarded), 60);
  } catch (err) {
    apiFail(err, 'Could not save your lesson.');
  } finally {
    btn.disabled = false; btn.style.opacity = '';
  }
}

/* ==================== STAGE 3 · HISTORICAL CRISES ===================== */
let activeCrisis = 0;

function crisesAllDone() { return crises.length > 0 && crises.every(c => c.completed); }

function renderCrisisCards() {
  const box = $('crisis-cards'); if (!box) return;
  if (!crises.length) { box.innerHTML = skeleton(3); return; }
  const icons = ['🦠', '🏦', '💻'];
  box.innerHTML = crises.map((c, i) => {
    const done = c.completed;
    return '<div class="card" style="margin-bottom:12px;cursor:pointer' + (i === 0 ? ';border-color:rgba(232,167,59,.4)' : '') + '" onclick="openCrisis(' + i + ')">' +
      '<div class="row between"><div class="row"><div style="width:44px;height:44px;border-radius:13px;background:linear-gradient(135deg,#3a2018,#101822);display:grid;place-items:center;font-size:22px">' + (icons[i] || '📉') + '</div>' +
      '<div><div style="font-family:var(--disp);font-weight:600;font-size:15px">' + tr(c.title) + '</div><small style="color:var(--tx2);font-size:11px">' +
      (done ? tr('Completed ✓') : (i === 0 ? tr('Recommended') : tr('Tap to play'))) + '</small></div></div>' +
      '<span class="pill' + (i === 0 ? ' gold' : '') + '">' + tr('Play') + ' ›</span></div></div>';
  }).join('');
  renderSimGate();
}

function renderSimGate() {
  const card = $('sim-card'); if (!card) return;
  const unlocked = crisesAllDone();
  card.classList.toggle('locked', !unlocked);
  card.setAttribute('aria-disabled', unlocked ? 'false' : 'true');
  const cta = $('sim-cta'), lock = $('sim-lock'), msg = $('sim-lockmsg');
  if (cta) cta.style.display = unlocked ? '' : 'none';
  if (lock) lock.style.display = unlocked ? 'none' : '';
  if (msg) msg.style.display = unlocked ? 'none' : 'flex';
  if (unlocked && !state.simUnlockAnnounced) {
    state.simUnlockAnnounced = true;
    card.classList.remove('just-unlocked'); void card.offsetWidth; card.classList.add('just-unlocked');
    toast(tr('Investment Simulation Unlocked!'));
  }
}

function openCrisis(i) {
  activeCrisis = i; const c = crises[i]; if (!c) return;
  $('cr-title').textContent = tr(c.title);
  $('cr-warn').textContent = tr(c.warn);
  $('cr-hero-sub').textContent = tr(c.sub);
  $('cr-impact-hd').textContent = tr(c.impactHd);
  $('cr-impacts').innerHTML = (c.impacts || []).map(im => {
    const cls = im[2] === 'mono2' ? 'mono" style="color:var(--tx2)' : im[2] + ' mono';
    const ds = im[3] ? ' data-source="' + esc(im[3]) + '"' : '';
    return '<div class="impact"' + ds + '><span style="color:var(--tx2)">' + tr(im[0]) + '</span><b class="' + cls + '">' + tr(im[1]) + '</b></div>';
  }).join('');
  $('cr-source').textContent = tr(c.source);
  $('cr-news').textContent = tr(c.news);
  $('cr-choices').innerHTML = (c.choices || []).map(ch =>
    '<div class="choice" onclick="crisisDecide(\'' + ch[0] + '\')"><div class="k" style="width:26px;height:26px;border-radius:8px;border:1.5px solid var(--tx3);display:grid;place-items:center;font-family:var(--disp);font-weight:600;font-size:12px;color:var(--tx2)">•</div><div>' + tr(ch[1]) + '</div></div>').join('');
  $('s3-clock').textContent = '00:45';
  go('s3-stage');
}

async function crisisDecide(k) {
  const c = crises[activeCrisis]; if (!c) return;
  document.querySelectorAll('#cr-choices .choice').forEach(x => { x.style.pointerEvents = 'none'; });
  try {
    const res = await API.crises.decide(c.id, k);
    c.completed = true; c.choice = k;
    state.crisisChoices[c.id] = k;
    applyProfile({ xp: res.xp, coins: res.coins });

    const fb = res.feedback || ['', ''];
    $('s3-verdict').textContent = tr(fb[0]);
    $('s3-fbtxt').textContent = tr(fb[1]);
    $('cr-timeline').innerHTML = (res.timeline || []).map(t =>
      '<div class="mile ' + t[0] + '"><div class="dot"></div><div style="font-size:12.5px">' + tr(t[1]) + '</div></div>').join('');
    $('cr-timeline-src').textContent = tr(res.timeline_source || '');

    if (!state.unlocked[4]) unlockStage(4);
    if ((res.achievements_unlocked || []).length) {
      const a = res.achievements_unlocked[0];
      setTimeout(() => toast('🏅 ' + (state.lang === 'ar' ? a.name_ar : a.name_en)), 1200);
    }
    await syncRewards();
    go('s3-debrief');
  } catch (err) {
    document.querySelectorAll('#cr-choices .choice').forEach(x => { x.style.pointerEvents = ''; });
    apiFail(err, 'Could not record your decision.');
  }
}

function afterCrisis() {
  if (!state.unlocked[4]) { unlockStage(4); toast(tr('AI Scenarios unlocked')); }
  renderCrisisCards();
  go('s4-home'); setTab('t-scen');
}

/* ============ STAGE 3 · HISTORICAL INVESTMENT SIMULATION ============== */
function openSimulation() {
  if (!crisesAllDone()) {
    renderSimGate();
    toast(tr('Complete all Historical Crises to unlock Investment Simulation.'));
    return;
  }
  go('s3-sim');
  if (window.RRSim && typeof RRSim.mount === 'function') {
    RRSim.mount($('sim-root'), {
      onExit: function () { go('s3-select'); setTab('t-crises'); renderCrisisCards(); },
      onComplete: function (res) {
        showTabbar();
        syncRewards();
        go('s6-home'); setTab('t-reward');
        const pl = res && res.start ? Math.round((res.pl / res.start) * 100) : 0;
        toast('Simulation complete · ' + (pl >= 0 ? '+' : '') + pl + '% return');
      }
    });
  }
}

/* ======================= STAGE 4 · AI SCENARIOS ======================= */
const riskStyle = { lo: ['Lower', 'teal'], mid: ['Moderate', 'gold'], hi: ['Elevated', 'warn'] };
let scOrder = [], scP = 0, scDone = false;

function scRender() {
  if (!$('sc-headline')) return;
  if (!scenarios.length) { $('sc-headline').textContent = atr('Loading…'); return; }
  const s = scenarios[scOrder[scP]]; if (!s) return;
  $('sc-headline').textContent = tr(s.h);
  $('sc-desc').textContent = tr(s.desc);
  $('sc-sent').style.width = s.s + '%';
  $('sc-sentlbl').textContent = tr(s.sl);
  $('sc-assets').innerHTML = (s.assets || []).map(a =>
    '<div class="impact"><span style="color:var(--tx2)">' + tr(a.n) + '</span><b class="' + a.c + ' mono">' + a.v + '</b></div>').join('');
  $('sc-options').innerHTML = (s.options || []).map((o, i) =>
    '<button class="btn btn-ghost sc-opt" style="margin-bottom:10px" onclick="scChoose(' + i + ')">' + tr(o.label) + '</button>').join('');
  $('sc-outcome').style.display = 'none';
  $('sc-fb').style.display = 'none';
  $('sc-lesson').style.display = 'none';
  scDone = false;
}
function scRegen() { scP = (scP + 1) % (scOrder.length || 1); scRender(); toast(tr('New AI scenario generated')); }
function pnlCls(t) { const c = String(t).trim()[0]; return c === '+' ? 'pos mono' : (c === '−' || c === '-') ? 'negc mono' : 'mono'; }

async function scChoose(i) {
  if (scDone) return; scDone = true;
  const s = scenarios[scOrder[scP]];
  document.querySelectorAll('#sc-options .sc-opt').forEach((b, bi) => {
    b.style.pointerEvents = 'none';
    if (bi === i) { b.style.borderColor = 'var(--teal)'; b.style.background = 'rgba(47,217,230,.12)'; }
    else b.style.opacity = '.5';
  });
  try {
    const res = await API.scenarios.decide(s.id, i);
    const o = res.outcome;
    const pn = $('oc-pnl'); pn.textContent = o.pnl; pn.className = pnlCls(o.pnl);
    const vl = $('oc-val'); vl.textContent = o.val; vl.className = pnlCls(o.val);
    $('oc-imp').textContent = tr(o.imp);
    const rk = $('oc-risk'), rs = riskStyle[o.risk[1]] || riskStyle.mid;
    rk.textContent = tr(rs[0]); rk.className = 'pill ' + (rs[1] === 'warn' ? '' : rs[1]);
    rk.style.color = rs[1] === 'warn' ? '#F6B23C' : '';
    $('sc-fbtxt').textContent = tr(o.mentor);
    $('sc-lessontxt').textContent = tr(o.lesson);
    $('sc-outcome').style.display = 'block';
    $('sc-fb').style.display = 'flex';
    $('sc-lesson').style.display = 'flex';
    state.scenarioChoices.push({ s: s.id, o: i });
    applyProfile({ xp: res.xp, coins: res.coins });
    syncRewards();
  } catch (err) {
    scDone = false;
    document.querySelectorAll('#sc-options .sc-opt').forEach(b => { b.style.pointerEvents = ''; b.style.opacity = ''; });
    apiFail(err, 'Could not record your scenario decision.');
  }
}

/* ===================== STAGE 5 · AI COACH + INSIGHTS ================== */
function openCoach() {
  coachReturn = cur;
  $('coachOv').classList.add('on');
  const d = $('coachfab').querySelector('.dot'); if (d) d.style.display = 'none';
  setSeq5(true);
  loadCoachSuggestions();
}
function closeOverlay(id) { $(id).classList.remove('on'); if (id === 'coachOv') setSeq5(false); }
function setSeq5(on) {
  document.querySelectorAll('#seqmap span').forEach(s => s.classList.remove('act'));
  if (on) { const s5 = document.querySelector('#seqmap span[data-st="5"]'); if (s5) s5.classList.add('act'); }
  else updateSeq(cur);
}
function pushMsg(t, who) {
  const c = $('chat');
  const d = document.createElement('div');
  d.className = 'msg ' + who; d.textContent = t;
  c.appendChild(d); c.scrollTop = c.scrollHeight;
  return d;
}
function pushTyping() {
  const c = $('chat');
  const d = document.createElement('div');
  d.className = 'msg ai typing';
  d.innerHTML = '<i></i><i></i><i></i>';
  c.appendChild(d); c.scrollTop = c.scrollHeight;
  return d;
}

let suggestionsLoaded = false;
async function loadCoachSuggestions() {
  const box = document.querySelector('#coachOv .qbtns');
  if (!box || suggestionsLoaded) return;
  try {
    const res = await API.ai.suggestions(state.lang);
    box.innerHTML = res.suggestions.map(q =>
      '<button class="qbtn" onclick="ask(this.textContent)">' + esc(q) + '</button>').join('') +
      '<button class="qbtn ins-btn" onclick="ask(\'__insights\')">' + tr('📊 Open full insights') + '</button>';
    $('coach-disclaimer').textContent = res.disclaimer;
    suggestionsLoaded = true;
  } catch (err) {
    box.innerHTML = '<button class="qbtn ins-btn" onclick="ask(\'__insights\')">' + tr('📊 Open full insights') + '</button>';
  }
}

/**
 * Frontend → POST /api/ai/coach → Express → AI API → Express → Frontend.
 * The AI key exists only on the server; this function never sees it.
 */
async function ask(q) {
  if (q === '__insights') { closeOverlay('coachOv'); openInsights(); return; }
  const question = String(q || '').trim();
  if (!question) return;
  pushMsg(question, 'me');
  const typing = pushTyping();
  try {
    const res = await API.ai.coach(question, state.lang);
    typing.remove();
    pushMsg(res.answer, 'ai');
    if (res.note) {
      const n = pushMsg(res.disclaimer + ' · ' + res.note, 'ai');
      n.style.opacity = '.75'; n.style.fontSize = '11px';
    }
  } catch (err) {
    typing.remove();
    pushMsg(err.message || 'The coach is unavailable right now. Please try again.', 'ai');
  }
}
function askCoach() {
  const input = $('coach-input');
  const q = (input.value || '').trim();
  if (!q) return;
  input.value = '';
  ask(q);
}

async function openInsights() {
  showTabbar(); go('s5-insights');
  try {
    const d = await API.insights(state.lang);
    $('ins-decisions').textContent = d.decisions;
    $('ins-progress').textContent = d.learning_progress_pct + '%';
    $('ins-progbar').style.width = d.learning_progress_pct + '%';
    $('ins-perf').textContent = d.performance;
    $('ins-mistake').textContent = d.mistake_pattern;
    $('ins-strength').textContent = d.strength
      ? d.strength.label + ' (' + d.strength.score + '/100)' : tr('Complete the assessment to see this');
    $('ins-watch').textContent = d.watch
      ? d.watch.label + ' (' + d.watch.score + '/100)' : tr('Complete the assessment to see this');
  } catch (err) {
    apiFail(err, 'Could not load your insights.');
  }
}

/* ============================ MARKET SCREEN ==========================
   Backend-driven investment simulation: assets, live prices, market
   events, BUY/SELL and portfolio valuation all come from the API.     */
let marketTimer = null;

async function openMarket() {
  showTabbar(); setTab('t-market'); go('s10-market');
  await refreshMarket(true);
  if (marketTimer) clearInterval(marketTimer);
  marketTimer = setInterval(() => {
    if (cur === 's10-market') refreshMarket();
    else { clearInterval(marketTimer); marketTimer = null; }
  }, 15000);
}

async function refreshMarket(showSkeleton) {
  const box = $('mk-assets'); if (!box) return;
  if (showSkeleton && !assetList.length) box.innerHTML = skeleton(5);
  try {
    const out = await Promise.all([
      API.assets.list(state.lang),
      API.market.status(state.lang),
      API.portfolio.get(state.lang),
      API.market.events(state.lang)
    ]);
    const a = out[0], st = out[1], pf = out[2], ev = out[3];
    assetList = a.assets; marketStatus = st; portfolio = pf;

    $('mk-status').textContent = (st.is_open ? '● ' : '○ ') +
      (state.lang === 'ar' ? (st.is_open ? 'مفتوح' : 'مغلق') : (st.is_open ? 'Open' : 'Closed'));
    $('mk-balance').textContent = money(pf.virtual_balance);
    $('mk-networth').textContent = money(pf.net_worth);
    const plEl = $('mk-pl');
    plEl.textContent = signed(pf.total_profit_loss) + ' (' + (pf.total_profit_loss_pct >= 0 ? '+' : '') + pf.total_profit_loss_pct + '%)';
    plEl.className = 'mono ' + plClass(pf.total_profit_loss);
    $('mk-disclaimer').textContent = a.disclaimer;

    const evBox = $('mk-event');
    if (st.active_event) {
      evBox.style.display = '';
      $('mk-event-icon').textContent = st.active_event.icon;
      $('mk-event-name').textContent = st.active_event.name;
      $('mk-event-desc').textContent = st.active_event.description;
      $('mk-event-time').textContent = st.active_event.seconds_remaining + 's';
    } else evBox.style.display = 'none';

    const held = {};
    pf.holdings.forEach(h => { held[h.asset_id] = h; });

    box.innerHTML = assetList.map(x => {
      const h = held[x.id];
      const chg = x.change_pct;
      return '<div class="arow" onclick="openAsset(' + x.id + ')">' +
        '<div class="ic">' + x.icon + '</div>' +
        '<div><div class="nm">' + esc(x.name) + '</div><div class="sy">' + esc(x.symbol) + ' · ' + tr(typeLabel(x.type)) +
        (h ? ' · <span class="teal-t">' + h.quantity + '</span>' : '') + '</div></div>' +
        '<div class="px"><b class="mono">' + money(x.price) + '</b>' +
        '<small class="mono ' + plClass(chg) + '">' + (chg >= 0 ? '+' : '') + chg + '%</small></div></div>';
    }).join('');

    const pick = $('mk-event-pick');
    if (pick && !pick.options.length && ev.catalogue) {
      pick.innerHTML = '<option value="">' + (state.lang === 'ar' ? 'حدث عشوائي' : 'Random event') + '</option>' +
        ev.catalogue.map(e => '<option value="' + esc(e.code) + '">' + e.icon + ' ' + esc(e.name) + '</option>').join('');
    }
  } catch (err) {
    box.innerHTML = stateHTML('⚠️', esc(err.message || 'Could not load the market.'), 'err');
  }
}

function typeLabel(t) {
  return ({
    stocks: 'Stocks', real_estate: 'Real Estate', gold: 'Gold', energy: 'Energy',
    sukuk: 'Sukuk', bonds: 'Bonds', funds: 'Investment Funds', cash: 'Cash'
  })[t] || t;
}

async function triggerMarketEvent() {
  const code = $('mk-event-pick').value || null;
  try {
    const res = await API.market.trigger(code, state.lang);
    const before = res.portfolio_before, after = res.portfolio_after;
    const delta = (after && before) ? (after.holdings_value - before.holdings_value) : 0;
    toast(res.event.icon + ' ' + res.event.name + (before && before.holdings_value ? ' · ' + signed(delta) : ''));
    await refreshMarket();
  } catch (err) {
    apiFail(err, 'Could not run a market event.');
  }
}

/* --------------------------- asset detail ---------------------------- */
let activeAsset = null, activeHolding = null;

async function openAsset(id) {
  go('s10-asset');
  $('as-name').textContent = atr('Loading…');
  try {
    const out = await Promise.all([API.assets.detail(id, state.lang, 40), API.portfolio.get(state.lang)]);
    const d = out[0], pf = out[1];
    activeAsset = d.asset; portfolio = pf;
    activeHolding = pf.holdings.filter(h => h.asset_id === id)[0] || null;

    $('as-icon').textContent = d.asset.icon;
    $('as-name').textContent = d.asset.name;
    $('as-symbol').textContent = d.asset.symbol;
    $('as-type').textContent = tr(typeLabel(d.asset.type));
    $('as-price').textContent = money(d.asset.price);
    const ch = $('as-change');
    ch.textContent = (d.asset.change_pct >= 0 ? '+' : '') + d.asset.change_pct + '%';
    ch.className = 'mono ' + plClass(d.asset.change_pct);

    $('as-spark').innerHTML = sparkline(d.history.map(h => h.price), d.asset.change_pct >= 0 ? '#2ed3a0' : '#f04e6b');

    const riskPill = $('as-risk');
    riskPill.textContent = tr({ low: 'Lower', medium: 'Moderate', high: 'Elevated' }[d.asset.risk_level] || d.asset.risk_level);
    riskPill.className = 'pill ' + (d.asset.risk_level === 'low' ? 'teal' : d.asset.risk_level === 'high' ? '' : 'gold');
    $('as-return').textContent = d.asset.expected_return + '%';
    $('as-vol').textContent = d.asset.volatility + '%';
    $('as-desc').textContent = d.asset.description;

    const hBox = $('as-holding');
    if (activeHolding) {
      hBox.style.display = '';
      $('as-h-qty').textContent = activeHolding.quantity;
      $('as-h-avg').textContent = money(activeHolding.average_price);
      $('as-h-val').textContent = money(activeHolding.current_value);
      const pl = $('as-h-pl');
      pl.textContent = signed(activeHolding.profit_loss) + ' (' + (activeHolding.profit_loss_pct >= 0 ? '+' : '') + activeHolding.profit_loss_pct + '%)';
      pl.className = 'mono ' + plClass(activeHolding.profit_loss);
    } else hBox.style.display = 'none';

    $('as-balance').textContent = money(pf.virtual_balance);
    $('as-err').textContent = '';
    updateOrderPreview();
  } catch (err) {
    apiFail(err, 'Could not load that asset.');
    openMarket();
  }
}

function sparkline(values, colour) {
  if (!values || values.length < 2) return '';
  const w = 300, h = 60;
  const min = Math.min.apply(null, values), max = Math.max.apply(null, values);
  const span = (max - min) || 1;
  const pts = values.map((v, i) =>
    (i / (values.length - 1) * w).toFixed(1) + ',' + (h - ((v - min) / span) * (h - 8) - 4).toFixed(1)).join(' ');
  return '<svg viewBox="0 0 ' + w + ' ' + h + '" style="width:100%;height:60px" preserveAspectRatio="none">' +
    '<polyline points="' + pts + '" fill="none" stroke="' + colour + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
}

function updateOrderPreview() {
  if (!activeAsset) return;
  const q = Number($('as-qty').value) || 0;
  $('as-order-total').textContent = money(q * activeAsset.price);
}
function setQtyPreset(frac) {
  if (!activeAsset || !portfolio) return;
  const maxQty = portfolio.virtual_balance / activeAsset.price;
  $('as-qty').value = Math.max(0, Math.floor(maxQty * frac * 1e4) / 1e4);
  updateOrderPreview();
}

let tradeBusy = false;
async function placeOrder(side) {
  if (tradeBusy || !activeAsset) return;
  const q = Number($('as-qty').value);
  const err = $('as-err');
  err.textContent = '';
  if (!(q > 0)) { err.textContent = tr('Enter a quantity greater than zero.'); return; }

  tradeBusy = true;
  try {
    const res = side === 'BUY'
      ? await API.portfolio.buy(activeAsset.id, q, state.lang)
      : await API.portfolio.sell(activeAsset.id, q, state.lang);

    portfolio = res.portfolio;
    applyProfile({ xp: res.xp, coins: res.coins, virtual_balance: res.virtual_balance });

    const t = res.transaction;
    toast((side === 'BUY' ? '✅ ' : '💰 ') +
      (state.lang === 'ar' ? (side === 'BUY' ? 'تم الشراء' : 'تم البيع') : (side === 'BUY' ? 'Bought' : 'Sold')) +
      ' ' + t.quantity + ' ' + activeAsset.symbol + ' · ' + money(t.total));

    if ((res.achievements_unlocked || []).length) {
      const a = res.achievements_unlocked[0];
      setTimeout(() => toast('🏅 ' + (state.lang === 'ar' ? a.name_ar : a.name_en)), 1600);
      burstConfetti($('as-price'), { count: 18 });
    }
    await openAsset(activeAsset.id);
    syncRewards();
  } catch (e) {
    err.textContent = e.message;      // real backend message — never a fake success
  } finally {
    tradeBusy = false;
  }
}
function doBuy() { placeOrder('BUY'); }
function doSell() { placeOrder('SELL'); }

/* ----------------------------- portfolio ----------------------------- */
async function openPortfolio() {
  showTabbar(); go('s10-portfolio');
  $('pf-holdings').innerHTML = skeleton(3);
  try {
    const out = await Promise.all([
      API.portfolio.get(state.lang),
      API.portfolio.performance(state.lang),
      API.transactions({ limit: 20 })
    ]);
    const pf = out[0], tx = out[2];
    portfolio = pf;

    $('pf-networth').textContent = money(pf.net_worth);
    const pl = $('pf-pl');
    pl.textContent = signed(pf.total_profit_loss) + ' (' + (pf.total_profit_loss_pct >= 0 ? '+' : '') + pf.total_profit_loss_pct + '%)';
    pl.className = 'mono ' + plClass(pf.total_profit_loss);
    $('pf-cash').textContent = money(pf.cash);
    $('pf-invested').textContent = money(pf.invested_cost);
    $('pf-div').textContent = pf.diversification_score + '/100';
    $('pf-divbar').style.width = pf.diversification_score + '%';

    $('pf-holdings').innerHTML = pf.holdings.length
      ? pf.holdings.map(h =>
        '<div class="hrow" onclick="openAsset(' + h.asset_id + ')" style="cursor:pointer">' +
        '<div class="ic">' + h.icon + '</div>' +
        '<div class="meta"><b>' + esc(h.name) + '</b><small>' + h.quantity + ' × ' + money(h.average_price) + ' ' + (state.lang === 'ar' ? 'متوسط' : 'avg') + '</small></div>' +
        '<div class="val"><b class="mono">' + money(h.current_value) + '</b>' +
        '<small class="mono ' + plClass(h.profit_loss) + '">' + signed(h.profit_loss) + ' (' + (h.profit_loss_pct >= 0 ? '+' : '') + h.profit_loss_pct + '%)</small></div></div>').join('')
      : stateHTML('📭', tr('You have no holdings yet. Buy an asset from the Market to start your simulated portfolio.'));

    $('pf-alloc').innerHTML = pf.allocation.map(a =>
      '<div class="allocrow"><span style="min-width:74px">' + esc(a.name) + '</span>' +
      '<div class="bar"><i style="width:' + a.weight_pct + '%"></i></div>' +
      '<b class="mono" style="min-width:44px;text-align:end">' + a.weight_pct + '%</b></div>').join('');

    $('pf-txcount').textContent = tx.total;
    $('pf-tx').innerHTML = tx.transactions.length
      ? '<div class="card">' + tx.transactions.map(t =>
        '<div class="txrow"><span class="txtag ' + t.type.toLowerCase() + '">' + t.type + '</span>' +
        '<span style="flex:1">' + esc(t.symbol) + ' × ' + t.quantity + '</span>' +
        '<b class="mono">' + money(t.total) + '</b></div>').join('') + '</div>'
      : stateHTML('🧾', tr('No transactions yet.'));
  } catch (err) {
    $('pf-holdings').innerHTML = stateHTML('⚠️', esc(err.message), 'err');
  }
}

/* =========================== GAMIFICATION ============================ */
function showRewardTab(id, btn) {
  $('rw-chal').style.display = id === 'rw-chal' ? 'block' : 'none';
  $('rw-mile').style.display = id === 'rw-mile' ? 'block' : 'none';
  btn.parentElement.querySelectorAll('button').forEach(b => b.classList.remove('on'));
  btn.classList.add('on');
}

async function openRewards() {
  showTabbar(); setTab('t-reward'); go('s6-home');
  await syncRewards();
}

async function syncRewards() {
  if (!$('rw-xp')) return;
  try {
    const out = await Promise.all([API.rewards.list(state.lang), API.achievements.list(state.lang)]);
    const r = out[0], ach = out[1];
    rewardsData = r; achievementsData = ach.achievements;

    state.xp = r.xp; state.coins = r.coins; state.streak = r.streak;
    $('rw-xp').textContent = Number(r.xp).toLocaleString();
    $('rw-coins').textContent = Number(r.coins).toLocaleString();
    $('rw-streak').textContent = r.streak;
    const c = $('coins'); if (c) c.textContent = Number(r.coins).toLocaleString();

    $('rw-chal').innerHTML = r.challenges.map(renderChallenge).join('');
    $('rw-mile').innerHTML = r.milestones.map(m =>
      '<div class="mile ' + (m.completed ? 'done' : (m.progress > 0 ? 'cur' : '')) + '">' +
      '<div class="dot"></div><div style="font-size:12.5px;flex:1">' + esc(m.title) + '</div>' +
      (m.goal > 1 ? '<b class="mono" style="font-size:11px">' + Math.min(m.progress, m.goal) + '/' + m.goal + '</b>' : '') +
      '</div>').join('');

    $('rw-badges').innerHTML = achievementsData.map(a =>
      '<div class="b' + (a.unlocked ? '' : ' lock') + '" title="' + esc(a.description) + '">' +
      '<div class="badge-big">' + a.icon + '</div><small>' + esc(a.name) + '</small></div>').join('');
  } catch (err) {
    if ($('rw-chal')) $('rw-chal').innerHTML = stateHTML('⚠️', esc(err.message), 'err');
  }
}

function renderChallenge(c) {
  const prog = c.goal > 1
    ? ' <span class="mono" style="font-size:10px;color:var(--tx3)">' + Math.min(c.progress, c.goal) + '/' + c.goal + '</span>' : '';
  let right;
  if (c.completed) right = '<span class="chal-done">✓ ' + tr('Done') + '</span>';
  else if (c.accepted) right = '<button class="pill" style="border-color:var(--teal);color:var(--teal)" onclick="challengeGo(\'' + c.code + '\')">' + tr('Go') + ' ›</button>';
  else right = '<button class="pill gold" onclick="challengeAccept(\'' + c.code + '\')">' + tr('Accept') + '</button>';
  return '<div class="chal' + (c.completed ? ' chal-complete' : '') + '" id="chal-' + c.code + '">' +
    '<div class="ic" style="background:' + c.icon_bg + '">' + (c.completed ? '<span class="chal-check">✓</span>' : c.icon) + '</div>' +
    '<div style="flex:1"><div style="font-family:var(--disp);font-weight:600;font-size:13.5px">' + esc(c.title) + prog + '</div>' +
    '<small style="color:var(--tx2);font-size:11px">' + esc(c.reward) + (c.completed ? ' · ' + tr('Completed ✓') : '') + '</small></div>' + right + '</div>';
}

const CHALLENGE_ROUTES = {
  daily_lesson: function () { showTabbar(); setTab('t-learn'); openNextLesson(); },
  weekly_crises: function () {
    if (!state.unlocked[3]) { toast(tr('Complete a lesson to unlock Crises')); return; }
    showTabbar(); renderCrisisCards(); go('s3-select'); setTab('t-crises');
  },
  trade_scenario: function () {
    if (!state.unlocked[4]) { toast(tr('Survive a crisis to unlock AI Scenarios')); return; }
    showTabbar(); scRender(); go('s4-home'); setTab('t-scen');
  },
  first_trade: function () { openMarket(); },
  diversify_four: function () { openMarket(); }
};

async function challengeAccept(code) {
  try {
    await API.rewards.accept(code, state.lang);
    toast(tr('Challenge accepted'));
    await syncRewards();
    const route = CHALLENGE_ROUTES[code];
    if (route) setTimeout(route, 260);
  } catch (err) { apiFail(err, 'Could not accept that challenge.'); }
}
function challengeGo(code) {
  const route = CHALLENGE_ROUTES[code];
  if (route) route(); else toast(tr('Nothing here yet'));
}

/* ====================== LEADERBOARD & TEAMS ========================== */
async function openLeaderboard() {
  showTabbar(); go('s8-leader');
  $('lb-list').innerHTML = skeleton(4);
  await renderLeaderboard();
}

async function renderLeaderboard() {
  const list = $('lb-list'); if (!list) return;
  try {
    const d = await API.teams.leaderboard(state.lang);
    teamsData = d;
    const best = d.best;
    if (best) {
      $('lb-best-name').textContent = tr(best.name);
      $('lb-best-score').textContent = best.score;
      $('lb-best-why').textContent = d.why;
    }
    list.innerHTML = d.teams.map(t => {
      const riskCls = t.risk_pct >= 65 ? 'style="color:#F6B23C"' : (t.risk_pct <= 45 ? 'class="teal-t"' : '');
      return '<div class="lbrow' + (t.is_member ? ' you' : '') + '" onclick="toggleBreakdown(this)">' +
        '<div class="rank' + (t.rank <= 3 ? ' top' : '') + '">' + t.rank + '</div>' +
        '<div class="ava" style="width:34px;height:34px;border-radius:10px;font-size:13px">' + esc(tr(t.name)[0]) + '</div>' +
        '<div style="flex:1"><div style="font-family:var(--disp);font-weight:600;font-size:13px">' + esc(tr(t.name)) +
        (t.is_member ? ' <span class="pill teal" style="padding:2px 7px;font-size:9px">' + tr('you') + '</span>' : '') +
        (t.rank === 1 ? ' <span class="pill gold" style="padding:2px 7px;font-size:9px">🏆 ' + tr('Best Strategy') + '</span>' : '') +
        (t.is_sample ? ' <span class="pill" style="padding:2px 7px;font-size:9px">' + tr('Sample') + '</span>' : '') + '</div>' +
        '<div style="display:flex;gap:10px;margin-top:3px;font-size:10.5px;color:var(--tx2)"><span>' + tr('Profit') + ' ' + (t.pnl_pct >= 0 ? '+' : '') + t.pnl_pct + '%</span>' +
        '<span ' + riskCls + '>' + tr('Risk') + ' ' + t.risk_pct + '%</span></div></div>' +
        '<b class="mono gold-t" style="font-size:16px">' + t.score + '</b></div>' +
        '<div class="bd" style="display:none;padding:4px 12px 12px"><div class="sub" style="font-size:10.5px;margin:0 0 6px">' +
        tr('Strategic Score breakdown') + '</div>' + bdBars(t) + '</div>';
    }).join('');
  } catch (err) {
    list.innerHTML = stateHTML('⚠️', esc(err.message), 'err');
  }
}
function bdBars(t) {
  const b = t.breakdown;
  const rows = [[tr('Risk mgmt'), b.risk], [tr('Diversification'), b.diversification], [tr('Consistency'), b.consistency],
    [tr('Crisis response'), b.crisis_response], [tr('Investment logic'), b.investment_logic], [tr('Profit'), b.profit]];
  return rows.map(r => '<div class="row between" style="margin:4px 0"><span style="font-size:10.5px;color:var(--tx2)">' + r[0] +
    '</span><div class="bar" style="flex:1;margin:0 8px;height:6px"><i style="width:' + r[1] + '%"></i></div>' +
    '<b class="mono" style="font-size:10.5px;width:24px;text-align:right">' + r[1] + '</b></div>').join('');
}
function toggleBreakdown(row) {
  const bd = row.nextElementSibling;
  if (bd && bd.classList.contains('bd')) bd.style.display = bd.style.display === 'none' ? 'block' : 'none';
}

async function openTeams() {
  showTabbar(); go('s11-teams');
  $('tm-list').innerHTML = skeleton(4);
  try {
    const out = await Promise.all([API.teams.list(), API.teams.leaderboard(state.lang)]);
    const d = out[0], lb = out[1];
    teamsData = Object.assign({}, lb, d);
    $('tm-disclaimer').textContent = lb.disclaimer;

    const mine = d.my_team;
    const mineBox = $('tm-mine'), createBox = $('tm-create');
    if (mine) {
      mineBox.style.display = '';
      createBox.style.display = 'none';
      $('tm-mine-name').textContent = mine.name;
      $('tm-mine-score').textContent = mine.score;
      $('tm-mine-members').innerHTML = (mine.member_list || []).map(m =>
        '<div class="txrow"><span style="flex:1">' + esc(m.name) +
        (m.role === 'owner' ? ' <span class="pill gold" style="padding:1px 6px;font-size:9px">owner</span>' : '') + '</span>' +
        '<b class="mono">' + Number(m.xp).toLocaleString() + ' XP</b></div>').join('');
      $('tm-leave').setAttribute('data-team', mine.id);
    } else {
      mineBox.style.display = 'none';
      createBox.style.display = '';
    }

    $('tm-list').innerHTML = d.teams.map(t =>
      '<div class="tmrow' + (t.is_member ? ' mine' : '') + '">' +
      '<div class="ava" style="width:34px;height:34px;border-radius:11px;display:grid;place-items:center;font-family:var(--disp);font-weight:700;background:linear-gradient(135deg,rgba(110,139,255,.35),rgba(47,217,230,.25));border:1px solid var(--line)">' + esc(t.name[0]) + '</div>' +
      '<div class="meta"><b>' + esc(t.name) + (t.is_sample ? ' <span class="pill" style="padding:1px 6px;font-size:9px">' + tr('Sample') + '</span>' : '') + '</b>' +
      '<small>' + t.members + ' ' + tr('members') + ' · ' + tr('Strategic Score') + ' ' + t.score + '</small></div>' +
      (t.is_member
        ? '<span class="pill teal">✓</span>'
        : (t.is_sample ? '<span class="pill">—</span>'
          : (mine ? '<span class="pill">—</span>' : '<button class="pill gold" onclick="joinTeam(' + t.id + ')">' + tr('Join') + '</button>'))) +
      '</div>').join('');
  } catch (err) {
    $('tm-list').innerHTML = stateHTML('⚠️', esc(err.message), 'err');
  }
}

async function createTeam() {
  const name = ($('tm-name').value || '').trim();
  const desc = ($('tm-desc').value || '').trim();
  const err = $('tm-err'); err.textContent = '';
  if (name.length < 2) { err.textContent = state.lang === 'ar' ? 'اسم الفريق قصير جداً.' : 'Team name is too short.'; return; }
  try {
    await API.teams.create(name, desc);
    $('tm-name').value = ''; $('tm-desc').value = '';
    toast(state.lang === 'ar' ? 'تم إنشاء الفريق' : 'Team created');
    await openTeams();
  } catch (e) { err.textContent = e.message; }
}
async function joinTeam(id) {
  try { await API.teams.join(id); toast(state.lang === 'ar' ? 'انضممت إلى الفريق' : 'Joined the team'); await openTeams(); }
  catch (e) { apiFail(e); }
}
async function leaveTeam() {
  const id = $('tm-leave').getAttribute('data-team');
  if (!id) return;
  try { await API.teams.leave(id); toast(state.lang === 'ar' ? 'غادرت الفريق' : 'Left the team'); await openTeams(); }
  catch (e) { apiFail(e); }
}

/* ============================== SETTINGS ============================= */
let settingsReturn = 's6-home';
function openSettings() {
  settingsReturn = (cur === 's9-lang' ? settingsReturn : cur);
  showTabbar(); go('s9-settings'); syncSettingsUI();
}
function closeSettings() { go(settingsReturn || 's6-home'); }
function openLangScreen() { go('s9-lang'); }

function applyPrefs() {
  const app = $('app'); if (!app) return;
  app.classList.toggle('reduce-motion', !!prefs.reduceMotion);
  app.classList.remove('tsz-sm', 'tsz-md', 'tsz-lg');
  app.classList.add('tsz-' + (prefs.textSize || 'md'));
  const fab = $('coachfab');
  if (fab) { const inApp = noFab.indexOf(cur) < 0; fab.style.display = (inApp && prefs.companion !== false) ? 'grid' : 'none'; }
}
function syncSettingsUI() {
  ['notif', 'companion', 'reduceMotion'].forEach(k => { const el = $('sw-' + k); if (el) el.classList.toggle('on', !!prefs[k]); });
  document.querySelectorAll('#seg-tsz button').forEach(b => b.classList.toggle('on', b.getAttribute('data-sz') === (prefs.textSize || 'md')));
  if (state.profile) applyProfile(state.profile);
}
function togglePref(key) {
  prefs[key] = !prefs[key]; savePrefs(); applyPrefs(); syncSettingsUI();
  if (key === 'companion') toast(prefs.companion ? tr('Companion panel enabled') : tr('Companion panel hidden — the Coach tab is still available'));
  else if (key === 'notif') toast(prefs.notif ? tr('Notifications enabled') : tr('Notifications disabled'));
  else if (key === 'reduceMotion') toast(prefs.reduceMotion ? tr('Reduced motion on') : tr('Reduced motion off'));
}
function setTextSize(sz) { prefs.textSize = sz; savePrefs(); applyPrefs(); syncSettingsUI(); toast(tr('Text size updated')); }
function contactSupport() { toast(tr('Support: support@riskandrise.app')); }
function sendFeedback() { toast(tr('Thanks for your feedback! (demo)')); }
function toggleAcc(id, row) {
  row.classList.toggle('open');
  document.querySelectorAll('.set-acc.open').forEach(el => { if (el !== row) el.classList.remove('open'); });
}

/* ============================ RESET PROGRESS ========================== */
function openResetModal() { $('resetOv').classList.add('on'); }
async function confirmReset() {
  closeOverlay('resetOv');
  try {
    const res = await API.users.reset();
    applyProfile(res.profile);
    state.assessment = null;
    state.lessonProgress = 0;
    state.unlocked = { 2: true, 3: false, 4: false };
    state.crisisChoices = {}; state.scenarioChoices = [];
    state.simUnlockAnnounced = false;
    suggestionsLoaded = false;
    await loadEverything();
    applyStageLocks();
    toast(tr('Progress reset — starting a new journey'));
    go('s1-intro');
  } catch (err) {
    apiFail(err, 'Could not reset your progress.');
  }
}

/* ============================== BOOTSTRAP ============================= */
['coachOv', 'resetOv'].forEach(id => {
  const el = $(id);
  if (el) el.addEventListener('click', e => { if (e.target.id === id) closeOverlay(id); });
});

/* crisis countdown — only while an undecided crisis is on screen */
setInterval(() => {
  if (cur !== 's3-stage') return;
  const el = $('s3-clock'); if (!el) return;
  const parts = el.textContent.split(':').map(Number);
  let m = parts[0], s = parts[1];
  s--; if (s < 0) { s = 59; m--; } if (m < 0) return;
  el.textContent = [m, s].map(x => String(x).padStart(2, '0')).join(':');
}, 1000);

/* a lost/expired session bounces the user back to sign-in rather than
   silently failing every request */
API.onUnauthorized(() => {
  state.user = null; state.profile = null;
  toast(state.lang === 'ar' ? 'انتهت جلستك. سجّل الدخول مجدداً.' : 'Your session expired. Please sign in again.');
  goAuth();
});

/**
 * Boot-time reachability check.
 *
 * If the API cannot be reached — backend down, or (much more commonly) the
 * frontend is served from an origin that is not in CORS_ORIGIN — every later
 * action fails silently and the app just looks broken. Surface it once, up
 * front, with the exact remedy.
 */
async function checkApiReachable() {
  const probe = await API.autodetect();
  if (probe.ok) {
    // eslint-disable-next-line no-console
    console.info('[Risk & Rise] API base:', probe.base || location.origin + ' (same origin)');
    return true;
  }

  const guess = location.protocol + '//' + (location.hostname || 'localhost') + ':' + API.defaultPort;
  const banner = document.createElement('div');
  banner.className = 'api-down';
  banner.id = 'api-down';
  banner.innerHTML = state.lang === 'ar'
    ? '<b>لا يمكن الوصول إلى خادم «المخاطر والصعود»</b>' +
      'جرّبنا: <code>' + esc(probe.tried.join('</code>, <code>')) + '</code>. ' +
      'شغّل الخادم عبر <code>npm start</code> في <code>backend/</code>، ' +
      'وإن كانت هذه الصفحة تُقدَّم من <code>' + esc(location.origin) + '</code> فأضف هذا العنوان إلى ' +
      '<code>CORS_ORIGIN</code> في <code>backend/.env</code> ثم أعد التشغيل.'
    : '<b>Can’t reach the Risk &amp; Rise API</b>' +
      'Tried: <code>' + esc(probe.tried.join('</code>, <code>')) + '</code>. ' +
      'Start it with <code>npm start</code> in <code>backend/</code>. ' +
      'This page is served from <code>' + esc(location.origin) + '</code> — if the API is running at ' +
      '<code>' + esc(guess) + '</code>, add <code>' + esc(location.origin) + '</code> to ' +
      '<code>CORS_ORIGIN</code> in <code>backend/.env</code> and restart, or open the app directly at ' +
      '<code>' + esc(guess) + '</code>.';
  const app = $('app');
  if (app && !$('api-down')) app.appendChild(banner);
  // eslint-disable-next-line no-console
  console.error('[Risk & Rise] API unreachable. Page origin:', location.origin, '· tried:', probe.tried);
  return false;
}

async function boot() {
  applyLang(state.lang || 'en');
  applyPrefs();
  syncLangPill();

  // Resolve (and verify) the API base BEFORE any other request is made.
  const reachable = await checkApiReachable();

  if (reachable) {
    await loadProviderConfig();

    // An emailed reset link takes priority over everything else on the page.
    if (await consumeResetLink()) return;
  }

  if (API.isAuthed()) {
    try {
      const me = await API.auth.me();
      state.user = me.user;
      applyProfile(me.profile);
      await loadEverything();
      startSplash();
      return;
    } catch (err) {
      API.setToken(null);
    }
  }
  setAuthMode('signup');
  startSplash();
}

boot();
