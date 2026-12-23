/* V7 stage 5: is every screen, every prompt and the Discord snapshot byte for byte what it was, while the new look is off?

     node scripts/look_same.js --a old.html [--b iron_hub.html] [--allow lookCard]

   Loads both builds in jsdom on the same made-up state, the same fixed clock and the same repeating Math.random, and
   compares, for the old look and for Gunmetal, with Organization on and off, and with a session open:
   - the whole page after every view is drawn, before and after a session starts;
   - every prompt the app can build without sending it, the chat tools and what each coach may change;
   - discordView(), the bell and Inbox items, and S itself at the end.
   A difference is printed with the text around it. Exit 1 if there is any, or if a view threw.
   --allow lookCard: the one difference 5B makes on purpose, the third choice on the Look card in Settings, is cut out of
   both sides before they are compared, and said.

   Dev-time only. The network is off (fetch rejects). The state is invented here: seed() is also what the browser
   screenshots of the new look are taken on (scripts/look_same.js exports it). */
'use strict';
const fs = require('fs'), path = require('path');

/* ---- the made-up state: twelve weeks, from fixed offsets and never randomness ---- */
const TODAY = '2026-12-16';   // a Wednesday
const dk = (n) => new Date(Date.UTC(2026, 11, 16) + n * 864e5).toISOString().slice(0, 10);
const at = (n, h, m) => new Date(dk(n) + 'T' + String(h).padStart(2, '0') + ':' + String(m || 0).padStart(2, '0') + ':00').getTime();
const SPLIT = {
  D1: {name: 'Chest + Triceps', color: 'var(--d1)', hex: '#d23b3b', exercises: [{name: 'Barbell Bench Press', inc: 5, repMode: 'str'}, 'Incline Dumbbell Press', 'Pec Deck Fly', 'Dips', 'JM Press']},
  D2: {name: 'Back + Biceps', color: 'var(--d2)', hex: '#2f6fd0', exercises: ['Lat Pulldown', 'Cable Row', 'Preacher Curl Machine', 'Incline Prone Reverse Fly', 'Hammer Curl']},
  D3: {name: 'Legs + Abs (Squat)', color: 'var(--d3)', hex: '#dfae36', exercises: [{name: 'Barbell Back Squat', inc: 10, repMode: 'str'}, 'Machine Leg Curl', 'Machine Leg Extension', 'Hanging Leg Raise', 'Abdominal Machine']},
  D4: {name: 'Shoulders + Arms', color: 'var(--d4)', hex: '#3da25f', exercises: ['Cable Lateral Raise', 'Overhead Press Machine', 'Rear Delt Machine', 'Incline Dumbbell Curl', 'V-Cable Tricep Pushdown']},
  D5: {name: 'Chest + Back (Accessory)', color: 'var(--d5)', hex: '#e9e7e2', exercises: ['Smith Machine Bench Press', 'Incline Press Machine', 'Cable Fly', 'Plate-Loaded Lat Pulldown', 'Row Machine']}
};
const BASE = {'Barbell Bench Press': 155, 'Incline Dumbbell Press': 50, 'Pec Deck Fly': 120, 'Dips': 20, 'JM Press': 70, 'Lat Pulldown': 130, 'Cable Row': 140, 'Preacher Curl Machine': 60,
  'Hammer Curl': 30, 'Barbell Back Squat': 225, 'Machine Leg Curl': 90, 'Machine Leg Extension': 130, 'Overhead Press Machine': 90, 'Cable Lateral Raise': 15};
function seed(){
  const pattern = ['D1', 'D2', 'REST', 'D3', 'D4', 'D5', 'REST'], logs = [], weights = [], nutrition = [], readiness = [], n = {};
  for(let i = -84; i <= 0; i++){
    const p = i + 84, k = dk(i), day = pattern[p % 7];
    if(p % 6 !== 4) weights.push({date: k, lbs: Math.round((162 + p * 0.09 + ((p * 7) % 5 - 2) * 0.3) * 10) / 10});
    if(i < 0 && p % 9 !== 5) nutrition.push({date: k, cals: 2900 + ((p * 13) % 7) * 70 - (i > -10 && p % 2 ? 420 : 0), protein: 145 + ((p * 11) % 6) * 6});
    if(day === 'REST' || i === 0 || i === -12) continue;   // one missed day
    const c = n[day] = (n[day] || 0) + 1;
    let ts = at(i, 16, 20 + (c % 4) * 5);
    const start = ts, entries = SPLIT[day].exercises.map((e, x) => {
      const nm = e.name || e, base = BASE[nm] || 40 + x * 10, inc = e.inc || 5;
      const up = nm === 'Cable Row' ? Math.min(3, Math.floor(c / 2)) : Math.floor(c / 2);   // the row went flat
      return {exercise: nm, sets: [0, 1, 2].slice(0, x < 3 ? 3 : 2).map(s => {
        const e2 = (c + x + s) % 7 === 0 ? 'grind' : (c + x) % 5 === 0 && !s ? 'easy' : 'solid';
        ts += 150000 + s * 20000;
        return {w: base + up * inc, r: (x ? 10 : 6) - (e2 === 'grind' ? 1 : 0) + (c + s) % 2, e: e2, ef: e2 === 'grind' ? 33 : e2 === 'easy' ? 88 : 62, ts: ts};
      })};
    });
    logs.push({id: start, date: k, day: day, startedAt: start, endedAt: ts + 120000, t: start, entries: entries});
    readiness.push({date: k, sleep: c % 3 ? '8+' : '6-7', sore: 'none', energy: '4', tier: c % 6 ? 'ok' : 'low'});
  }
  const day = TODAY, stamp = new Date(at(0, 7, 12)).toISOString();
  return {
    split: SPLIT, scheduleMode: 'cycle', cycleSchedule: {anchor: dk(-84), pattern: pattern}, logs: logs, weights: weights, nutrition: nutrition, readiness: readiness, prBackfilled: false,
    road: [{id: 'g1', exercise: 'Barbell Bench Press', target: 205, start: 155, deadline: '2027-03-31'}],
    holds: [{id: 'h1', kind: 'trip', from: dk(12), to: dk(15), gym: 'none', note: 'Made-up trip', at: at(-1, 9), t: at(-1, 9)}],
    pain: [{id: 'p1', date: dk(-3), exercise: 'JM Press', level: 1, note: 'elbow'}],
    fuel: {likes: '', dislikes: '', limits: '', calTarget: 3050, proTarget: 165, meals: 3, workoutTime: '16:30', sessionLen: 75},
    settings: {repLow: 8, repHigh: 12}, meta: {changedAt: at(0, 7), lastSync: 0, pushedAt: 0}, notifCleared: [],
    whoop: {fetchedAt: stamp, recovery: {date: day, score: 71, hrv: 62, rhr: 54}, sleep: {date: day, hours: 7.3, performance: 84}, strain: {date: dk(-1), score: 9.4}},
    agents: {proposals: [
      {id: 'pr1', agent: 'delta', title: 'Reset Cable Row to 145', reasoning: 'Six flat sessions at one weight.', status: 'pending', created: day, expires: dk(6), fix: {type: 'liftReset', payload: {name: 'Cable Row', w: 145, days: 7}}},
      {id: 'pr2', agent: 'echo', title: 'Calories to 3,150', reasoning: 'Bodyweight pace is under the range.', status: 'pending', created: day, expires: dk(6), fix: {type: 'cal', payload: {delta: 100}}}],
      log: [{at: stamp, agent: 'delta', text: 'Read twelve weeks of sessions.'}], brief: {date: day, at: stamp, text: 'Squat first today. The row has been flat, so DELTA asks to step it back once.'},
      chats: {charlie: [], delta: [{role: 'user', content: 'Why the same weight?'}, {role: 'assistant', content: 'The last set was under the range.'}], echo: []}}
  };
}

/* A clock that stands still and a random that repeats: two runs then draw the same page. */
function steady(w){
  const R = w.Date, T = at(0, 11, 5);
  function D(){ const a = Array.prototype.slice.call(arguments); if(!(this instanceof D)) return new R(T).toString();
    return a.length ? new (Function.prototype.bind.apply(R, [null].concat(a)))() : new R(T); }
  D.prototype = R.prototype; D.now = () => T; D.parse = R.parse; D.UTC = R.UTC;
  w.Date = D;
  let s = 11;
  w.Math.random = function(){ s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
const VIEWS = [['home'], ['train', 'meso'], ['train', 'log'], ['train', 'library'], ['progress', 'progress'], ['progress', 'strength'], ['progress', 'an_overload'], ['progress', 'an_fatigue'],
  ['body', 'bulk'], ['body', 'fuel'], ['body', 'an_dev'], ['body', 'an_recovery'], ['ops', 'hub_now'], ['ops', 'ops'], ['ops', 'desk'], ['ops', 'forecasts'], ['ops', 'hub_out'], ['ops', 'hub_lib'], ['ops', 'invest'], ['settings']];

function run(html, o){
  const { JSDOM } = require('jsdom');
  const mark = (html.match(/name="ironhub-build" content="([^"]+)"/) || [])[1], errors = [], out = [];
  const d = new JSDOM(html, {runScripts: 'dangerously', pretendToBeVisual: false, url: 'https://example.com/', virtualConsole: new (require('jsdom').VirtualConsole)(), beforeParse(w){
    steady(w);
    w.fetch = () => Promise.reject(new Error('network off')); w.alert = () => {}; w.confirm = () => true;
    w.matchMedia = () => ({matches: false, addListener(){}, removeListener(){}, addEventListener(){}, removeEventListener(){}});
    w.Element.prototype.scrollIntoView = function(){}; w.scrollTo = function(){};
    w.setInterval = () => 0;
    const st = seed(); st.overhaul = {organize: o.org};
    w.localStorage.setItem('ironhub:v1', JSON.stringify(st));
    w.localStorage.setItem('ironhub:ui', JSON.stringify(o.look ? {look: o.look} : {}));
  }});
  const w = d.window, ev = (x) => w.eval(x);
  const keep = (name, v) => out.push([name, String(v).split(mark).join('(this build)')]);
  const step = (name, code) => { try{ ev(code); }catch(e){ errors.push(name + ': ' + e.message); } };
  // The page as he has it: attributes on <html>, and everything drawn. The scripts and the stylesheet are the build itself.
  const page = (name) => { const c = w.document.documentElement.cloneNode(true); c.querySelectorAll('script, style').forEach(x => x.remove()); keep(name, c.outerHTML); };
  return new Promise(r => setTimeout(r, 60)).then(() => {
    page('boot');
    const all = (tag) => VIEWS.forEach(v => { step(tag + v.join('/'), "setMode('review'); showMainTab(" + v.map(x => JSON.stringify(x)).join(', ') + '); renderNotif();'); page(tag + v.join('/')); });
    all('');
    step('bell', 'notifOpen = false; notifToggle();'); page('the bell open'); step('bell', 'notifToggle();');
    ['agBaseContext()', "chatContext('zulu')", "chatContext('charlie')", "chatContext('delta')", "chatContext('echo')", "chatActionRules('delta')", "chatActionRules('zulu')", 'JSON.stringify(coachToolDefs())', 'agSharedBrief()', 'intelSummary()',
      'stdContextLine()', 'stdBriefLine()', "anlSquadLine('delta')", 'JSON.stringify(discordView())', 'JSON.stringify(notifItems())', 'JSON.stringify(inboxItems())', 'JSON.stringify(opsNow())',
      'JSON.stringify(AG_FIX_ALLOWED)', 'JSON.stringify(CHAT_LANES)'].forEach(x => {
      let v; try{ v = ev(x); }catch(e){ v = 'threw: ' + e.message; errors.push(x + ': ' + e.message); } keep(x, v);
    });
    step('live', "setMode('live');"); page('LIVE, before a session');
    step('live', "liveStartSession(); var o = document.getElementById('readyOverlay'); if(o && o.classList.contains('show')) rd3Skip();"); page('LIVE, the warm-up');
    step('live', 'if(warmOpen()) warmFinish(true); renderLive();'); page('LIVE, a lift open');
    step('live', "document.getElementById('dockW').value = '150'; document.getElementById('dockR').value = '5'; logLiveSet(liveActiveIdx);"); page('LIVE, a set logged');
    all('with a session open: ');
    // LIVE again, state by state (V7 stage 5D: it is drawn anew under the Performance look only)
    w.prompt = () => '205';
    const live = (name, code) => { step('live, ' + name, code); page('LIVE, ' + name); };
    live('back on it, resting', "setMode('live'); mountRestTimer();");
    live('a weight typed and the effort moved', "document.getElementById('dockW').value = '155'; liveLogLabel(); setEffLever(60, true);");
    live('a second set, then the rest skipped', 'logLiveSet(liveActiveIdx); skipRest();');
    live('a set being fixed', 'editLiveSet(liveActiveIdx, 0);');
    live('its effort changed', "liveEditEff(liveActiveIdx, 0, 'grind');");
    live('it saved', "document.getElementById('esR').value = '4'; saveLiveSetEdit(liveActiveIdx, 0);");
    live('a set deleted', 'deleteLiveSet(liveActiveIdx, 1);');
    live('something hurts, the form', 'painToggle(liveActiveIdx);');
    live('something hurts, saved', "painPickLevel(2); painSubmit(liveActiveIdx);");
    live('short on time, the choices', 'liveFitToggle();');
    live('short on time, 30 min', 'liveFit(30);');
    live('the trim undone', 'liveShortOnTime();');
    live('DELTA open', "S.settings.apiKey = 'sk-test'; liveDeltaToggle();");
    live('why this weight', "liveDeltaToggle(); S.settings.apiKey = ''; whyOpenLive(liveActiveIdx);");
    live('the swap list', 'closeExInfo(); openLiveExEdit(liveActiveIdx);');
    live('the next lift', 'closeLiveExEdit(); finishExercise(liveActiveIdx);');
    live('a 1RM test', 'activate1RM(liveActiveIdx);');
    live('the test cancelled', 'cancel1RM(liveActiveIdx);');
    live('every planned set done', 'for(var i = 0; i < live.exercises.length; i++){ focusLiveEx(i); for(var g = 0; g < 8 && live.exercises[i].sets.length < (live.exercises[i].planned || 3); g++) logLiveSet(i); }');
    live('every lift done', 'live.exercises.forEach(function(e, i){ if(!e.done) finishExercise(i); });');
    live('the summary', 'endLiveSessionConfirm();');
    live('the summary closed', 'closeSummary();');
    keep('S at the end', ev('JSON.stringify(S)'));
    d.window.close();
    return {out, errors, mark};
  });
}

/* Each build under each look is its own process, all at once: eight pages one after another take two minutes. */
const LOOKS = [{look: '', org: true}, {look: '', org: false}, {look: 'gunmetal', org: true}, {look: 'gunmetal', org: false}];
function child(file, i){
  return new Promise((done, fail) => {
    const c = require('child_process').spawn(process.execPath, [__filename, '--one', String(i), '--file', file], {stdio: ['ignore', 'pipe', 'ignore']}), got = [];
    c.stdout.on('data', x => got.push(x));
    c.on('close', () => { const t = Buffer.concat(got).toString('utf8'), k = t.indexOf('\u0001'); try{ done(JSON.parse(t.slice(k + 1))); }catch(e){ fail(new Error(file + ', look ' + i + ': no result')); } });
  });
}
async function main(){
  if(process.argv.indexOf('--one') > 0){
    const v = (k) => process.argv[process.argv.indexOf(k) + 1], r = await run(fs.readFileSync(v('--file'), 'utf8'), LOOKS[+v('--one')]);
    process.stdout.write('\u0001' + JSON.stringify(r), () => process.exit(0));
    return;
  }
  const arg = (k, x) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : x; };
  const A = arg('--a'), B = arg('--b', path.join(__dirname, '..', 'iron_hub.html')), allow = arg('--allow', '');
  if(!A){ console.error('usage: node scripts/look_same.js --a old.html [--b iron_hub.html] [--allow lookCard]'); process.exit(2); }
  let bad = 0, n = 0, chars = 0, cut = 0;
  const LOOK_CARD = /<div class="card" id="lookCard">[\s\S]*?<\/button><\/div><\/div>/g;
  const all = await Promise.all(LOOKS.map((o, i) => Promise.all([child(A, i), child(B, i)])));
  for(const o of LOOKS){
    const tag = (o.look || 'the old look') + ', Organization ' + (o.org ? 'on' : 'off');
    const [a, b] = all[LOOKS.indexOf(o)];
    a.out.forEach((x, i) => {
      let y = (b.out[i] || [])[1], xx = x[1];
      if(allow === 'lookCard'){ const c = (s) => String(s).replace(LOOK_CARD, () => { cut++; return '(the Look card)'; }); xx = c(xx); y = c(y); }
      n++; chars += xx.length;
      if(xx === y) return;
      bad++;
      let j = 0; while(j < xx.length && xx[j] === y[j]) j++;
      if(bad <= 12) console.log('DIFFERENT  ' + tag + ' · ' + x[0] + '\n  a: ' + JSON.stringify(xx.slice(Math.max(0, j - 80), j + 120)) + '\n  b: ' + JSON.stringify(String(y).slice(Math.max(0, j - 80), j + 120)));
    });
    // A view that throws draws nothing, and two empty pages are "the same": so it is said, and it fails.
    [[a, 'a'], [b, 'b']].forEach(z => z[0].errors.forEach(e => { bad++; console.log('THREW in ' + z[1] + '  ' + tag + ' · ' + e); }));
    console.log(tag + ': ' + a.out.length + ' compared, ' + a.mark + ' against ' + b.mark);
  }
  console.log((bad ? bad + ' DIFFERENT' : 'The same') + ': ' + n + ' screens, prompts and snapshots, ' + chars + ' characters' + (cut ? ' (the Look card in Settings left out ' + cut + ' times, as asked)' : '') + '.');
  process.exit(bad ? 1 : 0);
}
if(require.main === module) main().catch(e => { console.error(e); process.exit(1); });
module.exports = {seed, steady, TODAY, VIEWS, run};
