/* Builds fixtures/app_views.json: what the app's own discordView() produces, on made-up state, quiet and with each
   condition forced. The Worker and Trello tests read that file, so they are tested against the app's real shape and
   not against JSON written by hand. Dev tool only; nothing runs it in production.

     IRONHUB_HTML=path/to/index.html node scripts/ops/make_fixtures.js

   It loads the page the way scripts/agents/run.js does (jsdom, IRONHUB_HEADLESS, so the boot never runs) with the
   network off. Every value is invented here. Never point it at real state.

   Two sets are written:
     views     what the app sends today.
     proposed  the same states with the app changes docs/V7_OPS_SPEC.md still asks for (section 3, "Not sent by the app
               yet") applied on top, so the readers are tested for them before the app has them. Delete withProposed()
               once the app does it itself: the two sets must then be equal. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM, VirtualConsole } from 'jsdom';

const here = path.dirname(fileURLToPath(import.meta.url));
const HTML_PATH = process.env.IRONHUB_HTML || path.join(here, '..', '..', 'index.html');
const OUT = path.join(here, 'fixtures', 'app_views.json');
const NOW = Date.parse('2026-12-22T17:00:00Z');   // noon Eastern, a fixed instant so a rebuild gives the same file
const H = 3600000, D = 24 * H;

function load(html){
  const vc = new VirtualConsole();
  const dom = new JSDOM(html, {
    runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.com/', virtualConsole: vc,
    beforeParse(w){
      // One clock for the page. It does not tick, so ids and stamps repeat from run to run.
      const Real = w.Date;
      const Fixed = class extends Real {
        constructor(...a){ if(a.length) super(...a); else super(NOW); }
        static now(){ return NOW; }
      };
      w.Date = Fixed;
      let seed = 7;
      w.Math.random = function(){ seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
      w.IRONHUB_HEADLESS = true;
      w.fetch = () => Promise.reject(new TypeError('no network'));
      w.alert = () => {};
      w.confirm = () => true;
      w.matchMedia = () => ({ matches: false, addListener(){}, removeListener(){}, addEventListener(){}, removeEventListener(){} });
      w.Element.prototype.scrollIntoView = function(){};
    }
  });
  const w = dom.window;
  if(typeof w.discordView !== 'function' || typeof w.opsNow !== 'function')
    throw new Error('this copy of the app has no ops sections (needs V7 stage 3A or later): ' + HTML_PATH);
  return w;
}

/* Runs inside the page. Made-up state: sync connected, a phone, one finished check with everyone reporting. */
const BASE = `
  S.settings.ghToken = 'made-up'; S.settings.gistId = 'made-up'; S.settings.autoSync = true;
  S.meta = {changedAt: 1, pushedAt: 2, lastSync: 0};
  localStorage.setItem('ironhub:syncnote', JSON.stringify({okAt: Date.now() - 3600e3}));
  window.IRONHUB_HEADLESS = false;
  S.agents = S.agents || {};
  S.agents.runner = {at: Date.now() - 3600e3, autoAt: Date.now() - 3600e3};
  S.agents.log = []; S.agents.proposals = []; S.spend = [];
  window.__check = function(id, o){
    o = o || {};
    _agLogRun = {id: id, n: 0};
    var day = o.day || todayKey();
    ['charlie', 'delta', 'echo', 'zulu'].forEach(function(a){
      if((o.missing || []).indexOf(a) >= 0){
        agLog(a, 'I could not complete the check.', {detail: 'API 529 overloaded', code: 'agent-missing', key: 'agent-missing:' + a});
        return;
      }
      if(o.none) return;
      var short = (o.shorts || {})[a];
      agLog(a, (o.texts || {})[a] || 'Nothing to change tonight.', short ? {code: 'report', facts: {short: short}} : {code: 'report'});
    });
    for(var i = 0; i < (o.refused || 0); i++) agLog('delta', 'Refused.', {code: 'fix-refused', key: 'fix-refused:night'});
    agLog('charlie', 'Check finished.', {code: 'check-done', facts: Object.assign({d: day, by: o.by || 'server', w: o.waiting || 0}, o.failed ? {f: 1} : {})});
    _agLogRun = null;
  };
  __check('nlx2k9ab', {waiting: 1});
`;
const clock = (state, hoursAgo) => `S.agents.runner = {at: Date.now() - 3600e3, autoAt: Date.now() - ${hoursAgo} * 3600e3};
  _runnerClock = {state: '${state}', since: Date.now() - ${hoursAgo} * 3600e3, slots: [Date.now() - 15 * 3600e3], last: null, url: ''};`;
const spent = (usd, ago) => `S.spend = [{id: 'other|x', dev: 'other', day: mesoAddDays(todayKey(), -${ago || 0}), usd: ${usd}, n: 3, t: Date.now()}];`;

/* name -> what is done to the base state before the view is built. The app's own writers where it has one; a stub only
   where real data would take weeks of fixtures to form (the stubbed function is the one the app's own read asks). */
const SCENARIOS = {
  'quiet': '',
  'store-failing': `var real = Storage.prototype.setItem;
    Storage.prototype.setItem = function(){ var e = new Error('full'); e.name = 'QuotaExceededError'; throw e; };
    storeWrite(LS_KEY, 'x'); Storage.prototype.setItem = real;`,
  'backup-recovered': `S.meta = {changedAt: 5, pushedAt: 2};
    localStorage.setItem('ironhub:syncnote', JSON.stringify({okAt: Date.now() - 30 * 3600e3, fails: 4, since: Date.now() - 26 * 3600e3, failAt: Date.now() - 600e3, msg: 'HTTP 502'}));`,
  'clock-missed': clock('missed', 40),
  'runner-error': clock('failed', 5),
  'clock-quiet': `S.agents.runner = {at: Date.now() - 2 * 3600e3, autoAt: Date.now() - 41 * 3600e3};`,
  'spend-80': `S.settings.spendCap = 20;` + spent(16.5, 3),
  'spend-cap': `S.settings.spendCap = 20;` + spent(20.2, 3),
  'spend-day': `S.settings.spendDay = 2;` + spent(2.35),
  'auto-off': `S.agents.autoRun = false;`,
  'fix-refused': `S.agents.log = []; __check('nlx2k9ac', {refused: 3});`,
  'agent-missing': `S.agents.log = []; __check('nlx2k9ad', {missing: ['echo']});`,
  'model-call-night': `S.agents.log = []; __check('nlx2k9ae', {missing: ['charlie', 'delta', 'echo', 'zulu'], failed: true, none: true});`,
  'model-call-brief': `agLog('zulu', 'The brief could not be written.', {code: 'call-fail', key: 'model-call:brief', detail: 'API 529 overloaded'});`,
  'standard-red': `stdState = function(){ return [{pillar: 'bulk', label: 'Bulk pace', lvl: 'red', since: mesoAddDays(todayKey(), -3), why: 'Two weeks under the band.', clearsWhen: 'Two weeks inside it.', motion: ''}]; };`,
  'watch-fired': `var a = watchAdd({series: 'cals', op: 'below', thr: 2500, within: 1}, 'me'); if(!a.ok) throw new Error(a.error);
    var row = S.watches[S.watches.length - 1]; row.day = mesoAddDays(todayKey(), -5);
    watchEval = function(){ return {firedOn: mesoAddDays(todayKey(), -1), last: {v: 2100, date: mesoAddDays(todayKey(), -1)}, run: 1}; };`,
  'watch-broken': `var a = watchAdd({series: 'cals', op: 'below', thr: 2500, within: 1}, 'me'); if(!a.ok) throw new Error(a.error);
    S.watches[S.watches.length - 1].day = mesoAddDays(todayKey(), -5);
    watchEval = function(){ throw new Error('cannot read'); };`,
  'unread': `OPS_SOURCES.calls = function(){ throw new Error('cannot read'); };`,
  'shape': `S.overhaul = Object.assign({}, S.overhaul, {msgShape: true});
    S.agents.log = [];
    __check('nlx2k9af', {texts: {delta: 'Bench held at 225 for two sessions. Ask for 5 reps before the weight moves.', echo: 'Protein was short on 2 of the last 7 days.'},
      shorts: {delta: 'Bench held at 225; get 5 reps first.', echo: 'Protein short on 2 of 7 days.', zulu: 'Nothing to change tonight.'}});
    S.agents.brief = {date: todayKey(), at: new Date().toISOString(), text: 'Push day. Recovery is high, so run the plan. Bench 225 for 5.', short: 'Push day, run the plan: bench 225 for 5.'};`,
};

/* The app changes the spec still asks for. */
function withProposed(w){
  w.eval(`
    var add = function(k, re){ OPS_KINDS[k].send = re; };
    add('store-failing', /^(phone|computer|server)$/);
    add('clock-quiet', /^server$/);
    add('spend-day', /^\\d{4}-\\d{2}-\\d{2}$/);
    add('watch-broken', /^[A-Za-z0-9]{4,32}$/);
    add('unread', /^(backup|clock|spend|agents|calls|standards|watches)$/);
    var row = opsRow;
    opsRow = function(kind, subject, text, more){
      var r = row(kind, subject, text, more);
      if(kind === 'unread') r.since = todayKey();
      if(kind === 'watch-broken') r.since = (watchRows().filter(function(x){ return x.id === subject; })[0] || {}).day;
      return r;
    };
    var health = dvHealth;
    dvHealth = function(){
      var h = health();
      if(!h) return h;
      h.auto = !autoOff();
      h.spend.day = todayKey();
      h.spend.dayUsd = Math.round(spendDay() * 100) / 100;
      h.spend.dayCap = spendDayCap();
      return h;
    };
  `);
}

const KEEP = ['v', 'generatedAt', 'date', 'build', 'health', 'activity', 'events'];
const MORE = { quiet: ['directory'], 'standard-red': ['standards'], 'watch-fired': ['desk'], shape: ['brief'] };

function build(html, name, proposed){
  const w = load(html);
  w.eval(BASE);
  if(proposed) withProposed(w);
  if(SCENARIOS[name]) w.eval('(function(){ ' + SCENARIOS[name] + ' })()');
  const full = w.eval('JSON.parse(JSON.stringify(discordView()))');
  const view = {};
  KEEP.concat(MORE[name] || []).forEach(function(k){ if(k in full) view[k] = full[k]; });
  const rows = w.eval('JSON.parse(JSON.stringify(opsNow({view: true}).map(function(r){ return {kind: r.kind, subject: r.subject, since: r.since || null}; })))');
  const out = { view: view, rows: rows };
  // The two fields of the data file the brief channel reads, for the one scenario that posts a brief.
  if(name === 'shape') out.data = w.eval('JSON.parse(JSON.stringify({agents: {brief: {date: S.agents.brief.date, text: S.agents.brief.text}}}))');
  w.close();
  return out;
}

function main(){
  const html = fs.readFileSync(HTML_PATH, 'utf8');
  const marker = /<meta name="ironhub-build" content="([^"]+)"/.exec(html);
  const out = { note: 'Made by scripts/ops/make_fixtures.js from made-up state. Do not edit by hand.', build: marker ? marker[1] : '', views: {}, proposed: {} };
  Object.keys(SCENARIOS).forEach(function(name){
    out.views[name] = build(html, name, false);
    out.proposed[name] = build(html, name, true);
  });
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(out, null, 1) + '\n');
  console.log('wrote ' + Object.keys(out.views).length + ' scenarios from build ' + out.build);
}

main();
