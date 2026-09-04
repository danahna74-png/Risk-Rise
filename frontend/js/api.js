/* =====================================================================
   RISK & RISE — REST API client
   ---------------------------------------------------------------------
   Every piece of persistent application data goes through here:
       Frontend  →  fetch(/api/…)  →  Express  →  PostgreSQL
   The browser never talks to the database and never holds a secret key.
   Only the JWT (issued by the backend at sign-in) is stored locally, plus
   UI-only preferences (language, text size, reduced motion).
   ===================================================================== */
window.RRApi = (function () {
  "use strict";

  /* ------------------------------------------------------------------
     Resolving the API base.

     An explicit override always wins (?api=… or window.RR_API_BASE).
     Otherwise we start with a best guess and, at boot, `autodetect()`
     probes /health on each candidate and keeps the first that answers.

     This replaces a hard-coded list of dev ports, which silently assumed
     "same origin" for anything not on that list — so a frontend served
     from, say, :9977 or :5501 pointed every request at its own static
     server and got 404s with no explanation.
     ------------------------------------------------------------------ */
  const DEFAULT_API_PORT = 4000;

  function explicitBase() {
    try {
      const q = new URLSearchParams(location.search).get("api");
      if (q) return q.replace(/\/$/, "");
      if (window.RR_API_BASE) return String(window.RR_API_BASE).replace(/\/$/, "");
    } catch (e) { /* ignore */ }
    return null;
  }

  /** Ordered list of places the API might be, best guess first. */
  function candidates() {
    const out = [];
    const explicit = explicitBase();
    if (explicit) return [explicit];
    try {
      if (location.protocol === "file:") {
        out.push("http://localhost:" + DEFAULT_API_PORT);
        out.push("http://127.0.0.1:" + DEFAULT_API_PORT);
        return out;
      }
      const host = location.hostname || "localhost";
      const samePort = location.port || (location.protocol === "https:" ? "443" : "80");
      // if this page IS served by the backend, same origin answers first
      if (String(samePort) === String(DEFAULT_API_PORT)) out.push("");
      out.push("");                                             // try same origin anyway
      out.push(location.protocol + "//" + host + ":" + DEFAULT_API_PORT);
      out.push("http://" + host + ":" + DEFAULT_API_PORT);
      out.push("http://localhost:" + DEFAULT_API_PORT);
    } catch (e) {
      out.push("http://localhost:" + DEFAULT_API_PORT);
    }
    // de-duplicate, keep order
    return out.filter((v, i) => out.indexOf(v) === i);
  }

  let BASE = explicitBase();
  if (BASE === null) {
    // provisional guess; autodetect() confirms or corrects it before first use
    BASE = (location.protocol === "file:") ? "http://localhost:" + DEFAULT_API_PORT : "";
  }
  const TOKEN_KEY = "rr_token";

  let token = null;
  try { token = localStorage.getItem(TOKEN_KEY); } catch (e) { token = null; }

  function setToken(t) {
    token = t || null;
    try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch (e) {}
  }
  function getToken() { return token; }
  function isAuthed() { return !!token; }

  /** Error carrying the backend's friendly message + machine code. */
  function ApiError(message, code, status, details) {
    const e = new Error(message || "Something went wrong.");
    e.name = "ApiError";
    e.code = code || "ERROR";
    e.status = status || 0;
    if (details) e.details = details;
    return e;
  }

  const listeners = [];
  /** Subscribe to auth-expiry so the UI can bounce the user to sign-in. */
  function onUnauthorized(fn) { listeners.push(fn); }

  async function request(method, path, body, opts) {
    opts = opts || {};
    const headers = { "Accept": "application/json" };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (token && !opts.anon) headers["Authorization"] = "Bearer " + token;

    let res;
    try {
      res = await fetch(BASE + path, {
        method: method,
        headers: headers,
        body: body === undefined ? undefined : JSON.stringify(body)
      });
    } catch (e) {
      throw ApiError(
        "Can't reach the Risk & Rise server. Check your connection and that the backend is running.",
        "NETWORK", 0);
    }

    let data = null;
    const text = await res.text();
    if (text) { try { data = JSON.parse(text); } catch (e) { data = null; } }

    if (!res.ok) {
      const err = (data && data.error) || {};
      if (res.status === 401 && !opts.anon) {
        if (err.code === "TOKEN_EXPIRED" || err.code === "TOKEN_INVALID" || err.code === "UNAUTHORIZED") {
          setToken(null);
          listeners.forEach(function (fn) { try { fn(err); } catch (e) {} });
        }
      }
      throw ApiError(err.message || ("Request failed (" + res.status + ")"), err.code, res.status, err.details);
    }
    return data;
  }

  const get  = (p, o) => request("GET", p, undefined, o);
  const post = (p, b, o) => request("POST", p, b === undefined ? {} : b, o);
  const put  = (p, b, o) => request("PUT", p, b === undefined ? {} : b, o);

  const qs = params => {
    const s = new URLSearchParams();
    Object.keys(params || {}).forEach(k => {
      if (params[k] !== undefined && params[k] !== null && params[k] !== "") s.append(k, params[k]);
    });
    const out = s.toString();
    return out ? "?" + out : "";
  };

  /**
   * Probe each candidate base for a live /health endpoint and adopt the first
   * that answers. Called once at boot, before any other request.
   * Returns { ok, base, tried } so the UI can explain a total failure.
   */
  async function autodetect() {
    const tried = [];
    for (const cand of candidates()) {
      tried.push(cand || location.origin + " (same origin)");
      try {
        const res = await fetch(cand + "/health", { method: "GET", headers: { Accept: "application/json" } });
        if (!res.ok) continue;
        const data = await res.json().catch(() => null);
        if (data && (data.status === "ok" || data.database)) {
          BASE = cand;
          return { ok: true, base: cand, tried };
        }
      } catch (e) { /* try the next candidate */ }
    }
    return { ok: false, base: BASE, tried };
  }

  return {
    get base() { return BASE; },
    setBase(b) { BASE = String(b || "").replace(/\/$/, ""); },
    autodetect,
    defaultPort: DEFAULT_API_PORT,
    setToken, getToken, isAuthed, onUnauthorized,

    health: () => get("/health", { anon: true }),

    /* ---------------- auth ---------------- */
    auth: {
      register: d => post("/api/auth/register", d, { anon: true }).then(r => { setToken(r.token); return r; }),
      login:    d => post("/api/auth/login", d, { anon: true }).then(r => { setToken(r.token); return r; }),
      logout:   () => post("/api/auth/logout").catch(() => ({ ok: true })).then(r => { setToken(null); return r; }),
      me:       () => get("/api/auth/me"),

      /* which sign-in methods this deployment offers */
      providers: () => get("/api/auth/providers", { anon: true }),

      /* Federated sign-in. Only Google's ID token is sent; the backend
         verifies it against Google's JWKS and returns our own JWT. */
      google: (credential, nonce) =>
        post("/api/auth/google", { credential: credential, nonce: nonce }, { anon: true })
          .then(r => { setToken(r.token); return r; }),

      /* Password reset. forgotPassword always resolves the same way whether or
         not the address exists — the server refuses to confirm either way. */
      forgotPassword: (email, lang) =>
        post("/api/auth/forgot-password", { email: email, lang: lang }, { anon: true }),
      checkResetToken: token =>
        get("/api/auth/reset-password" + qs({ token: token }), { anon: true }),
      resetPassword: (token, password, confirmPassword, lang) =>
        post("/api/auth/reset-password", {
          token: token, password: password, confirm_password: confirmPassword, lang: lang
        }, { anon: true }).then(r => { if (r && r.token) setToken(r.token); return r; })
    },

    /* ---------------- profile ---------------- */
    users: {
      profile: lang => get("/api/users/profile" + qs({ lang })),
      update:  d => put("/api/users/profile", d),
      streak:  () => post("/api/users/streak"),
      reset:   () => post("/api/users/reset")
    },

    /* ---------------- assessment ---------------- */
    assessment: {
      questions: lang => get("/api/assessment/questions" + qs({ lang })),
      check:     (question_id, answer, lang) => post("/api/assessment/check", { question_id, answer, lang }, { anon: true }),
      submit:    (answers, lang) => post("/api/assessment/submit", { answers, lang }),
      result:    lang => get("/api/assessment/result" + qs({ lang }))
    },

    /* ---------------- assets & market ---------------- */
    assets: {
      list:   (lang, type) => get("/api/assets" + qs({ lang, type })),
      detail: (id, lang, points) => get("/api/assets/" + id + qs({ lang, points }))
    },
    market: {
      status:  lang => get("/api/market/status" + qs({ lang })),
      events:  lang => get("/api/market/events" + qs({ lang })),
      trigger: (code, lang) => post("/api/market/events/trigger", { code, lang }),
      tick:    () => post("/api/market/tick")
    },

    /* ---------------- portfolio ---------------- */
    portfolio: {
      get:         lang => get("/api/portfolio" + qs({ lang })),
      performance: lang => get("/api/portfolio/performance" + qs({ lang })),
      buy:         (asset_id, quantity, lang) => post("/api/portfolio/buy", { asset_id, quantity, lang }),
      buyAmount:   (asset_id, amount, lang) => post("/api/portfolio/buy", { asset_id, amount, lang }),
      sell:        (asset_id, quantity, lang) => post("/api/portfolio/sell", { asset_id, quantity, lang })
    },
    transactions: p => get("/api/transactions" + qs(p || {})),

    /* ---------------- learning ---------------- */
    learning: {
      list:     lang => get("/api/learning" + qs({ lang })),
      progress: lang => get("/api/learning/progress" + qs({ lang })),
      detail:   (id, lang) => get("/api/learning/" + id + qs({ lang })),
      complete: (id, payload) => post("/api/learning/" + id + "/complete", payload || {})
    },

    /* ---------------- crises · scenarios · insights ---------------- */
    crises:    { list: () => get("/api/crises"), decide: (id, choice) => post("/api/crises/" + id + "/decide", { choice }) },
    scenarios: { list: () => get("/api/scenarios"), decide: (id, option_index) => post("/api/scenarios/" + id + "/decide", { option_index }) },
    insights:  lang => get("/api/insights" + qs({ lang })),

    /* ---------------- gamification ---------------- */
    rewards: {
      list:     lang => get("/api/rewards" + qs({ lang })),
      accept:   (code, lang) => post("/api/rewards/" + code + "/accept" + qs({ lang })),
      progress: (code, increment, lang) => post("/api/rewards/" + code + "/progress", { increment, lang })
    },
    achievements: { list: lang => get("/api/achievements" + qs({ lang })), mine: lang => get("/api/achievements/user" + qs({ lang })) },
    leaderboard:  lang => get("/api/leaderboard" + qs({ lang })),

    /* ---------------- teams ---------------- */
    teams: {
      list:        () => get("/api/teams"),
      leaderboard: lang => get("/api/teams/leaderboard" + qs({ lang })),
      detail:      id => get("/api/teams/" + id),
      create:      (name, description) => post("/api/teams", { name, description }),
      join:        id => post("/api/teams/" + id + "/join"),
      leave:       id => post("/api/teams/" + id + "/leave")
    },

    /* ---------------- AI coach ----------------
       The key lives on the server; this only sends a question. */
    ai: {
      coach:       (question, lang) => post("/api/ai/coach", { question, lang }),
      history:     () => get("/api/ai/history"),
      suggestions: lang => get("/api/ai/suggestions" + qs({ lang }))
    }
  };
})();
