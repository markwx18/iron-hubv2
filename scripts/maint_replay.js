#!/usr/bin/env node
/* Iron Hub: how the maintenance estimate (maintEst(), V7) would have done on a real history. To be read before its switch goes on.
 *
 * For each finished week it rewinds the weigh-ins and the intake log to that Sunday, asks the app for its estimate (the
 * calorie target is already read by date, calTargetOn()), and then looks at what the scale really did over the next weeks. The check: what he logged in those later weeks, less
 * the range, says how much weight he should have gained or lost; the weekly averages say how much he did.
 *
 *   node scripts/maint_replay.js --state my_state.json [--html iron_hub.html] [--ahead 3]
 *
 * "Held" means the change that happened is inside what the range allows, with the app's own allowance for water (MAINT_NOISE_LB on
 * each of the two averages). A wide range holds easily, so the width is printed beside it, and so is how far off the middle was.
 * The later weeks overlap from one Sunday to the next, so ten checks are not ten independent ones.
 * The state file is his data: read, never written, never committed. Dev-time only; the app never loads this. */
const fs = require('fs'), path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');
const argv = process.argv.slice(2), arg = function(n){ const i = argv.indexOf('--' + n); return i >= 0 ? argv[i + 1] : null; };
const STATE = arg('state') || process.env.IRONHUB_STATE, HTML = arg('html') || process.env.IRONHUB_HTML || path.join(__dirname, '..', 'iron_hub.html');
const AHEAD = arg('ahead') === null ? 3 : +arg('ahead');
if(!STATE || !fs.existsSync(STATE)){ console.error('Give a state file: --state path.json (a backup export, or the raw ironhub:v1 value).'); process.exit(1); }
if(!(Number.isInteger(AHEAD) && AHEAD >= 1 && AHEAD <= 8)){ console.error('--ahead is a whole number of weeks from 1 to 8.'); process.exit(1); }
let j = JSON.parse(fs.readFileSync(STATE, 'utf8'));
for(let i = 0; i < 4 && j && !Array.isArray(j.weights); i++) j = typeof j === 'string' ? JSON.parse(j) : (j.S || j.state || j.data || j['ironhub:v1'] || j.ironhub);
if(!j || !Array.isArray(j.weights)){ console.error('No weigh-ins found in ' + STATE); process.exit(1); }

const dom = new JSDOM(fs.readFileSync(HTML, 'utf8'), {runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.com/', virtualConsole: new VirtualConsole(),
  beforeParse(w){
    w.fetch = function(){ return Promise.reject(new Error('network disabled in replay')); };
    w.alert = function(){}; w.confirm = function(){ return false; }; w.prompt = function(){ return null; };
    w.matchMedia = function(){ return {matches: false, addListener(){}, removeListener(){}, addEventListener(){}, removeEventListener(){}}; };
    w.Element.prototype.scrollIntoView = function(){};
    w.localStorage.setItem('ironhub:v1', JSON.stringify(j));
  }});
const ev = function(x){ return dom.window.eval(x); };

/* In the page. est(sunday): the estimate from what was known that Sunday. after(sunday, n): what the next n weeks did, null unless
   every one of them is over, was weighed enough to count, and has enough logged days. */
const PAGE = "window.__mr = {" +
  " sundays: function(){ return bwRateWeeks().map(function(p){ return mesoAddDays(weekKeyOf(p.date), 6); }); }," +
  " est: function(sun){ var k = {w: S.weights, n: S.nutrition}; try{" +
  "   var upTo = function(x){ return x && x.date <= sun; };" +
  "   S.weights = (k.w || []).filter(upTo); S.nutrition = (k.n || []).filter(upTo);" +
  "   return maintEst(sun); } finally { S.weights = k.w; S.nutrition = k.n; } }," +
  " after: function(sun, n){ var wk = {}, i, cals = []; bwRateWeeks().forEach(function(p){ wk[weekKeyOf(p.date)] = p; });" +
  "   var mon0 = weekKeyOf(sun), a = wk[mon0]; if(!a) return null;" +
  "   for(i = 1; i <= n; i++){ var m = mesoAddDays(mon0, 7 * i); if(!wk[m]) return null;" +
  "     var d = (S.nutrition || []).filter(function(x){ return x && x.date && +x.cals > 0 && weekKeyOf(x.date) === m && !nutPart(x); });" +
  "     if(d.length < MAINT_MIN_DAYS) return null; d.forEach(function(x){ cals.push(+x.cals); }); }" +
  "   var z = wk[mesoAddDays(mon0, 7 * n)];" +
  "   return {eat: cals.reduce(function(s, x){ return s + x; }, 0) / cals.length, days: daysBetween(a.date, z.date), lb: z.v - a.v}; } };";

setTimeout(function(){
  try{
    if(!ev("typeof maintEst === 'function'")){ console.error('This build has no maintEst().'); process.exit(1); }
    ev(PAGE);
    const K = [ev('MAINT_KCAL_LB_LO'), ev('MAINT_KCAL_LB')], NOISE = ev('MAINT_NOISE_LB');
    const suns = JSON.parse(ev('JSON.stringify(__mr.sundays())')), r2 = function(x){ return (x >= 0 ? '+' : '') + x.toFixed(2); };
    console.log('Maintenance estimate replay, build ' + ev("document.querySelector('meta[name=ironhub-build]').content") + ': ' + suns.length + ' finished weeks with enough weigh-ins, checked ' + AHEAD + ' weeks ahead');
    console.log('A pound is counted as ' + K[0] + ' to ' + K[1] + ' cal. Water allowance ' + (2 * NOISE).toFixed(1) + ' lb on each change.\n');
    const why = {}; let gave = 0, checked = 0, held = 0; const width = [], miss = [];
    suns.forEach(function(sun){
      const e = JSON.parse(ev('JSON.stringify(__mr.est(' + JSON.stringify(sun) + '))'));
      if(!e.ok){ const w = /^Not enough logging/.test(e.why) ? 'not enough logging' : e.wide ? 'range too wide' : 'not enough finished weeks'; why[w] = (why[w] || 0) + 1; console.log(sun + '  no estimate (' + w + ')'); return; }
      gave++; width.push(e.hi - e.lo);
      let line = sun + '  ' + e.lo + ' to ' + e.hi + ' cal';
      const a = JSON.parse(ev('JSON.stringify(__mr.after(' + JSON.stringify(sun) + ',' + AHEAD + '))'));
      if(!a){ console.log(line + '   then: cannot be checked (later weeks missing, or too thinly logged)'); return; }
      const lb = function(m, k){ return (a.eat - m) * a.days / k; };
      const all = [lb(e.lo, K[0]), lb(e.lo, K[1]), lb(e.hi, K[0]), lb(e.hi, K[1])], lo = Math.min.apply(null, all), hi = Math.max.apply(null, all);
      const ok = a.lb >= lo - 2 * NOISE && a.lb <= hi + 2 * NOISE, off = a.lb - lb((e.lo + e.hi) / 2, (K[0] + K[1]) / 2);
      checked++; if(ok) held++; miss.push(Math.abs(off));
      console.log(line + '   then: ate ' + Math.round(a.eat) + ', so ' + r2(lo) + ' to ' + r2(hi) + ' lb over ' + a.days + ' days; the scale did ' + r2(a.lb) + '   ' + (ok ? 'held' : 'MISSED'));
    });
    const med = function(l){ const s = l.slice().sort(function(x, y){ return x - y; }), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m-1] + s[m]) / 2) : null; };
    console.log('\nCoverage: an estimate on ' + gave + ' of ' + suns.length + ' weeks' + (Object.keys(why).length ? ' (' + Object.keys(why).map(function(k){ return why[k] + ' ' + k; }).join(', ') + ')' : '') + '.');
    if(gave) console.log('Width of the range: ' + Math.round(med(width)) + ' cal (median).');
    console.log(checked ? 'Held: ' + held + ' of ' + checked + ' that could be checked. The middle of the range was off by ' + med(miss).toFixed(2) + ' lb (median). The checks overlap, so this is weaker than ' + checked + ' separate ones.'
      : 'Held: nothing could be checked yet.');
    process.exit(0);
  }catch(e){ console.error('ERROR ' + (e.stack || e)); process.exit(1); }
}, 600);
