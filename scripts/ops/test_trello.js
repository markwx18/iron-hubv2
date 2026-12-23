/* Iron Hub ops: the Trello job's tests.   node scripts/ops/test_trello.js
   A fake fetch stands in for Trello and both gists: nothing here touches the network. */
import fs from 'node:fs';
import { runSync, DIVIDER, LISTS, MAP_FILE, viewEvents, occurrence, parseCard } from './trello-sync.js';
import { runSetup } from './trello-setup.js';
import { sanitizeEvent } from './sanitize.js';

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) pass++;
  else { fail++; console.log('  FAIL: ' + name + (extra !== undefined ? ' -> ' + extra : '')); }
}

const NOW = Date.parse('2026-12-23T02:30:00Z');          // 9:30 PM on the 22nd in New York
const ENV = { TRELLO_KEY: 'KEYsecret111', TRELLO_TOKEN: 'TOKsecret222', TRELLO_BOARD_ID: 'BrdShort9', IRONHUB_GIST_ID: 'syncgist555', IRONHUB_GIST_TOKEN: 'ghp_secret333',
  IRONHUB_STATE_GIST_ID: 'stategist777', AGENTS_RESULT: 'success', GITHUB_RUN_ID: '9001', GITHUB_SHA: '0610a88f1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f' };
const ALL_LOGS = [];
const ALL_TRELLO_URLS = [];
const SENTINEL = 'BENCH-185x5-NEVER';

const ev = (kind, subject, since, extra) => Object.assign({ kind, subject, key: kind + ':' + subject, since }, extra || {});
const resp = (body, status) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status: status || 200 });

/* A board and two gists that behave like the real ones for the calls the job makes. */
function world(opts) {
  const o = opts || {};
  const w = {
    lists: (o.lists || LISTS).map((name, i) => ({ id: 'L' + i, name })),
    cards: [], comments: [], calls: [], n: 0,
    stateFiles: { 'runner_local.json': { content: '{}' } },
    view: { app: 'ironhub-discord', v: 1, generatedAt: NOW - 60000, events: [], standards: { rows: [{ why: SENTINEL }] } },
    fail: null,
  };
  w.list = (name) => w.lists.find((l) => l.name === name).id;
  w.card = (id) => w.cards.find((c) => c.id === id);
  w.map = () => (w.stateFiles[MAP_FILE] ? JSON.parse(w.stateFiles[MAP_FILE].content) : null);
  w.fetch = async (url, init) => {
    const method = (init && init.method) || 'GET';
    const body = init && init.body ? JSON.parse(init.body) : null;
    w.calls.push({ url, method, init, body });
    if (w.fail) { const r = w.fail(url, method); if (r) return r; }
    if (url.startsWith('https://api.github.com/gists/')) {
      const id = url.split('/gists/')[1];
      if (id === 'syncgist555') return resp({ files: { 'ironhub_data.json': { content: JSON.stringify({ app: 'ironhub', data: { note: SENTINEL } }) }, 'discord_view.json': { content: JSON.stringify(w.view) } } });
      if (method === 'PATCH') Object.assign(w.stateFiles, body.files);
      return resp({ files: w.stateFiles });
    }
    if (!url.startsWith('https://api.trello.com/1')) return resp('unexpected', 500);
    ALL_TRELLO_URLS.push(url);
    const p = url.slice('https://api.trello.com/1'.length).split('?')[0];
    let m;
    if (method === 'GET' && /^\/boards\/BrdShort9$/.test(p)) return resp({ id: 'fullboardid' });
    if (method === 'GET' && /^\/boards\/[^/]+\/lists$/.test(p)) return resp(w.lists);
    if (method === 'POST' && p === '/lists') { if (body.idBoard !== 'fullboardid') return resp('invalid id', 400); w.lists.push({ id: 'L' + w.lists.length, name: body.name }); return resp({}); }
    if (method === 'GET' && /^\/boards\/[^/]+\/cards\/all$/.test(p)) return resp(w.cards);
    if (method === 'POST' && p === '/cards') { const c = { id: 'card' + (++w.n), idList: body.idList, name: body.name, desc: body.desc, closed: false }; w.cards.push(c); return resp(c); }
    if ((m = /^\/cards\/([^/]+)$/.exec(p))) {
      const c = w.card(m[1]);
      if (!c) return resp('not found', 404);
      if (method === 'PUT') Object.assign(c, body);
      return resp(c);
    }
    if (method === 'POST' && (m = /^\/cards\/([^/]+)\/actions\/comments$/.exec(p))) { w.comments.push({ card: m[1], text: body.text }); return resp({}); }
    return resp('unexpected', 500);
  };
  return w;
}
async function run(w, env, now) {
  const logs = [];
  const from = w.calls.length;
  const code = await runSync({ env: Object.assign({}, ENV, env || {}), fetch: w.fetch, now: now || NOW, log: (s) => { logs.push(s); ALL_LOGS.push(s); } });
  const calls = w.calls.slice(from);
  const trello = calls.filter((c) => c.url.startsWith('https://api.trello.com'));
  return { code, logs, last: logs[logs.length - 1], calls, trello, writes: trello.filter((c) => c.method !== 'GET') };
}

console.log('=== NOT SET UP ===');
for (const k of ['TRELLO_KEY', 'TRELLO_TOKEN', 'TRELLO_BOARD_ID']) {
  const w = world();
  const r = await run(w, { [k]: '', AGENTS_RESULT: 'failure' });
  ok('unset ' + k + ': a clean exit 0 that calls nothing', r.code === 0 && w.calls.length === 0 && r.logs.length === 1 && /not set up/.test(r.logs[0]), r.code + ' ' + w.calls.length + ' ' + r.logs.join('|'));
}

console.log('=== CREATE ===');
{
  const w = world();
  w.view.events = [ev('agent-missing', 'echo', '2026-12-22', { count: 1, at: NOW - 3600000, build: '2026-12-22-v7h', device: 'server' }),
    ev('standard-red', 'bulk', '2026-12-22'), ev('spend-80', '2026-12', '2026-12-22'), ev('watch-fired', 'w1abc', '2026-12-20')];
  const r = await run(w);
  const c = w.cards[0];
  ok('create: one card, in Intake, for the Trello kind only', r.code === 0 && w.cards.length === 1 && c.idList === w.list('Intake'), w.cards.map((x) => x.name).join());
  ok('create: named with its issue id, severity and title', c.name === '[IH-001] warn · ECHO did not report', c.name);
  ok('create: the layout', ['Issue: IH-001', 'Key: agent-missing:echo', 'Severity: warn', 'First seen: 2026-12-22', 'Last seen: 2026-12-22', 'Count: 1', 'Version: 2026-12-22-v7h', '- device: server',
    '- at: 2026-12-23T01:30:00.000Z', 'Repro', '1. ', 'Acceptance test'].every((s) => c.desc.includes(s)) && c.desc.includes(DIVIDER), c.desc);
  ok('create: the card map goes to the state gist', w.map().cards['agent-missing:echo'].cardId === 'card1' && w.map().next === 2);
  ok('create: nothing is ever written to the sync gist', !r.calls.some((x) => x.url.includes('syncgist555') && x.method !== 'GET'));
  ok('create: only ops_cards.json is written', r.calls.filter((x) => x.method === 'PATCH').every((x) => Object.keys(x.body.files).join() === MAP_FILE));
  ok('create: nothing else from the snapshot or the data reaches Trello', !JSON.stringify(r.writes.map((x) => x.body)).includes(SENTINEL));
  ok('create: the key and token travel in the header, not the address', r.trello.every((x) => x.init.headers.Authorization === 'OAuth oauth_consumer_key="KEYsecret111", oauth_token="TOKsecret222"'));
  ok('create: the log line is counts only', r.logs.join('|') === 'ops: 1 card created, 0 updated', r.logs.join('|'));

  console.log('=== A REPEAT UPDATES ITS CARD ===');
  const again = await run(w);
  ok('repeat: the same condition calls Trello for nothing', again.trello.length === 0 && again.last === 'ops: nothing new' && again.code === 0, again.trello.length + ' ' + again.last);
  c.desc += '\nMy note: happens on school Wi-Fi.';
  c.idList = w.list('Planned');
  w.view.events = [ev('agent-missing', 'echo', '2026-12-24', { count: 2 })];
  const next = await run(w);
  ok('repeat: one card still, count and last seen moved on', w.cards.length === 1 && /Count: 3/.test(c.desc) && /Last seen: 2026-12-24/.test(c.desc) && /First seen: 2026-12-22/.test(c.desc), c.desc);
  ok('repeat: a comment says so', w.comments.length === 1 && /Seen again\./.test(w.comments[0].text) && /Count is now 3\./.test(w.comments[0].text), JSON.stringify(w.comments));
  ok('repeat: his notes under the line are kept, once', c.desc.split('My note: happens on school Wi-Fi.').length === 2 && c.desc.split(DIVIDER).length === 2, c.desc);
  ok('repeat: a card in another list stays where he put it', c.idList === w.list('Planned') && next.last === 'ops: 0 cards created, 1 updated', next.last);
  w.view.events = [ev('agent-missing', 'echo', '2026-12-24', { count: 3 })];
  await run(w);
  ok('repeat: a higher count on the same day adds only the difference', /Count: 4/.test(c.desc), c.desc.split('\n').slice(5, 7).join());
  w.view.events = [ev('agent-missing', 'echo', '2026-12-23', { count: 9 })];
  const older = await run(w);
  ok('repeat: an older day (another device) is not a repeat', older.trello.length === 0 && /Count: 4/.test(c.desc));

  console.log('=== VERIFIED, DEFERRED, DELETED ===');
  c.idList = w.list('Verified');
  w.view.events = [ev('agent-missing', 'echo', '2026-12-28')];
  await run(w);
  ok('verified: a recurrence moves it back to Intake and says so', c.idList === w.list('Intake') && /moved to Intake/.test(w.comments[w.comments.length - 1].text), c.idList);
  c.idList = w.list('Deferred'); c.closed = true;
  w.view.events = [ev('agent-missing', 'echo', '2026-12-30')];
  await run(w);
  ok('deferred: archived there, it stays put', c.idList === w.list('Deferred') && c.closed === true && /Count: 6/.test(c.desc), c.idList + ' ' + c.closed);
  c.idList = w.list('Testing'); c.closed = true;
  w.view.events = [ev('agent-missing', 'echo', '2027-01-01')];
  await run(w);
  ok('archived elsewhere: brought back to Intake', c.idList === w.list('Intake') && c.closed === false, c.idList + ' ' + c.closed);
  c.desc = 'He rewrote this whole card.';
  w.view.events = [ev('agent-missing', 'echo', '2027-01-03')];
  await run(w);
  ok('no divider: his description is left alone, the comment still lands', c.desc === 'He rewrote this whole card.' && /Count is now 8\./.test(w.comments[w.comments.length - 1].text), c.desc);
  w.cards.length = 0;
  w.view.events = [ev('agent-missing', 'echo', '2027-01-05')];
  const gone = await run(w);
  ok('deleted: filed again under the same issue, count and first seen kept', gone.code === 0 && w.cards.length === 1 && w.cards[0].name.startsWith('[IH-001]') && /Count: 9/.test(w.cards[0].desc) && /First seen: 2026-12-22/.test(w.cards[0].desc), w.cards[0] && w.cards[0].desc);
}

console.log('=== A LOST CARD MAP ===');
{
  const w = world();
  w.view.events = [ev('model-call', 'night', '2026-12-22', { status: 529 }), ev('fix-refused', 'night', '2026-12-22', { count: 2 })];
  await run(w);
  w.cards[1].name = '[IH-014] warn · Agent fixes refused';          // a number higher than any the map knows
  delete w.stateFiles[MAP_FILE];
  w.view.events = [ev('model-call', 'night', '2026-12-24', { status: 500 }), ev('fix-refused', 'night', '2026-12-22', { count: 2 }), ev('agent-missing', 'delta', '2026-12-24')];
  const r = await run(w);
  ok('lost map: cards are found by their Key line, not filed twice', w.cards.length === 3 && /Count: 2/.test(w.cards[0].desc), w.cards.map((c) => c.name).join());
  ok('lost map: the next issue number follows the board', w.cards[2].name.startsWith('[IH-015]'), w.cards[2] && w.cards[2].name);
  ok('lost map: rebuilt, including the card that had nothing new', Object.keys(w.map().cards).length === 3 && r.last === 'ops: 1 card created, 1 updated', r.last + ' ' + JSON.stringify(w.map()));
  ok('parseCard: a card that is not ours is nobody\'s', parseCard({ desc: 'Key: model-call:night' }) === null && parseCard({ desc: '' }) === null);
}

console.log('=== BACKUP ===');
{
  const w = world();
  w.view.events = [ev('backup-recovered', 'phone', '2026-12-20', { count: 4, at: NOW })];
  await run(w);
  const c = w.cards[0];
  ok('backup recovered: filed on the failing card', w.cards.length === 1 && /Key: backup-failing:phone/.test(c.desc) && c.name === '[IH-001] high · Backup is failing', c && c.name);
  ok('backup recovered: says how long', /phone is backing up again after 4 failed tries since 2026-12-20/.test(c.desc), c.desc);
  w.view.events = [ev('backup-failing', 'phone', '2026-12-25', { count: 2 })];
  await run(w);
  ok('backup failing later: the same card', w.cards.length === 1 && /Count: 6/.test(c.desc), c.desc);
}

console.log('=== THE SANITIZER ===');
{
  const good = ev('model-call', 'night', '2026-12-22', { at: NOW, count: 1, status: 529, build: '2026-12-22-v7h', device: 'server' });
  ok('sanitizer: a full good event passes unchanged', JSON.stringify(sanitizeEvent(good).event) === JSON.stringify(good));
  const bad = {
    'a weight': { ...good, weight: 185 }, 'a lift name': { ...good, lift: 'Barbell Bench Press' }, 'free text': { ...good, text: SENTINEL }, 'an empty extra field': { ...good, note: '' },
    'a value in the subject': ev('model-call', 'bench-185', '2026-12-22'), 'a key that is not its subject': { ...good, key: 'model-call:brief' },
    'text in the count': { ...good, count: '185 lb' }, 'a count over 999': { ...good, count: 1850 }, 'a weight as the time': { ...good, at: 185 }, 'a weight as the status': { ...good, status: 1850 },
    'text in the build': { ...good, build: 'bench 185' }, 'an unknown device': { ...good, device: 'Mark\'s iPhone' }, 'no day': { ...good, since: 'today' },
    'an unknown kind': ev('weigh-in', 'phone', '2026-12-22'), 'the Worker\'s own kind': ev('stale', 'push', '2026-12-22'), 'a run from the view': { ...good, run: '12' }, 'a commit from the view': { ...good, commit: 'abcdef1' },
    'a missing key': { kind: 'model-call', subject: 'night', since: '2026-12-22' }, 'a missing day': { kind: 'model-call', subject: 'night', key: 'model-call:night' }, 'an inherited name': ev('constructor', 'x', '2026-12-22'),
  };
  for (const [name, raw] of Object.entries(bad)) {
    const s = sanitizeEvent(raw);
    ok('sanitizer: refuses ' + name, s.ok === false && !s.event && Object.keys(s).join() === 'ok,why' && !String(s.why).includes('185'), JSON.stringify(s));
  }
  const w = world();
  w.view.events = [{ ...ev('agent-missing', 'echo', '2026-12-22'), weight: 185.5 }, ev('agent-missing', 'delta', '2026-12-22')];
  const r = await run(w);
  ok('sanitizer: the weighted event files nothing, the good one still does', w.cards.length === 1 && /DELTA/.test(w.cards[0].name) && !JSON.stringify(r.writes.map((x) => x.body)).includes('185.5'));
  ok('sanitizer: the log says how many, never what', r.logs[0] === 'ops: 1 event refused by the sanitizer' && !r.logs.join().includes('185'), r.logs.join('|'));
  ok('view: null, missing or wrong-shaped events are no events', [null, {}, { events: null }, { events: 'x' }].every((v) => viewEvents(v).events.length === 0));
  ok('view: capped at 20', viewEvents({ events: Array.from({ length: 30 }, () => good) }).events.length === 20);
}

console.log('=== A FAILED AGENTS RUN FILES ITSELF ===');
{
  const w = world();
  const ok1 = await run(w);
  ok('job: a good run files nothing', w.cards.length === 0 && ok1.last === 'ops: nothing to file' && ok1.code === 0);
  const r = await run(w, { AGENTS_RESULT: 'failure' });
  const c = w.cards[0];
  ok('job: a failed run files its own card, with no events section at all', r.code === 0 && w.cards.length === 1 && c.name === '[IH-001] high · Server run failed', c && c.name);
  ok('job: dated on his clock, with the commit as its version', /Last seen: 2026-12-22/.test(c.desc) && /Version: commit 0610a88/.test(c.desc) && /run 9001/.test(c.desc), c.desc);
  const same = await run(w, { AGENTS_RESULT: 'failure' });
  ok('job: the same run is not counted twice', same.trello.length === 0 && /Count: 1/.test(c.desc));
  await run(w, { AGENTS_RESULT: 'failure', GITHUB_RUN_ID: '9002' });
  ok('job: a second failed run that day is', /Count: 2/.test(c.desc) && /x2 run 9002/.test(c.desc), c.desc);
  w.view.events = [ev('runner-error', 'agents', '2026-12-22')];
  const view = await run(w);
  ok('job: a device reporting the same failure does not count it again', view.trello.length === 0 && /Count: 2/.test(c.desc));
  w.view.events = [];
  await run(w, { AGENTS_RESULT: 'cancelled', GITHUB_RUN_ID: '9003' });
  ok('job: a cancelled run counts (a timeout can end that way)', /Count: 3/.test(c.desc), c.desc);
  const skipped = await run(w, { AGENTS_RESULT: 'skipped', GITHUB_RUN_ID: '9004' });
  ok('job: a skipped one does not', skipped.trello.length === 0);
  ok('occurrence: a new run on a later day starts that day at one', occurrence({ count: 3, first: '2026-12-22', since: '2026-12-22', last: 3, run: '9003' }, ev('runner-error', 'agents', '2026-12-25', { run: '9005' })).last === 1);
}

console.log('=== WHEN A GIST CANNOT BE READ ===');
{
  const w = world();
  await run(w, { AGENTS_RESULT: 'failure' });
  w.fail = (url) => (url.includes('api.github.com') ? resp('bad credentials ' + url, 401) : null);
  const r = await run(w, { AGENTS_RESULT: 'failure', GITHUB_RUN_ID: '9002' });
  ok('dead token: the failed run is still filed, on the card it already had', w.cards.length === 1 && /Count: 2/.test(w.cards[0].desc), w.cards.length);
  ok('dead token: the job says so and exits 1', r.code === 1 && /could not read the snapshot \(reading the sync gist, HTTP 401\)/.test(r.logs[0]) && !r.calls.some((x) => x.method === 'PATCH'), r.logs.join('|'));

  const w2 = world();
  w2.stateFiles[MAP_FILE] = { content: '{"v":1,"next":8,"cards":{' };     // cut off
  w2.view.events = [ev('agent-missing', 'echo', '2026-12-22')];
  const r2 = await run(w2);
  ok('broken map: never overwritten, the card still filed', r2.code === 1 && w2.cards.length === 1 && !r2.calls.some((x) => x.method === 'PATCH'), r2.logs.join('|'));

  const w3 = world();
  w3.view.events = [ev('agent-missing', 'echo', '2026-12-22')];
  const r3 = await run(w3, { IRONHUB_STATE_GIST_ID: 'syncgist555' });
  ok('same gist for both: it refuses to write the sync gist', r3.code === 1 && !r3.calls.some((x) => x.method === 'PATCH') && /state gist is the sync gist/.test(r3.logs.join()), r3.logs.join('|'));
}

console.log('=== WHEN TRELLO FAILS ===');
{
  const w = world();
  w.view.events = [ev('agent-missing', 'echo', '2026-12-22'), ev('agent-missing', 'delta', '2026-12-22')];
  let posts = 0;
  w.fail = (url, method) => (method === 'POST' && url.endsWith('/1/cards') && ++posts === 1 ? resp('boom', 500) : null);
  const r = await run(w);
  ok('one card failing does not stop the next, and the job exits 1', r.code === 1 && w.cards.length === 1 && /DELTA/.test(w.cards[0].name) && r.last === 'ops: 1 card created, 0 updated, 1 failed', r.last);
  ok('...and only the one that was filed is remembered', Object.keys(w.map().cards).join() === 'agent-missing:delta');
  w.fail = null;
  await run(w);
  ok('...so the next run files the other', w.cards.length === 2);

  // A comment failing after the description was rewritten: the next run finishes the job without counting twice.
  w.view.events = [ev('agent-missing', 'delta', '2026-12-23')];
  w.fail = (url) => (url.includes('/actions/comments') ? resp('boom', 500) : null);
  await run(w);
  w.fail = null;
  await run(w);
  const delta = w.cards.find((c) => /DELTA/.test(c.name));
  ok('a half-done update is finished once, counted once', /Count: 2/.test(delta.desc) && w.comments.length === 1, delta.desc.split('\n')[5] + ' ' + w.comments.length);

  const w2 = world({ lists: ['To Do', 'Doing', 'Done'] });
  w2.view.events = [ev('agent-missing', 'echo', '2026-12-22')];
  const r2 = await run(w2);
  ok('a board with no Intake list names the setup script and files nothing', r2.code === 1 && w2.cards.length === 0 && /trello-setup\.js/.test(r2.logs.join()), r2.logs.join('|'));

  // Node's fetch puts the address in some errors. None of it may reach the log.
  const w3 = world();
  w3.view.events = [ev('agent-missing', 'echo', '2026-12-22')];
  w3.fail = (url) => { if (url.includes('trello')) throw new Error('fetch failed: ' + url + '?key=KEYsecret111&token=TOKsecret222'); return null; };
  const r3 = await run(w3);
  ok('a network error is reported by step, without its message', r3.code === 1 && /a card was not filed \(reading the cards\)/.test(r3.logs.join()), r3.logs.join('|'));
}

console.log('=== SETUP ===');
{
  const w = world({ lists: ['To Do', 'Planned'] });
  const logs = [];
  const log = (s) => { logs.push(s); ALL_LOGS.push(s); };
  const code = await runSetup({ env: ENV, fetch: w.fetch, log });
  ok('setup: makes the missing lists, in order, on the board\'s full id', code === 0 && w.lists.map((l) => l.name).join() === 'To Do,Planned,Intake,Investigate,In Progress,Testing,Verified,Deferred', w.lists.map((l) => l.name).join() + ' ' + logs.join('|'));
  const before = w.lists.length;
  await runSetup({ env: ENV, fetch: w.fetch, log });
  ok('setup: run again, makes nothing', w.lists.length === before && /already there/.test(logs[logs.length - 1]));
  const w2 = world({ lists: [] });
  await runSetup({ env: ENV, fetch: w2.fetch, log });
  ok('setup: an empty board gets the seven in order', w2.lists.map((l) => l.name).join() === 'Intake,Investigate,Planned,In Progress,Testing,Verified,Deferred');
  const w3 = world();
  ok('setup: without its values it asks for them and calls nothing', (await runSetup({ env: {}, fetch: w3.fetch, log })) === 1 && w3.calls.length === 0);
  w3.fail = () => resp('invalid key', 401);
  ok('setup: a refusal is a status, not a body', (await runSetup({ env: ENV, fetch: w3.fetch, log })) === 1 && logs[logs.length - 1] === 'ops setup: failed (reading the board, HTTP 401)', logs[logs.length - 1]);
}

console.log('=== WHAT THE APP REALLY PRODUCES ===');
{
  // scripts/ops/make_fixtures.js: the app's own discordView() on made-up state. `proposed` adds what the spec still asks of the app.
  const FX = JSON.parse(fs.readFileSync(new URL('./fixtures/app_views.json', import.meta.url), 'utf8'));
  const fx = (name, set) => JSON.parse(JSON.stringify(FX[set || 'proposed'][name].view));
  const day = (d) => '2026-12-' + String(d).padStart(2, '0');
  const AT = FX.views.quiet.view.generatedAt + 3600000;
  const boardWith = (view) => { const w = world(); w.view = view; return w; };

  const filed = { 'store-failing': 'store-failing:computer', 'backup-recovered': 'backup-failing:computer', 'clock-missed': 'clock-missed:server', 'clock-quiet': 'clock-missed:server',
    'runner-error': 'runner-error:agents', 'fix-refused': 'fix-refused:night', 'agent-missing': 'agent-missing:echo', 'model-call-night': 'model-call:night', 'model-call-brief': 'model-call:brief',
    unread: 'unread:calls' };
  const never = ['quiet', 'auto-off', 'shape', 'spend-80', 'spend-cap', 'spend-day', 'standard-red', 'watch-fired', 'watch-broken'];
  ok('real app: every scenario in the fixtures is expected here', Object.keys(FX.views).sort().join() === Object.keys(filed).concat(never).sort().join(), Object.keys(FX.views).join());

  for (const name of never) {
    const w = boardWith(fx(name));
    const r = await run(w, {}, AT);
    ok('real app: ' + name + ' never reaches Trello', r.code === 0 && r.trello.length === 0 && w.cards.length === 0 && !r.logs.some((l) => /refused/.test(l)), r.logs.join('|') + ' ' + w.cards.map((c) => c.name).join());
  }
  for (const [name, key] of Object.entries(filed)) {
    const view = fx(name), w = boardWith(view);
    const r = await run(w, {}, AT);
    ok('real app: ' + name + ' files one card under ' + key, r.code === 0 && w.cards.length === 1 && w.cards[0].desc.includes('Key: ' + key + '\n') && w.cards[0].idList === w.list('Intake'),
      r.logs.join('|') + ' ' + w.cards.map((c) => c.name).join());
    const again = await run(w, {}, AT);
    ok('real app: ' + name + ' standing still costs Trello nothing', again.trello.length === 0 && w.cards.length === 1, again.last);
    view.events[0].since = day(28);
    const n = view.events[0].count || 1;
    const back = await run(w, {}, AT);
    ok('real app: ' + name + ' again, later, is the same card', back.code === 0 && w.cards.length === 1 && w.comments.length === 1 && w.comments[0].card === w.cards[0].id && w.cards[0].desc.includes('Count: ' + 2 * n + '\n'), back.last + ' ' + w.cards.length);
  }
  for (const [name, key] of Object.entries(filed)) {
    const w = boardWith(fx(name, 'views'));
    const notYet = ['store-failing', 'clock-quiet', 'unread'].includes(name);
    await run(w, {}, AT);
    ok('today\'s app: ' + name + (notYet ? ' is not sent yet' : ' files its card'), w.cards.length === (notYet ? 0 : 1), key + ' ' + w.cards.length);
  }

  /* A kind whose day moves with every snapshot. */
  {
    const view = fx('unread'), w = boardWith(view);
    await run(w, {}, AT);
    const days = [];
    for (const d of [23, 24, 25]) { view.events[0].since = day(d); days.push(await run(w, {}, AT)); }
    ok('unread: days running say nothing more to Trello', w.cards.length === 1 && w.comments.length === 0 && days.every((r) => r.trello.length === 0 && r.code === 0), w.comments.length);
    ok('unread: ...and the newer day is kept in the card map', w.map().cards['unread:calls'].since === day(25) && w.map().cards['unread:calls'].count === 1, JSON.stringify(w.map().cards));
    view.events[0].since = day(28);
    await run(w, {}, AT);
    ok('unread: after days without it, it counts again on the same card', w.cards.length === 1 && w.comments.length === 1 && /Count: 2\n/.test(w.cards[0].desc) && /Last seen: 2026-12-28/.test(w.cards[0].desc), w.cards[0].desc);
  }
  /* The two clock readings are one card. */
  {
    const view = fx('clock-quiet'), w = boardWith(view);
    const since = view.events[0].since;
    await run(w, {}, AT);
    view.events = [ev('clock-missed', 'server', since)];
    const r = await run(w, {}, AT);
    ok('clock: quiet and missed on one day are one card with nothing added', w.cards.length === 1 && w.comments.length === 0 && r.trello.length === 0, w.cards.length + ' ' + w.comments.length);
    view.events = [ev('clock-missed', 'server', day(27))];
    await run(w, {}, AT);
    ok('clock: a later outage is a repeat on it', w.cards.length === 1 && w.comments.length === 1);
  }
  /* The app's model text has no way to a card. */
  {
    const view = fx('shape');
    view.events = [ev('agent-missing', 'echo', day(22))];
    const w = boardWith(view);
    const r = await run(w, {}, AT);
    const sentOut = JSON.stringify(r.calls.filter((c) => c.body).map((c) => c.body));
    const shorts = [view.brief.short].concat(view.activity.runs[0].agents.map((a) => a.short).filter(Boolean));
    ok('short: the view holds some to leak', shorts.length === 4, shorts.length);
    ok('short: none of it is ever written to Trello or the state gist', w.cards.length === 1 && sentOut.length > 100 && shorts.every((t) => !sentOut.includes(t)), sentOut.slice(0, 200));
    for (const extra of [{ short: 'Bench held.' }, { brief: 'Push day.' }, { text: 'x' }])
      ok('sanitizer: still refuses an event with ' + Object.keys(extra)[0], sanitizeEvent(ev('unread', 'calls', day(22), extra)).ok === false);
    ok('sanitizer: the new kinds take only their own subjects', sanitizeEvent(ev('unread', 'bench', day(22))).why === 'subject' && sanitizeEvent(ev('spend-day', '185', day(22))).why === 'subject' &&
      sanitizeEvent(ev('store-failing', 'tablet', day(22))).why === 'subject' && sanitizeEvent(ev('clock-quiet', 'phone', day(22))).why === 'subject' && sanitizeEvent(ev('unread', 'standards', day(22))).ok === true);
  }
}

console.log('=== THE PUBLIC LOG AND THE ADDRESSES ===');
{
  const secrets = ['KEYsecret111', 'TOKsecret222', 'ghp_secret333', 'BrdShort9', 'syncgist555', 'stategist777', 'http', '://', SENTINEL, 'card1', 'agent-missing', 'ECHO', '185', 'unread', 'store-failing', 'Bench', 'Protein'];
  const leaked = ALL_LOGS.filter((l) => secrets.some((s) => l.includes(s)));
  ok('no log line holds a secret, an id, an address or a card\'s content', ALL_LOGS.length > 20 && leaked.length === 0, leaked.join(' | '));
  ok('no Trello address ever carried the key or token', ALL_TRELLO_URLS.length > 20 && ALL_TRELLO_URLS.every((u) => !/secret|[?&](key|token)=/.test(u)), ALL_TRELLO_URLS.find((u) => /secret|[?&](key|token)=/.test(u)));
}

console.log('=== THE WORKFLOW ===');
{
  const yml = fs.readFileSync(new URL('../../.github/workflows/agents.yml', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const at = yml.indexOf('\n  ops:\n');
  const job = at < 0 ? '' : yml.slice(at + 1);
  const has = (re) => re.test(job);
  ok('workflow: an ops job after agents, whatever agents did', has(/\n    needs: agents\n/) && has(/\n    if: \$\{\{ always\(\) \}\}\n/));
  ok('workflow: it cannot turn the run red (the app reads a failed run as a failed server)', has(/\n    continue-on-error: true\n/));
  ok('workflow: read-only and five minutes', has(/\n    permissions:\n      contents: read\n/) && has(/\n    timeout-minutes: 5\n/) && !has(/: write\b/));
  ok('workflow: the job result and the six secrets', has(/AGENTS_RESULT: \$\{\{ needs\.agents\.result \}\}/) &&
    ['TRELLO_KEY', 'TRELLO_TOKEN', 'TRELLO_BOARD_ID', 'IRONHUB_GIST_ID', 'IRONHUB_GIST_TOKEN', 'IRONHUB_STATE_GIST_ID'].every((n) => job.includes(n + ': ${{ secrets.' + n + ' }}')));
  ok('workflow: no model key in the ops job', !has(/ANTHROPIC/));
  ok('workflow: runs the sync', has(/run: node scripts\/ops\/trello-sync\.js/));
}

console.log('\nRESULT: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
