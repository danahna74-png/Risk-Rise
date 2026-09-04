'use strict';
/**
 * Risk & Rise — AI Coach integration test.
 *
 * There is no live AI provider key in this environment, so this suite starts a
 * local stub that speaks the Anthropic Messages API wire format and points the
 * backend at it. That exercises the real code path end to end:
 *
 *   test client → POST /api/ai/coach → Express → AI provider → Express → client
 *
 * It then verifies the three failure modes that must never break the app:
 * provider returns 500, provider times out, and no key configured at all.
 *
 * Run:  node tests/ai.test.js     (starts its own backend on port 4100)
 */
const http = require('http');
const { spawn } = require('child_process');
const path = require('path');

let passed = 0, failed = 0;
const failures = [];
function ok(name, cond, extra) {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; failures.push(name); console.log(`  ✗ ${name}${extra !== undefined ? ` → ${String(extra).slice(0, 300)}` : ''}`); }
}
function section(t) { console.log(`\n── ${t} ${'─'.repeat(Math.max(0, 58 - t.length))}`); }
const sleep = ms => new Promise(r => setTimeout(r, ms));

const AI_PORT = 4199;
const API_PORT = 4100;
const BASE = `http://127.0.0.1:${API_PORT}`;

/* ------------------------------------------------------- stub provider --- */
let mode = 'ok';                 // ok | error | slow | badjson
let lastRequest = null;

const aiStub = http.createServer((req, res) => {
  let body = '';
  req.on('data', c => { body += c; });
  req.on('end', async () => {
    lastRequest = {
      headers: req.headers,
      body: (() => { try { return JSON.parse(body); } catch (e) { return null; } })()
    };
    if (mode === 'error') {
      res.writeHead(500, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ error: { message: 'provider exploded' } }));
    }
    if (mode === 'slow') {
      await sleep(6000);                        // longer than AI_TIMEOUT_MS below
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ content: [{ type: 'text', text: 'too late' }] }));
    }
    if (mode === 'badjson') {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end('{{{ not json');
    }
    const isArabic = /\bModern Standard Arabic\b/.test(lastRequest.body.system || '');
    const answer = isArabic
      ? 'هذا شرح تعليمي من مزوّد الذكاء الاصطناعي التجريبي: التنويع يوزّع المخاطر على أصول لا تتحرّك معاً.'
      : 'STUB-AI: Diversification spreads risk across assets that do not move together. This is educational simulation guidance.';
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({
      id: 'msg_stub', type: 'message', role: 'assistant',
      content: [{ type: 'text', text: answer }]
    }));
  });
});

/* --------------------------------------------------------- test harness --- */
let server;
function startBackend(env) {
  return new Promise((resolve, reject) => {
    server = spawn(process.execPath, [path.join(__dirname, '..', 'src', 'server.js')], {
      env: Object.assign({}, process.env, env),
      stdio: ['ignore', 'pipe', 'pipe']
    });
    let out = '';
    const onData = d => {
      out += d.toString();
      if (out.includes('listening on')) resolve();
    };
    server.stdout.on('data', onData);
    server.stderr.on('data', d => { out += d.toString(); });
    setTimeout(() => reject(new Error('backend did not start:\n' + out)), 15000);
  });
}
function stopBackend() {
  return new Promise(resolve => {
    if (!server) return resolve();
    server.on('exit', () => resolve());
    server.kill('SIGTERM');
    setTimeout(resolve, 3000);
  });
}

async function api(method, p, { token, body } = {}) {
  const res = await fetch(BASE + p, {
    method,
    headers: Object.assign({ 'content-type': 'application/json' },
      token ? { authorization: 'Bearer ' + token } : {}),
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  let data = null;
  try { data = await res.json(); } catch (e) {}
  return { status: res.status, data };
}

(async function run() {
  console.log(`Risk & Rise AI Coach integration tests\n${'='.repeat(64)}`);
  await new Promise(r => aiStub.listen(AI_PORT, '127.0.0.1', r));

  const envBase = {
    PORT: String(API_PORT),
    NODE_ENV: 'test',
    AI_PROVIDER: 'anthropic',
    AI_API_URL: `http://127.0.0.1:${AI_PORT}/v1/messages`,
    AI_MODEL: 'stub-model',
    AI_TIMEOUT_MS: '4000',
    SIM_TICK_SECONDS: '3600',            // keep the simulation quiet during the test
    CORS_ORIGIN: '*'
  };

  const rnd = Math.random().toString(36).slice(2, 8);
  const EMAIL = `ai_${rnd}@riskandrise.test`;
  const PASS = 'aitest1234';
  let token;

  try {
    /* ---------------------------------------------- live provider path -- */
    section('Live AI provider path (stub provider, real code path)');
    await startBackend(Object.assign({}, envBase, { AI_API_KEY: 'stub-secret-key-do-not-log' }));

    const reg = await api('POST', '/api/auth/register', { body: { name: 'AI Tester', email: EMAIL, password: PASS } });
    token = reg.data.token;
    ok('test account created', reg.status === 201 && !!token, reg.data);

    // give the coach something real to talk about
    const assets = (await api('GET', '/api/assets')).data.assets;
    await api('POST', '/api/portfolio/buy', { token, body: { asset_id: assets[0].id, quantity: 20 } });
    await api('POST', '/api/portfolio/buy', { token, body: { asset_id: assets[3].id, quantity: 10 } });

    const en = await api('POST', '/api/ai/coach', { token, body: { question: 'Explain diversification', lang: 'en' } });
    ok('coach returns 200 through the live provider path', en.status === 200, en.data);
    ok('answer came from the AI provider (not the fallback)',
      en.data.source === 'ai' && /STUB-AI/.test(en.data.answer), en.data);
    ok('no note is attached on a successful AI call', en.data.note === null, en.data.note);

    ok('backend sent the API key to the provider',
      lastRequest.headers['x-api-key'] === 'stub-secret-key-do-not-log');
    ok('backend used the anthropic-version header', !!lastRequest.headers['anthropic-version']);
    ok('the model from the environment was used', lastRequest.body.model === 'stub-model', lastRequest.body.model);

    const sys = lastRequest.body.system || '';
    ok('system prompt forbids claiming to be a licensed advisor',
      /NOT a licensed financial advisor/i.test(sys));
    ok('system prompt frames the app as an educational simulation',
      /EDUCATIONAL INVESTMENT SIMULATION/i.test(sys));
    ok('system prompt forbids real-money advice',
      /Never give personalised real-money investment advice/i.test(sys));

    const sent = JSON.stringify(lastRequest.body);
    ok('user risk profile sent as context', /risk_profile/.test(sent));
    ok('investment experience sent as context', /investment_experience/.test(sent));
    ok('portfolio sent as context', /holdings/.test(sent) && /net_worth/.test(sent));
    ok('recent transactions sent as context', /recent_transactions/.test(sent));
    ok('learning progress sent as context', /lessons_completed/.test(sent));
    ok('market state sent as context', /active_event/.test(sent));
    ok('selected language sent as context', /language[^,]*en/.test(sent));

    ok('response carries the educational disclaimer',
      /not financial advice/i.test(en.data.disclaimer) && en.data.is_licensed_advice === false, en.data.disclaimer);
    ok('API key never appears in the response to the browser',
      !/stub-secret-key/.test(JSON.stringify(en.data)));

    const ar = await api('POST', '/api/ai/coach', { token, body: { question: 'اشرح التنويع', lang: 'ar' } });
    ok('Arabic request reaches the provider with an Arabic instruction',
      /Modern Standard Arabic/.test(lastRequest.body.system || ''));
    ok('Arabic answer returned', /[؀-ۿ]/.test(ar.data.answer), ar.data.answer);
    ok('Arabic disclaimer returned', /[؀-ۿ]/.test(ar.data.disclaimer), ar.data.disclaimer);

    const hist = await api('GET', '/api/ai/history', { token });
    ok('conversation stored in PostgreSQL', hist.data.messages.length >= 2, hist.data.messages.length);
    ok('stored messages record the source', hist.data.messages.every(m => m.source === 'ai'));

    /* ------------------------------------------------- provider failure -- */
    section('Provider failure → educational fallback, app keeps working');
    mode = 'error';
    const errRes = await api('POST', '/api/ai/coach', { token, body: { question: 'Why did my portfolio change?', lang: 'en' } });
    ok('a 500 from the provider still returns 200 to the client', errRes.status === 200, errRes.data);
    ok('falls back to the built-in knowledge base', errRes.data.source === 'fallback', errRes.data.source);
    ok('fallback answer is substantive', errRes.data.answer.length > 60, errRes.data.answer);
    ok('fallback answer uses the real portfolio', /portfolio|holding|worth/i.test(errRes.data.answer));
    ok('client is told the coach fell back', /unavailable/i.test(errRes.data.note || ''), errRes.data.note);

    const stillWorks = await api('GET', '/api/portfolio', { token });
    ok('the rest of the application is unaffected by the AI failure',
      stillWorks.status === 200 && stillWorks.data.holdings.length === 2, stillWorks.data.holdings && stillWorks.data.holdings.length);

    section('Provider timeout → fallback');
    mode = 'slow';
    const t0 = Date.now();
    const slowRes = await api('POST', '/api/ai/coach', { token, body: { question: 'What is risk vs return?', lang: 'en' } });
    const elapsed = Date.now() - t0;
    ok('request is not left hanging (timeout enforced)', elapsed < 5500, elapsed + 'ms');
    ok('timeout falls back rather than erroring', slowRes.status === 200 && slowRes.data.source === 'fallback', slowRes.data.source);
    ok('fallback answered the concept question',
      /risk and return|المخاطرة/i.test(slowRes.data.answer), slowRes.data.answer.slice(0, 90));

    section('Malformed provider response → fallback');
    mode = 'badjson';
    const badRes = await api('POST', '/api/ai/coach', { token, body: { question: 'What is gold for?', lang: 'en' } });
    ok('malformed provider JSON falls back cleanly',
      badRes.status === 200 && badRes.data.source === 'fallback', badRes.data.source);
    ok('gold question answered from the knowledge base',
      /gold/i.test(badRes.data.answer), badRes.data.answer.slice(0, 90));
    mode = 'ok';

    await stopBackend();

    /* ------------------------------------------------------- no API key -- */
    section('No AI_API_KEY configured → deterministic educational mode');
    await startBackend(Object.assign({}, envBase, { AI_API_KEY: '' }));
    await sleep(300);

    const login = await api('POST', '/api/auth/login', { body: { email: EMAIL, password: PASS } });
    token = login.data.token;

    const sug = await api('GET', '/api/ai/suggestions?lang=en', { token });
    ok('coach reports fallback mode when no key is set',
      sug.data.ai_configured === false && sug.data.mode === 'fallback', sug.data);

    const noKey = await api('POST', '/api/ai/coach', { token, body: { question: 'How do interest rates affect my assets?', lang: 'en' } });
    ok('coach still answers with no key', noKey.status === 200 && noKey.data.answer.length > 60);
    ok('source marked as fallback', noKey.data.source === 'fallback', noKey.data.source);
    ok('note explains the provider is not configured',
      /not configured/i.test(noKey.data.note || ''), noKey.data.note);
    ok('interest-rate concept answered correctly',
      /interest rates|borrowing/i.test(noKey.data.answer), noKey.data.answer.slice(0, 100));

    const noKeyAr = await api('POST', '/api/ai/coach', { token, body: { question: 'كيف تؤثر الفائدة على أصولي؟', lang: 'ar' } });
    ok('Arabic fallback answers in Arabic', /[؀-ۿ]/.test(noKeyAr.data.answer), noKeyAr.data.answer.slice(0, 80));

    const health = await api('GET', '/health');
    ok('health endpoint reports ai_configured=false', health.data.ai_configured === false, health.data);

  } catch (err) {
    failed++; failures.push('RUNTIME: ' + err.message);
    console.log('\n✗ Test run threw: ' + err.message);
  } finally {
    await stopBackend();
    aiStub.close();
  }

  console.log(`\n${'='.repeat(64)}`);
  console.log(`RESULT: ${passed} passed, ${failed} failed`);
  if (failures.length) { console.log('\nFailures:'); failures.forEach(f => console.log(`  - ${f}`)); }
  process.exit(failed ? 1 : 0);
})();
