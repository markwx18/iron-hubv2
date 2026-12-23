/* V7 stage 2C, and the final review (v7zc, S7 on): does each suspected sync defect in docs/V7_SYNC.md really happen?

   node scripts/v7_sync_repro.js            the working copy
   IRONHUB_HTML=old.html node scripts/v7_sync_repro.js

   Two (sometimes three) whole copies of the app, each in its own jsdom with its own storage, talk to ONE fake gist held in
   memory (scripts/sync_lab.js). Nothing here reaches GitHub, and no real token, gist or state is read. Each item works the
   functions the buttons and the timers call, prints CONFIRMED or NOT REPRODUCED with what it saw, and the script always
   exits 0: it reports, it is not a gate. (An error while setting an item up prints COULD NOT RUN, which is neither.)
   A stage that fixes an item adds its own test to the suite; this file is not run by it. */
'use strict';
const fs = require('fs'), path = require('path');
const lab = require('./sync_lab.js');
const HTML = process.env.IRONHUB_HTML || path.join(__dirname, '..', 'iron_hub.html');
const html = fs.readFileSync(HTML, 'utf8');
const sleep = lab.sleep, q = JSON.stringify;
const ONLY = process.argv.slice(2);

const res = {yes: [], no: [], bad: []};
async function item(id, what, fn){
  if(ONLY.length && !ONLY.some(o => id.indexOf(o) === 0)) return;
  let r;
  try{ r = await fn(); }
  catch(e){ res.bad.push(id); console.log('\n' + id + '  COULD NOT RUN  ' + what + '\n    ' + String(e && e.stack || e).split('\n').slice(0, 3).join('\n    ')); return; }
  (r.hit ? res.yes : res.no).push(id);
  console.log('\n' + id + '  ' + (r.hit ? 'CONFIRMED' : 'NOT REPRODUCED') + '  ' + what);
  r.saw.forEach(l => console.log('    ' + l));
}
/* His taps, written as the lines the button's own function runs where that function reads a form. */
const weigh = (d, n, lbs) => d.act("(function(){ var k = mesoAddDays(todayKey(), " + n + "); S.weights = S.weights.filter(function(w){ return w.date !== k; }); S.weights.push(stampRec({date: k, lbs: " + lbs + "})); save(); })()");
const weightOn = (d, n) => d.J("S.weights.filter(function(w){ return w.date === mesoAddDays(todayKey(), " + n + "); }).map(function(w){ return w.lbs; })");
const newLog = (d, id) => d.act("S.logs.push(stampRec({id: " + id + ", date: todayKey(), day: 'D2', entries: [{exercise: 'Lat Pulldown', sets: [{w: 140, r: 9, e: 'solid', ef: 62}]}]})); save();");
const hasLog = (d, id) => d.has('logs', 'l|' + id);
const inGist = (g, id) => g.data().logs.some(l => l.id === id);
const push = (d) => d.ev('syncPush(false)');
const tick = (d) => d.ev('bgSyncTick()').then(() => d.quiet());
const health = (d) => d.ev('syncHealth().state');
const realErrors = (d) => d.errors.filter(e => !/Not implemented/.test(e));
/* Storage that refuses every write, as a full quota does. Returns the way back. */
function storageFull(d){
  d.ev("window.__realSet = Storage.prototype.setItem; Storage.prototype.setItem = function(){ throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); };");
  return () => d.ev('Storage.prototype.setItem = window.__realSet; delete window.__realSet;');
}
const stored = (d) => JSON.parse(d.w.localStorage.getItem('ironhub:v1') || '{}');
/* What the Inbox says a pull replaced (a build from before v7n says nothing: it has no such note). */
const replSaid = (d) => d.J("(typeof syncReplNotes === 'function' ? syncReplNotes() : []).map(function(x){ return x.what.join(', '); })");
const saidLine = (d) => { const s = replSaid(d); return s.length ? 'the Inbox now says a change here was replaced: ' + q(s) : 'nothing on this device says so'; };

(async () => {
  console.log('Iron Hub sync reproductions, build ' + (html.match(/name="ironhub-build" content="([^"]+)"/) || [])[1] + '  (fake gist, no network)');

  // ================= 1. A DELETED SESSION =================
  await item('S1a', 'a session deleted on one device comes back when the other device pushed first', async () => {
    const p = await lab.makePair(html), A = p.A, B = p.B, g = p.gist;
    weigh(B, -1, 167.3); await push(B); await sleep(5);                 // B uploads; A has not read it
    A.act('delLog(1002)'); const gone = !hasLog(A, 1002); await sleep(5);
    await push(A);                                                       // the push his delete scheduled
    const r = {hit: gone && hasLog(A, 1002) && inGist(g, 1002), saw: [
      'A deleted the squat session: gone from A = ' + gone + ' (he was asked: ' + q(A.confirms[0]) + ')',
      'after A’s own upload: on A = ' + hasLog(A, 1002) + ', in the cloud = ' + inGist(g, 1002),
      'B’s weigh-in reached A in the same step: ' + q(weightOn(A, -1))]};
    p.close(); return r;
  });
  await item('S1b', 'the same, when the minute tick does the upload instead of the save’s own timer', async () => {
    const p = await lab.makePair(html), A = p.A, B = p.B, g = p.gist;
    weigh(B, -1, 167.3); await push(B); await sleep(5);
    A.act('delLog(1002)'); await sleep(5);
    await tick(A);
    const r = {hit: hasLog(A, 1002) && inGist(g, 1002), saw: ['after the tick: on A = ' + hasLog(A, 1002) + ', in the cloud = ' + inGist(g, 1002)]};
    p.close(); return r;
  });
  await item('S1c', 'a session deleted and uploaded comes back from a device that still holds it', async () => {
    const p = await lab.makePair(html), A = p.A, B = p.B, g = p.gist;
    A.act('delLog(1002)'); await sleep(5); await push(A); await sleep(5);
    const p2 = await lab.makePair(html);                                 // a second pair: B has unsent work when it next syncs
    p2.A.act('delLog(1002)'); await sleep(5); await push(p2.A); await sleep(5);
    await tick(B);
    weigh(p2.B, -1, 167.3); await sleep(5); await push(p2.B);
    const r = {hit: hasLog(B, 1002) || inGist(g, 1002) || hasLog(p2.B, 1002) || inGist(p2.gist, 1002), saw: [
      'B only pulls: on B = ' + hasLog(B, 1002) + ', in the cloud = ' + inGist(g, 1002),
      'B has an unsent weigh-in and uploads: on B = ' + hasLog(p2.B, 1002) + ', in the cloud = ' + inGist(p2.gist, 1002) + ', its weigh-in went up = ' + (p2.gist.data().weights.length === 4)]};
    p.close(); p2.close(); return r;
  });
  await item('S1d', 'an upload from the other device that lands late brings a deleted session back', async () => {
    const p = await lab.makePair(html), A = p.A, B = p.B, g = p.gist;
    weigh(B, -1, 167.3);
    const gb = g.gate({dev: 'B', kind: 'patch'}), pb = push(B); await gb.arrived; await sleep(5);   // B checked, and its upload is stuck (a PC going to sleep)
    A.act('delLog(1002)'); weigh(A, 0, 166.9); await sleep(5); await push(A); await sleep(5);       // A deletes, weighs in, uploads
    const mid = inGist(g, 1002);
    gb.land(); await pb; await sleep(5);                                                            // B's upload arrives, and repairs what it covered
    const cloud = inGist(g, 1002);
    await tick(A);
    const r = {hit: !mid && hasLog(A, 1002), saw: [
      'after A’s delete and upload, in the cloud = ' + mid,
      'after B’s late upload and its repair (' + g.count('B', 'patch') + ' uploads from B): in the cloud = ' + cloud + ', A’s weigh-in kept = ' + (g.data().weights.some(w => w.lbs === 166.9)),
      'after A’s next minute tick: on A = ' + hasLog(A, 1002)]};
    p.close(); return r;
  });
  await item('S1e', 'the other deletes (a pain flag, a practice entry, today’s check-in, a forecast, a forecast rating) have the same hole', async () => {
    const p = await lab.makePair(html), A = p.A, B = p.B, g = p.gist;
    A.act("painState().unshift(stampRec({id: 'px1', date: todayKey(), exercise: 'Barbell Bench Press', level: 1, note: ''}));" +
      "S.practice = [stampRec({id: 'bp1', date: todayKey(), lift: 'Barbell Bench Press', sets: [{w: 95, r: 5}]})];" +
      "S.readiness.push(stampRec({date: todayKey(), sleep: '7-8', sore: 'mild', energy: 'ok', tier: 'ok'}));" +
      "S.forecasts = [stampRec({id: 'fc1', agent: 'delta', kind: 'look', subject: 'Bench', ask: 'a typo', madeOn: todayKey(), at: Date.now()}), stampRec({id: 'fc2', agent: 'delta', kind: 'look', subject: 'Squat', ask: 'where by March', madeOn: todayKey(), at: Date.now()})];" +
      "S.forecastRatings = [stampRec({id: 'fc2', rating: 4, note: '', at: Date.now(), day: todayKey()})]; save();");
    await sleep(5); await push(A); await sleep(5); await tick(B); await sleep(5);
    weigh(B, -1, 167.3); await push(B); await sleep(5);
    A.act("painRemove('px1'); bpDelete({dataset: {bpId: 'bp1'}}); redoReadiness(); fcRemove('fc1'); fcRateUndo('fc2');");
    const gone = !A.has('pain', 'x|px1') && !A.has('practice', 'b|bp1') && !A.ev('!!todayReadiness()') && !A.has('forecasts', 'f|fc1') && !A.has('forecastRatings', 'v|fc2');
    await sleep(5); await push(A);
    const back = {pain: A.has('pain', 'x|px1'), practice: A.has('practice', 'b|bp1'), checkin: A.ev('!!todayReadiness()'), forecast: A.has('forecasts', 'f|fc1'), rating: A.has('forecastRatings', 'v|fc2')};
    const r = {hit: gone && (back.pain || back.practice || back.checkin || back.forecast || back.rating), saw: ['all five gone from A after his taps = ' + gone, 'after A’s upload, back on A: ' + q(back)]};
    p.close(); return r;
  });

  // ================= 2. TWO PUSHES IN FLIGHT =================
  await item('S2a', 'two uploads overlap, the first lands and the second is lost: the app says all is backed up', async () => {
    const p = await lab.makePair(html), A = p.A, B = p.B, g = p.gist;
    weigh(A, 0, 166.9);
    const g1 = g.gate({dev: 'A', kind: 'patch'}), p1 = push(A); await g1.arrived; await sleep(5);    // a slow upload at the gym
    newLog(A, 2001);                                                                                // he ends the session meanwhile
    const g2 = g.gate({dev: 'A', kind: 'patch'}), p2 = push(A);
    const both = await Promise.race([g2.arrived.then(() => true), sleep(400).then(() => false)]);
    if(both){ g1.land(); await p1; g2.drop(); await p2; }           // the signal drops as he walks out
    else{ g1.land(); const came = await Promise.race([g2.arrived.then(() => true), sleep(1500).then(() => false)]);   // it waited its turn
      if(came) g2.drop(); await p1; await p2; }
    await sleep(5);
    const m = A.meta(), st = health(A), cloud = inGist(g, 2001);
    await tick(B); weigh(B, -1, 167.3); await push(B); await sleep(5);                               // the other device (or the server) uploads next
    await tick(A);
    const r = {hit: !cloud && st === 'ok' && !hasLog(A, 2001), saw: [
      'two uploads in the air at once = ' + both + ' (uploads A sent: ' + g.count('A', 'patch') + ')',
      'the first landed, the second never reached the cloud: session in the cloud = ' + cloud,
      'A says changedAt ' + (m.changedAt > m.pushedAt ? '>' : '<=') + ' pushedAt, backup state = ' + q(st) + (st === 'ok' ? ' (nothing will retry)' : ' (it will retry)'),
      'after the other device uploads and A’s next tick: session on A = ' + hasLog(A, 2001) + ', in the cloud = ' + inGist(g, 2001)]};
    p.close(); return r;
  });
  await item('S2b', 'two uploads overlap and land in the wrong order: the older copy stays in the cloud', async () => {
    const p = await lab.makePair(html), A = p.A, B = p.B, g = p.gist;
    weigh(A, 0, 166.9);
    const g1 = g.gate({dev: 'A', kind: 'patch'}), p1 = push(A); await g1.arrived; await sleep(5);
    newLog(A, 2001);
    const g2 = g.gate({dev: 'A', kind: 'patch'}), p2 = push(A);
    const both = await Promise.race([g2.arrived.then(() => true), sleep(400).then(() => false)]);
    if(!both){ g1.land(); const came = await Promise.race([g2.arrived.then(() => true), sleep(1500).then(() => false)]);
      if(came) g2.land(); await p1; await p2; await sleep(5);
      await tick(B); weigh(B, -1, 167.3); await push(B); await sleep(5); await tick(A);
      const r0 = {hit: !hasLog(A, 2001) || !inGist(g, 2001), saw: ['the second upload waited for the first, so they cannot land in the wrong order: uploads in the air at once = 1, sent = ' + g.count('A', 'patch'),
        'after both, the other device’s upload and A’s tick: session on A = ' + hasLog(A, 2001) + ', in the cloud = ' + inGist(g, 2001) + ', backup state = ' + q(health(A))]};
      p.close(); return r0; }
    g2.land(); await p2; await sleep(5); g1.land(); await p1; await sleep(5);
    const st = health(A), cloud = inGist(g, 2001);
    await tick(B); weigh(B, -1, 167.3); await push(B); await sleep(5);
    await tick(A);
    const r = {hit: !cloud && st === 'ok' && !hasLog(A, 2001), saw: [
      'the newer upload landed first, then the older one over it: session in the cloud = ' + cloud + ', backup state on A = ' + q(st),
      'after the other device uploads and A’s next tick: session on A = ' + hasLog(A, 2001) + ', in the cloud = ' + inGist(g, 2001)]};
    p.close(); return r;
  });
  await item('S2c', 'a manual Push during the scheduled one puts two uploads in the air', async () => {
    const p = await lab.makePair(html), A = p.A, g = p.gist;
    weigh(A, 0, 166.9);
    const g1 = g.gate({dev: 'A', kind: 'patch'}), p1 = push(A); await g1.arrived;
    const g2 = g.gate({dev: 'A', kind: 'patch'}), p2 = A.ev('syncPush(true)');
    const both = await Promise.race([g2.arrived.then(() => true), sleep(400).then(() => false)]);
    g1.land();
    if(both){ await p1; g2.land(); await p2; }
    else{ const came = await Promise.race([g2.arrived.then(() => true), sleep(1500).then(() => false)]); if(came) g2.land(); await p1; await p2; }
    const r = {hit: both, saw: ['uploads in the air at once = ' + (both ? 2 : 1) + ', uploads sent in all = ' + g.count('A', 'patch') + ', backup state after = ' + health(A)]};
    p.close(); return r;
  });

  // ================= 3. A STORAGE FAILURE =================
  await item('S3a', 'the phone’s storage refuses a write while he logs a set', async () => {
    const g = lab.makeGist(), A = lab.makeDevice('A', g, html); await sleep(30); lab.seedState(A);
    A.ev("_startLiveNow('D1'); if(warmOpen()) warmFinish(true);");
    const dock = () => { A.ev("document.getElementById('dockW').value = '150'; document.getElementById('dockR').value = '5';"); };
    const tap = () => { A.w.document.getElementById('liveLogBtn').click(); };
    const sets = () => A.ev('live.exercises[liveActiveIdx].sets.length'), shown = () => A.w.document.getElementById('liveBody').innerHTML;
    dock(); tap(); const ok1 = sets();                                   // one set with storage working
    const back = storageFull(A), before = shown(), e0 = realErrors(A).length;
    dock(); tap(); const n1 = sets(), same1 = shown() === before;
    dock(); tap(); const n2 = sets();                                    // nothing moved, so he taps again
    const draft = JSON.parse(A.w.localStorage.getItem('ironhub:live') || '{}'), dn = draft.exercises ? draft.exercises[A.ev('liveActiveIdx')].sets.length : 0;
    const errs = realErrors(A).slice(e0);
    const r = {hit: n1 === ok1 + 1 && same1, saw: [
      'with storage working, one tap = ' + ok1 + ' set',
      'storage full, one tap: sets in memory = ' + n1 + ', the screen changed = ' + !same1 + ', alerts = ' + A.alerts.length + ', error nobody caught = ' + q((errs[0] || '').slice(0, 90)),
      'he taps again: sets in memory = ' + n2 + (same1 ? ' (the same set twice)' : ' (his next set)') + ', sets in the saved draft = ' + dn,
      'what the app says about it: ' + q(A.ev("(function(){ try{ var h = syncHealth(); return h.store ? syncStoreText(h) : ''; }catch(e){ return ''; } })()").slice(0, 160))]};
    back();
    A.close(); return r;
  });
  await item('S3b', 'the phone’s storage refuses a write when he ends the session', async () => {
    const g = lab.makeGist(), A = lab.makeDevice('A', g, html); await sleep(30); lab.seedState(A);
    A.ev("_startLiveNow('D1'); if(warmOpen()) warmFinish(true);");
    A.ev("live.exercises[0].sets.push({w: 150, r: 5, e: 'solid', ef: 62, ts: Date.now()}); saveLiveDraft();");
    const n0 = A.ev('S.logs.length'), back = storageFull(A), e0 = realErrors(A).length;
    let threw = ''; try{ A.ev('endLiveSession()'); }catch(e){ threw = String(e.message || e); }
    const n1 = A.ev('S.logs.length'), still = A.ev('!!live'), sum = A.ev("/\\b(show|on|open)\\b/.test(document.getElementById('summaryOverlay').className)");
    let again = ''; try{ if(still) A.ev('endLiveSession()'); }catch(e){ again = String(e.message || e); }
    const n2 = A.ev('S.logs.length'), armed = A.ev('!!_pushTimer');
    back(); A.quiet();
    const r = {hit: !!threw && n1 === n0 + 1 && still, saw: [
      'End session threw = ' + q(threw.slice(0, 60)) + ', the session is in memory = ' + (n1 === n0 + 1) + ', in storage = ' + (stored(A).logs.length === n1),
      'LIVE is still open = ' + still + ', the summary came up = ' + sum,
      (still ? 'he taps End again: sessions in memory = ' + (n2 - n0) + (n2 - n0 === 2 ? ' (the same session twice)' : '') + (again ? ', threw again' : '') : 'sessions in memory = ' + (n2 - n0) + ', an upload is scheduled = ' + armed)]};
    A.close(); return r;
  });
  await item('S3c', 'the phone’s storage refuses every write as the app opens', async () => {
    const g = lab.makeGist(), A0 = lab.makeDevice('A0', g, html); await sleep(30); lab.seedState(A0);
    const ls = {'ironhub:v1': A0.w.localStorage.getItem('ironhub:v1')}; A0.close();
    const A = lab.makeDevice('A', g, html, {ls: ls, before(w){ w.Storage.prototype.setItem = function(){ throw new w.DOMException('The quota has been exceeded.', 'QuotaExceededError'); }; }});
    await sleep(60);
    const nav = A.w.document.getElementById('botnav').innerHTML.trim().length > 0, home = (A.w.document.getElementById('home') || {innerHTML: ''}).innerHTML.length > 200;
    const errs = realErrors(A);
    let t = ''; try{ A.ev('save()'); }catch(e){ t = String(e.message || e); }
    A.quiet();
    const r = {hit: !nav || !home || errs.length > 0, saw: ['the app drew its navigation = ' + nav + ', Today = ' + home + ', sessions loaded = ' + A.ev('S.logs.length'), 'errors nobody caught while opening = ' + errs.length + (errs[0] ? ' ' + q(errs[0].slice(0, 90)) : ''),
      'a save() after it opened ' + (t ? 'threw ' + q(t.slice(0, 50)) : 'did not throw') + '; anything on screen about storage = ' + /storage/i.test(A.ev("(function(){ try{ return JSON.stringify(notifItems()) + JSON.stringify(syncHealth()); }catch(e){ return ''; } })()"))]};
    A.close(); return r;
  });
  await item('S3d', 'storage is full and the other device has pushed: this device can never upload', async () => {
    const p = await lab.makePair(html), A = p.A, B = p.B, g = p.gist;
    weigh(B, -1, 167.3); await push(B); await sleep(5);
    const back = storageFull(A);
    try{ weigh(A, 0, 166.9); }catch(e){}
    A.quiet();
    A.ev("try{ showMainTab('settings'); }catch(e){}");
    await A.ev('syncPush(true)'); const msg1 = A.ev("(document.getElementById('syncMsg') || {}).textContent || ''");
    await sleep(5); await A.ev('syncPush(true)'); await sleep(5); await tick(A).catch(() => {});
    const sent = g.count('A', 'patch'), st = health(A);
    back();
    const r = {hit: sent === 0, saw: ['three tries (two Push taps and a minute tick): uploads from A = ' + sent + ', his weigh-in in the cloud = ' + g.data().weights.some(w => w.lbs === 166.9),
      'what Push said: ' + q(msg1.slice(0, 170)), 'backup state = ' + q(st) + ', his weigh-in still in memory = ' + q(weightOn(A, 0))]};
    p.close(); return r;
  });
  await item('S3e', 'storage is full and nothing else changed: an upload that worked is reported as failed', async () => {
    const p = await lab.makePair(html), A = p.A, g = p.gist;
    const back = storageFull(A);
    try{ weigh(A, 0, 166.9); }catch(e){}
    A.quiet();
    A.ev("try{ showMainTab('settings'); }catch(e){}");
    await A.ev('syncPush(true)'); const msg = A.ev("(document.getElementById('syncMsg') || {}).textContent || ''");
    const cloud = g.data().weights.some(w => w.lbs === 166.9), note = A.J('syncNote()');
    back();
    const r = {hit: cloud && !/Pushed to cloud/.test(msg), saw: ['his weigh-in is in the cloud = ' + cloud + ' (uploads from A = ' + g.count('A', 'patch') + ')', 'what Push said: ' + q(msg.slice(0, 120)), 'the backup note this device keeps = ' + q(note)]};
    p.close(); return r;
  });

  // ================= 4. UNSENT EDITS THAT ARE NOT HISTORY =================
  await item('S4', 'a split, schedule and target change made offline is replaced when the other device pushed something else, and nothing says so', async () => {
    const p = await lab.makePair(html), A = p.A, B = p.B, g = p.gist;
    g.down.A = true;                                                     // no signal
    A.act("S.split.D1.exercises.push('Zz Lab Curl'); S.schedule[0] = 'D1'; fuelTargetSet('cal', 3300, 'you'); save();");
    await push(A); await sleep(5);
    const was = A.J("{lift: dayExNames('D1').indexOf('Zz Lab Curl') >= 0, sun: S.schedule[0], cal: calTarget()}");
    weigh(B, -1, 167.3); await push(B); await sleep(5);                   // the other device uploads a weigh-in
    const ids0 = A.J('notifItems().map(function(i){ return i.id; })'), log0 = A.ev('(agState().log || []).length');
    g.down.A = false;
    await tick(A);
    const now = A.J("{lift: dayExNames('D1').indexOf('Zz Lab Curl') >= 0, sun: S.schedule[0], cal: calTarget()}");
    const said = A.J('notifItems().map(function(i){ return i.id; })').filter(i => ids0.indexOf(i) < 0 && !/^(std|plan|plateau):/.test(i));
    const logN = A.J('(agState().log || []).map(function(l){ return l.text; })').filter(t => /replac|overwr|split|schedule|target/i.test(t)).length; void log0;
    const hist = A.J("S.targetHist.filter(function(r){ return r.to === 3300; }).length");
    const r = {hit: was.lift && !now.lift && now.cal !== 3300 && !said.some(i => /^sync:repl:/.test(i)), saw: [
      'offline on A: new lift on D1 = ' + was.lift + ', Sunday = ' + was.sun + ', calorie target = ' + was.cal,
      'after A is back online: new lift on D1 = ' + now.lift + ', Sunday = ' + now.sun + ', calorie target = ' + now.cal + '; in the cloud the target is ' + g.data().fuel.calTarget,
      'the target history still says he changed it to 3300 (rows = ' + hist + '), so the history and the target disagree',
      'new Inbox items about it = ' + q(said.map(i => i.replace(/\d{6,}/, 'N'))) + ', lines in the agents’ feed about it = ' + logN + ', backup state = ' + q(health(A)),
      saidLine(A)]};
    p.close(); return r;
  });

  // ================= 5. DUPLICATES =================
  await item('S5a', 'a cloud copy that holds one row twice (a weigh-in, a session) is taken as it is', async () => {
    const p = await lab.makePair(html), A = p.A, g = p.gist;
    const f = g.file(), wk = f.data.weights[2], lg = f.data.logs[2];
    f.data.weights.push(Object.assign({}, wk, {lbs: 169.9})); f.data.logs.push(JSON.parse(q(lg)));
    f.exportedAt = Date.now() + 50; f.data.meta.changedAt = f.exportedAt;
    g.commit('X', {[lab.GIST_FILE]: q(f)}); await sleep(80);
    const sets0 = A.J("(function(){ var n = 0; historyFor('Barbell Bench Press').forEach(function(h){ n += h.sets.length; }); return n; })()");
    const vol0 = A.J("weeklyVolumeByGroup(mesoAddDays(todayKey(), -6), todayKey())");
    await tick(A);
    const nW = A.ev("S.weights.filter(function(w){ return w.date === " + q(wk.date) + "; }).length"), nL = A.ev("S.logs.filter(function(l){ return l.id === " + lg.id + "; }).length");
    const vol1 = A.J("weeklyVolumeByGroup(mesoAddDays(todayKey(), -6), todayKey())");
    const hist1 = A.J("historyFor('Barbell Bench Press').length"), series = A.J("e1rmSeries('Barbell Bench Press').length");
    weigh(A, 0, 166.9); await sleep(5); await push(A);
    const r = {hit: nW === 2 && nL === 2, saw: [
      'after the pull: weigh-ins for that date = ' + nW + ', copies of that session = ' + nL,
      'this week’s chest sets before = ' + q(vol0.Chest) + ', after = ' + q(vol1.Chest) + '; bench sessions the engine reads = ' + hist1 + ' (3 are real), e1RM points = ' + series,
      'after A’s next upload the cloud still holds ' + g.data().logs.filter(l => l.id === lg.id).length + ' copies of the session and ' + g.data().weights.filter(w => w.date === wk.date).length + ' weigh-ins for the date',
      'can the app itself write one key twice? The merge refuses: mergeHistoryWhere() given the same new weigh-in twice adds ' + A.ev("(function(){ var k = mesoAddDays(todayKey(), -20); return mergeHistoryWhere({weights: [{date: k, lbs: 165, t: 1}, {date: k, lbs: 166, t: 2}]}, function(){ return true; }); })()")]};
    p.close(); return r;
  });

  // ================= 6. ONE ROW EDITED ON BOTH DEVICES =================
  await item('S6a', 'he marks a session "doesn’t count" on one device and answers how it felt on the other', async () => {
    const p = await lab.makePair(html), A = p.A, B = p.B, g = p.gist;
    B.act('sessionMetaSet(1003, {feel: 4})'); await sleep(5); await push(B); await sleep(5);
    A.act('logOffToggle(1003)'); const marked = A.ev('!!logOff(S.logs.filter(function(l){ return l.id === 1003; })[0])'); await sleep(5);
    await push(A);
    const row = A.J('sessionMetaFor(1003)'), off = A.ev('!!logOff(S.logs.filter(function(l){ return l.id === 1003; })[0])');
    const r = {hit: marked && !off, saw: ['marked on A = ' + marked + '; after A’s upload: still marked = ' + off + ', the row = ' + q({feel: row && row.feel, off: !!(row && row.off)}) + ', in the cloud off = ' + !!(g.data().sessionMeta || []).some(m => m.id === 1003 && m.off), saidLine(A)]};
    p.close(); return r;
  });
  await item('S6b', 'he adds to today’s intake while the other device has pushed something unrelated', async () => {
    const p = await lab.makePair(html), A = p.A, B = p.B, g = p.gist;
    A.act('addNutrition({cals: 600, protein: 40})'); await sleep(5); await push(A); await sleep(5); await tick(B);
    weigh(B, -1, 167.3); await sleep(5); await push(B); await sleep(5);     // B never touches intake
    A.act('addNutrition({cals: 700, protein: 45})'); const mine = A.J('S.nutrition.filter(function(n){ return n.date === todayKey(); })[0].cals'); await sleep(5);
    await push(A);
    const now = A.J('S.nutrition.filter(function(n){ return n.date === todayKey(); })[0].cals');
    const r = {hit: mine === 1300 && now === 600, saw: ['today on A after the second plate = ' + mine + ' cal; after A’s upload = ' + now + ' cal; in the cloud = ' + g.data().nutrition.filter(n => n.cals === 600 || n.cals === 1300).map(n => n.cals).join(), saidLine(A)]};
    p.close(); return r;
  });
  await item('S6c', 'both devices log today’s weigh-in: the later one loses', async () => {
    const p = await lab.makePair(html), A = p.A, B = p.B, g = p.gist;
    weigh(B, 0, 167.0); await sleep(5); await push(B); await sleep(20);
    weigh(A, 0, 168.2); await sleep(5); await push(A);
    const a = weightOn(A, 0);
    const r = {hit: a.length === 1 && a[0] === 167.0, saw: ['B logged 167.0, then A logged 168.2 (newer); after A’s upload A holds ' + q(a) + ' and the cloud ' + q(g.data().weights.filter(w => w.lbs === 167.0 || w.lbs === 168.2).map(w => w.lbs)), saidLine(A)]};
    p.close(); return r;
  });

  // ================= 7. A RESTORE, AND THE DELETES BEFORE IT (the final review, v7zc) =================
  const tombs = (d) => d.J("(S.tombs || []).map(function(t){ return t.key; })");
  const importTo = (d, bk) => { d.w.__bk = bk; d.act('importApply(JSON.parse(window.__bk)); save();'); };
  await item('S7a', 'a session he deleted, then brought back by importing a backup, is deleted again by the other device', async () => {
    const p = await lab.makePair(html), A = p.A, B = p.B, g = p.gist;
    const bk = A.ev('JSON.stringify(exportPayload())');                 // the backup, taken while the session was there
    await sleep(5);
    A.act('delLog(1002)'); await sleep(5); await push(A); await sleep(5); await tick(B); await sleep(5);
    const goneB = !hasLog(B, 1002), tB = tombs(B);
    importTo(A, bk); await sleep(5); await push(A); await sleep(5);
    const a1 = hasLog(A, 1002), c1 = inGist(g, 1002);
    await tick(B); await sleep(5); await push(B); await sleep(5);
    const b2 = hasLog(B, 1002), c2 = inGist(g, 1002);
    await tick(A); await sleep(5);
    const a3 = hasLog(A, 1002);
    const r = {hit: a1 && c1 && (!b2 || !c2 || !a3), saw: [
      'A deleted the squat session and uploaded; B pulled: gone on B = ' + goneB + ', B holds the delete ' + q(tB),
      'A imported the backup and uploaded: on A = ' + a1 + ', in the cloud = ' + c1,
      'B’s next tick and upload: on B = ' + b2 + ', in the cloud = ' + c2 + '; then A’s tick: on A = ' + a3]};
    p.close(); return r;
  });
  const gistRestore = async (how) => {
    const p = await lab.makePair(html), A = p.A, B = p.B, g = p.gist;
    const good = JSON.parse(JSON.stringify(g.file()));                   // the revision that still holds the session
    A.act('delLog(1002)'); await sleep(5); await push(A); await sleep(5); await tick(B); await sleep(5);
    const now = Date.now();
    if(how === 'script') require('./gist_restore.js').restorePayload(good, g.file(), now);
    else{ good.exportedAt = now; good.data.meta = good.data.meta || {}; good.data.meta.changedAt = now - 1000; good.data.meta.pushedAt = now - 1000; }
    g.commit('script', {[lab.GIST_FILE]: JSON.stringify(good)});
    const c1 = inGist(g, 1002);
    await tick(B); await sleep(5); const b1 = hasLog(B, 1002); await push(B); await sleep(5);
    const c2 = inGist(g, 1002);
    await tick(A); await sleep(5); await push(A); await sleep(5);
    const a2 = hasLog(A, 1002), c3 = inGist(g, 1002);
    const r = {hit: c1 && (!b1 || !c2 || !a2 || !c3), saw: [
      'the restore put the session back in the cloud = ' + c1,
      'the first device to pull (B): on B = ' + b1 + ', in the cloud after its upload = ' + c2 + '; then A: on A = ' + a2 + ', in the cloud = ' + c3]};
    p.close(); return r;
  };
  await item('S7b', 'the same through gist_restore as it was before v7zc (an older revision, only its export stamp made new). No app build can fix this one: it is the script’s', () => gistRestore('old'));
  await item('S7c', 'the same through scripts/gist_restore.js as it is in this checkout', () => gistRestore('script'));

  // ================= 8. STORAGE FULL, THEN THE APP IS CLOSED =================
  await item('S8a', 'storage full, an upload that works, then a reopen: the older stored copy replaces the cloud', async () => {
    const p = await lab.makePair(html), g = p.gist; let A = p.A;
    weigh(A, 0, 166.9);                                                  // unsent, and stored
    lab.storageTight(A);                                                 // from here the state no longer fits; a small write still does
    newLog(A, 2001); await sleep(5);
    const st0 = (stored(A).logs || []).some(l => l.id === 2001);
    await push(A); await sleep(5);
    const c1 = inGist(g, 2001), h1 = health(A), said = A.ev("(function(){ try{ var h = syncHealth(); return h.store ? syncStoreText(h) : ''; }catch(e){ return ''; } })()");
    const seenStored = +A.w.localStorage.getItem('ironhub:syncseen'), stamp = g.file().exportedAt;
    A = await lab.reopen(A, g, html);                                    // a new page; storage works again (he made room)
    const c2 = inGist(g, 2001), a2 = hasLog(A, 2001);
    const r = {hit: c1 && (!c2 || !a2), saw: [
      'the session was stored on the device = ' + st0 + '; it reached the cloud = ' + c1 + ', backup state = ' + q(h1),
      'what the app said: ' + q(said),
      'the stored "seen" mark was moved to that upload’s stamp = ' + (seenStored === stamp),
      'after closing and opening the app: session in the cloud = ' + c2 + ', on the device = ' + a2 + ', ' + saidLine(A)]};
    p.B.close(); A.close(); return r;
  });
  await item('S8b', 'storage refuses the state for the first time on a pull; then a reopen with unsent work', async () => {
    const p = await lab.makePair(html), B = p.B, g = p.gist; let A = p.A;
    weigh(A, 0, 166.9);                                                  // unsent, and stored
    newLog(B, 3001); await sleep(5); await push(B); await sleep(5);
    lab.storageTight(A);
    // A's upload reads the cloud copy first and applies it; then the upload itself never arrives
    const gt = g.gate({dev: 'A', kind: 'patch'}), pp = push(A); await gt.arrived; gt.drop(); await pp; await sleep(5);
    const mem = hasLog(A, 3001), st = (stored(A).logs || []).some(l => l.id === 3001);
    const seenStored = +A.w.localStorage.getItem('ironhub:syncseen'), stamp = g.file().exportedAt;
    A = await lab.reopen(A, g, html);
    const c2 = inGist(g, 3001), a2 = hasLog(A, 3001);
    const r = {hit: mem && !st && (!c2 || !a2), saw: [
      'B’s session reached A in memory = ' + mem + ', was stored on A = ' + st + ', the stored "seen" mark = the cloud’s stamp: ' + (seenStored === stamp),
      'after closing and opening A: B’s session in the cloud = ' + c2 + ', on A = ' + a2]};
    B.close(); A.close(); return r;
  });

  // ================= 9. AN IMPORT THAT STORAGE REFUSES =================
  await item('S9', 'an import that this device’s storage refuses says nothing, reloads, and has already moved the seen mark', async () => {
    const p = await lab.makePair(html), A = p.A, g = p.gist;
    const bk = A.ev('JSON.stringify(exportPayload())');
    newLog(A, 2001); await sleep(5); await push(A); await sleep(5);       // the device has moved on since the backup
    const seen0 = A.ev('syncSeenAt()');
    await sleep(20);
    lab.storageTight(A);
    A.w.__bk = bk;
    const e0 = A.errors.length;
    A.ev("importData({files:[new Blob([window.__bk])]});");
    for(let i = 0; i < 200 && !(A.alerts.length || A.errors.length > e0); i++) await sleep(10);
    await sleep(30); A.quiet();
    const reloaded = A.errors.slice(e0).some(e => /Not implemented: navigation/.test(e));
    const memHas = hasLog(A, 2001), stHas = (stored(A).logs || []).some(l => l.id === 2001), seen1 = A.ev('syncSeenAt()');
    const r = {hit: reloaded || !A.alerts.length || seen1 !== seen0 || !memHas, saw: [
      'he was told: ' + q(A.alerts.map(a => a.split('\n')[0])),
      'the page was reloaded = ' + reloaded + ' (the reload brings back what is in storage)',
      'the session logged since the backup: in the open app = ' + memHas + ', in storage = ' + stHas,
      'the "seen" mark moved = ' + (seen1 !== seen0)]};
    p.close(); return r;
  });

  // ================= 10. A PR ROW THAT GOES OUT WITHOUT A TOMBSTONE =================
  const prRows = (d) => d.J("(S.prHistory || []).map(function(p){ return p.exercise + ' ' + p.date.slice(5) + ' ' + p.e1rm; })");
  const prSeed = async (p) => { p.A.act("S.prHistory = prBackfill().map(function(r){ r.t = Date.now() - 5 * 3600000; return r; }); S.prBackfilled = true; save();"); await sleep(5); await push(p.A); await sleep(5); await tick(p.B); await sleep(5); };
  await item('S10a', 'he marks a session "doesn’t count" while the other device has pushed: its PR row comes back', async () => {
    const p = await lab.makePair(html), A = p.A, B = p.B, g = p.gist;
    await prSeed(p);
    const pr0 = prRows(A);
    weigh(B, -1, 167.3); await sleep(5); await push(B); await sleep(5);
    A.act('logOffToggle(1003)'); const pr1 = prRows(A); await sleep(5);
    await push(A); await sleep(5);
    const off = A.ev('!!logOff(S.logs.filter(function(l){ return l.id === 1003; })[0])'), pr2 = prRows(A), prc = (g.data().prHistory || []).length;
    await tick(B); await sleep(5);
    const prB = prRows(B);
    await sleep(5); A.act('logOffToggle(1003)'); await sleep(5); await push(A); await sleep(5); await tick(B); await sleep(5); await push(B); await sleep(5); await tick(A);
    const r = {hit: off && pr1.length === 0 && pr2.length > 0, saw: [
      'PR rows before = ' + q(pr0) + '; after the mark on A = ' + q(pr1),
      'after A’s upload: still marked = ' + off + ', PR rows on A = ' + q(pr2) + ', in the cloud = ' + prc + ', on B after its tick = ' + q(prB),
      'after the mark is taken off again and both sync: PR rows on A = ' + q(prRows(A)) + ', on B = ' + q(prRows(B))]};
    p.close(); return r;
  });
  await item('S10b', 'he renames a lift while the other device has pushed: the PR rows under the old name come back (NOT FIXED: it needs item 6)', async () => {
    const p = await lab.makePair(html), A = p.A, B = p.B;
    await prSeed(p);
    weigh(B, -1, 167.3); await sleep(5); await push(B); await sleep(5);
    A.act("exRenameEverywhere('Barbell Bench Press', 'Bench Press'); save();"); const pr1 = prRows(A); await sleep(5);
    await push(A); await sleep(5);
    const pr2 = prRows(A), names = A.J("S.logs.map(function(l){ return l.entries[0].exercise; })");
    const r = {hit: pr2.some(x => /^Barbell Bench Press/.test(x)), saw: [
      'after the rename on A: PR rows = ' + q(pr1) + '; after A’s upload: ' + q(pr2),
      'the sessions themselves are named ' + q(names) + ' again: a session renamed in place is one row edited on one device, and the cloud copy wins (item 6)',
      saidLine(A)]};
    p.close(); return r;
  });

  // ================= 11. REPORTED AS PLAUSIBLE: WHAT A STAMP CANNOT TELL (not fixed) =================
  await item('S11a', 'a session deleted offline on one device and edited (a rename) on the other comes back', async () => {
    const p = await lab.makePair(html), A = p.A, B = p.B, g = p.gist;
    A.act('delLog(1002)'); await sleep(20);                              // offline: not uploaded
    B.act("exRenameEverywhere('Barbell Back Squat', 'Back Squat'); save();"); await sleep(5); await push(B); await sleep(5);
    await push(A); await sleep(5);
    const r = {hit: hasLog(A, 1002) && inGist(g, 1002), saw: ['after A’s upload: the deleted session on A = ' + hasLog(A, 1002) + ', in the cloud = ' + inGist(g, 1002) + ', A still holds the delete ' + q(tombs(A)) + ' (the rename re-stamped the session after it)']};
    p.close(); return r;
  });
  const FAST = "(function(){ var real = Date.now; Date.now = function(){ return real() + 300000; }; })()";   // this device's clock is five minutes fast
  await item('S11b', 'a check-in deleted on a device whose clock runs fast, and done again on the other within the difference, is taken out', async () => {
    const p = await lab.makePair(html), A = p.A, B = p.B, g = p.gist;
    A.ev(FAST);
    const rd = "S.readiness = S.readiness.filter(function(x){ return x.date !== todayKey(); }); S.readiness.push(stampRec({date: todayKey(), sleep: '7-8', sore: 'fresh', energy: 'ok', tier: 'ok'})); save();";
    const has = (d) => d.ev("S.readiness.some(function(x){ return x.date === todayKey(); })");
    A.act(rd); await sleep(5); await push(A); await sleep(5); await tick(B); await sleep(5);
    A.act('redoReadiness()'); await sleep(5); await push(A); await sleep(5); await tick(B); await sleep(5);
    const goneB = !has(B);
    B.act(rd); await sleep(5); await push(B); await sleep(5);            // done again on B, a moment later by the true clock
    const b1 = has(B);
    await tick(A); await sleep(5); await push(A); await sleep(5); await tick(B); await sleep(5);
    const r = {hit: goneB && b1 && (!has(B) || !has(A)), saw: [
      'B pulled the delete: gone on B = ' + goneB + '; done again on B = ' + b1,
      'after A’s tick and upload, and B’s tick: on A = ' + has(A) + ', on B = ' + has(B) + ', in the cloud = ' + (g.data().readiness || []).length]};
    p.close(); return r;
  });
  await item('S11c', 'the other way round: a session written on the fast-clock device and deleted on the other does not stay deleted', async () => {
    const p = await lab.makePair(html), A = p.A, B = p.B, g = p.gist;
    A.ev(FAST);
    newLog(A, 2001); await sleep(5); await push(A); await sleep(5); await tick(B); await sleep(5);
    weigh(A, -1, 167.3); await sleep(5); await push(A); await sleep(5);   // A uploads again; B has not read it
    B.act('delLog(2001)'); await sleep(5); await push(B); await sleep(5);
    const r = {hit: hasLog(B, 2001) || inGist(g, 2001), saw: ['B deleted it while behind; after B’s upload: on B = ' + hasLog(B, 2001) + ', in the cloud = ' + inGist(g, 2001) + ' (its stamp is later than the delete’s)']};
    p.close(); return r;
  });

  console.log('\n' + res.yes.length + ' confirmed (' + res.yes.join(', ') + '), ' + res.no.length + ' not reproduced' + (res.no.length ? ' (' + res.no.join(', ') + ')' : '') +
    (res.bad.length ? ', ' + res.bad.length + ' could not run (' + res.bad.join(', ') + ')' : ''));
  process.exit(0);
})().catch(e => { console.error(e); process.exit(0); });
