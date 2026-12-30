// AI helpers using services with your own key (Groq, Gemini, OpenRouter — free — or Claude):
// a spoiler-safe recap of the story so far / the previous chapter, a
// character glossary that only knows what has happened up to where you are,
// and the bookseller. If one service is busy the next one (or model) is tried.
import { persisted } from '../../lib/store.js';
import * as player from './player.js';
import { heardText } from './transcript.js';

export const ai = persisted('ai', { groqKey: '', openrouterKey: '', geminiKey: '', claudeKey: '', customUrl: '', customModel: '', customKey: '', prefer: '', last: '' });

/**
 * Services, in the order they are tried (the one picked in Settings → AI goes first).
 * Groq, Gemini and OpenRouter speak the OpenAI chat format; Claude uses Anthropic's own SDK.
 */
export const PROVIDERS = [
  {
    id: 'groq',
    name: 'Groq',
    keyField: 'groqKey',
    site: 'console.groq.com/keys',
    url: 'https://api.groq.com/openai/v1/chat/completions',
    models: ['llama-3.3-70b-versatile', 'openai/gpt-oss-120b', 'llama-3.1-8b-instant'],
    json: true,
  },
  {
    id: 'gemini',
    name: 'Gemini',
    keyField: 'geminiKey',
    site: 'aistudio.google.com/apikey',
    url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    // Google renames its models every few months: the live list is fetched (see geminiModels); these are only a fallback.
    models: ['gemini-2.5-flash', 'gemini-2.5-flash-lite'],
    discover: () => geminiModels(),
    cached: () => geminiList.get().ids,
    json: true,
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    keyField: 'openrouterKey',
    site: 'openrouter.ai/keys',
    url: 'https://openrouter.ai/api/v1/chat/completions',
    // OpenRouter's free line-up changes often: the live list is fetched (see freeRouterModels); these are only a fallback.
    models: ['meta-llama/llama-3.3-70b-instruct:free', 'deepseek/deepseek-chat-v3-0324:free', 'qwen/qwen-2.5-72b-instruct:free', 'mistralai/mistral-small-3.2-24b-instruct:free'],
    discover: () => freeRouterModels(),
    cached: () => routerList.get().ids,
    json: false,
    headers: { 'HTTP-Referer': 'https://listen.audiohubapp.com/', 'X-Title': 'AudioYam' },
  },
  {
    id: 'claude',
    name: 'Claude',
    keyField: 'claudeKey',
    site: 'platform.claude.com (paid, per use)',
    anthropic: true,
    models: ['claude-opus-5-5'],
  },
  {
    // Your own: any service that speaks the OpenAI chat format (Ollama or LM Studio on your
    // computer, a company endpoint, Together, Mistral…). Address and model from Settings → AI.
    id: 'custom',
    name: 'Your own AI',
    keyField: 'customUrl',
    custom: true,
    json: false,
  },
];

/** Where your own AI answers: the address as given, with /chat/completions added if missing. */
const customEndpoint = () => {
  const u = (ai.get().customUrl || '').trim().replace(/\/+$/, '');
  return /\/chat\/completions$/.test(u) ? u : `${u}/chat/completions`;
};

// Gemini models that answer text, newest "flash" first (fast and in the free tier); cached for a day.
const geminiList = persisted('aiGeminiModels', { t: 0, ids: [] });
async function geminiModels() {
  const hit = geminiList.get();
  if (hit.ids.length && Date.now() - hit.t < 24 * 3600e3) return hit.ids;
  const key = (ai.get().geminiKey || '').trim();
  if (!key) return [];
  const res = await fetch('https://generativelanguage.googleapis.com/v1beta/openai/models', { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error('list');
  const { data = [] } = await res.json();
  const ver = (id) => parseFloat((/gemini-(\d+(?:\.\d+)?)/.exec(id) || [])[1] || 0);
  const ids = data
    .map((m) => String(m.id || '').replace(/^models\//, ''))
    .filter((id) => /^gemini-[\d.]+-flash(-lite)?$/.test(id))
    .sort((a, b) => ver(b) - ver(a) || Number(/lite/.test(a)) - Number(/lite/.test(b)))
    .slice(0, 4);
  if (ids.length) geminiList.set({ t: Date.now(), ids });
  return ids;
}

// Families that give good book answers, best first; anything else free comes after.
const PREFER = [/^openrouter\/free$/, /deepseek-chat|deepseek-v3/, /llama-3\.3-70b|llama-4-maverick/, /qwen.*(235b|72b|32b)/, /gpt-oss/, /gemma-3-27b|gemma-3n?/, /mistral-small|mistral-nemo/, /llama/];
const routerList = persisted('aiRouterModels', { t: 0, ids: [] });

/** OpenRouter models that are free right now (public list, no key needed; cached for 12 hours). */
async function freeRouterModels() {
  const hit = routerList.get();
  if (hit.ids.length && Date.now() - hit.t < 12 * 3600e3) return hit.ids;
  // A slow or blocked list must not hold up the question: give up after 5 s (the saved or built-in list is used).
  const res = await fetch('https://openrouter.ai/api/v1/models', { signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error('list');
  const { data = [] } = await res.json();
  const rank = (id) => {
    const i = PREFER.findIndex((r) => r.test(id));
    return i < 0 ? PREFER.length : i;
  };
  const ids = data
    .filter((m) => {
      const free = m.id.endsWith(':free') || (Number(m.pricing?.prompt) === 0 && Number(m.pricing?.completion) === 0);
      const text = !m.architecture?.output_modalities || m.architecture.output_modalities.includes('text');
      return free && text && (m.context_length || 0) >= 8000;
    })
    .sort((a, b) => rank(a.id) - rank(b.id) || (b.context_length || 0) - (a.context_length || 0))
    .slice(0, 6)
    .map((m) => m.id);
  if (ids.length) routerList.set({ t: Date.now(), ids });
  return ids;
}

// Never waits for the list: the saved one (or the built-in fallback) is used at once
// and refreshed in the background when it's old.
async function modelsFor(p) {
  if (p.custom) return [ai.get().customModel.trim()];
  if (!p.discover) return p.models;
  p.discover().catch(() => {});
  const ids = p.cached();
  return ids.length ? ids : p.models;
}

// OpenRouter refuses free models until the account allows them in its privacy settings.
const POLICY = /data policy|privacy|free model (publication|training)|No endpoints found matching/i;
const policyHelp = (name) => `${name} is blocking its free models: open openrouter.ai/settings/privacy and turn on the options for free models (training / publication), then try again`;

// Your own AI may need no key (Ollama): it's ready once it has an address and a model.
const keyOf = (p) => (p.custom ? (ai.get().customUrl?.trim() && ai.get().customModel?.trim() ? ai.get().customKey?.trim() || 'none' : '') : (ai.get()[p.keyField] || '').trim());
// AI off (Settings → AI): every AI feature is hidden and nothing is ever sent to an AI.
export const aiOff = persisted('aiOff', false);
export const aiOn = () => aiOff.get() !== true;
export const aiReady = () => aiOn() && PROVIDERS.some(keyOf);
/** What to tell you when an AI feature can't run. */
export const aiHint = () => (aiOn() ? 'Add an AI key in Settings → AI first' : 'AI is off (Settings → AI)');

const cache = persisted('aiCache', {}); // prompt key -> { t, v }
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Claude: Anthropic's SDK straight from the app with your own key. If a request is declined
// by Claude's safety checks, the server re-runs it on a fallback model ("default" fallbacks).
async function callClaude(p, model, prompt) {
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  const client = new Anthropic({ apiKey: keyOf(p), dangerouslyAllowBrowser: true, maxRetries: 0, timeout: 60000 });
  try {
    const res = await client.beta.messages.create({
      model,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low' }, // short book answers: quick and inexpensive
      messages: [{ role: 'user', content: prompt }],
    });
    if (res.stop_reason === 'refusal') throw Object.assign(new Error('Claude declined to answer this one'), { status: 400 });
    const text = res.content
      .filter((b) => b.type === 'text')
      .map((b) => b.text)
      .join('')
      .trim();
    if (!text) throw Object.assign(new Error('Claude returned nothing'), { status: 502 });
    return text;
  } catch (e) {
    if (e instanceof Anthropic.APIError) throw Object.assign(new Error(e.message), { status: e.status ?? 0 });
    throw e;
  }
}

async function call(p, model, prompt, json) {
  if (p.anthropic) return callClaude(p, model, prompt);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 30000);
  try {
    const res = await fetch(p.custom ? customEndpoint() : p.url, {
      method: 'POST',
      signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${keyOf(p)}`, ...(p.headers || {}) },
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.3,
        ...(json && p.json ? { response_format: { type: 'json_object' } } : {}),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const e = new Error(data?.error?.message || data?.message || `${p.name} error ${res.status}`);
      e.status = res.status;
      throw e;
    }
    const text = (data.choices?.[0]?.message?.content || '').trim();
    if (!text) throw Object.assign(new Error(`${p.name} returned nothing`), { status: 502 });
    return text;
  } catch (e) {
    if (e.name === 'AbortError') throw Object.assign(new Error(`${p.name} took too long`), { status: 504 });
    if (e.status == null) e.status = 0; // network
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Ask about a picture (a book cover, a bookshelf, a screenshot): only services that can see
 * images — Gemini and Claude (and your own, if its model can). `dataUrl`: a data: URL (JPEG).
 */
const PICTURE_MODEL = 'claude-sonnet-5-5';
export const canSeeImages = () => aiOn() && PROVIDERS.some((p) => (p.id === 'gemini' || p.anthropic || p.custom) && keyOf(p));
export async function askAiImage(prompt, dataUrl, { json = false } = {}) {
  if (!aiOn()) throw new Error('AI is off (Settings → AI)');
  const [, mime = 'image/jpeg', b64 = ''] = /^data:([^;]+);base64,(.*)$/s.exec(dataUrl) || [];
  // Claude first (reads covers and spines best), then Gemini, then your own.
  const rank = (p) => (p.anthropic ? 0 : p.id === 'gemini' ? 1 : 2);
  const order = PROVIDERS.filter((p) => keyOf(p) && (p.id === 'gemini' || p.anthropic || p.custom)).sort((a, b) => rank(a) - rank(b));
  if (!order.length) throw new Error('Reading pictures needs a Gemini or Claude key (Settings → AI)');
  let last;
  const why = [];
  for (const p of order) {
    try {
      if (p.anthropic) {
        const { default: Anthropic } = await import('@anthropic-ai/sdk');
        const client = new Anthropic({ apiKey: keyOf(p), dangerouslyAllowBrowser: true, maxRetries: 0, timeout: 25000 });
        const res = await client.messages.create({
          // Pictures: Sonnet — quick and good at reading covers and pages (Opus, used for the
          // rest, took long enough on a picture to hit the time limit).
          model: PICTURE_MODEL,
          max_tokens: 2000,
          output_config: { effort: 'low' }, // reading titles off a picture: quick
          messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: mime, data: b64 } }, { type: 'text', text: prompt }] }],
        });
        const text = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
        if (text) return text;
        continue;
      }
      // A fast model that can see (Flash, not Pro — Pro thinks for a long time first).
      const ms = p.custom ? [] : await modelsFor(p);
      const model = p.custom ? (await modelsFor(p))[0] : ms.find((m) => /flash/.test(m) && !/lite|thinking|image|tts|live/.test(m)) || ms.find((m) => /flash/.test(m)) || 'gemini-2.5-flash';
      const ctrl = new AbortController();
      setTimeout(() => ctrl.abort(), 15000);
      const send = (fast) =>
        fetch(p.custom ? customEndpoint() : p.url, {
          method: 'POST',
          signal: ctrl.signal,
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${keyOf(p)}` },
          body: JSON.stringify({
            model,
            temperature: 0.2,
            // Gemini: answer without "thinking" first (much faster for reading a picture).
            ...(fast ? { reasoning_effort: 'none' } : {}),
            messages: [{ role: 'user', content: [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url: dataUrl } }] }],
            ...(json && p.json ? { response_format: { type: 'json_object' } } : {}),
          }),
        });
      let res = await send(p.id === 'gemini');
      if (res.status === 400 && p.id === 'gemini') res = await send(false); // that model can't skip thinking
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw Object.assign(new Error(data?.error?.message || `${p.name} error ${res.status}`), { status: res.status });
      const text = (data.choices?.[0]?.message?.content || '').trim();
      if (text) return text;
    } catch (e) {
      last = e;
      // Each service's own reason (no credit left, quota used up, key not valid…), kept for
      // Report a problem and shown together if none of them could read the picture.
      // No answer at all (the request hung) reads differently from a refusal: that's the
      // network (Private DNS, a VPN or ad blocker), not the key.
      const hung = !e.status && /abort|timed? ?out|timeout|failed to fetch|network/i.test(`${e.name || ''} ${e.message || ''}`);
      const msg = hung
        ? `no answer in ${p.anthropic ? 25 : 15} s — something on this phone's network may be blocking it`
        : e.status === 429
          ? 'limit used up for now (Gemini: the free daily quota, shared by every key in the same Google project)'
          : String(e.message || e).slice(0, 160);
      why.push(`${p.name}: ${msg}`);
      import('./report.js').then((r) => r.logError('AI picture', `${p.name}${e.status ? ` (HTTP ${e.status})` : ''}: ${hung ? msg : String(e.message || e).slice(0, 300)}`)).catch(() => {});
    }
  }
  if (why.length) throw Object.assign(new Error(`Couldn't read the picture — ${why.join(' · ')}`), { status: last?.status });
  throw last || new Error("Couldn't read the picture");
}

/** Pull the JSON object out of a reply (some models wrap it in prose or fences). */
export function parseJson(text) {
  const t = text.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, '');
  try {
    return JSON.parse(t);
  } catch {
    const a = t.indexOf('{');
    const b = t.lastIndexOf('}');
    if (a >= 0 && b > a) return JSON.parse(t.slice(a, b + 1));
    throw new Error('bad json');
  }
}

/**
 * Ask the AI. Starts with the service/model that last worked; on a busy,
 * rate-limited or failing reply it waits briefly, retries once, then moves on
 * to the next model and the next service.
 */
export async function askAi(prompt, { json = false, skip = [] } = {}) {
  if (!aiOn()) throw new Error('AI is off (Settings → AI)');
  const prefer = ai.get().prefer;
  const ready = PROVIDERS.filter(keyOf).sort((a, b) => Number(b.id === prefer) - Number(a.id === prefer));
  if (!ready.length) throw new Error('Add an AI key (Groq, Gemini, OpenRouter or Claude) in Settings → AI first');
  // Services in their fixed order (Groq, the fastest, first); within a service the model that last worked leads.
  const last = ai.get().last;
  const lists = await Promise.all(
    ready.map(async (p) => {
      let ms = (await modelsFor(p)).map((m) => [p, m]);
      const li = ms.findIndex(([, m]) => `${p.id}/${m}` === last);
      if (li > 0) ms = [ms[li], ...ms.filter((_, i) => i !== li)];
      // Skip models whose answer wasn't usable (e.g. "I don't know this book"), if others exist.
      const rest = ms.filter(([, m]) => !skip.includes(`${p.id}/${m}`));
      return rest.length ? rest : ms;
    })
  );
  const order = lists.flat();
  // A slow answer (busy model, a "thinking" model) shouldn't hold you up: after 10 s the
  // next service is asked as well, and whichever answers first is used.
  const others = lists.slice(1).flat();
  if (!others.length) return chain(order, prompt, json, ready);
  return new Promise((resolve, reject) => {
    let settled = false;
    let hedging = false;
    let failures = 0;
    const win = (t) => !settled && ((settled = true), resolve(t));
    const fail = (e) => {
      failures++;
      // The full chain already tried every service: give up unless the second try is still going.
      if (!settled && (!hedging || failures === 2)) (settled = true), reject(e);
    };
    chain(order, prompt, json, ready).then(win, fail);
    setTimeout(() => {
      if (settled) return;
      hedging = true;
      chain(others, prompt, json, ready).then(win, fail);
    }, 10000);
  });
}

async function chain(order, prompt, json, ready) {
  const errors = {};
  const deadKeys = new Set();
  const blocked = new Set();
  let retried = false; // one short wait-and-retry per request; after that, move on at once
  for (const [p, model] of order) {
    if (deadKeys.has(p.id) || blocked.has(p.id)) continue;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const text = await call(p, model, prompt, json);
        if (json) parseJson(text); // a garbled reply counts as a failure: try the next one
        if (ai.get().last !== `${p.id}/${model}`) ai.patch({ last: `${p.id}/${model}` });
        return text;
      } catch (e) {
        errors[p.id] = e;
        if (e.status === 401 || e.status === 403) {
          deadKeys.add(p.id); // bad key: skip the rest of this service
          break;
        }
        if (POLICY.test(e.message)) {
          blocked.add(p.id); // account setting blocks free models: no point trying others here
          break;
        }
        if (e.status === 400 || e.status === 404 || e.message === 'bad json') break; // model gone / unsupported: next model
        if (attempt === 0 && !retried && (e.status === 503 || e.status === 502 || e.status === 500 || e.status === 0)) {
          retried = true;
          await wait(1500);
          continue;
        }
        break; // 429 and others: next model / service straight away
      }
    }
  }
  if (blocked.size && blocked.size + deadKeys.size === ready.length) throw new Error(policyHelp(PROVIDERS.find((p) => blocked.has(p.id)).name));
  const bad = [...deadKeys].map((id) => PROVIDERS.find((p) => p.id === id).name);
  if (bad.length === ready.length) throw new Error(`${bad.join(' and ')} rejected the key — check it in Settings → AI`);
  throw new Error(ready.length > 1 ? 'All AI services are busy right now — try again in a minute' : `${ready[0].name} is busy right now — try again in a minute, or add a second free service in Settings → AI`);
}

/** Check one service's key; resolves a short status line. */
export async function testProvider(id) {
  const p = PROVIDERS.find((x) => x.id === id);
  let lastErr;
  for (const model of (await modelsFor(p)).slice(0, 4)) {
    try {
      await call(p, model, 'Reply with the single word OK.', false);
      return `${p.name} is working`;
    } catch (e) {
      lastErr = e;
      if (e.status === 401 || e.status === 403) throw new Error(`${p.name} rejected the key`);
      if (POLICY.test(e.message)) throw new Error(policyHelp(p.name));
    }
  }
  throw new Error(`${p.name}: ${lastErr?.message || 'not reachable'}`);
}

/** Where the listener is: chapter title, number, and % through the book. */
export function position(upToChapter) {
  const ps = player.getState();
  const b = ps.book;
  if (!b) throw new Error('Start a book first');
  const chapters = player.chapters();
  const g = player.globalTime();
  const total = player.totalDuration() || 0;
  let ci = chapters.findIndex((c) => g >= c.start && g < (c.end || Infinity));
  if (ci < 0) ci = Math.max(0, chapters.length - 1);
  const at = upToChapter != null ? Math.min(upToChapter, ci) : ci;
  const pct = total ? Math.round(((upToChapter != null && upToChapter < ci ? chapters[at].end || g : g) / total) * 100) : null;
  return {
    book: b,
    chapters,
    current: ci,
    at,
    pct,
    label: `${chapters[at]?.title || `Part ${at + 1}`} (${at + 1} of ${chapters.length || 1})${pct != null ? `, about ${pct}% through the book` : ''}`,
    heard: heardText(b.uid, ps.index, ps.time),
  };
}

const bookLine = (b) => `"${b.title}"${b.author ? ` by ${b.author}` : ''}`;
const RULES = `Strict spoiler rules: use ONLY events and facts revealed up to and including the listener's current position. Never mention, hint at or foreshadow anything later — no deaths, twists, reveals or fates that happen afterwards. If you are not sure whether something has happened yet, leave it out. If you don't know this book and the transcript is empty, say so briefly instead of inventing.`;

async function cached(key, fn) {
  const hit = cache.get()[key];
  if (hit && Date.now() - hit.t < 30 * 86400e3) return hit.v;
  const v = await fn();
  cache.set((c) => {
    const keys = Object.keys(c);
    const next = keys.length > 60 ? Object.fromEntries(keys.slice(-40).map((k) => [k, c[k]])) : { ...c };
    next[key] = { t: Date.now(), v };
    return next;
  });
  return v;
}

/** mode: 'story' (the story so far) or 'chapter' (the previous chapter). */
export async function recap(mode = 'story') {
  const p = position();
  const target = mode === 'chapter' ? Math.max(0, p.current - 1) : p.current;
  const key = `recap:${p.book.uid}:${mode}:${target}`;
  return cached(key, () =>
    askAi(
      `You help someone listening to the audiobook ${bookLine(p.book)}. They are at: ${p.label}.
${mode === 'chapter' ? `Write a recap of the previous chapter (${p.chapters[target]?.title || `part ${target + 1}`}) only.` : 'Write "The story so far": a recap of everything up to their current position.'}
${RULES}
Style: warm, clear, spoken-friendly prose (it may be read aloud), ${mode === 'chapter' ? '120–200' : '200–350'} words, no headings or bullet points, no preamble.
${p.heard ? `Transcript of what they have heard (may contain recognition errors; trust it over your memory for this edition):\n"""${p.heard}"""` : ''}`,
    ),
  );
}

/** Characters known up to a chapter index (defaults to the current one). */
export async function characters(upToChapter) {
  const p = position(upToChapter);
  const key = `chars:${p.book.uid}:${p.at}`;
  const raw = await cached(key, () =>
    askAi(
      `List the characters of the audiobook ${bookLine(p.book)} as known to a listener who has reached: ${p.label}.
${RULES}
Return JSON: {"characters":[{"name":"","aliases":[""],"role":"one short line","about":"2–3 sentences, only what is known by this point"}]}. At most 20 characters, most important first. Omit characters who have not appeared yet.
${p.heard ? `Transcript of what they have heard:\n"""${p.heard}"""` : ''}`,
      { json: true },
    ),
  );
  try {
    const d = parseJson(raw);
    return { position: p, list: (d.characters || []).filter((c) => c && c.name) };
  } catch {
    throw new Error('The AI sent an unexpected reply — try again');
  }
}
