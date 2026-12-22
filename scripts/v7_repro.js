/* V7 stage 1A: does each suspected defect in docs/V7_DEFECTS.md really happen?

   node scripts/v7_repro.js            the working copy
   IRONHUB_HTML=old.html node scripts/v7_repro.js

   Loads the app the way test_agents.js does, with the network off, and works each item through the functions the buttons
   call. Prints CONFIRMED or NOT REPRODUCED with what it saw, and always exits 0: it reports, it is not a gate. (An error
   while setting an item up prints COULD NOT RUN, which is neither.) A later stage that fixes an item adds its own test to
   the suite; this file is not run by it. The training history is the suite's shared V7 fixture, read out of
   test_agents.js, so there is one copy of it. */
const fs = require('fs'), path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');
const HTML = process.env.IRONHUB_HTML || path.join(__dirname, '..', 'iron_hub.html');
const suite = fs.readFileSync(path.join(__dirname, '..', 'test_agents.js'), 'utf8').replace(/\r\n/g, '\n');
const a = suite.indexOf('\nconst V7FX = (function(){'), b = suite.indexOf('\n})();', a);
if(a < 0 || b < 0){ console.error('The V7FX fixture is not in test_agents.js.'); process.exit(2); }

const dom = new JSDOM(fs.readFileSync(HTML, 'utf8'), {runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.com/', virtualConsole: new VirtualConsole(),   // jsdom's own "not implemented" notes stay out of the report
  beforeParse(w){
    w.fetch = () => Promise.reject(new Error('network disabled'));
    w.alert = () => {}; w.confirm = () => true; w.prompt = () => '185';
    w.matchMedia = () => ({matches: false, addListener(){}, removeListener(){}, addEventListener(){}, removeEventListener(){}});
    w.Element.prototype.scrollIntoView = function(){};
  }});
const ev = (x) => dom.window.eval(x), J = (x) => JSON.parse(ev('JSON.stringify(' + x + ')'));

setTimeout(() => {
  const F = new Function('ev', suite.slice(a, b + 6) + '\nreturn V7FX;')(ev), N = F.N;
  const res = {yes: [], no: [], bad: []};
  const item = (id, what, fn) => {
    let r;
    try{ F.seed(); F.sw('000'); r = fn(); }catch(e){ res.bad.push(id); console.log('\n' + id + '  COULD NOT RUN  ' + what + '\n    ' + e.message); return; }
    (r.hit ? res.yes : res.no).push(id);
    console.log('\n' + id + '  ' + (r.hit ? 'CONFIRMED' : 'NOT REPRODUCED') + '  ' + what);
    r.saw.forEach(l => console.log('    ' + l));
  };
  const start = (c) => { F.day('D1'); ev("dayCall = function(){ return {call: '" + c + "', score: 0, conf: 'high', why: [], whoop: true, checkIn: true}; }; _startLiveNow('D1');"); };
  const sets = () => J('live.exercises.map(function(e){ return e.name + " " + e.planned; })').join(', ');
  const planned = (nm) => J('live.exercises.filter(function(e){ return e.name === ' + JSON.stringify(nm) + '; }).map(function(e){ return e.planned; })')[0];
  const log = (i, w0, r) => ev('live.exercises[' + i + '].sets.push({w: ' + w0 + ', r: ' + r + ', e: "solid", ef: 62, ts: Date.now()})');
  const adjust = (nm, o) => ev('S.todayAdjust = ' + JSON.stringify({date: F.TODAY, lifts: {[nm]: o}}) + '; liveTodayAdjRebuild();');

  F.open();
  ev("window.__rp = {dc: dayCall, pw: plateauWatch, ws: warmStepOn}; plateauWatch = function(){ return []; }; warmStepOn = function(){ return false; };");
  console.log('Iron Hub defect reproductions, build ' + ev("document.querySelector('meta[name=ironhub-build]').content"));

  // ---- the brief's four ----
  item('D1a', 'the short-on-time trim is lost when he taps "Train the normal plan instead"', () => {
    start('recover'); ev('liveShortOnTime();'); const t = sets(), was = planned(N.curl);
    ev('liveCallToggle(); liveCallToggle();');   // to the normal plan, and back to the same call the trim was made under
    return {hit: planned(N.curl) > was && ev("liveQuickOn('short')") === true, saw: ['trimmed:            ' + t, 'after two taps:     ' + sets(), 'the chip still says it is short on time: ' + ev("/Short on time . undo/.test(liveQuickHTML(0))")]};
  });
  item('D1b', 'the short-on-time trim is lost when a today-only change from chat is applied', () => {
    start('normal'); ev('liveFit(45);'); const t = sets(), was = planned(N.curl);
    adjust(N.press, {w: 55});   // a change to the incline press, not to the curl
    return {hit: planned(N.curl) > was, saw: ['fitted to 45 min:   ' + t, 'after the change:   ' + sets(), 'the line under it still says: ' + ev("(liveFitHTML(true).replace(/<[^>]+>/g, '') || '(nothing)')")]};
  });
  item('D2', 'removing the lift he is on leaves the open pain form and the rest timer pointing at the next lift', () => {
    start('normal'); log(0, 160, 5); ev('live.exercises[0].done = true; focusLiveEx(1); liveFeelsOff(1); painPickLevel(3); rest.exIdx = 1;');
    const on = ev('live.exercises[painOpenFor].name');
    ev('removeLiveEx(1);');
    const now = ev('(painOpenFor === null || painOpenFor !== liveActiveIdx) ? "closed" : live.exercises[painOpenFor].name');
    let filed = '(form closed)';
    if(now !== 'closed'){ ev('painSubmit(painOpenFor);'); filed = ev('S.pain.length ? S.pain[S.pain.length - 1].ex || S.pain[S.pain.length - 1].exercise || JSON.stringify(S.pain[S.pain.length - 1]) : "nothing"'); }
    return {hit: now !== 'closed' && now !== on, saw: ['form opened on:     ' + on + ', "' + ev('(PAIN_LEVELS.find(function(x){ return x.v === 3; }) || {}).label') + '" picked', 'lift removed, and the form is now on: ' + now, 'saving it files the pain under: ' + filed, 'the rest timer now belongs to: ' + ev('rest.exIdx < 0 ? "nothing (stopped)" : (live.exercises[rest.exIdx] || {}).name')]};
  });
  item('D2b', 'removing a lift sends him back to the first unfinished lift, not to the next one', () => {
    start('normal'); ev('focusLiveEx(3); removeLiveEx(3);');
    return {hit: ev('liveActiveIdx') === 0, saw: ['on lift 4 of 5, removes it; LIVE opens lift ' + (ev('liveActiveIdx') + 1) + ' (' + ev('live.exercises[liveActiveIdx].name') + ')']};
  });
  item('D3', 'an id with no list of its own is allowed every fix type', () => {
    const who = ['someone', 'zulu', 'charlie', 'foxtrot'], got = who.map(x => x + ': ' + J("AG_FIX_TYPES.filter(function(t){ return agFixAllowedFor('" + x + "', t); })").length);
    const v = J("agValidateFix({type: 'pro', payload: {to: 200}}, 'someone')");
    return {hit: ev("AG_FIX_TYPES.every(function(t){ return agFixAllowedFor('someone', t); })") === true, saw: ['fix types allowed, of ' + ev('AG_FIX_TYPES.length') + ':  ' + got.join(', '), 'a protein target from "someone": ' + (v ? 'passes the validator' : 'refused'), 'who the queue and the chat really hand it: ' + ev('Object.keys(AGENTS).join(", ")') + ' (no other id reaches it today)']};
  });
  item('D4', 'the deload check cannot see a main lift under another name', () => {
    // The lift carries its new name in the split too, in strength mode, as it would after a rename. The fix (v7h) sits behind
    // a switch that is off, so it is judged with the switch on; the "off" line shows what he has until he turns it on. An
    // older build has no such switch and reads the same either way.
    const slip = (nm, on) => { ev('S.overhaul = ' + JSON.stringify(on ? {deloadMains: true} : {}) + '; S.split.D1.exercises = ' + JSON.stringify([{name: nm, inc: 5, repMode: 'str'}]) + '; S.split.D5.exercises = []; S.logs = ' + JSON.stringify([-4, -11, -18, -25, -32].map((n, i) => F.log(n, 'D1', {[nm]: F.row([150, 155, 160, 165, 170][i], [5, 5, 4])})))); return J('deloadCheck()'); };
    const has = ev("typeof deloadMainLifts === 'function'"), why = (r) => 'score ' + r.score + ' (' + (r.reasons.join('; ') || 'no reason given') + ')';
    const x = slip('Barbell Bench Press', true), y = slip('Bench Press (Barbell)', true), z = slip('Bench Press (Barbell)', false);
    return {hit: x.score > y.score, saw: ['bench down 170 to 150 as "Barbell Bench Press":   ' + why(x), 'the same sessions as "Bench Press (Barbell)":     ' + why(y), has ? 'and with the new switch off, as he has it:        ' + why(z) + ', so it is still missed until he turns it on' : 'this build has no switch for it']};
  });

  // ---- found while writing the fixtures ----
  item('D5', '"Switch the rest to recover" is undone by a today-only change', () => {
    start('normal'); ev('liveRecoverRest();'); const w0 = J('live.exercises.map(function(e){ return e.targetW; })');
    adjust(N.curl, {sets: 3}); const w1 = J('live.exercises.map(function(e){ return e.targetW; })');
    return {hit: w1[1] > w0[1] && ev("liveQuickOn('off')") === true, saw: ['on recover:         ' + N.press + ' ' + w0[1] + ' lb', 'after changing only the curl’s sets: ' + N.press + ' ' + w1[1] + ' lb', 'LIVE still says the rest is on a recover call: ' + ev("liveQuickOn('off')")]};
  });
  item('D6', 'a 1RM test he has opened but not started is turned back into an ordinary lift', () => {
    start('easy'); ev('activate1RM(0);'); const t = ev('!!live.exercises[0]._1rm');
    ev('liveCallToggle();'); const c = ev('!!live.exercises[0]._1rm');
    ev('activate1RM(0);'); adjust(N.curl, {sets: 3}); const d = ev('!!live.exercises[0]._1rm');
    return {hit: t && !c && !d, saw: ['test open: ' + t, 'after "Train the normal plan instead": ' + c, 'after a today-only change to another lift: ' + d]};
  });
  item('D7', 'a step back or a deload on a very light load goes up', () => {
    const one = (nm, inc, w0, ff) => { ev('S.split.D1.exercises = ' + JSON.stringify([{name: nm, inc: inc, formFocus: ff}]) + '; S.logs = ' + JSON.stringify([F.log(-7, 'D1', {[nm]: [F.s(w0, 9), F.s(w0, 5, 'fail')]}), F.log(-14, 'D1', {[nm]: F.row(w0 * 2, [9, 9])})])); F.day('D1'); const x = F.both(nm); ev('S.deload = ' + JSON.stringify({startedAt: F.d(-1), until: F.d(5)})); const y = F.build(nm); ev('S.deload = null'); return {back: x.w, code: x.code, dl: y.w}; };
    const dip = one(N.dip, 5, 0.5), dipff = one(N.dip, 5, 0.5, true), leg = one(N.legp, 90, 50);
    return {hit: dip.back > 0.5 || leg.back > 50, saw: ['weighted dip at the 0.5 lb placeholder, a failed set: asked for ' + dip.back + ' lb (' + dip.code + '); in Form Focus ' + dipff.back + ' lb; in a deload ' + dip.dl + ' lb', 'leg press at 50 lb with a 90 lb step, a failed set: asked for ' + leg.back + ' lb (' + leg.code + '); in a deload ' + leg.dl + ' lb']};
  });
  item('D8', 'undoing "Short on time" gives back sets the recover day took', () => {
    start('normal'); ev('liveShortOnTime(); liveRecoverRest();'); const t = planned(N.curl);
    ev('liveShortOnTime();'); const u = planned(N.curl), want = J("buildOneLiveExercise('" + N.curl + "', null, {call: 'recover', sets: 4}).planned");
    return {hit: u > want, saw: ['curl: 4 sets planned, 3 when short on time, ' + t + ' once the rest is on recover', 'undo: ' + u + ' sets (a recover day alone would be ' + want + ')']};
  });
  item('D9', 'opening the 1RM test on a lift with sets logged throws those sets away', () => {
    start('normal'); log(0, 160, 5); log(0, 160, 4); const n0 = ev('live.exercises[0].sets.length');
    ev('activate1RM(0);'); const n1 = ev('live.exercises[0].sets.length'); ev('cancel1RM(0);');
    return {hit: n0 === 2 && n1 === 0 && ev('live.exercises[0].sets.length') === 0, saw: ['bench: ' + n0 + ' sets logged; after 1RM and OK: ' + n1 + '; after cancelling the test: ' + ev('live.exercises[0].sets.length'), 'the only question asked is the target weight']};
  });
  item('D10', 'a today-only cut to two sets leaves the back-off set on the card', () => {
    F.sw('000'); F.day('D5'); ev('S.todayAdjust = ' + JSON.stringify({date: F.TODAY, lifts: {[N.bench]: {sets: 2}}})); const x = F.build(N.bench, {sets: 3}); ev('S.todayAdjust = null'); const y = F.build(N.bench, {sets: 2});
    return {hit: x.n === 2 && x.back !== null && y.back === null, saw: ['bench cut from 3 sets to 2 for today: ' + x.n + ' sets, back-off ' + x.back + ' lb', 'a slot that is 2 sets anyway: ' + y.n + ' sets, back-off ' + (y.back === null ? 'none' : y.back)]};
  });

  ev('dayCall = window.__rp.dc; plateauWatch = window.__rp.pw; warmStepOn = window.__rp.ws; delete window.__rp;');
  F.close();
  console.log('\n' + res.yes.length + ' confirmed (' + res.yes.join(', ') + '), ' + res.no.length + ' not reproduced' + (res.no.length ? ' (' + res.no.join(', ') + ')' : '') + (res.bad.length ? ', ' + res.bad.length + ' could not run (' + res.bad.join(', ') + ')' : '') + '.');
  process.exit(0);
}, 1200);
