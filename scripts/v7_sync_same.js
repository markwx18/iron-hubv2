/* V7 stage 2C: is sync byte for byte what it was when nothing is deleted, nothing overlaps and storage works?
   And what does an OLDER build do with the state the new one writes?

     node scripts/v7_sync_same.js --a old.html [--b iron_hub.html] [--state some_state.json]

   Part 1 runs one scripted session (two devices, a fake gist, a clock that only this script moves, a seeded
   Math.random) on build A and again on build B, and compares every upload and what each device holds in
   localStorage['ironhub:v1'] after every step. Any difference is printed with the text around it. Exit 1 if any.
   Part 2 puts the NEW build on one device and the OLD build on the other and prints what the old one does with
   S.tombs (it should carry it and not act on it), and what the new one does when the old one puts a deleted row back.

   Dev-time only. Nothing here talks to GitHub: scripts/sync_lab.js refuses any address but its own fake gist.
   --state is optional and is never needed: without it the lab's made-up state is used. */
'use strict';
const fs = require('fs'), path = require('path');
const lab = require('./sync_lab.js');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const A_PATH = arg('--a'), B_PATH = arg('--b', path.join(__dirname, '..', 'iron_hub.html')), STATE = arg('--state');
if(!A_PATH){ console.error('usage: node scripts/v7_sync_same.js --a old.html [--b iron_hub.html] [--state state.json]'); process.exit(2); }
const htmlA = fs.readFileSync(A_PATH, 'utf8'), htmlB = fs.readFileSync(B_PATH, 'utf8');
const build = (h) => (h.match(/name="ironhub-build" content="([^"]+)"/) || [])[1];
const sleep = lab.sleep, q = JSON.stringify;

/* A clock only the script moves, and a random that repeats: two runs then stamp every row alike. */
function steady(clock, seed){
  return function(w){
    const R = w.Date;
    function D(){ const a = Array.prototype.slice.call(arguments); if(!(this instanceof D)) return new R(clock.t).toString();
      return a.length ? new (Function.prototype.bind.apply(R, [null].concat(a)))() : new R(clock.t); }
    D.prototype = R.prototype; D.now = function(){ return clock.t; }; D.parse = R.parse; D.UTC = R.UTC;
    w.Date = D;
    let s = seed >>> 0;
    w.Math.random = function(){ s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  };
}
const weigh = (d, n, lbs) => d.act("(function(){ var k = mesoAddDays(todayKey(), " + n + "); S.weights = S.weights.filter(function(w){ return w.date !== k; }); S.weights.push(stampRec({date: k, lbs: " + lbs + "})); save(); })()");
const push = (d) => d.ev('syncPush(false)');
const tick = (d) => d.ev('bgSyncTick()').then(() => d.quiet());
const held = (d) => d.w.localStorage.getItem('ironhub:v1');

async function session(html){
  const clock = {t: Date.parse('2026-12-16T15:00:00')}, step = () => { clock.t += 61000; };
  const optsA = {before: steady(clock, 11)}, optsB = {before: steady(clock, 22)};
  if(STATE) optsA.ls = {'ironhub:v1': fs.readFileSync(STATE, 'utf8')};
  const p = await lab.makePair(html, {A: optsA, B: optsB, noSeed: !!STATE}), A = p.A, B = p.B, g = p.gist, out = [];
  const snap = (name) => { out.push([name + ': A holds', held(A)], [name + ': B holds', held(B)]); };
  snap('start');
  step(); weigh(A, 0, 166.9);
  A.act("S.logs.push(stampRec({id: 2001, date: todayKey(), day: 'D2', entries: [{exercise: 'Lat Pulldown', sets: [{w: 140, r: 9, e: 'solid', ef: 62}]}]})); S.split.D1.exercises.push('Zz Lab Curl'); fuelTargetSet('cal', 3300, 'you'); save();");
  step(); await push(A); snap('A uploads a session, a weigh-in, a split change and a target');
  step(); await tick(B); snap('B pulls');
  step(); B.act('addNutrition({cals: 600, protein: 40})'); B.act('sessionMetaSet(2001, {feel: 4})');
  step(); await push(B); snap('B uploads intake and a feel');
  step(); await tick(A); snap('A pulls');
  step(); A.act('logOffToggle(2001)');
  step(); await push(A); step(); await tick(B); snap('A marks the session not counted, B pulls');
  step(); weigh(B, -1, 167.3); step(); await push(B); snap('B uploads while A is behind');
  step(); weigh(A, -2, 166.2); step(); await push(A); snap('A, behind, uploads: its check pulls first');
  g.revs.forEach((r, i) => { Object.keys(r.files).sort().forEach(k => out.push(['upload ' + (i + 1) + ' by ' + r.by + ', ' + k, r.files[k]])); });
  const errs = A.errors.concat(B.errors).filter(e => !/Not implemented/.test(e));
  p.close();
  // The Discord snapshot carries the build's own name, which is the one thing that is meant to differ.
  const mark = build(html);
  out.forEach(x => { x[1] = String(x[1]).split('"build":"' + mark + '"').join('"build":"(this build)"'); });
  return {out: out, errs: errs, uploads: g.revs.length};
}

async function mixed(){
  const g = lab.makeGist(), N = lab.makeDevice('new', g, htmlB), O = lab.makeDevice('old', g, htmlA);
  await sleep(30); lab.seedState(N); N.connect();
  N.ev("window.__seed = syncPayload(); S.meta.changedAt = S.meta.pushedAt = _lastPushExportedAt; syncSeenSet(_lastPushExportedAt, true); localStorage.setItem(LS_KEY, JSON.stringify(S)); if(typeof syncBaseSeed === 'function') syncBaseSeed();");
  g.commit('new', {[lab.GIST_FILE]: N.ev('window.__seed')}); await sleep(5);
  O.connect(); await O.ev('autoPullOnLoad()'); O.quiet(); await sleep(5);
  const has = (d, id) => d.has('logs', 'l|' + id), cloud = (id) => g.data().logs.some(l => l.id === id), tombs = (x) => (x.tombs || []).length;
  const say = (l) => console.log('  ' + l);
  N.act('delLog(1002)'); await sleep(5); await push(N); await sleep(5);
  say('the new build deletes session 1002 and uploads: in the cloud = ' + cloud(1002) + ', tombstones in the cloud = ' + tombs(g.data()));
  await tick(O);
  say('the old build pulls: it holds the session = ' + has(O, 1002) + ', it holds S.tombs = ' + tombs(O.J('S')) + ' (carried, not acted on)');
  weigh(O, -1, 167.3); await sleep(5); await push(O); await sleep(5);
  say('the old build uploads a weigh-in: tombstones in the cloud after its upload = ' + tombs(g.data()) + ', session in the cloud = ' + cloud(1002));
  const O2 = lab.makeDevice('old2', g, htmlA, {ls: {'ironhub:v1': held(O)}}); await sleep(40);
  say('the old build is closed and opened again: S.tombs after load() = ' + tombs(O2.J('S')) + ', the app drew = ' + (O2.w.document.getElementById('botnav').innerHTML.length > 0) + ', errors = ' + O2.errors.filter(e => !/Not implemented/.test(e)).length);
  O2.close();
  await tick(N);
  // The old build is behind, its upload is in the air, and the new build deletes another session meanwhile.
  weigh(O, -2, 167.9);
  const gate = g.gate({dev: 'old', kind: 'patch'}), po = push(O); await gate.arrived; await sleep(5);
  N.act('delLog(1003)'); await sleep(5); await push(N); await sleep(5);
  const mid = cloud(1003);
  gate.land(); await po; await sleep(5);
  say('the old build’s upload lands late over a second delete: in the cloud before = ' + mid + ', after = ' + cloud(1003) + ', tombstones in the cloud = ' + tombs(g.data()) + ' (the old build does not know to keep them)');
  await tick(N); await sleep(5); await push(N); await sleep(5);
  say('the new build’s next tick and upload: it holds the session = ' + has(N, 1003) + ', in the cloud = ' + cloud(1003) + ', tombstones in the cloud = ' + tombs(g.data()));
  await tick(O);
  say('the old build pulls again: it holds the session = ' + has(O, 1003));
  N.close(); O.close();
}

(async () => {
  console.log('Sync, build ' + build(htmlA) + ' against ' + build(htmlB) + (STATE ? ', on ' + path.basename(STATE) : ', on the lab’s made-up state') + '  (fake gist, no network)\n');
  console.log('1. The same session on each build: every upload, and what each device holds after every step');
  const a = await session(htmlA), b = await session(htmlB);
  let diff = 0;
  const n = Math.max(a.out.length, b.out.length);
  for(let i = 0; i < n; i++){
    const x = a.out[i], y = b.out[i];
    if(x && y && x[0] === y[0] && x[1] === y[1]) continue;
    diff++;
    let at = 0; const s = (x && x[1]) || '', t = (y && y[1]) || '';
    while(at < s.length && at < t.length && s[at] === t[at]) at++;
    console.log('  DIFFERENT  ' + ((x || y)[0]) + '  at character ' + at + '\n    A: ' + q(s.slice(Math.max(0, at - 60), at + 80)) + '\n    B: ' + q(t.slice(Math.max(0, at - 60), at + 80)));
  }
  const bytes = a.out.reduce((s, x) => s + x[1].length, 0);
  console.log('  ' + (n - diff) + ' of ' + n + ' compared items are byte for byte the same (' + a.uploads + ' uploads on A, ' + b.uploads + ' on B; ' + bytes + ' characters compared)');
  console.log('  uncaught errors: A ' + a.errs.length + ', B ' + b.errs.length + (b.out.some(x => /"tombs"/.test(x[1])) ? '   NOTE: build B wrote "tombs" with no delete' : ''));
  console.log('\n2. The new build on one device, the old build on the other');
  try{ await mixed(); }catch(e){ console.log('  could not run: ' + String(e && e.stack || e).split('\n').slice(0, 3).join(' | ')); diff++; }
  console.log('\n' + (diff ? diff + ' DIFFERENCE' + (diff === 1 ? '' : 'S') : 'No difference') + ' in part 1.');
  process.exit(diff ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
