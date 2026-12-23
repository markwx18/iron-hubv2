/* Iron Hub × Discord — Worker test suite.   node test_worker.js
   Drives the real handlers (app.js) with a fake fetch, fake KV and a real Ed25519 key pair.
   Same bar as test_agents.js: assert what was produced, and every fixture messy enough that a
   wrong branch cannot pass by accident. Nothing here depends on today's date. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { webcrypto } from 'node:crypto';

const here = path.dirname(fileURLToPath(import.meta.url));
// IRONHUB_DISCORD_SRC lets a mutant copy of src/ be tested, exactly like IRONHUB_HTML.
const SRC = process.env.IRONHUB_DISCORD_SRC || path.join(here, 'src');
const imp = (f) => import(new URL('file:///' + path.join(SRC, f).replace(/\\/g, '/')).href);
const app = await imp('app.js');
const core = await imp('core.js');
const { chartSVG } = await imp('chart.js');
if (!globalThis.crypto) globalThis.crypto = webcrypto;

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) pass++;
  else { fail++; console.log('  FAIL: ' + name + (extra !== undefined ? ' -> ' + extra : '')); }
}

/* ---------- fixtures ---------- */
const OWNER = '111111111111111111';
const keys = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const pubHex = Buffer.from(await crypto.subtle.exportKey('raw', keys.publicKey)).toString('hex');

const DATA = {
  logs: [
    { id: 'a', date: '2026-06-02', day: 'D2', entries: [
      { exercise: 'Barbell Bench Press', sets: [{ w: 155, r: 8 }, { w: 155, r: 7 }, { w: 145, r: 12 }] },
      { exercise: 'Cable Fly', sets: [{ w: 30, r: 12 }] }] },
    { id: 'b', date: '2026-07-10', day: 'D2', entries: [
      { exercise: 'Barbell Bench Press', sets: [{ w: 165, r: 6 }, { w: 160, r: 8 }] }] },
    // Newest D2 -- but logged BEFORE 'b' in the array, so array order != date order.
    { id: 'c', date: '2026-09-01', day: 'D2', entries: [
      { exercise: 'Barbell Bench Press', sets: [{ w: 180, r: 1 }, { w: 175, r: 5 }, { w: 170, r: 6 }] },
      { exercise: 'Dips', sets: [{ w: 0, r: 12 }] }] },
    { id: 'd', date: '2026-09-05', day: 'D4', entries: [
      { exercise: 'Barbell Bench Press', sets: [{ w: 135, r: 10 }] }] },
  ],
  prHistory: [
    { exercise: 'Barbell Bench Press', weight: 165, reps: 6, e1rm: 198, prev: 190.4, gain: 7.6, date: '2026-07-10', t: 1 },
    { exercise: 'Barbell Bench Press', weight: 175, reps: 5, e1rm: 204.2, prev: 198, gain: 6.2, date: '2026-09-01', t: 2 },
  ],
  invest: { flags: [{ id: 'f1', status: 'active', severity: 'orange', title: 'Bench stalling', findings: ['flat 3 weeks'] },
                    { id: 'f0', status: 'dismissed', severity: 'red', title: 'old', findings: [] }] },
  agents: {
    proposals: [{ id: 'p1', agent: 'delta', title: 'Progress bench to 180', reasoning: 'hit top of range @everyone', status: 'pending', created: '2026-09-10', expires: '2026-09-17' },
                { id: 'p0', agent: 'echo', title: 'old', status: 'approved' }],
    log: [
      { id: 'l1', agent: 'delta', text: 'Short DELTA note.', at: '2026-09-10T02:00:00Z' },
      { id: 'l2', agent: 'echo', text: 'ECHO note.', at: '2026-09-10T02:00:00Z' },
      { id: 'l3', agent: 'delta', text: ('Paragraph of DELTA reasoning. ').repeat(300), at: '2026-09-09T02:00:00Z' },
    ],
    brief: { text: 'Push day. Recovery high.', date: '2026-09-10', at: '2026-09-10T11:00:00Z' },
  },
};
array_swap(DATA.logs, 1, 2);
function array_swap(a, i, j) { const t = a[i]; a[i] = a[j]; a[j] = t; }
const VIEW = {
  app: 'ironhub-discord', v: 1, generatedAt: Date.parse('2026-09-10T12:00:00Z'), date: '2026-09-10', build: '2026-09-13-v1',
  status: { readiness: { pct: 72, label: 'high', tone: 'good', source: 'WHOOP' }, streak: 4,
    today: { dayKey: 'D2', rest: false, name: 'Push', logged: false },
    upcoming: [{ date: '2026-09-11', day: 'D3', name: 'Legs' }, { date: '2026-09-12', day: 'REST', name: 'Rest' }], pending: 1 },
  week: { start: '2026-09-08', lastStart: '2026-09-01', lastEnd: '2026-09-07',
    groups: [{ group: 'Chest', sets: 12, status: 'green', lastSets: 14 }, { group: 'Hamstrings', sets: 3.5, status: 'red', lastSets: 6 }] },
  charts: { 'Barbell Bench Press': [['2026-06-01', 188.3], ['2026-07-06', 198], ['2026-08-31', 204.2]] },
  days: { D2: 'Push', D3: 'Legs', D4: 'Upper' },
  // V5 stage 11: sections the app works out (discordView()). Messy on purpose: a reason with a mention in it, a held row,
  // an analyst with no line, a broken watch, a coach post with a code fence.
  standards: { rows: [
    { pillar: 'bulk', label: 'Bulk pace', lvl: 'red', word: 'Off standard', icon: '✖', why: 'Two losing weeks @everyone.', clears: 'Two weeks at or above 0.5 lb.', motion: '', held: '' },
    { pillar: 'show', label: 'Showing up', lvl: 'ok', word: 'On track', icon: '✓', why: '', clears: '', motion: '', held: '' },
    { pillar: 'lifts', label: 'Lifts', lvl: 'amber', word: 'Slipping', icon: '▲', why: 'JM Press falling.', clears: '', motion: 'a reset approved Nov 8', held: '' },
    { pillar: 'intake', label: 'Intake', lvl: 'held', word: 'Held', icon: '‖', why: '', clears: '', motion: '', held: 'Sep 20 (away)' },
    { pillar: 'recovery', label: 'Recovery', lvl: 'nodata', word: 'No data', icon: '–', why: 'Too few readings.', clears: '', motion: '', held: '' }] },
  desk: {
    analysts: [{ name: 'BRAVO', lead: 'echo', lvl: 'red', word: 'Losing weight', icon: '✖', line: 'Down 0.3 lb on the week.', since: 'Nov 2' },
               { name: 'ALPHA', lead: 'delta', lvl: 'amber', word: 'Slowing', icon: '▲', line: '', since: '' }],
    steady: 6,
    watches: [{ text: 'Bench top set below 185 lb', state: 'fired', progress: 'Fired Sep 9: 180 lb on the last reading.' },
              { text: 'Bodyweight below 160 lb', state: 'broken', progress: 'It could not be read.' }],
    posts: [{ agent: 'delta', day: '2026-09-09', title: 'Bench', text: 'Hold 180 ```break``` one more week.' }] },
  plan: {
    now: { week: '2026-09-07', by: 'zulu', line: '1 of 2 met', items: [
      { std: 'Showing up', check: '4 sessions logged', verdict: 'Met · 4 of 4', icon: '✓', v: 'met' },
      { std: 'Bulk pace', check: 'Bodyweight up at least 0.5 lb on the week', verdict: 'Open · Judged once the week is over.', icon: '…', v: 'open' }] },
    last: { week: '2026-08-31', by: 'me', line: 'nothing could be judged', items: [{ std: 'Intake', check: 'Calories at or over target on 5 days', verdict: 'Missed · 2 of 5', icon: '✖', v: 'missed' }] } },
  away: { blocks: [{ kind: 'trip', title: 'Away', from: '2026-09-11', to: '2026-09-15', span: 'Sep 11 to Sep 15', days: 5, gym: 'hotel', now: false, held: 'Showing up and Bulk pace' }] },
};
const NOW = Date.parse('2026-09-10T14:00:00Z');

function makeEnv(extra) {
  const kv = new Map();
  return Object.assign({
    GIST_ID: 'g1', GIST_TOKEN: 'tok', DISCORD_APP_ID: 'app1', DISCORD_PUBLIC_KEY: pubHex, DISCORD_OWNER_ID: OWNER,
    WEBHOOK_PRS: 'https://discord.com/api/webhooks/10/prs', WEBHOOK_ALERTS: 'https://discord.com/api/webhooks/20/alerts', WEBHOOK_BRIEF: 'https://discord.com/api/webhooks/30/brief',
    WEBHOOK_LETTER: 'https://discord.com/api/webhooks/40/letter',
    WEBHOOK_HEALTH: 'https://discord.com/api/webhooks/50/health', WEBHOOK_ACTIVITY: 'https://discord.com/api/webhooks/60/activity', WEBHOOK_DIRECTORY: 'https://discord.com/api/webhooks/70/directory',
    ALERTS: { _m: kv, async get(k, t) { const v = kv.get(k); return v == null ? null : t === 'json' ? JSON.parse(v) : v; }, async put(k, v) { kv.set(k, v); } },
  }, extra || {});
}
function makeDeps(data, view, opts) {
  const calls = [];
  const gist = () => ({ files: {
    'ironhub_data.json': { content: JSON.stringify({ app: 'ironhub', v: 1, exportedAt: 5, data: data }) },
    ...(view ? { 'discord_view.json': { content: JSON.stringify(view) } } : {}) } });
  const deps = {
    calls,
    now: () => NOW,
    renderPng: async (svg) => { deps.svg = svg; return new Uint8Array([0x89, 0x50, 0x4e, 0x47]); },
    fetch: async (url, init) => {
      calls.push({ url, method: (init && init.method) || 'GET', init });
      if (url.startsWith('https://api.github.com/gists/')) return new Response(JSON.stringify(gist()), { status: 200 });
      if (opts && opts.discordFail && url.startsWith('https://discord.com') && (opts.discordFail === true || url.includes(opts.discordFail))) return new Response('nope', { status: 500 });
      return new Response('{}', { status: 200 });
    },
  };
  return deps;
}
async function signed(body, opts) {
  const ts = String(Math.floor(NOW / 1000));
  const sig = Buffer.from(await crypto.subtle.sign('Ed25519', keys.privateKey, new TextEncoder().encode(ts + body))).toString('hex');
  const sentBody = opts && opts.tamper ? body.replace('status', 'statuz') : body;
  return new Request('https://w.example/interactions', { method: 'POST', body: sentBody,
    headers: { 'X-Signature-Ed25519': opts && opts.badSig ? '00'.repeat(64) : sig, 'X-Signature-Timestamp': ts } });
}
function cmd(name, options, user) {
  return JSON.stringify({ type: 2, token: 'itok', member: { user: { id: user || OWNER } },
    data: { name: 'ironhub', options: [{ type: 1, name, options: options || [] }] } });
}
async function run(bodyStr, deps, env, reqOpts) {
  app._resetCache();
  const waits = [];
  const res = await app.handleRequest(await signed(bodyStr, reqOpts), env || makeEnv(), { waitUntil: (p) => waits.push(p) }, deps);
  await Promise.all(waits);
  return res;
}
const discordCalls = (deps) => deps.calls.filter((c) => c.url.startsWith('https://discord.com'));
const payloadOf = (c) => {
  if (typeof c.init.body === 'string') return JSON.parse(c.init.body);
  return JSON.parse(c.init.body.get('payload_json'));
};

/* ---------- signature & access ---------- */
console.log('=== SIGNATURE AND OWNER GATE ===');
{
  const deps = makeDeps(DATA, VIEW);
  const r = await run(JSON.stringify({ type: 1 }), deps);
  ok('PING with a valid signature answers PONG', r.status === 200 && (await r.json()).type === 1);
  const bad = await run(JSON.stringify({ type: 1 }), deps, undefined, { badSig: true });
  ok('a bad signature is 401', bad.status === 401);
  const tam = await run(cmd('status'), makeDeps(DATA, VIEW), undefined, { tamper: true });
  ok('a tampered body is 401', tam.status === 401);
  const noKey = await run(JSON.stringify({ type: 1 }), deps, makeEnv({ DISCORD_PUBLIC_KEY: 'zz' }));
  ok('a malformed public key fails closed', noKey.status === 401);

  const d2 = makeDeps(DATA, VIEW);
  const stranger = await run(cmd('status', [], '999'), d2);
  const sj = await stranger.json();
  ok('a non-owner gets an ephemeral refusal', sj.type === 4 && sj.data.flags === 64, JSON.stringify(sj));
  ok('...and nothing is read from GitHub for them', !d2.calls.some((c) => c.url.includes('github')));
  const d3 = makeDeps(DATA, VIEW);
  const unsetOwner = await run(cmd('status'), d3, makeEnv({ DISCORD_OWNER_ID: '' }));
  ok('an unset DISCORD_OWNER_ID refuses everyone', (await unsetOwner.json()).type === 4 && !d3.calls.some((c) => c.url.includes('github')));
  const d4 = makeDeps(DATA, VIEW);
  const ac = await run(JSON.stringify({ type: 4, member: { user: { id: '999' } }, data: { name: 'ironhub', options: [{ type: 1, name: 'compare', options: [{ name: 'session', value: '', focused: true }] }] } }), d4);
  ok('a non-owner gets no autocomplete data', (await ac.json()).data.choices.length === 0);
}

/* ---------- read-only by construction ---------- */
console.log('=== READ ONLY ===');
{
  const srcText = ['app.js', 'core.js', 'kinds.js', 'chart.js', 'worker.js', 'verify.js'].map((f) => fs.readFileSync(path.join(SRC, f), 'utf8')).join('\n');
  // Every GitHub call must be an explicit GET.
  const ghCalls = srcText.match(/deps\.fetch\([^;]*github[^;]*;|deps\.fetch\(f\.raw_url[^;]*;/g) || [];
  ok('GitHub calls exist and are all explicit GETs', ghCalls.length >= 2 && ghCalls.every((c) => /method: 'GET'/.test(c)), ghCalls.join(' | '));
  ok('no write verb is ever aimed at GitHub', !/api\.github\.com[\s\S]{0,200}method:\s*'(PATCH|POST|PUT|DELETE)'/.test(srcText));
  // And behaviourally: run every command and every alert path, record every request.
  const deps = makeDeps(DATA, VIEW);
  for (const [n, o] of [['status'], ['week'], ['proposals'], ['standards'], ['desk'], ['plan'], ['away'], ['pr'], ['log', [{ name: 'agent', value: 'delta' }]],
    ['compare', [{ name: 'session', value: 'a' }, { name: 'scope', value: 'session' }]], ['chart', [{ name: 'exercise', value: 'Barbell Bench Press' }]]]) {
    await run(cmd(n, o), deps);
  }
  const env = makeEnv();
  await app.runAlerts(env, deps);
  const nonDiscordWrites = deps.calls.filter((c) => c.method !== 'GET' && !c.url.startsWith('https://discord.com/'));
  ok('across every command and the alert run, the only non-GET requests go to Discord', nonDiscordWrites.length === 0, JSON.stringify(nonDiscordWrites.map((c) => c.method + ' ' + c.url)));
  ok('every GitHub request carried the token', deps.calls.filter((c) => c.url.includes('github')).every((c) => c.init.headers.Authorization === 'Bearer tok'));
}

/* ---------- deferral ---------- */
console.log('=== DEFERRED REPLIES ===');
{
  const deps = makeDeps(DATA, VIEW);
  app._resetCache();
  const waits = [];
  const res = await app.handleRequest(await signed(cmd('status')), makeEnv(), { waitUntil: (p) => waits.push(p) }, deps);
  ok('a command answers type 5 immediately', (await res.clone().json()).type === 5);
  ok('...before touching GitHub', deps.calls.length === 0 || !deps.calls.some((c) => c.url.includes('github')) || waits.length === 1);
  await Promise.all(waits);
  const edit = discordCalls(deps)[0];
  ok('the real answer edits @original', edit && edit.method === 'PATCH' && edit.url.endsWith('/webhooks/app1/itok/messages/@original'), edit && edit.url);
  ok('mentions are disabled on replies', payloadOf(edit).allowed_mentions && payloadOf(edit).allowed_mentions.parse.length === 0);

  const failing = { ...makeDeps(DATA, VIEW) };
  failing.fetch = async (url, init) => { failing.calls.push({ url, method: (init && init.method) || 'GET', init }); if (url.includes('github')) return new Response('bad', { status: 401 }); return new Response('{}', { status: 200 }); };
  await run(cmd('status'), failing);
  const errEdit = discordCalls(failing)[0];
  ok('a GitHub failure is reported in the reply, not swallowed', errEdit && /GIST_TOKEN/.test(payloadOf(errEdit).content), errEdit && payloadOf(errEdit).content);
}

/* ---------- commands ---------- */
console.log('=== COMMAND OUTPUT ===');
{
  const st = core.statusMessage(VIEW, DATA, NOW).embeds[0];
  const f = (n) => (st.fields.find((x) => x.name === n) || {}).value || '';
  ok('status: readiness from the snapshot', /HIGH · 72% \(WHOOP\)/.test(f('Recovery')), f('Recovery'));
  ok('status: streak', f('Streak') === '4 days');
  ok('status: today uses the day name', f('Today') === 'D2 Push', f('Today'));
  ok('status: upcoming lists rest days as Rest', /09-12` Rest/.test(f('Next up')), f('Next up'));
  ok('status: brief shown only when dated the snapshot day', /Recovery high/.test(f('Daily brief')));
  const stale = core.statusMessage({ ...VIEW, generatedAt: NOW - 20 * 3600000 }, DATA, NOW).embeds[0];
  ok('status: a >12h-old snapshot says stale', /stale/.test(stale.description) && !/stale/.test(st.description));
  const yesterdayBrief = core.statusMessage(VIEW, { ...DATA, agents: { ...DATA.agents, brief: { text: 'old', date: '2026-09-09' } } }, NOW).embeds[0];
  ok('status: yesterday\'s brief is not shown as today\'s', !yesterdayBrief.fields.some((x) => x.name === 'Daily brief'));
  ok('status: no snapshot yet says so', /open the app/.test(core.statusMessage(null, DATA, NOW).embeds[0].description));

  const wk = core.weekMessage(VIEW, NOW).embeds[0].description;
  ok('week: status squares follow the snapshot', /🟩 `Chest\s+12 sets/.test(wk) && /🟥 `Hamstrings\s+3.5 sets/.test(wk), wk);

  const pr = core.proposalsMessage(DATA);
  ok('proposals: only pending', pr.embeds.length === 1 && /Progress bench/.test(pr.embeds[0].title));
  ok('proposals: footer says approve in the app', /approve or reject in the app/.test(pr.embeds[0].footer.text));
  ok('proposals: @everyone in model text is defused', !/@everyone/.test(pr.embeds[0].description), pr.embeds[0].description);

  const prs = core.prMessage(DATA, 10).embeds[0].description.split('\n');
  ok('pr: newest first', /2026-09-01/.test(prs[0]) && /2026-07-10/.test(prs[1]), prs.join(' / '));

  const logs = core.logMessages(DATA, 'DELTA', 5);
  // Parts are split at whitespace, so rejoin with a space to read the entry back.
  const allText = logs.flatMap((m) => m.embeds).map((e) => e.description).join(' ');
  ok('log: filters to the agent', !/ECHO note/.test(allText) && /Short DELTA note/.test(allText));
  ok('log: a long entry is NOT trimmed -- every word survives', (allText.match(/Paragraph of DELTA reasoning\./g) || []).length === 300);
  ok('log: every embed within 4096', logs.flatMap((m) => m.embeds).every((e) => e.description.length <= 4096));
  ok('log: every message within the 6000 total and 10 embeds',
    logs.every((m) => m.embeds.length <= 10 && m.embeds.reduce((s, e) => s + (e.title || '').length + e.description.length + ((e.footer && e.footer.text) || '').length, 0) <= 6000));
  ok('log: long entry split into numbered parts', logs.flatMap((m) => m.embeds).some((e) => e.footer && /part 1\/\d/.test(e.footer.text)));

  // Via the handler: a multi-message log edits @original then POSTs follow-ups.
  const huge = { ...DATA, agents: { ...DATA.agents, log: Array.from({ length: 6 }, (_, i) => ({ agent: 'zulu', text: ('Z' + i + ' words ').repeat(700), at: '2026-09-10T02:00:00Z' })) } };
  const dl = makeDeps(huge, VIEW);
  await run(cmd('log', [{ name: 'agent', value: 'zulu' }, { name: 'count', value: 6 }]), dl);
  const dc = discordCalls(dl);
  ok('log: overflow goes out as follow-up messages', dc.length > 1 && dc[0].method === 'PATCH' && dc.slice(1).every((c) => c.method === 'POST' && c.url.endsWith('/webhooks/app1/itok')), dc.map((c) => c.method).join(','));
}

/* ---------- V5 stage 11: standards, desk, plan, away ---------- */
console.log('=== V5 COMMANDS: THE APP\'S OWN SNAPSHOT, READ ONLY ===');
{
  const st = core.standardsMessage(VIEW, NOW).embeds[0];
  const names = st.fields.map((f) => f.name);
  ok('standards: five rows, each its icon, label and word, in the app\'s order', names.length === 5 && names[0] === '✖ Bulk pace · Off standard' && names[2] === '▲ Lifts · Slipping' && names[3] === '‖ Intake · Held', JSON.stringify(names));
  ok('standards: a level is never named by its colour', !/\b(red|amber|green)\b/i.test(JSON.stringify(st.fields)));
  ok('standards: the reason, the plan in motion, the hold and the exit are carried', /Two losing weeks/.test(st.fields[0].value) && /Clears when: Two weeks/.test(st.fields[0].value) &&
    /Plan in motion: a reset approved Nov 8/.test(st.fields[2].value) && /Held until Sep 20/.test(st.fields[3].value));
  ok('standards: the embed takes the worst level\'s colour', st.color === core.COLORS.red);
  ok('standards: @everyone in a reason is defused', !/@everyone/.test(st.fields[0].value), st.fields[0].value);
  const quiet = core.standardsMessage({ ...VIEW, standards: { rows: VIEW.standards.rows.map((r) => ({ ...r, lvl: 'ok' })) } }, NOW).embeds[0];
  ok('standards: nothing flagged is the good colour, not the warning one', quiet.color === core.COLORS.cyan);
  const off = core.standardsMessage({ ...VIEW, standards: undefined }, NOW).embeds[0];
  ok('standards: switched off in the app is said, not shown as an empty clean card', /not in the snapshot/.test(off.description) && !off.fields, off.description);
  ok('standards: no snapshot yet says so', /open the app/.test(core.standardsMessage(null, NOW).embeds[0].description));

  const dk = core.deskMessage(VIEW, NOW);
  const dEmb = Array.isArray(dk) ? dk.flatMap((m) => m.embeds) : dk.embeds;
  ok('desk: the analysts first, worst colour, each with its word and since', dEmb[0].title === 'Desk — analysts' && dEmb[0].color === core.COLORS.red && /✖ \*\*BRAVO\*\* · Losing weight \(since Nov 2\)/.test(dEmb[0].description) && /▲ \*\*ALPHA\*\* · Slowing/.test(dEmb[0].description), dEmb[0].description);
  ok('desk: watches with their state, a broken one said as broken', dEmb[1].title === 'Watches' && /🔔 Bench top set below 185 lb — Fired Sep 9/.test(dEmb[1].description) && /⚠️ Bodyweight below 160 lb — It could not be read\./.test(dEmb[1].description));
  ok('desk: a coach post in the coach\'s colour, its code fence defused', dEmb[2].color === core.COLORS.amber && /DELTA · Bench/.test(dEmb[2].title) && !/```/.test(dEmb[2].description));
  const calm = core.deskMessage({ ...VIEW, desk: { analysts: [], steady: 8, watches: [], posts: [] } }, NOW);
  ok('desk: a quiet Desk says so, and adds no empty watch card', calm.embeds.length === 1 && /Nothing flagged/.test(calm.embeds[0].description) && /8 analysts steady/.test(calm.embeds[0].description));
  ok('desk: off is said', /not in the snapshot/.test(core.deskMessage({ ...VIEW, desk: undefined }, NOW).embeds[0].description));

  const pl = core.planMessage(VIEW, NOW);
  const pEmb = Array.isArray(pl) ? pl.flatMap((m) => m.embeds) : pl.embeds;
  ok('plan: this week, each priority with the app\'s verdict, in ZULU\'s colour when ZULU wrote it', /This week · week of 2026-09-07/.test(pEmb[0].title) && pEmb[0].color === core.COLORS.zulu &&
    pEmb[0].fields[0].name === '✓ Showing up: 4 sessions logged' && pEmb[0].fields[0].value === 'Met · 4 of 4' && /written by ZULU/.test(pEmb[0].footer.text) && /1 of 2 met/.test(pEmb[0].footer.text));
  ok('plan: last week too, set by him', /Last week · week of 2026-08-31/.test(pEmb[1].title) && /set by you/.test(pEmb[1].footer.text) && /Missed · 2 of 5/.test(pEmb[1].fields[0].value));
  const none = core.planMessage({ ...VIEW, plan: { now: null, last: null, suggest: ['4 sessions logged', 'Calories at or over target on 5 days'] } }, NOW);
  ok('plan: no plan this week shows the app\'s suggestion and where to set it', /No plan for this week/.test(none.embeds[0].description) && /• 4 sessions logged/.test(none.embeds[0].description) && /on the Desk in the app/.test(none.embeds[0].description));
  ok('plan: off is said', /not in the snapshot/.test(core.planMessage({ ...VIEW, plan: undefined }, NOW).embeds[0].description));

  const aw = core.awayMessage(VIEW, NOW).embeds[0];
  ok('away: each block with its span, days, gym and what it holds', /• Away · Sep 11 to Sep 15 \(5 days\) · hotel gym/.test(aw.description) && /Held: Showing up and Bulk pace/.test(aw.description) && /not misses/.test(aw.description), aw.description);
  const nowBlock = core.awayMessage({ ...VIEW, away: { blocks: [{ ...VIEW.away.blocks[0], now: true, days: 1, gym: 'none' }] } }, NOW).embeds[0];
  ok('away: a block in force says Now; one day is a day; no gym says nothing', /‖ \*\*Now\*\*/.test(nowBlock.description) && /\(1 day\)/.test(nowBlock.description) && !/none gym/.test(nowBlock.description));
  ok('away: nothing coming up says so', /No trip, sick days or exams/.test(core.awayMessage({ ...VIEW, away: { blocks: [] } }, NOW).embeds[0].description));
  ok('away: off is said', /not in the snapshot/.test(core.awayMessage({ ...VIEW, away: undefined }, NOW).embeds[0].description));

  // Through the handler: each command edits @original with the right card.
  for (const [n, re] of [['standards', /Standards/], ['desk', /Desk — analysts/], ['plan', /Plan|This week/], ['away', /Time away/]]) {
    const d = makeDeps(DATA, VIEW);
    await run(cmd(n), d);
    const e = discordCalls(d)[0];
    ok('handler: /ironhub ' + n + ' answers with its card', e && e.method === 'PATCH' && re.test(JSON.stringify(payloadOf(e).embeds)), e && JSON.stringify(payloadOf(e)).slice(0, 200));
  }
  // The registry carries the four, read-only words only.
  const reg = fs.readFileSync(path.join(here, 'register-commands.js'), 'utf8');
  ok('register: the four commands are registered', ['standards', 'desk', 'plan', 'away'].every((n) => reg.indexOf("name: '" + n + "'") >= 0));
  ok('the four never read the raw data file: only the snapshot', !/standardsMessage\([^)]*g\.data|deskMessage\([^)]*g\.data|planMessage\([^)]*g\.data|awayMessage\([^)]*g\.data/.test(fs.readFileSync(path.join(SRC, 'app.js'), 'utf8')));
}

/* ---------- compare ---------- */
console.log('=== COMPARE ===');
{
  const then = core.findSession(DATA, 'a');
  const whole = core.compareSessions(DATA, then, 'session');
  ok('compare/session: against the most recent SAME-DAY session by date, not array order', whole.now.id === 'c', whole.now && whole.now.id);
  ok('compare/session: not against a newer session on a different day', whole.now.day === 'D2');
  const bench = whole.rows.find((r) => r.name === 'Barbell Bench Press');
  ok('compare/session: best set by e1RM, not heaviest weight or first set', bench.then.best.w === 145 && bench.then.best.r === 12 && bench.now.best.w === 175 && bench.now.best.r === 5,
    JSON.stringify(bench));
  ok('compare/session: volume is sum of w×r', bench.then.vol === 155 * 8 + 155 * 7 + 145 * 12 && bench.now.vol === 180 * 1 + 175 * 5 + 170 * 6);
  ok('compare/session: exercises on only one side are kept', whole.rows.some((r) => r.name === 'Cable Fly' && !r.now) && whole.rows.some((r) => r.name === 'Dips' && !r.then));

  const ex = core.compareSessions(DATA, then, 'exercise', 'Barbell Bench Press');
  ok('compare/exercise: against the most recent session with that lift on ANY day', ex.now.id === 'd', ex.now && ex.now.id);
  const latest = core.compareSessions(DATA, core.findSession(DATA, 'c'), 'session');
  ok('compare: picking the newest session compares against the one before it', latest.now.id === 'b', latest.now && latest.now.id);
  ok('compare/exercise: a lift missing from the picked session is an error', !!core.compareSessions(DATA, then, 'exercise', 'Dips').error);
  const msg = core.compareMessage(VIEW, whole).embeds[0];
  const bf = msg.fields.find((x) => x.name === 'Barbell Bench Press').value;
  const e1 = (w, r) => w * (1 + r / 30);
  ok('compare: message shows the e1RM delta', bf.includes('e1RM +' + Math.round((e1(175, 5) - e1(145, 12)) * 10) / 10), bf);
  ok('compare: message says how far apart', /91 days apart/.test(msg.description), msg.description);

  const ch = core.sessionChoices(DATA, VIEW, '');
  ok('autocomplete: sessions newest first', ch[0].value === 'd' && ch[ch.length - 1].value === 'a', ch.map((c) => c.value).join(','));
  ok('autocomplete: label has date and day name', ch[0].name.startsWith('2026-09-05 · D4 Upper'), ch[0].name);
  ok('autocomplete: filters by typed day key', core.sessionChoices(DATA, VIEW, 'd2').every((c) => /D2/.test(c.name)) && core.sessionChoices(DATA, VIEW, 'd2').length === 3);
  ok('autocomplete: filters by typed month', core.sessionChoices(DATA, VIEW, '2026-06').map((c) => c.value).join() === 'a');
  const many = { logs: Array.from({ length: 60 }, (_, i) => ({ date: '2026-01-' + String(1 + (i % 28)).padStart(2, '0'), day: 'D1', entries: [] })) };
  ok('autocomplete: capped at 25 choices', core.sessionChoices(many, VIEW, '').length === 25);
  const idless = core.sessionChoices(many, VIEW, '')[0].value;
  ok('autocomplete: id-less logs still resolve back to a session', !!core.findSession(many, idless));

  // Through the handler, including autocomplete narrowing exercise choices to the picked session.
  const deps = makeDeps(DATA, VIEW);
  const acRes = await run(JSON.stringify({ type: 4, member: { user: { id: OWNER } }, data: { name: 'ironhub', options: [{ type: 1, name: 'compare', options: [
    { name: 'session', value: 'a' }, { name: 'scope', value: 'exercise' }, { name: 'exercise', value: '', focused: true }] }] } }), deps);
  const acj = await acRes.json();
  ok('autocomplete (handler): exercise choices come from the picked session', acj.type === 8 && acj.data.choices.map((c) => c.value).join() === 'Barbell Bench Press,Cable Fly', JSON.stringify(acj));
  await run(cmd('compare', [{ name: 'session', value: 'a' }, { name: 'scope', value: 'exercise' }]), deps);
  ok('compare (handler): exercise scope without an exercise explains itself', /needs the `exercise`/.test(payloadOf(discordCalls(deps).pop()).content));
}

/* ---------- chart ---------- */
console.log('=== CHART ===');
{
  const deps = makeDeps(DATA, VIEW);
  await run(cmd('chart', [{ name: 'exercise', value: 'Barbell Bench Press' }]), deps);
  const c = discordCalls(deps)[0];
  ok('chart: sent as multipart with the PNG attached', c && typeof c.init.body !== 'string' && c.init.body.get('files[0]') && c.init.body.get('files[0]').size === 4);
  const p = payloadOf(c);
  ok('chart: embed points at the attachment', p.embeds[0].image.url === 'attachment://chart.png' && p.attachments[0].filename === 'chart.png');
  ok('chart: the SVG plots the snapshot series', /204\.2 lb/.test(deps.svg) && (deps.svg.match(/<circle/g) || []).length === 3, deps.svg.slice(0, 200));
  ok('chart: best point highlighted', (deps.svg.match(/r="6"/g) || []).length === 1);
  // VIEW has a 5-week gap between its 2nd and 3rd points: spaced by date, the middle point sits well left of centre.
  const cx = [...deps.svg.matchAll(/<circle cx="([\d.]+)"/g)].map((m) => +m[1]);
  ok('chart: points are spaced by date, so a gap in training shows as a gap', cx.length === 3 && (cx[1] - cx[0]) < (cx[2] - cx[1]) * 0.7, cx.join(','));
  ok('chart: subtitle says how many weeks were actually logged', /3 of 14 weeks logged/.test(deps.svg));
  const d2 = makeDeps(DATA, VIEW);
  await run(cmd('chart', [{ name: 'exercise', value: 'Trap Bar Deadlift' }]), d2);
  const miss = discordCalls(d2)[0];
  ok('chart: unknown lift gets a message, not a render', typeof miss.init.body === 'string' && /No chart data/.test(payloadOf(miss).content) && !d2.svg);
  const d3 = makeDeps(DATA, null);
  await run(cmd('chart', [{ name: 'exercise', value: 'Barbell Bench Press' }]), d3);
  ok('chart: a gist without a snapshot (older build) degrades to a message', /No chart data/.test(payloadOf(discordCalls(d3)[0]).content));
  const svg1 = chartSVG('X & <Y>', [['2026-01-05', 100]]);
  ok('chart: single point and XML-hostile names do not break the SVG', /X &amp; &lt;Y&gt;/.test(svg1) && !/NaN/.test(svg1));

  // The real renderer, when the WASM is installed.
  try {
    const { initWasm, Resvg } = await import('@resvg/resvg-wasm');
    await initWasm(fs.readFileSync(path.join(here, 'node_modules/@resvg/resvg-wasm/index_bg.wasm')));
    const png = new Resvg(chartSVG('Barbell Bench Press', VIEW.charts['Barbell Bench Press']), { fitTo: { mode: 'width', value: 900 } }).render().asPng();
    ok('chart: resvg turns the SVG into a real PNG', png[0] === 0x89 && png[1] === 0x50 && png[2] === 0x4e && png[3] === 0x47 && png.length > 2000, png.length);
  } catch (e) {
    ok('chart: resvg available (run npm install in discord/)', false, e.message);
  }
}

/* ---------- alerts ---------- */
console.log('=== ALERTS ===');
{
  const env = makeEnv();
  const deps = makeDeps(DATA, VIEW);
  const first = await app.runAlerts(env, deps);
  ok('alerts: first run posts nothing', first.posted === 0 && discordCalls(deps).length === 0);
  ok('alerts: ...but records the watermark', !!env.ALERTS._m.get('alerts:seen:v1'));

  let puts = 0; const realPut = env.ALERTS.put; env.ALERTS.put = async (k, v) => { puts++; return realPut.call(env.ALERTS, k, v); };
  const quiet = await app.runAlerts(env, makeDeps(DATA, VIEW));
  ok('alerts: nothing new -> no post and no KV write', quiet.posted === 0 && puts === 0);

  const next = JSON.parse(JSON.stringify(DATA));
  next.prHistory.push({ exercise: 'Barbell Back Squat', weight: 225, reps: 5, e1rm: 262.5, prev: 255, gain: 7.5, date: '2026-09-11', t: 3 });
  next.invest.flags.push({ id: 'f2', status: 'active', severity: 'red', title: 'Bodyweight dropping', findings: ['-1 lb/wk'] });
  next.agents.proposals.unshift({ id: 'p2', agent: 'echo', title: 'Set calories to 3200', status: 'pending' });
  next.agents.brief = { text: 'Legs today.', date: '2026-09-11' };
  const d2 = makeDeps(next, VIEW);
  await app.runAlerts(env, d2);
  const posts = discordCalls(d2);
  const to = (id) => posts.filter((c) => c.url.includes('/webhooks/' + id + '/')).map((c) => JSON.stringify(payloadOf(c))).join('');
  const prsText = to('10'), alertsText = to('20'), briefText = to('30');
  ok('alerts: one post per channel, each to its own webhook with wait=true',
    posts.length === 3 && posts.every((c) => c.method === 'POST' && c.url.endsWith('?wait=true')) &&
    ['10/prs', '20/alerts', '30/brief'].every((h) => posts.some((c) => c.url.includes(h))), posts.map((c) => c.url).join());
  ok('alerts: #prs gets the new PR, and the old one is not re-posted', /Barbell Back Squat/.test(prsText) && !/198/.test(prsText), prsText.slice(0, 300));
  ok('alerts: #prs gets ONLY PRs', !/Bodyweight dropping|Set calories|Legs today/.test(prsText));
  ok('alerts: #alerts gets the new flag', /WARNING · Bodyweight dropping/.test(alertsText));
  ok('alerts: #alerts gets the new proposal, not the pre-existing one', /Set calories to 3200/.test(alertsText) && !/Progress bench/.test(alertsText));
  ok('alerts: #alerts does not re-post the pre-existing flag', !/Bench stalling/.test(alertsText));
  ok('alerts: #alerts gets ONLY flags and proposals', !/Barbell Back Squat|Legs today/.test(alertsText));
  ok('alerts: #daily-brief gets the new brief and nothing else', /Daily brief · 2026-09-11/.test(briefText) && /Legs today/.test(briefText) && !/Back Squat|Bodyweight|calories/.test(briefText));
  ok('alerts: mentions disabled on every webhook post', posts.every((c) => payloadOf(c).allowed_mentions.parse.length === 0));

  const again = makeDeps(next, VIEW);
  await app.runAlerts(env, again);
  ok('alerts: the same items never post twice', discordCalls(again).length === 0);

  // One channel failing must retry THAT channel only. With a shared watermark the retry would
  // re-post the PR that already went out fine.
  const next2 = JSON.parse(JSON.stringify(next));
  next2.prHistory.push({ exercise: 'Barbell Bench Press', weight: 180, reps: 5, e1rm: 210, gain: 5.8, date: '2026-09-12', t: 4 });
  next2.invest.flags.push({ id: 'f3', status: 'active', severity: 'yellow', title: 'Quads light', findings: ['4 sets'] });
  let threw = false;
  await app.runAlerts(env, makeDeps(next2, VIEW, { discordFail: '/webhooks/20/' })).catch(() => { threw = true; });
  ok('alerts: a failed channel surfaces as an error (visible in wrangler tail)', threw);
  const retry = makeDeps(next2, VIEW);
  await app.runAlerts(env, retry);
  const rc = discordCalls(retry);
  ok('alerts: the failed #alerts post is retried next tick', rc.some((c) => c.url.includes('/webhooks/20/') && /Quads light/.test(JSON.stringify(payloadOf(c)))), rc.map((c) => c.url).join());
  ok('alerts: ...and the #prs post that succeeded is NOT posted again', !rc.some((c) => c.url.includes('/webhooks/10/')), rc.map((c) => c.url).join());

  // An unset webhook switches that channel off: nothing posts, but its items are marked seen,
  // so adding the webhook later does not dump the backlog into the new channel.
  const envOff = makeEnv({ WEBHOOK_BRIEF: '' });
  await app.runAlerts(envOff, makeDeps(DATA, VIEW));
  const dOff = makeDeps(next, VIEW);
  const offRes = await app.runAlerts(envOff, dOff);
  ok('alerts: an unset webhook posts nothing to that channel, others still post',
    !discordCalls(dOff).some((c) => /brief/.test(c.url)) && discordCalls(dOff).some((c) => /prs/.test(c.url)) && offRes.disabled.join() === 'brief');
  envOff.WEBHOOK_BRIEF = 'https://discord.com/api/webhooks/30/brief';
  const dOn = makeDeps(next, VIEW);
  await app.runAlerts(envOff, dOn);
  ok('alerts: turning a channel on later does not post its backlog', discordCalls(dOn).length === 0, discordCalls(dOn).map((c) => c.url).join());

  const noHook = await app.runAlerts(makeEnv({ WEBHOOK_PRS: '', WEBHOOK_ALERTS: '', WEBHOOK_BRIEF: '' }), makeDeps(DATA, VIEW));
  ok('alerts: no webhooks configured is a clean no-op', noHook.posted === 0);


  /* ---- the weekly letter ----
     Its channel was added long after the first alert run, so prevSeen.init is already true and the
     init flood guard does not cover it. Simulate exactly that: a KV watermark from before the
     letter existed, with a letter sitting in state. */
  const envL = makeEnv();
  const withLetter = JSON.parse(JSON.stringify(DATA));
  withLetter.agents.letter = { text: 'A long quiet week, and the bar still moved.', at: '2026-09-06T21:30:00Z', week: '2026-09-06' };
  envL.ALERTS._m.set('alerts:seen:v1', JSON.stringify({
    init: true, prs: core.alertKeys(withLetter).prs, flags: core.alertKeys(withLetter).flags,
    proposals: core.alertKeys(withLetter).proposals, brief: '2026-09-10'
  }));
  const dL0 = makeDeps(withLetter, VIEW);
  const rL0 = await app.runAlerts(envL, dL0);
  ok('letter: a channel added after the first run does not post its backlog',
    discordCalls(dL0).length === 0 && rL0.posted === 0, discordCalls(dL0).map((c) => c.url).join());
  ok('letter: ...but it does adopt the watermark, or it would deadlock and never post at all',
    JSON.parse(envL.ALERTS._m.get('alerts:seen:v1')).letter === '2026-09-06T21:30:00Z');

  // Now a genuinely new letter must go out, to its own channel and nowhere else.
  const nextL = JSON.parse(JSON.stringify(withLetter));
  nextL.agents.letter = { text: 'Second week. Squat finally moved.', at: '2026-09-13T21:30:00Z', week: '2026-09-13' };
  const dL1 = makeDeps(nextL, VIEW);
  await app.runAlerts(envL, dL1);
  const lPosts = discordCalls(dL1);
  const lText = lPosts.filter((c) => c.url.includes('/webhooks/40/')).map((c) => JSON.stringify(payloadOf(c))).join('');
  ok('letter: a new letter posts to the letter channel', /Squat finally moved/.test(lText), lText.slice(0, 200));
  ok('letter: ...titled as a weekly letter, not a brief', /Weekly letter/.test(lText) && !/Daily brief/.test(lText));
  ok('letter: it goes ONLY to its own channel',
    lPosts.every((c) => c.url.includes('/webhooks/40/')), lPosts.map((c) => c.url).join());
  ok('letter: mentions are disabled on it too', lPosts.every((c) => payloadOf(c).allowed_mentions.parse.length === 0));

  const dL2 = makeDeps(nextL, VIEW);
  await app.runAlerts(envL, dL2);
  ok('letter: the same letter never posts twice', discordCalls(dL2).length === 0);

  /* A rewritten letter for the SAME Sunday must still go out -- which is why the watermark is the
     letter's 'at', not its 'week'. S.agents.letter is replaced in place, so 'week' would not move. */
  const reL = JSON.parse(JSON.stringify(nextL));
  reL.agents.letter = { text: 'Second week, rewritten.', at: '2026-09-13T22:10:00Z', week: '2026-09-13' };
  const dL3 = makeDeps(reL, VIEW);
  await app.runAlerts(envL, dL3);
  ok('letter: a letter rewritten for the same week still posts',
    /rewritten/.test(discordCalls(dL3).map((c) => JSON.stringify(payloadOf(c))).join('')),
    discordCalls(dL3).map((c) => c.url).join());

  // A letter failing must not hold back the daily brief, and vice versa.
  const bothNew = JSON.parse(JSON.stringify(reL));
  bothNew.agents.letter = { text: 'Third week.', at: '2026-09-20T21:30:00Z', week: '2026-09-20' };
  bothNew.agents.brief = { text: 'Sunday. Rest.', date: '2026-09-20', at: '2026-09-20T11:00:00Z' };
  let lThrew = false;
  await app.runAlerts(envL, makeDeps(bothNew, VIEW, { discordFail: '/webhooks/40/' })).catch(() => { lThrew = true; });
  ok('letter: a failed letter post surfaces as an error', lThrew);
  const dL4 = makeDeps(bothNew, VIEW);
  await app.runAlerts(envL, dL4);
  const retryText = discordCalls(dL4).map((c) => JSON.stringify(payloadOf(c))).join('');
  ok('letter: the failed letter retries next tick', /Third week/.test(retryText));
  ok('letter: ...and the brief that went out alongside it is NOT posted twice',
    !/Sunday. Rest/.test(retryText), retryText.slice(0, 200));

  // Alerts must read fresh, not from the 60s command cache.
  const env3 = makeEnv(); const d5 = makeDeps(DATA, VIEW);
  await app.runAlerts(env3, d5); await app.runAlerts(env3, d5);
  ok('alerts: every run re-reads the gist', d5.calls.filter((c) => c.url.includes('api.github.com/gists')).length === 2);
}

/* ---------- V7: the ops channels ---------- */
console.log('=== OPS ALERTS ===');
{
  const H = 3600000;
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const seenOf = (env) => JSON.parse(env.ALERTS._m.get('alerts:seen:v1'));
  // A deployment that has been running since before V7: the old watermark keys and none of the new ones.
  const oldMark = () => JSON.stringify(Object.assign({ init: true }, core.alertKeys(DATA)));
  const running = (extra) => { const e = makeEnv(extra); e.ALERTS._m.set('alerts:seen:v1', oldMark()); return e; };
  let puts;
  const counting = (env) => { puts = 0; const real = env.ALERTS.put; env.ALERTS.put = async (k, v) => { puts++; return real.call(env.ALERTS, k, v); }; };
  const go = async (env, view, at) => {
    const d = makeDeps(DATA, view);
    if (at) d.now = () => at;
    app._resetCache();                         // these runs move the clock both ways; a real cron never does
    await app.runAlerts(env, d);
    const posts = discordCalls(d);
    const hook = (n) => posts.filter((c) => c.url.includes('/webhooks/' + n + '/'));
    const text = (n) => hook(n).map((c) => JSON.stringify(payloadOf(c))).join('');
    const embeds = (n) => hook(n).flatMap((c) => payloadOf(c).embeds);
    return { d, posts, text, embeds };
  };

  const ev = (kind, subject, since, extra) => Object.assign({ kind, subject, key: kind + ':' + subject, since }, extra || {});
  const DIR = { build: '2026-09-13-v9z',
    agents: [{ id: 'zulu', name: 'ZULU', role: 'Lead: oversight and synthesis' }, { id: 'charlie', name: 'CHARLIE', role: 'Consistency, recovery, schedule and logistics' }],
    analysts: [{ name: 'HOTEL', lead: 'charlie', job: 'Consistency' }],
    switches: [{ key: 'standards', label: 'Standards', paid: false, on: true }, { key: 'engine2', label: 'Engine: learns @everyone', paid: false, on: false },
      { key: 'holds', label: 'Holds', paid: false, on: true }] };
  // The app's four sections, switched on and quiet.
  const QUIET = Object.assign(clone(VIEW), { health: { backup: { state: 'ok' }, clock: { state: 'ok' }, spend: { month: '2026-09', usd: 4.1, cap: 20 } },
    activity: { runs: [{ id: 'nrun1', day: '2026-09-09', by: 'server', agents: [{ id: 'delta', reported: true, requests: 1 }] }] },
    events: [ev('agent-missing', 'echo', '2026-09-09')], directory: DIR });
  const withEvents = (events, more) => Object.assign(clone(QUIET), { events }, more || {});

  /* ---- the silent first run of every new kind ---- */
  {
    const env = running();
    const first = await go(env, QUIET);
    ok('ops: a running deployment posts nothing the first time the sections appear', first.posts.length === 0, first.posts.map((c) => c.url).join());
    const s = seenOf(env);
    ok('ops: ...and records each new kind, so the next change does post', s.ops['agent-missing:echo'] === '2026-09-09' && s.activity[0] === 'nrun1' &&
      s.directory.build === '2026-09-13-v9z' && s.red && s.fired && s.stale === 0, JSON.stringify(s));
    counting(env);
    const again = await go(env, QUIET);
    ok('ops: a quiet run posts nothing and writes nothing', again.posts.length === 0 && puts === 0, puts);

    const fresh = makeEnv();
    const init = await go(fresh, withEvents([ev('backup-failing', 'phone', '2026-09-08')]));
    ok('ops: the very first run of all adopts the ops keys silently too', init.posts.length === 0 && seenOf(fresh).ops['backup-failing:phone'] === '2026-09-08');
  }

  /* ---- a deploy over an older Worker, long after its code was written ---- */
  {
    // The deployed Worker may predate stage 11 and V7: its record has the old keys and nothing else (not even `letter`),
    // and the snapshot it now reads already holds things of every new kind.
    const env = makeEnv();
    const mark = JSON.parse(oldMark()); delete mark.letter;
    env.ALERTS._m.set('alerts:seen:v1', JSON.stringify(mark));
    const flagged = withEvents([ev('standard-red', 'bulk', '2026-09-01'), ev('watch-fired', 'w1abc', '2026-09-02'), ev('backup-failing', 'phone', '2026-09-03'),
      ev('runner-error', 'agents', '2026-09-04'), ev('spend-cap', '2026-09', '2026-09-05'), ev('agent-missing', 'echo', '2026-09-06'), ev('fix-refused', 'night', '2026-09-07', { count: 4 })]);
    const later = flagged.generatedAt + 100 * H;               // and nothing pushed for 100 hours
    const first = await go(env, flagged, later);
    ok('gap: the first run after a deploy posts nothing at all, however much is already flagged', first.posts.length === 0, first.posts.map((c) => c.url).join() + ' ' + first.text('20') + first.text('50'));
    const s = seenOf(env);
    ok('gap: ...and records every new kind as seen', ['red', 'fired', 'ops', 'stale', 'activity', 'directory', 'letter'].every((k) => s[k] !== undefined) &&
      Object.keys(s.ops).length === 5 && s.red['standard-red:bulk'] && s.fired['watch-fired:w1abc'] && s.stale === flagged.generatedAt, JSON.stringify(s));
    const second = await go(env, flagged, later + 300000);
    ok('gap: ...so the next run posts nothing either', second.posts.length === 0, second.posts.map((c) => c.url).join());
    const then = await go(env, withEvents(flagged.events.concat([ev('standard-red', 'show', '2026-09-10')])), later + 600000);
    ok('gap: ...and only what turns up afterwards is posted', then.posts.length === 1 && then.embeds('20').length === 1 && /Showing up is off standard/.test(then.text('20')), then.posts.map((c) => c.url).join() + ' ' + then.text('20'));
  }

  /* ---- no section, no record ---- */
  {
    const env = running();
    await go(env, VIEW);
    const s = seenOf(env);
    ok('ops: a build with no sections stores nothing for them (so their first appearance is silent)', !('ops' in s) && !('red' in s) && !('activity' in s) && !('directory' in s), JSON.stringify(s));
    counting(env);
    await go(env, VIEW);
    ok('ops: ...and does not rewrite the watermark every five minutes', puts === 0, puts);
    const later = await go(env, withEvents([ev('backup-failing', 'phone', '2026-09-08'), ev('standard-red', 'bulk', '2026-09-08'), ev('watch-fired', 'w0abc', '2026-09-08')]));
    ok('ops: sections that appear later are adopted, not dumped', later.posts.length === 0, later.posts.map((c) => c.url).join());
    const nullSec = await go(env, withEvents(null, { events: null, activity: null, directory: null, health: null }));
    ok('ops: a section switched off leaves the record as it was', nullSec.posts.length === 0 && seenOf(env).ops['backup-failing:phone'] === '2026-09-08' && seenOf(env).activity[0] === 'nrun1', JSON.stringify(seenOf(env)));
  }

  /* ---- health events, and what counts as new ---- */
  {
    const env = running();
    await go(env, withEvents([]));                       // an empty list is a section: adopted
    const one = await go(env, withEvents([ev('agent-missing', 'echo', '2026-09-10', { note: 'SHOULD NOT SHOW', lift: 'Bench' }), ev('model-call', 'night', '2026-09-10', { status: 529 })]));
    const t = one.text('50');
    ok('ops: the first event after an empty list posts, to #system-health only', one.posts.length === 1 && one.embeds('50').length === 2, one.posts.map((c) => c.url).join());
    ok('ops: each says what happened, why it matters and the next step', /ECHO did not report/.test(t) && /not an all-clear/.test(t) && /→ Run the cycle again/.test(t) &&
      /nightly check call failed on 2026-09-10 \(HTTP 529\)/.test(t), t);
    ok('ops: nothing from the event is shown but its checked codes', !/SHOULD NOT SHOW|Bench/.test(t), t);
    ok('ops: the health line is under the post', /Backup: ok · Server clock: ok · \$4\.10 of \$20 this month/.test(one.embeds('50')[1].footer.text), JSON.stringify(one.embeds('50')[1].footer));
    const [e1, e2] = one.embeds('50'), snap = 'Snapshot <t:' + VIEW.generatedAt / 1000 + ':R>';
    ok('ops: ...with the snapshot\'s age and build, as status shows them, once per post', e2.description.endsWith('\n\n' + snap) && / · build 2026-09-13-v1$/.test(e2.footer.text) &&
      !/Snapshot/.test(e1.description) && !e1.footer, e2.description + ' | ' + e2.footer.text);
    ok('ops: mentions are off and the post waits', one.posts.every((c) => c.url.endsWith('?wait=true') && payloadOf(c).allowed_mentions.parse.length === 0));

    const same = await go(env, withEvents([ev('agent-missing', 'echo', '2026-09-10')]));
    ok('ops: a condition still true is not posted again', same.posts.length === 0, same.text('50'));
    const older = await go(env, withEvents([ev('agent-missing', 'echo', '2026-09-09')]));
    ok('ops: another device dating it earlier does not repost it', older.posts.length === 0, older.text('50'));
    await go(env, withEvents([]));
    const back = await go(env, withEvents([ev('agent-missing', 'echo', '2026-09-10')]));
    ok('ops: dropping out of one snapshot and back the same day does not repost', back.posts.length === 0);
    const next = await go(env, withEvents([ev('agent-missing', 'echo', '2026-09-11')], { health: null, build: 'latest @everyone' }));
    ok('ops: with the health section off the foot is the build alone, and a marker that does not parse is not shown', next.embeds('50')[0].footer.text === 'build ?', JSON.stringify(next.embeds('50')[0].footer));
    ok('ops: a later incident of the same key posts again', /ECHO did not report/.test(next.text('50')));

    const junk = await go(env, withEvents([ev('stale', 'push', '2026-09-11'), ev('made-up', 'x', '2026-09-11'), ev('agent-missing', 'bench-185', '2026-09-11'), ev('__proto__', 'x', '2026-09-11'),
      ev('toString', 'x', '2026-09-11'), null, 'text', ev('spend-80', '185', '2026-09-11'), ev('runner-error', 'agents', 'bench 185'), ev('clock-missed', 'server')]));
    ok('ops: an unknown kind, a subject that kind does not take, a missing or junk day, and a view claiming "stale" are all ignored', junk.posts.length === 0, junk.text('50'));

    const all = await go(env, withEvents([ev('backup-failing', 'computer', '2026-09-11', { count: 3 }), ev('backup-recovered', 'phone', '2026-09-11', { count: 1 }), ev('clock-missed', 'server', '2026-09-11'),
      ev('runner-error', 'agents', '2026-09-11'), ev('spend-80', '2026-09', '2026-09-11'), ev('spend-cap', '2026-09', '2026-09-11'), ev('fix-refused', 'night', '2026-09-11', { count: 2 })]));
    const at = all.text('50');
    ok('ops: every health kind posts to #system-health and nowhere else', all.embeds('50').length === 7 && all.posts.every((c) => c.url.includes('/webhooks/50/')), all.embeds('50').length);
    ok('ops: ...with its counts and subject', /computer could not back up its data \(3 tries since 2026-09-11\)/.test(at) && /phone is backing up again after 1 failed try/.test(at) &&
      /refused 2 proposed changes/.test(at) && /2026-09 has passed 80%/.test(at), at);
    ok('ops: severity is an icon as well as a colour', all.embeds('50')[0].title.startsWith('🚨 ') && all.embeds('50')[0].color === core.COLORS.red && all.embeds('50')[4].title.startsWith('⚠️ '));
  }

  /* ---- a Standard turning red and a watch firing go to #alerts ---- */
  {
    const env = running();
    await go(env, withEvents([]));
    const r = await go(env, withEvents([ev('standard-red', 'bulk', '2026-09-10'), ev('watch-fired', 'w1abc', '2026-09-09')]));
    const t = r.text('20');
    ok('ops: both go to #alerts and not to #system-health', r.posts.length === 1 && r.posts[0].url.includes('/webhooks/20/') && r.embeds('20').length === 2, r.posts.map((c) => c.url).join());
    ok('ops: the Standard carries the app\'s reason and what clears it, mentions defused', /Bulk pace is off standard/.test(t) && /Two losing weeks/.test(t) && /Clears when: Two weeks/.test(t) && !/@everyone/.test(t), t);
    ok('ops: the watch carries the app\'s text for the fired one only', /Bench top set below 185 lb — Fired Sep 9/.test(t) && !/Bodyweight below 160/.test(t), t);
    const bare = await go(env, withEvents([ev('standard-red', 'show', '2026-09-10'), ev('watch-fired', 'w2abc', '2026-09-10')], { standards: null, desk: null }));
    ok('ops: with those sections off the posts still say what happened', /Showing up standard is off/.test(bare.text('20')) && /A watch you set crossed its line/.test(bare.text('20')), bare.text('20'));

    // A proposal posting while the events section is off must not wipe the ops record.
    const data2 = clone(DATA); data2.agents.proposals.unshift({ id: 'p9', agent: 'delta', title: 'New one', status: 'pending' });
    const d = makeDeps(data2, withEvents(null));
    await app.runAlerts(env, d);
    ok('ops: a post on the same channel keeps the record of an absent section', discordCalls(d).length === 1 && seenOf(env).red['standard-red:bulk'] === '2026-09-10', JSON.stringify(seenOf(env)));
  }

  /* ---- unset and failing webhooks ---- */
  {
    const env = running({ WEBHOOK_HEALTH: '' });
    await go(env, withEvents([]));
    const off = await go(env, withEvents([ev('runner-error', 'agents', '2026-09-10')]));
    ok('ops: an unset webhook posts nothing', off.posts.length === 0);
    env.WEBHOOK_HEALTH = 'https://discord.com/api/webhooks/50/health';
    const on = await go(env, withEvents([ev('runner-error', 'agents', '2026-09-10')]));
    ok('ops: ...and its items are marked seen, so adding it later posts no backlog', on.posts.length === 0, on.text('50'));

    const env2 = running();
    await go(env2, withEvents([]));
    const bad = makeDeps(DATA, withEvents([ev('runner-error', 'agents', '2026-09-10'), ev('standard-red', 'lifts', '2026-09-10')]), { discordFail: '/webhooks/50/' });
    let threw = false;
    await app.runAlerts(env2, bad).catch(() => { threw = true; });
    const retry = await go(env2, withEvents([ev('runner-error', 'agents', '2026-09-10'), ev('standard-red', 'lifts', '2026-09-10')]));
    ok('ops: a failed health post surfaces and retries', threw && /Server run failed/.test(retry.text('50')), retry.text('50'));
    ok('ops: ...without re-posting #alerts', retry.posts.every((c) => c.url.includes('/webhooks/50/')), retry.posts.map((c) => c.url).join());
  }

  /* ---- nothing backed up for 36 hours ---- */
  {
    const T = Date.parse('2026-09-10T12:00:00Z');
    const at = (generatedAt, writer) => Object.assign(clone(VIEW), { generatedAt }, writer ? { health: { writer } } : {});
    const env = running();
    await go(env, at(T), T + H);
    const early = await go(env, at(T), T + 35 * H);
    ok('stale: 35 hours is not 36', early.posts.length === 0);
    const late = await go(env, at(T), T + 37 * H);
    ok('stale: over 36 hours with no push posts to #system-health', /Nothing backed up for 36 hours/.test(late.text('50')) && late.text('50').includes('<t:' + T / 1000 + ':f>'), late.text('50'));
    ok('stale: ...saying how old the snapshot is and which build wrote it', late.text('50').includes('Snapshot <t:' + T / 1000 + ':R> — stale') && /build 2026-09-13-v1/.test(late.embeds('50')[0].footer.text), late.text('50'));
    const still = await go(env, at(T), T + 60 * H);
    ok('stale: once per quiet stretch', still.posts.length === 0);
    await go(env, at(T + 61 * H), T + 62 * H);
    const second = await go(env, at(T + 61 * H), T + 98 * H);
    ok('stale: a later quiet stretch posts again', /36 hours/.test(second.text('50')));

    const env2 = running();
    const first = await go(env2, at(T), T + 50 * H);
    const then = await go(env2, at(T), T + 51 * H);
    ok('stale: already quiet at deploy time is adopted silently', first.posts.length === 0 && then.posts.length === 0, then.text('50'));

    // The server pushes too: once the snapshot says who wrote it, a runner view does not count as the phone backing up.
    const env3 = running();
    await go(env3, at(T, 'device'), T + H);
    counting(env3);
    await go(env3, at(T + 600000, 'device'), T + H);
    ok('stale: the device time is not written for every push', puts === 0, puts);
    await go(env3, at(T + 2 * H, 'device'), T + 3 * H);
    ok('stale: ...but is kept to the hour', puts === 1 && seenOf(env3).devAt === T + 2 * H, puts + ' ' + seenOf(env3).devAt);
    const masked = await go(env3, at(T + 30 * H, 'server'), T + 39 * H);
    ok('stale: a server push does not hide a quiet phone', /36 hours/.test(masked.text('50')) && masked.text('50').includes('<t:' + (T + 2 * H) / 1000 + ':f>'), masked.text('50'));
    ok('stale: ...worded about devices, beside the server snapshot\'s own age', /No device has backed up since/.test(masked.text('50')) && !/Nothing has reached/.test(masked.text('50')) &&
      masked.text('50').includes('Snapshot <t:' + (T + 30 * H) / 1000 + ':R>') && /Nothing has reached the sync gist since/.test(late.text('50')), masked.text('50'));
    const again = await go(env3, at(T + 54 * H, 'server'), T + 60 * H);
    ok('stale: ...and is not reposted by the next server push', again.posts.length === 0);

    const env4 = running();
    await go(env4, at(T, 'device'), T + H);
    await go(env4, at(T + 1800000, 'device'), T + H);                        // inside the hour: not stored
    const p1 = await go(env4, at(T + 1800000, 'device'), T + 37 * H);
    const p2 = await go(env4, at(T + 30 * H, 'server'), T + 38 * H);
    ok('stale: the rounded stored time never reads as a new stretch', /36 hours/.test(p1.text('50')) && p2.posts.length === 0, p2.text('50'));

    const env5 = running();
    await go(env5, at(T, 'server'), T + H);
    const only = await go(env5, at(T + 30 * H, 'server'), T + 40 * H);
    ok('stale: with no device view ever seen, any push counts', only.posts.length === 0, only.text('50'));
    const quiet = await go(env5, at(T + 30 * H, 'server'), T + 70 * H);
    ok('stale: ...and a quiet stretch after one is still said', /36 hours/.test(quiet.text('50')), quiet.text('50'));

    // Another health post while still quiet must not make the stale notice new again.
    const env6 = running();
    const still6 = (events) => Object.assign(at(T), { events });
    await go(env6, still6([]), T + H);
    await go(env6, still6([]), T + 37 * H);
    await go(env6, still6([ev('runner-error', 'agents', '2026-09-10')]), T + 38 * H);
    const rep = await go(env6, still6([ev('runner-error', 'agents', '2026-09-10')]), T + 39 * H);
    ok('stale: another health post does not bring the notice back', rep.posts.length === 0 && seenOf(env6).stale === T, rep.text('50') + ' ' + seenOf(env6).stale);
  }

  /* ---- the activity digest ---- */
  {
    const env = running();
    await go(env, QUIET);
    const run2 = { id: 'nrun2', day: '2026-09-11', by: 'server', waiting: 2, agents: [
      { id: 'charlie', reported: true, requests: 1, refused: 0, notes: 1 }, { id: 'delta', reported: true, requests: 0, refused: 2 },
      { id: 'echo', reported: false }, { id: 'mallory', reported: true }] };
    const run3 = { id: 'nrun3', day: '2026-09-13', by: 'device', agents: [{ id: 'zulu', reported: true }] };
    const one = await go(env, withEvents([], { activity: { runs: [run2, QUIET.activity.runs[0]] } }));
    const e = one.embeds('60')[0] || {};
    ok('digest: a new check posts once, to #agent-activity', one.posts.length === 1 && one.embeds('60').length === 1 && e.title === '🤖 Check finished · 2026-09-11 · on the server', one.posts.map((c) => c.url).join() + ' ' + e.title);
    ok('digest: each agent with its counts, a missing one said, an unknown one left out', /\*\*CHARLIE\*\* reported · 1 request · 1 Desk note/.test(e.description) && /\*\*DELTA\*\* reported · 2 refused/.test(e.description) &&
      /\*\*ECHO\*\* did not report/.test(e.description) && !/mallory/i.test(e.description) && e.color === core.COLORS.amber && e.footer.text === '2 requests waiting on you', e.description);
    const flap = await go(env, withEvents([], { activity: { runs: [QUIET.activity.runs[0]] } }));
    const flap2 = await go(env, withEvents([], { activity: { runs: [run2] } }));
    ok('digest: a check already posted is not posted again, whichever device wrote the view', flap.posts.length === 0 && flap2.posts.length === 0);
    const two = await go(env, withEvents([], { activity: { runs: [{ ...run3, id: 'nrun4', day: '2026-09-15' }, run3, run2] } }));
    ok('digest: two missed checks post oldest first', two.embeds('60').length === 2 && /2026-09-13 · on a device/.test(two.embeds('60')[0].title) && /2026-09-15/.test(two.embeds('60')[1].title), two.embeds('60').map((x) => x.title).join());
  }

  /* ---- the directory ---- */
  {
    const env = running();
    await go(env, QUIET);
    const dir = (build, on) => ({ ...DIR, build, switches: DIR.switches.map((s) => ({ ...s, on: on.includes(s.key) })) });
    const flip = await go(env, withEvents([], { directory: dir('2026-09-13-v9z', ['standards', 'engine2']) }));
    const e = flip.embeds('70')[0] || {};
    ok('directory: a switch change posts to #system-directory', flip.posts.length === 1 && e.title === '🗂 System directory · build 2026-09-13-v9z', flip.posts.map((c) => c.url).join());
    ok('directory: ...says what went on and off, mentions defused', /Turned on: Engine: learns @​everyone\./.test(e.description) && /Turned off: Holds\./.test(e.description) && !/New build/.test(e.description), e.description);
    const names = (e.fields || []).map((f) => f.name);
    ok('directory: ...and carries the roster and what is on', names.join() === 'Coaches,Analysts,On now (2 of 3)' && /\*\*HOTEL\*\* Consistency \(CHARLIE\)/.test(e.fields[1].value), names.join());
    const same = await go(env, withEvents([], { directory: dir('2026-09-13-v9z', ['engine2', 'standards']) }));
    ok('directory: the same build and switches post nothing', same.posts.length === 0);
    const older = await go(env, withEvents([], { directory: dir('2026-09-12-v9a', ['standards']) }));
    ok('directory: a device still on an older build is ignored', older.posts.length === 0 && seenOf(env).directory.build === '2026-09-13-v9z', older.text('70'));
    const newer = await go(env, withEvents([], { directory: dir('2026-09-13-v10a', ['standards', 'engine2']) }));
    ok('directory: a new build posts (v10 is newer than v9)', /New build \(was 2026-09-13-v9z\)/.test(newer.text('70')) && !/Turned/.test(newer.text('70')), newer.text('70'));
    const junk = await go(env, withEvents([], { directory: { ...DIR, build: 'latest' } }));
    ok('directory: a build marker that does not parse is ignored', junk.posts.length === 0 && seenOf(env).directory.build === '2026-09-13-v10a');

    const env2 = running();
    await go(env2, withEvents([], { directory: { ...DIR, build: 'latest' } }));
    const real = await go(env2, withEvents([]));
    ok('directory: ...and is never the thing a real build is compared with', real.posts.length === 0, real.text('70'));
  }

  /* ---- caps ---- */
  {
    const env = running();
    await go(env, withEvents([], { activity: { runs: [] } }));
    const many = Array.from({ length: 24 }, (_, i) => ev('watch-fired', 'wat' + (100 + i), '2026-09-10'));
    const run = (i) => ({ id: 'cap' + i, day: '2026-09-1' + i, by: 'server', agents: [] });
    const r = await go(env, withEvents(many, { activity: { runs: [run(4), run(3), run(2), run(1)] } }));
    ok('caps: at most 20 events are read from one snapshot', Object.keys(seenOf(env).fired).length === 20 && /20 watches fired/.test(r.text('20')), Object.keys(seenOf(env).fired).length);
    ok('caps: at most 3 checks from one snapshot', r.embeds('60').length === 3 && !/2026-09-11/.test(r.text('60')), r.embeds('60').length);
    for (let n = 0; n < 6; n++) await go(env, withEvents(Array.from({ length: 20 }, (_, i) => ev('watch-fired', 'more' + n + 'x' + (100 + i), '2026-09-10')), { activity: { runs: [run(n + '5'), run(n + '6'), run(n + '7')] } }));
    const s = seenOf(env);
    ok('caps: the record stays bounded, keeping the newest', Object.keys(s.fired).length === 80 && s.fired['watch-fired:more5x100'] && !s.fired['watch-fired:wat100'] && s.activity.length === 10 && s.activity[0] === 'cap55', Object.keys(s.fired).length + ' ' + s.activity.join());
  }

  ok('cmpBuild: date first, then number, then letters', core.cmpBuild('2026-12-22-v7h', '2026-12-22-v7g') > 0 && core.cmpBuild('2026-12-23-v1a', '2026-12-22-v9z') > 0 &&
    core.cmpBuild('2026-12-22-v7aa', '2026-12-22-v7z') > 0 && core.cmpBuild('2026-12-22-v7g', '2026-12-22-v7g') === 0);

  // Every ops path, and still nothing but GETs leaves except to Discord.
  {
    const env = running();
    await go(env, withEvents([]));
    const r = await go(env, withEvents([ev('runner-error', 'agents', '2026-09-10')], { activity: { runs: [{ id: 'nz', agents: [] }] } }), Date.parse('2026-09-20T00:00:00Z'));
    ok('ops: the ops run writes only to discord.com', r.posts.length >= 2 && r.d.calls.every((c) => c.method === 'GET' || c.url.startsWith('https://discord.com/')));
  }

  /* ---- what the app really produces (scripts/ops/make_fixtures.js): its own discordView() on made-up state ---- */
  {
    const FX = JSON.parse(fs.readFileSync(path.join(here, '..', 'scripts', 'ops', 'fixtures', 'app_views.json'), 'utf8'));
    const NOW = FX.views.quiet.view.generatedAt + H;
    const fx = (name) => clone(FX.views[name].view);
    const adopted = async () => { const env = running(); await go(env, fx('quiet'), NOW); return env; };
    const health = (r) => r.embeds('50');

    const sent = { 'store-failing': ['50', 'This device could not save'], 'backup-recovered': ['50', 'Backup recovered'], 'clock-missed': ['50', 'Server clock is not starting runs'],
      'runner-error': ['50', 'Server run failed'], 'clock-quiet': ['50', 'Server clock has gone quiet'], 'spend-80': ['50', 'API spend at 80% of the cap'], 'spend-cap': ['50', 'Monthly API cap reached'],
      'spend-day': ['50', 'Daily API limit reached'], 'fix-refused': ['50', 'Agent fixes refused'], 'agent-missing': ['50', 'ECHO did not report'], 'model-call-night': ['50', 'A model call failed'],
      'model-call-brief': ['50', 'A model call failed'], 'standard-red': ['20', 'Bulk pace is off standard'], 'watch-fired': ['20', 'A watch fired'], 'watch-broken': ['50', 'A watch could not be read'],
      unread: ['50', 'Could not check: brief, letter and review calls'] };
    for (const [name, [hook, title]] of Object.entries(sent)) {
      const env = await adopted();
      const r = await go(env, fx(name), NOW);
      const other = hook === '50' ? '20' : '50', got = r.embeds(hook).map((e) => e.title);
      ok('real app: ' + name + ' posts once, to its own channel', got.length === 1 && got[0].includes(title) && r.embeds(other).length === 0, got.join(' | ') + ' / ' + r.text(other));
      const again = await go(env, fx(name), NOW + 300000);
      ok('real app: ' + name + ' is not posted again while it stands', again.embeds(hook).length === 0, again.text(hook));
    }
    for (const name of ['quiet', 'auto-off', 'shape']) {
      const env = await adopted();
      const r = await go(env, fx(name), NOW);
      ok('real app: ' + name + ' raises no alert', r.embeds('50').length === 0 && r.embeds('20').length === 0, r.text('50') + r.text('20'));
    }
    /* The five conditions and four fields the app added for this side (v7r). A rebuild from a build that stops sending
       one must fail here, not go quiet. */
    for (const name of ['store-failing', 'clock-quiet', 'spend-day', 'watch-broken', 'unread'])
      ok('app sends: ' + name, fx(name).events.some((e) => e.kind === name && /^\d{4}-\d{2}-\d{2}$/.test(e.since)), JSON.stringify(fx(name).events));
    const hs = fx('spend-day').health;
    ok('app sends: today, the day\'s spend, the daily limit and the switch', hs.spend.day === '2026-12-22' && hs.spend.dayUsd === 2.35 && hs.spend.dayCap === 2 && hs.auto === true && fx('auto-off').health.auto === false, JSON.stringify(hs));
    ok('app sends: the automatic switch is never an event', fx('auto-off').events.length === 0, JSON.stringify(fx('auto-off').events));
    ok('real app: every scenario in the fixtures is expected here', Object.keys(FX.views).sort().join() === Object.keys(sent).concat('quiet', 'auto-off', 'shape').sort().join(), Object.keys(FX.views).join());

    /* ---- each new kind is adopted silently on a first run ---- */
    for (const name of ['store-failing', 'clock-quiet', 'spend-day', 'watch-broken', 'unread']) {
      for (const [how, env] of [['a deploy over an older Worker', running()], ['the very first run', makeEnv()]]) {
        const a = await go(env, fx(name), NOW), b = await go(env, fx(name), NOW + 300000);
        ok('first run: ' + name + ' on ' + how + ' posts nothing, then or after', a.posts.length === 0 && b.posts.length === 0 && Object.keys(seenOf(env).ops).length > 0,
          a.posts.concat(b.posts).map((c) => c.url).join() + ' ' + JSON.stringify(seenOf(env).ops));
      }
    }

    /* ---- a kind whose day moves with every snapshot ---- */
    {
      const day = (n) => '2026-12-' + (22 + n);
      const unread = (n) => { const v = fx('unread'); v.events = [ev('unread', 'calls', day(n))]; return v; };
      const env = await adopted();
      const d0 = await go(env, unread(0), NOW);
      const d1 = await go(env, unread(1), NOW), d2 = await go(env, unread(2), NOW), d3 = await go(env, unread(3), NOW);
      ok('unread: said once however many days running', health(d0).length === 1 && [d1, d2, d3].every((r) => r.posts.length === 0), [d1, d2, d3].map((r) => r.text('50')).join());
      ok('unread: ...because the newer day is saved although nothing posts', seenOf(env).ops['unread:calls'] === day(3), JSON.stringify(seenOf(env).ops));
      counting(env);
      await go(env, unread(3), NOW);
      ok('unread: ...once a day, not every five minutes', puts === 0, puts);
      const old = await go(env, unread(1), NOW);
      ok('unread: a device still dating it earlier moves nothing back', old.posts.length === 0 && seenOf(env).ops['unread:calls'] === day(3));
      const gap = await go(env, unread(6), NOW);
      ok('unread: after days without it, it is a new incident', health(gap).length === 1 && /on 2026-12-28/.test(gap.text('50')), gap.text('50'));

      const env2 = running();
      await go(env2, unread(0), NOW);
      await go(env2, unread(1), NOW);
      const later = await go(env2, unread(2), NOW);
      ok('unread: adopted at deploy, it stays quiet while it lasts', later.posts.length === 0 && seenOf(env2).ops['unread:calls'] === day(2), later.text('50'));

      // A failed post of something else must not lose the silent day.
      const env3 = await adopted();
      await go(env3, unread(0), NOW);
      const two = unread(1); two.events.push(ev('runner-error', 'agents', day(1)));
      const bad = makeDeps(DATA, two, { discordFail: '/webhooks/50/' }); bad.now = () => NOW; app._resetCache();
      await app.runAlerts(env3, bad).catch(() => {});
      const s = seenOf(env3).ops;
      ok('unread: the silent day is saved even when the post beside it fails, and the failed item is not marked', s['unread:calls'] === day(1) && !s['runner-error:agents'], JSON.stringify(s));
    }

    /* ---- a Standard red for longer than the app's window: its date slides ---- */
    {
      const at = (since, pillar) => { const v = fx('standard-red'); v.events = [ev('standard-red', pillar || 'show', since)]; return v; };
      const env = await adopted();
      const a = await go(env, at('2026-11-10'), NOW);
      const slid = [];
      for (const d of ['2026-11-11', '2026-11-12', '2026-11-13']) slid.push(await go(env, at(d), NOW));
      ok('red: posted once while its date slides a day at a time', a.embeds('20').length === 1 && slid.every((r) => r.posts.length === 0) && seenOf(env).red['standard-red:show'] === '2026-11-13',
        slid.map((r) => r.text('20')).join() + JSON.stringify(seenOf(env).red));
      const back = await go(env, at('2026-12-01'), NOW);
      ok('red: a later red of the same Standard posts again', back.embeds('20').length === 1, back.text('20'));
      const env2 = await adopted();
      await go(env2, at('2026-10-05', 'bulk'), NOW);
      const week = await go(env2, at('2026-10-12', 'bulk'), NOW);
      const more = await go(env2, at('2026-11-02', 'bulk'), NOW);
      ok('red: bulk pace slides by the week, and a red weeks later is new', week.posts.length === 0 && more.embeds('20').length === 1, week.text('20') + ' / ' + more.text('20'));
      const env3 = await adopted();
      await go(env3, at('2026-11-10', 'recovery'), NOW);
      const two = await go(env3, at('2026-11-12', 'recovery'), NOW);
      ok('red: a daily Standard that jumps two days is new', two.embeds('20').length === 1, two.text('20'));
    }

    /* ---- day one, in the order of the go-live steps ---- */
    {
      const env = running({ WEBHOOK_HEALTH: '', WEBHOOK_ACTIVITY: '', WEBHOOK_DIRECTORY: '' });
      const server = fx('spend-cap');                              // the first snapshot the new Worker reads already holds things
      server.events = server.events.concat(fx('agent-missing').events, fx('standard-red').events, fx('watch-fired').events);
      server.directory = fx('quiet').directory;
      const deploy = await go(env, server, NOW);
      env.WEBHOOK_HEALTH = 'https://discord.com/api/webhooks/50/health'; env.WEBHOOK_ACTIVITY = 'https://discord.com/api/webhooks/60/activity';
      const hooked = await go(env, server, NOW + 300000);
      ok('day one: nothing already true posts, at the deploy or once the webhooks are added', deploy.posts.length === 0 && hooked.posts.length === 0, deploy.posts.concat(hooked.posts).map((c) => c.url).join());
      // His phone's snapshot holds something only a device can see, true since before the deploy.
      const phone = clone(server); phone.events = phone.events.concat(fx('clock-missed').events);
      const first = await go(env, phone, NOW + 600000), again = await go(env, phone, NOW + 900000);
      ok('day one: what only a later device can see posts once when it arrives', first.posts.length === 1 && first.embeds('50').length === 1 && again.posts.length === 0, first.posts.map((c) => c.url).join());
      const next = clone(phone); next.activity.runs.unshift({ ...next.activity.runs[0], id: 'nnextcheck' });
      const check = await go(env, next, NOW + 1200000);
      ok('day one: the next check posts its digest', check.posts.length === 1 && check.embeds('60').length === 1, check.posts.map((c) => c.url).join());
    }

    /* ---- the two clock readings are one incident ---- */
    {
      const quiet = fx('clock-quiet'), missed = fx('clock-quiet');
      const since = quiet.events[0].since;
      missed.events = [ev('clock-missed', 'server', since)];
      const env = await adopted();
      const a = await go(env, missed, NOW), b = await go(env, quiet, NOW);
      ok('clock: quiet after missed, same day, is not a second post', health(a).length === 1 && b.posts.length === 0, b.text('50'));
      const env2 = await adopted();
      const c = await go(env2, quiet, NOW), d = await go(env2, missed, NOW);
      ok('clock: missed after quiet, same day, is not a second post', health(c).length === 1 && d.posts.length === 0, d.text('50'));
      const next = fx('clock-quiet'); next.events = [ev('clock-quiet', 'server', '2026-12-25')];
      const e = await go(env2, next, NOW);
      ok('clock: a later outage posts again', health(e).length === 1 && /2026-12-25/.test(e.text('50')), e.text('50'));
    }

    /* ---- the state line: today's spend and the automatic switch ---- */
    {
      const env = await adopted();
      const r = await go(env, fx('spend-day'), NOW);
      const foot = health(r)[0].footer.text;
      ok('health line: today\'s spend against the daily limit, before the month', /\$2\.35 of \$2 today · \$2\.35 of \$20 this month/.test(foot) && !/Automatic/.test(foot), foot);
      const env2 = await adopted();
      const old = fx('spend-day');
      const o = await go(env2, old, NOW + 24 * H);
      ok('health line: a snapshot from another day names the day instead of "today"', / of \$2 on 2026-12-22 · /.test(health(o)[0].footer.text) && !/today/.test(health(o)[0].footer.text), health(o)[0].footer.text);
      const off = fx('clock-quiet'); off.health = fx('auto-off').health;
      const env3 = await adopted();
      const f = await go(env3, off, NOW);
      ok('health line: automatic runs off is a line, not an alert of its own', health(f).length === 1 && / · Automatic runs off · build /.test(health(f)[0].footer.text), health(f)[0] && health(f)[0].footer.text);
      const env4 = await adopted();
      const asSent = fx('spend-day');                              // an app before v7r: none of the four fields
      delete asSent.health.auto; delete asSent.health.spend.day; delete asSent.health.spend.dayUsd; delete asSent.health.spend.dayCap;
      asSent.events = [ev('runner-error', 'agents', '2026-12-22')];
      const t = await go(env4, asSent, NOW);
      ok('health line: without the new fields it reads as before', health(t)[0].footer.text === 'Backup: ok · Server clock: off · $2.35 of $20 this month · build ' + FX.build, health(t)[0].footer.text);
      const env5 = await adopted();
      const junk = fx('spend-day'); Object.assign(junk.health, { auto: 'false' }); Object.assign(junk.health.spend, { day: 'bench 185', dayUsd: '2', dayCap: 2 });
      const j = await go(env5, junk, NOW);
      ok('health line: a field of the wrong shape is left out', !/185|Automatic| today| on /.test(health(j)[0].footer.text), health(j)[0].footer.text);
      const env6 = await adopted();
      const badDay = fx('spend-day'); badDay.health.spend.day = 'bench 185';
      const k = await go(env6, badDay, NOW);
      ok('health line: a day that is not a day is never printed', !/185| of \$2 /.test(health(k)[0].footer.text), health(k)[0].footer.text);
    }

    /* ---- the app's short lines (its msgShape switch) ---- */
    {
      const shape = FX.views.shape;
      const shaped = () => clone(shape.view);
      const plain = () => { const v = shaped(); delete v.brief; v.activity.runs.forEach((x) => x.agents.forEach((a) => delete a.short)); return v; };
      const digest = async (view) => { const env = await adopted(); return (await go(env, view, NOW)).embeds('60')[0].description; };
      const without = await digest(plain()), withShort = await digest(shaped());
      ok('short: with none, the digest is as before', !/>/.test(without) && /\*\*DELTA\*\* reported\n\*\*ECHO\*\* reported/.test(without), without);
      ok('short: each agent\'s line sits under it, and an agent with none is unchanged', /\*\*DELTA\*\* reported\n> Bench held at 225; get 5 reps first\.\n\*\*ECHO\*\* reported\n> Protein short on 2 of 7 days\./.test(withShort) &&
        /\*\*CHARLIE\*\* reported\n\*\*DELTA/.test(withShort), withShort);
      const bad = shaped();
      const ag = bad.activity.runs[0].agents;
      ag[0].short = { toString: () => 'x' }; ag[1].short = '@everyone <@123> ' + 'a'.repeat(400); ag[2].reported = false; ag[3].short = '   ';
      const d = await digest(bad);
      const line = d.split('\n').find((x) => x.startsWith('> ')) || '';
      ok('short: clipped to 200 and mentions defused', line.length > 100 && line.length < 215 && !/@everyone|<@1/.test(d), line.length + ' ' + d.slice(0, 120));
      ok('short: none for an agent that did not report, a blank or a non-string', d.split('\n').filter((x) => x.startsWith('> ')).length === 1 && !/object/.test(d), d);

      const data = clone(DATA); data.agents.brief = shape.data.agents.brief;
      const post = async (view) => {
        const env = await adopted();
        const deps = makeDeps(data, view); deps.now = () => NOW; app._resetCache();
        await app.runAlerts(env, deps);
        return discordCalls(deps).filter((c) => c.url.includes('/webhooks/30/')).flatMap((c) => payloadOf(c).embeds).map((e) => e.description).join('|');
      };
      const full = shape.data.agents.brief.text;
      ok('brief: the short goes above the full brief', (await post(shaped())) === '**Push day, run the plan: bench 225 for 5.**\n\n' + full, await post(shaped()));
      ok('brief: without one it is the brief alone', (await post(plain())) === full, await post(plain()));
      const other = shaped(); other.brief.date = '2026-12-21';
      ok('brief: a short for another day is not put on this one', (await post(other)) === full, await post(other));
    }

    /* ---- nothing that can be logged holds an address ---- */
    {
      const said = [], real = { log: console.log, warn: console.warn, error: console.error };
      let msg = '', gistMsg = '';
      try {
        console.log = console.warn = console.error = (...a) => said.push(a.join(' '));
        const env = await adopted();
        const net = makeDeps(DATA, fx('runner-error'));
        const realFetch = net.fetch;
        net.fetch = async (u, i) => { if (u.startsWith('https://discord.com')) throw new TypeError('Fetch API cannot load: ' + u); return realFetch(u, i); };
        net.now = () => NOW; app._resetCache();
        await app.runAlerts(env, net).catch((e) => { msg = e.message; });
        const gist = makeDeps(DATA, fx('quiet'));
        gist.fetch = async (u) => { throw new TypeError('Fetch API cannot load: ' + u); };
        app._resetCache();
        await app.runAlerts(env, gist).catch((e) => { gistMsg = e.message; });
      } finally { Object.assign(console, real); }
      ok('logging: a failed post names the channel and never the webhook', /health: /.test(msg) && !/https?:\/\/|webhooks/.test(msg), msg);
      ok('logging: a failed gist read never names the gist', gistMsg.length > 0 && !/https?:\/\/|gists/.test(gistMsg), gistMsg);
      ok('logging: the alert run writes no line with an address', said.every((l) => !/https?:\/\//.test(l)), said.join(' | '));
    }
  }
}

/* ---------- truncated gist files ---------- */
console.log('=== TRUNCATED GIST FILES ===');
{
  const deps = makeDeps(DATA, VIEW);
  deps.fetch = async (url, init) => {
    deps.calls.push({ url, method: (init && init.method) || 'GET', init });
    if (url === 'https://api.github.com/gists/g1') return new Response(JSON.stringify({ files: {
      'ironhub_data.json': { truncated: true, content: '{"app":"ironh', raw_url: 'https://gist.githubusercontent.com/raw/data' },
      'discord_view.json': { content: JSON.stringify(VIEW) } } }), { status: 200 });
    if (url === 'https://gist.githubusercontent.com/raw/data') return new Response(JSON.stringify({ app: 'ironhub', data: DATA }), { status: 200 });
    return new Response('{}', { status: 200 });
  };
  app._resetCache();
  const g = await app.loadGist(makeEnv(), deps);
  ok('a truncated data file is read in full from raw_url', g.data.logs.length === 4);
}

/* ---------- misc ---------- */
console.log('=== TEXT HELPERS ===');
{
  const parts = core.splitText('aaaa\n\nbbbb cccc dddd', 10);
  ok('splitText: prefers paragraph breaks', parts[0] === 'aaaa' && parts.join(' ').replace(/\s+/g, ' ') === 'aaaa bbbb cccc dddd', JSON.stringify(parts));
  ok('splitText: hard-cuts an unbroken run without losing characters', core.splitText('x'.repeat(25), 10).join('') === 'x'.repeat(25));
  ok('safe: defuses user mentions', core.safe('<@123>') !== '<@123>');
}

console.log('\nRESULT: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
