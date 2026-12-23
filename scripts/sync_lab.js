/* The sync lab (V7 stage 2C): a fake of the GitHub gist API held in memory, and whole copies of the app as "devices".

   Dev-time only. The app never loads it. Used by scripts/v7_sync_repro.js and by the suite's V7 sync section.
   NOTHING HERE TALKS TO GITHUB: every device's fetch() is this file's, and any address that is not the lab's own gist is
   refused. His gist, his token and his state are never read.

   The gist: one file map, every write a new revision, a reply that lists the revisions newest first (history[0] is the
   one just written, history[1] the one it replaced), and a read of any one revision. A request can be held at a gate, so
   a test decides when it reaches the server, whether it lands, and whether the device ever hears back.

   A device: the real app file in its own jsdom, so it has its own S, its own localStorage and its own module variables,
   exactly as a second phone would. Its timers that repeat are switched off (setInterval does nothing): a test fires a
   background tick itself, so nothing happens that the test did not ask for. */
'use strict';
const { JSDOM, VirtualConsole } = require('jsdom');
const GIST_FILE = 'ironhub_data.json';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

function makeGist(id){
  const g = {id: id || 'labgist0001', revs: [], log: [], gates: [], n: 0, down: {}};
  const reply = (i) => {
    const rev = g.revs[i], files = {};
    Object.keys(rev.files).forEach(k => { files[k] = {filename: k, content: rev.files[k], truncated: false}; });
    return {id: g.id, files: files, history: g.revs.slice(0, i + 1).map(r => ({version: r.version})).reverse()};
  };
  const res = (obj) => ({ok: true, status: 200, headers: {get(){ return null; }}, json: async () => JSON.parse(JSON.stringify(obj)), text: async () => JSON.stringify(obj)});
  const bad = (status) => ({ok: false, status: status, headers: {get(){ return null; }}, json: async () => ({message: 'lab ' + status}), text: async () => ''});
  /* A write from outside any device: the seed, or "another device" a test does not need a whole app for. */
  g.commit = (by, patch) => {
    const files = Object.assign({}, g.revs.length ? g.revs[g.revs.length - 1].files : {});
    Object.keys(patch).forEach(k => { files[k] = patch[k]; });
    const rev = {version: 'rev' + String(++g.n).padStart(4, '0'), by: by, files: files};
    g.revs.push(rev);
    return rev;
  };
  g.head = () => g.revs[g.revs.length - 1];
  g.file = (rev) => JSON.parse((rev || g.head()).files[GIST_FILE]);      // {app, v, exportedAt, data}
  g.data = (rev) => g.file(rev).data;
  g.count = (dev, kind) => g.log.filter(r => (!dev || r.dev === dev) && (!kind || r.kind === kind)).length;
  /* Hold the next request that matches {dev, kind}. kind: 'get' (the gist), 'rev' (one revision), 'patch'.
     h.arrived resolves when the request is parked. Then one of:
       h.land()         it reaches the server now, and the device gets the answer
       h.drop()         it never reaches the server; the device's fetch rejects
       h.landThenDrop() it reaches the server, and the device never hears (its fetch rejects)
       h.status(500)    the server refuses it */
  g.gate = (match) => {
    const h = {match: match || {}, taken: false};
    h.arrived = new Promise(r => { h._arrive = r; });
    g.gates.push(h);
    return h;
  };
  g.fetchFor = (dev) => function(url, opts){
    url = String(url);
    const method = (opts && opts.method) || 'GET';
    const m = url.match(/^https:\/\/api\.github\.com\/gists\/([^\/?#]+)(?:\/([^\/?#]+))?$/);
    const rec = {dev: dev, method: method, url: url, kind: !m ? 'other' : method === 'PATCH' ? 'patch' : m[2] ? 'rev' : 'get'};
    g.log.push(rec);
    if(g.down[dev]) return Promise.reject(new TypeError('Failed to fetch'));
    if(!m || m[1] !== g.id) return Promise.reject(new TypeError('sync lab: no route for ' + url.slice(0, 80)));
    const run = () => {
      if(rec.kind === 'patch'){
        const body = JSON.parse(opts.body), patch = {};
        Object.keys(body.files || {}).forEach(k => { patch[k] = body.files[k].content; });
        rec.version = g.commit(dev, patch).version;
        return res(reply(g.revs.length - 1));
      }
      if(rec.kind === 'rev'){
        const i = g.revs.findIndex(r => r.version === m[2]);
        return i < 0 ? bad(404) : res(reply(i));
      }
      return g.revs.length ? res(reply(g.revs.length - 1)) : bad(404);
    };
    const h = g.gates.find(x => !x.taken && (!x.match.dev || x.match.dev === dev) && (!x.match.kind || x.match.kind === rec.kind));
    if(h){
      h.taken = true;
      return new Promise((resolve, reject) => {
        h.land = () => { try{ resolve(run()); }catch(e){ reject(e); } };
        h.drop = (msg) => reject(new TypeError(msg || 'Failed to fetch'));
        h.landThenDrop = () => { run(); reject(new TypeError('Failed to fetch')); };
        h.status = (s) => resolve(bad(s));
        h._arrive(rec);
      });
    }
    return Promise.resolve().then(run);
  };
  return g;
}

/* One copy of the app. opts: {headless, ls:{key:value} seeded before the app reads it, before(w)}.
   headless is the server runner's way in (IRONHUB_HEADLESS: the boot never runs). */
function makeDevice(name, gist, html, opts){
  opts = opts || {};
  const d = {name: name, alerts: [], errors: [], confirms: []};
  const vc = new VirtualConsole();
  // An exception nobody caught, which in a browser is a handler that died half way through.
  vc.on('jsdomError', e => { d.errors.push(String((e && e.detail && (e.detail.message || e.detail)) || (e && e.message) || e).slice(0, 300)); });
  const dom = new JSDOM(html, {runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.com/', virtualConsole: vc,
    beforeParse(w){
      if(opts.headless) w.IRONHUB_HEADLESS = true;
      w.fetch = gist.fetchFor(name);
      w.alert = (m) => { d.alerts.push(String(m)); };
      w.confirm = (m) => { d.confirms.push(String(m)); return true; };
      w.matchMedia = () => ({matches: false, addListener(){}, removeListener(){}, addEventListener(){}, removeEventListener(){}});
      w.Element.prototype.scrollIntoView = function(){};
      w.setInterval = function(){ return 0; };
      Object.keys(opts.ls || {}).forEach(k => { w.localStorage.setItem(k, opts.ls[k]); });
      if(opts.before) opts.before(w);
    }});
  d.w = dom.window;
  d.ev = (x) => d.w.eval(x);
  d.J = (x) => { const s = d.w.eval('JSON.stringify(' + x + ')'); return s === undefined ? undefined : JSON.parse(s); };
  /* The debounced push is a 2.5 s timer. A test cancels it and fires the push itself, at the moment it means to. */
  d.quiet = () => d.ev('clearTimeout(_pushTimer); _pushTimer = null;');
  d.act = (x) => { const r = d.ev(x); d.quiet(); return r; };
  d.connect = () => d.act("S.settings.ghToken = 'lab-token'; S.settings.gistId = " + JSON.stringify(gist.id) + "; S.settings.autoSync = true; save(false);");
  d.has = (coll, key) => d.ev('(S.' + coll + ' || []).some(function(r){ return r && SYNC_HISTORY.' + coll + '.key(r) === ' + JSON.stringify(key) + '; })');
  d.meta = () => d.J('{changedAt: S.meta.changedAt, pushedAt: S.meta.pushedAt, seen: syncSeenAt()}');
  d.close = () => { try{ d.w.close(); }catch(e){} };
  return d;
}

/* A small, made-up state: three sessions, three weigh-ins, two intake days. Fixed offsets from today, nothing random,
   nothing of his. Run on a device before it connects. */
function seedState(d){
  d.act("(function(){" +
    "var day = function(n){ return mesoAddDays(todayKey(), n); }, old = Date.now() - 6 * 3600000;" +
    "var log = function(id, n, dk, lift, w){ return {id: id, date: day(n), day: dk, t: old, entries: [{exercise: lift, sets: [{w: w, r: 5, e: 'solid', ef: 62}, {w: w, r: 4, e: 'grind', ef: 33}]}]}; };" +
    "S.logs = [log(1001, -9, 'D1', 'Barbell Bench Press', 150), log(1002, -6, 'D3', 'Barbell Back Squat', 205), log(1003, -2, 'D1', 'Barbell Bench Press', 155)];" +
    "S.weights = [{date: day(-9), lbs: 166.4, t: old}, {date: day(-6), lbs: 167.1, t: old}, {date: day(-2), lbs: 166.8, t: old}];" +
    "S.nutrition = [{date: day(-2), cals: 3150, protein: 148, t: old}, {date: day(-1), cals: 2900, protein: 151, t: old}];" +
    "save(false);" +
  "})()");
}

/* Two devices that have both seen the same snapshot: A wrote it, B pulled it. Returns {gist, A, B}. */
async function makePair(html, opts){
  opts = opts || {};
  const gist = makeGist();
  const A = makeDevice('A', gist, html, opts.A), B = makeDevice('B', gist, html, opts.B);
  await sleep(30);
  if(!opts.noSeed) seedState(A);     // noSeed: A's state came in through opts.A.ls
  A.connect();
  // A's first upload, written straight into the gist (a push needs a gist to read first).
  A.ev("window.__seed = syncPayload(); S.meta.changedAt = S.meta.pushedAt = _lastPushExportedAt; syncSeenSet(_lastPushExportedAt, true); localStorage.setItem(LS_KEY, JSON.stringify(S));" +
    " if(typeof syncBaseSeed === 'function') syncBaseSeed();");   // a device that opened in step with the cloud (the boot does this)
  gist.commit('A', {[GIST_FILE]: A.ev('window.__seed')});
  A.ev('delete window.__seed;');
  await sleep(5);
  B.connect();
  await B.ev('autoPullOnLoad()');
  B.quiet();
  await sleep(5);
  return {gist: gist, A: A, B: B, close(){ A.close(); B.close(); }};
}

/* Storage that refuses a large write (the state) and still takes a small one (a sync mark): a quota that is nearly
   full. Returns the way back. */
function storageTight(d, max){
  d.ev("window.__realSet = Storage.prototype.setItem; Storage.prototype.setItem = function(k, v){ if(String(v).length > " + (max || 2000) + ") throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); return window.__realSet.call(this, k, v); };");
  return () => d.ev('Storage.prototype.setItem = window.__realSet; delete window.__realSet;');
}
/* Wait until a device has stopped talking to the gist: no upload in the air, and no new request for a moment. */
async function settle(d, gist, ms){
  const end = Date.now() + (ms || 4000);
  let last = -1, still = 0;
  while(Date.now() < end){
    await sleep(60);
    const n = gist.log.length, busy = d.ev("typeof _pushFlight !== 'undefined' && _pushFlight !== null") || d.ev("typeof _bgPulling !== 'undefined' && _bgPulling === true");
    if(n === last && !busy){ if(++still >= 3) break; } else still = 0;
    last = n;
  }
  d.quiet();
}
/* Close the app and open it again: a new page over the same storage. The boot runs, and its own sync with it, as on
   his phone. Returns the new device (the old one is closed). */
async function reopen(d, gist, html, opts){
  const ls = {}, st = d.w.localStorage;
  for(let i = 0; i < st.length; i++){ const k = st.key(i); ls[k] = st.getItem(k); }
  d.close();
  const n = makeDevice(d.name, gist, html, Object.assign({ls: ls}, opts || {}));
  await settle(n, gist);
  return n;
}

module.exports = { makeGist, makeDevice, makePair, seedState, sleep, GIST_FILE, storageTight, settle, reopen };
