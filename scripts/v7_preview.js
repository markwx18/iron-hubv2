#!/usr/bin/env node
/* Iron Hub: what the `ruleOrder` rules would prescribe where scripts/engine_replay.js cannot look.
 *
 * The replay rewinds logs only: it skips every deload and home session and clears any reset. So four of the seven rules never
 * show in it: a deload reading its own day, a deload at home rounding down, a home session not using up a reset, and a drop
 * mid-session on a home day. This prints those from today's state, the switch off against on, and today's ordinary plan.
 *
 *   node scripts/v7_preview.js --state my_state.json [--html iron_hub.html] [--on ruleOrder]
 *
 * The state file is his data: read, never written, never committed. The deload, the home day and the example resets exist only
 * in memory. A line marked HEAVIER is one the switch makes heavier. Always exits 0 unless something throws. Dev-time only. */
const fs = require('fs'), path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');
const argv = process.argv.slice(2), arg = function(n){ const i = argv.indexOf('--' + n); return i >= 0 ? argv[i + 1] : null; };
const STATE = arg('state') || process.env.IRONHUB_STATE, HTML = arg('html') || process.env.IRONHUB_HTML || path.join(__dirname, '..', 'iron_hub.html'), SW = arg('on') || 'ruleOrder';
if(!STATE || !fs.existsSync(STATE)){ console.error('Give a state file: --state path.json (a backup export, or the raw ironhub:v1 value).'); process.exit(1); }
let j = JSON.parse(fs.readFileSync(STATE, 'utf8'));
for(let i = 0; i < 4 && j && !Array.isArray(j.logs); i++) j = typeof j === 'string' ? JSON.parse(j) : (j.S || j.state || j.data || j['ironhub:v1'] || j.ironhub);
if(!j || !Array.isArray(j.logs)){ console.error('No logs found in ' + STATE); process.exit(1); }

const dom = new JSDOM(fs.readFileSync(HTML, 'utf8'), {runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.com/', virtualConsole: new VirtualConsole(),
  beforeParse(w){
    w.fetch = function(){ return Promise.reject(new Error('network disabled in preview')); };
    w.alert = function(){}; w.confirm = function(){ return false; }; w.prompt = function(){ return null; };
    w.matchMedia = function(){ return {matches: false, addListener(){}, removeListener(){}, addEventListener(){}, removeEventListener(){}}; };
    w.Element.prototype.scrollIntoView = function(){};
    w.localStorage.setItem('ironhub:v1', JSON.stringify(j));
  }});
const ev = function(x){ return dom.window.eval(x); }, q = JSON.stringify;

/* In the page. mode: 'plan', 'deload' or 'home'. Works on the state in memory and puts it back. */
const PAGE = "window.__pv = {" +
  " days: function(){ return Object.keys(activeSplitObj()).filter(function(dk){ return dayExNames(dk).length; }); }," +
  " rows: function(sw, on, mode, dk){ var keep = JSON.stringify(S), slot = _slotDayForce; try{" +
  "   if(!S.overhaul || typeof S.overhaul !== 'object' || Array.isArray(S.overhaul)) S.overhaul = {}; S.overhaul[sw] = on; S.todayAdjust = null; S.coachDayPlan = null; _slotDayForce = dk;" +
  "   S.homeToday = mode === 'home' ? {date: todayKey()} : null;" +
  "   if(mode === 'plan') S.deload = null; else S.deload = {startedAt: todayKey(), until: todayKey()};" +
  "   if(mode !== 'plan' && !deloadActive()) throw new Error('the deload did not start'); if(mode === 'home' && !homeActiveToday()) throw new Error('the home day did not start');" +
  "   var ln = liveSessionNames(dk), sets = liveSlotSets(dk);" +
  "   return ln.names.map(function(nm){ var e = buildOneLiveExercise(nm, ln.homeEquipByName[nm], {call: 'normal', sets: sets[nm]}), d = e._decision || {};" +
  "     return {nm: nm, w: e.targetW === '' || e.targetW == null ? null : +e.targetW, n: e.planned, code: d.code || '', why: e._deloadWhy || d.reason || ''}; });" +
  "  } finally { S = JSON.parse(keep); _slotDayForce = slot; } }," +
  // A home day with no deload: for each lift done with dumbbells or kettlebells, the plan and what a set that fell short is told.
  " drops: function(sw, on, dk){ var keep = JSON.stringify(S), slot = _slotDayForce; try{" +
  "   if(!S.overhaul || typeof S.overhaul !== 'object' || Array.isArray(S.overhaul)) S.overhaul = {}; S.overhaul[sw] = on; S.todayAdjust = null; S.coachDayPlan = null; S.deload = null; _slotDayForce = dk;" +
  "   S.homeToday = {date: todayKey()}; var ln = liveSessionNames(dk), sets = liveSlotSets(dk);" +
  "   return ln.names.filter(function(nm){ return (ln.homeEquipByName[nm] || []).length; }).map(function(nm){ var list = ln.homeEquipByName[nm], e = buildOneLiveExercise(nm, list, {call: 'normal', sets: sets[nm]}), ws = list.slice();" +
  "     if(e.targetW > 0 && ws.indexOf(+e.targetW) < 0) ws.push(+e.targetW); ws.sort(function(a, b){ return a - b; });" +
  "     return {nm: nm, plan: e.targetW > 0 ? +e.targetW : null, at: ws.map(function(w){ e.sets = [{w: w, r: 1, e: 'fail', ef: 5}]; var a = intraAdvice(e); return {w: w, to: +a.w, tag: a.tag}; })}; });" +
  "  } finally { S = JSON.parse(keep); _slotDayForce = slot; } }," +
  " left: function(sw, on, nm, o){ var keep = JSON.stringify(S); try{ if(!S.overhaul || typeof S.overhaul !== 'object' || Array.isArray(S.overhaul)) S.overhaul = {}; S.overhaul[sw] = on;" +
  "   var st = invOverrideState(nm, o); return st ? (st.left === null ? 'until ' + o.until : st.left + ' left') : 'over'; } finally { S = JSON.parse(keep); } } };";

setTimeout(function(){
  try{
    ev(PAGE);
    if(!ev('ovHas(' + q(SW) + ')')){ console.error('This build has no switch called ' + SW + '.'); process.exit(1); }
    console.log('V7 preview, build ' + ev("document.querySelector('meta[name=ironhub-build]').content") + ', ' + SW + ' off against on, as of ' + ev('todayKey()'));
    const on = JSON.parse(ev("JSON.stringify(['engine2','strRules','repBand'].filter(function(k){ return ovOn(k); }))"));
    console.log('Other engine switches on in this state: ' + (on.join(', ') || 'none'));
    let heavier = 0;
    const lb = function(w){ return w === null ? 'no weight' : w + ' lb'; };
    const table = function(title, mode, keepSame){
      console.log('\n' + title);
      JSON.parse(ev('JSON.stringify(__pv.days())')).forEach(function(dk){
        const get = function(v){ return JSON.parse(ev('JSON.stringify(__pv.rows(' + [q(SW), v, q(mode), q(dk)].join(',') + '))')); };
        const a = get(false), b = get(true);
        const lines = a.map(function(x, i){ const y = b[i], diff = x.w !== y.w || x.n !== y.n || x.code !== y.code, up = y.w !== null && x.w !== null && y.w > x.w; if(up) heavier++;
          if(!diff && !keepSame) return '';
          return '    ' + x.nm + ': ' + lb(x.w) + (diff ? ' -> ' + lb(y.w) + (up ? '  HEAVIER' : '') + (y.n !== x.n ? ' (sets ' + x.n + ' -> ' + y.n + ')' : '') + (x.code !== y.code ? '  [' + x.code + ' -> ' + y.code + ']' : '') + '  ' + y.why : ', no change'); }).filter(Boolean);
        console.log('  ' + dk + (lines.length ? '' : ': no change')); lines.forEach(function(l){ console.log(l); });
      });
    };
    table('A deload at the gym, each day', 'deload', true);
    table('A deload on a home day', 'home', true);
    console.log('\nA set that falls short on an ordinary home day: the next weight, changes only');
    if(ev('deloadActive()') && !ev('!!S.deload')) console.log('  (A planned deload is on today, so these are the deload’s own drops.)');
    let lifts = 0;
    JSON.parse(ev('JSON.stringify(__pv.days())')).forEach(function(dk){
      const get = function(v){ return JSON.parse(ev('JSON.stringify(__pv.drops(' + [q(SW), v, q(dk)].join(',') + '))')); }, a = get(false), b = get(true);
      a.forEach(function(x, i){ lifts++; const parts = x.at.map(function(p, k2){ const y = b[i].at[k2], up = y.to > p.to; if(up) heavier++;
          return p.to === y.to && p.tag === y.tag ? '' : 'from ' + p.w + ': ' + p.to + ' -> ' + (y.to === p.w ? 'stay at ' : '') + y.to + (up ? '  HEAVIER' : ''); }).filter(Boolean);
        console.log('  ' + dk + ' ' + x.nm + ' (planned ' + lb(x.plan) + (b[i].plan === x.plan ? '' : ' -> ' + lb(b[i].plan)) + '): ' + (parts.join('; ') || 'no change')); });
    });
    if(!lifts) console.log('  No lift in this split is swapped to dumbbells or kettlebells on a home day.');
    table('Today’s ordinary plan (the rules the replay can see), changes only', 'plan', false);

    console.log('\nResets: sessions left');
    const ov = JSON.parse(ev('JSON.stringify(invState().overrides || {})')), names = Object.keys(ov);
    const line = function(nm, o, label){ const f = function(v){ return ev('__pv.left(' + [q(SW), v, q(nm), q(o)].join(',') + ')'); }, a = f(false), b = f(true); console.log('    ' + nm + (label || '') + ': ' + a + (a === b ? ', no change' : ' -> ' + b)); };
    if(!names.length) console.log('  None in force.'); else { console.log('  In force or stored now'); names.forEach(function(nm){ line(nm, ov[nm]); }); }
    // An example for every lift with a home session: a two-session reset approved just before the newest one.
    const ex = {};
    j.logs.filter(function(l){ return l && l.home && !l.deload; }).sort(function(a, b){ return a.date < b.date ? -1 : 1; }).forEach(function(l){ (l.entries || []).forEach(function(e){ if(e.sets && e.sets.length) ex[e.exercise] = l; }); });
    const en = Object.keys(ex);
    if(!en.length) console.log('  No home session in the logs, so there is nothing to count differently.');
    else { console.log('  Example: a two-session reset made just before the lift’s newest home session'); en.forEach(function(nm){ line(nm, {w: 1, at: +ex[nm].id - 1, until: '2999-01-01', sessions: 2}, ' (home ' + ex[nm].date + ')'); }); }
    console.log('\nHeavier with the switch on: ' + heavier + (heavier ? ' (marked HEAVIER above; for Mark to read)' : ''));
    process.exit(0);
  }catch(e){ console.error('ERROR ' + (e.stack || e)); process.exit(1); }
}, 600);
