/* Iron Hub × Discord — pure logic. No network, no Worker APIs, so the whole thing is testable
   in plain Node (see ../test_worker.js).

   HARD BOUNDARY: everything in here READS. Discord can look at Iron Hub, never change it.
   There is no function in this file that produces a write to the gist, and there must never be
   one -- approving a proposal, or anything else that mutates training data, happens in the app. */
import { KINDS, readEvent, isBuild, isDay, eventKey, daysApart, AGENT_NAMES } from './kinds.js';

// The app's Forge x Ember palette (V3): amber, teal for good, the re-stepped red for bad, a warm dim.
export const COLORS = { amber: 0xF28A3A, cyan: 0x54C2A4, violet: 0xB79BFF, zulu: 0xDFAE36, red: 0xD2476B, dim: 0x4A3B31 };
export const AGENT_META = {
  zulu: { name: 'ZULU', color: COLORS.zulu },
  charlie: { name: 'CHARLIE', color: COLORS.cyan },
  delta: { name: 'DELTA', color: COLORS.amber },
  echo: { name: 'ECHO', color: COLORS.violet },
};
// Discord's limits. https://discord.com/developers/docs/resources/message#embed-object-embed-limits
export const LIM = { desc: 4096, title: 256, fieldName: 256, fieldValue: 1024, embedTotal: 6000, embedsPerMsg: 10, choice: 100, choices: 25, content: 2000 };

export function clip(s, n) {
  s = String(s == null ? '' : s);
  return s.length <= n ? s : s.slice(0, Math.max(0, n - 1)) + '…';
}
/* Model- and user-written text goes into markdown. Neutralise mentions and code fences so a
   log line cannot ping @everyone or break the message layout. allowed_mentions is also set on
   every message; this is the second line. */
export function safe(s) {
  return String(s == null ? '' : s).replace(/@(everyone|here)/g, '@​$1').replace(/<@/g, '<@​').replace(/```/g, '`​``');
}
const unix = (ms) => Math.floor(ms / 1000);

/* ---------- data access ---------- */
export function logsOf(data) { return Array.isArray(data && data.logs) ? data.logs : []; }
function sortedLogs(data) {
  return logsOf(data).map((l, i) => ({ l, i })).sort((a, b) => (b.l.date || '').localeCompare(a.l.date || '') || b.i - a.i).map((x) => x.l);
}
export function logKey(l, idx) { return String(l.id || (l.date + '#' + idx)); }
export function epley(w, r) { return r <= 1 ? w : w * (1 + r / 30); }
function dayLabel(view, dk) {
  if (!dk) return '';
  if (dk === 'REST') return 'Rest';
  const n = view && view.days && view.days[dk];
  return n ? dk + ' ' + n : dk;
}
function snapshotNote(view, nowMs) {
  if (!view || !view.generatedAt) return 'No snapshot yet — open the app once so it can sync one.';
  const hrs = (nowMs - view.generatedAt) / 3600000;
  const base = 'Snapshot <t:' + unix(view.generatedAt) + ':R>';
  return hrs > 12 ? base + ' — stale; open the app to refresh it.' : base;
}

/* ---------- /ironhub status ---------- */
export function statusMessage(view, data, nowMs) {
  const st = view && view.status;
  if (!st) return { embeds: [{ title: 'Iron Hub — status', description: snapshotNote(view, nowMs), color: COLORS.dim }] };
  const rd = st.readiness;
  const fields = [];
  fields.push({ name: 'Recovery', value: rd ? rd.label.toUpperCase() + ' · ' + rd.pct + '%' + ' (' + rd.source + ')' : 'not logged today', inline: true });
  fields.push({ name: 'Streak', value: st.streak > 0 ? st.streak + ' days' : '—', inline: true });
  const t = st.today || {};
  fields.push({ name: 'Today', value: t.rest ? 'Rest day' : (dayLabel(view, t.dayKey) + (t.logged ? ' · ✅ logged' : '')), inline: true });
  if (Array.isArray(st.upcoming) && st.upcoming.length) {
    fields.push({ name: 'Next up', value: clip(st.upcoming.map((u) => '`' + u.date.slice(5) + '` ' + (u.day === 'REST' ? 'Rest' : dayLabel(view, u.day))).join('\n'), LIM.fieldValue) });
  }
  if (st.pending) fields.push({ name: 'Waiting on you', value: st.pending + ' proposal' + (st.pending === 1 ? '' : 's') + ' — approve in the app', inline: false });
  const brief = data && data.agents && data.agents.brief;
  if (brief && brief.text && view.date && brief.date === view.date) {
    fields.push({ name: 'Daily brief', value: clip(safe(brief.text), LIM.fieldValue) });
  }
  const color = !rd ? COLORS.dim : rd.tone === 'good' ? COLORS.cyan : rd.tone === 'low' ? COLORS.red : COLORS.amber;
  return { embeds: [{ title: 'Iron Hub — status', color, fields, footer: { text: 'build ' + (view.build || '?') }, description: snapshotNote(view, nowMs) }] };
}

/* ---------- /ironhub week ---------- */
const STATUS_SQ = { green: '🟩', yellow: '🟨', red: '🟥', off: '⬛' };
export function weekMessage(view, nowMs) {
  const wk = view && view.week;
  if (!wk || !Array.isArray(wk.groups)) return { embeds: [{ title: 'Weekly volume', description: snapshotNote(view, nowMs), color: COLORS.dim }] };
  const pad = Math.max(...wk.groups.map((g) => g.group.length));
  const fmt = (n) => (Math.round(n * 10) / 10).toString();
  const lines = wk.groups.map((g) => (STATUS_SQ[g.status] || '⬛') + ' `' + g.group.padEnd(pad) + ' ' + fmt(g.sets).padStart(4) + ' sets  last wk ' + fmt(g.lastSets).padStart(4) + '`');
  return { embeds: [{
    title: 'Weekly volume — week of ' + wk.start,
    color: COLORS.amber,
    description: lines.join('\n') + '\n\n🟩 10+ sets · 🟨 6–9 · 🟥 under 6 · ⬛ none\nLast week: ' + wk.lastStart + ' → ' + wk.lastEnd + '\n' + snapshotNote(view, nowMs),
  }] };
}

/* ---------- /ironhub proposals ---------- */
export function proposalsMessage(data) {
  const props = ((data && data.agents && data.agents.proposals) || []).filter((p) => p && p.status === 'pending');
  if (!props.length) return { embeds: [{ title: 'Proposals', description: 'Nothing waiting on you.', color: COLORS.dim }] };
  const embeds = props.slice(0, LIM.embedsPerMsg).map((p) => {
    const m = AGENT_META[p.agent] || { name: String(p.agent || '?').toUpperCase(), color: COLORS.dim };
    return {
      title: clip(m.name + ' · ' + safe(p.title), LIM.title),
      description: clip(safe(p.reasoning || ''), 1500),
      color: m.color,
      footer: { text: 'Proposed ' + (p.created || '?') + ' · expires ' + (p.expires || '?') + ' · approve or reject in the app' },
    };
  });
  return fitEmbeds(embeds, props.length > embeds.length ? '+' + (props.length - embeds.length) + ' more in the app' : '');
}

/* ---------- /ironhub pr ---------- */
export function prMessage(data, count) {
  const n = Math.max(1, Math.min(25, count || 10));
  const prs = ((data && data.prHistory) || []).slice().sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.t || 0) - (a.t || 0)).slice(0, n);
  if (!prs.length) return { embeds: [{ title: 'PR history', description: 'No PRs recorded yet.', color: COLORS.dim }] };
  const lines = prs.map((p) => '`' + p.date + '` **' + safe(p.exercise) + '** ' + p.weight + '×' + p.reps + ' → e1RM ' + p.e1rm + (p.gain ? ' (+' + p.gain + ')' : ''));
  return { embeds: [{ title: 'Recent PRs', color: COLORS.cyan, description: clip(lines.join('\n'), LIM.desc) }] };
}

/* ---------- /ironhub log ---------- */
export function logMessages(data, agent, count) {
  const id = String(agent || '').toLowerCase();
  const meta = AGENT_META[id];
  if (!meta) return [{ content: 'Unknown agent.' }];
  const n = Math.max(1, Math.min(20, count || 5));
  const entries = ((data && data.agents && data.agents.log) || []).filter((e) => e && e.agent === id).slice(0, n);
  if (!entries.length) return [{ embeds: [{ title: meta.name + ' — log', description: 'No entries.', color: meta.color }] }];
  // Full text, never trimmed: an entry longer than one embed is split across several.
  const embeds = [];
  entries.forEach((e) => {
    const parts = splitText(safe(e.text), 4000);
    parts.forEach((part, i) => {
      const ts = Date.parse(e.at);
      embeds.push({
        title: i === 0 ? meta.name + (isNaN(ts) ? '' : '') : undefined,
        description: (i === 0 && !isNaN(ts) ? '<t:' + unix(ts) + ':f>\n' : '') + part,
        color: meta.color,
        footer: parts.length > 1 ? { text: 'part ' + (i + 1) + '/' + parts.length } : undefined,
      });
    });
  });
  return packEmbeds(embeds);
}

/* Split on paragraph, then line, then word boundaries; hard-cut only as a last resort. */
export function splitText(text, max) {
  const out = [];
  let rest = String(text || '');
  while (rest.length > max) {
    let cut = rest.lastIndexOf('\n\n', max);
    if (cut < max * 0.5) cut = rest.lastIndexOf('\n', max);
    if (cut < max * 0.5) cut = rest.lastIndexOf(' ', max);
    if (cut < max * 0.5) cut = max;
    out.push(rest.slice(0, cut).trimEnd());
    rest = rest.slice(cut).replace(/^\s+/, '');
  }
  if (rest.length || !out.length) out.push(rest);
  return out;
}
function embedSize(e) {
  return (e.title || '').length + (e.description || '').length + ((e.footer && e.footer.text) || '').length +
    (e.fields || []).reduce((s, f) => s + f.name.length + f.value.length, 0);
}
/* Group embeds into messages that respect both the 10-embed and 6000-char per-message caps. */
export function packEmbeds(embeds) {
  const msgs = [];
  let cur = [], size = 0;
  embeds.forEach((e) => {
    const s = embedSize(e);
    if (cur.length && (cur.length >= LIM.embedsPerMsg || size + s > LIM.embedTotal - 100)) { msgs.push({ embeds: cur }); cur = []; size = 0; }
    cur.push(e); size += s;
  });
  if (cur.length) msgs.push({ embeds: cur });
  return msgs;
}
function fitEmbeds(embeds, content) {
  const msgs = packEmbeds(embeds);
  if (content) msgs[msgs.length - 1].content = content;
  return msgs.length === 1 ? msgs[0] : msgs;
}

/* ---------- /ironhub compare ---------- */
function bestSet(sets) {
  let best = null;
  (sets || []).forEach((s) => { const v = epley(+s.w || 0, +s.r || 0); if (!best || v > best.e1) best = { w: +s.w || 0, r: +s.r || 0, e1: v }; });
  return best;
}
function volume(sets) { return (sets || []).reduce((t, s) => t + (+s.w || 0) * (+s.r || 0), 0); }
function sessionChoiceName(view, l) {
  const ex = (l.entries || []).length;
  return clip(l.date + ' · ' + dayLabel(view, l.day) + ' · ' + ex + ' exercise' + (ex === 1 ? '' : 's') + (l.deload ? ' · deload' : ''), LIM.choice);
}
export function sessionChoices(data, view, typed) {
  const q = String(typed || '').toLowerCase().trim();
  const all = logsOf(data);
  return sortedLogs(data)
    .map((l) => ({ name: sessionChoiceName(view, l), value: clip(logKey(l, all.indexOf(l)), LIM.choice) }))
    .filter((c) => !q || c.name.toLowerCase().includes(q))
    .slice(0, LIM.choices);
}
export function exerciseChoices(names, typed) {
  const q = String(typed || '').toLowerCase().trim();
  return names.filter((n) => !q || n.toLowerCase().includes(q)).slice(0, LIM.choices).map((n) => ({ name: clip(n, LIM.choice), value: clip(n, LIM.choice) }));
}
export function loggedExerciseNames(data) {
  const seen = new Map();
  sortedLogs(data).forEach((l) => (l.entries || []).forEach((e) => { if (e && e.exercise && !seen.has(e.exercise)) seen.set(e.exercise, 1); }));
  return [...seen.keys()];
}
export function findSession(data, key) {
  const all = logsOf(data);
  const i = all.findIndex((l, idx) => logKey(l, idx) === key);
  return i >= 0 ? all[i] : null;
}
/* Whole session: against the most recent OTHER session on the same split day.
   One exercise: against the most recent OTHER session containing that exercise, on any day --
   an exercise moved between days is still the same lift. */
export function compareSessions(data, then, scope, exercise) {
  const others = sortedLogs(data).filter((l) => l !== then);
  if (scope === 'exercise') {
    const e0 = (then.entries || []).find((e) => e.exercise === exercise);
    if (!e0) return { error: '**' + safe(exercise) + '** was not logged on ' + then.date + '.' };
    const now = others.find((l) => (l.entries || []).some((e) => e.exercise === exercise));
    if (!now) return { error: 'No other session has **' + safe(exercise) + '** to compare against.' };
    return { then, now, rows: [row(exercise, e0, now.entries.find((e) => e.exercise === exercise))] };
  }
  const now = others.find((l) => l.day === then.day);
  if (!now) return { error: 'No other ' + (then.day || 'matching') + ' session to compare against.' };
  const names = [...new Set([...(then.entries || []), ...(now.entries || [])].map((e) => e.exercise))];
  return { then, now, rows: names.map((n) => row(n, (then.entries || []).find((e) => e.exercise === n), (now.entries || []).find((e) => e.exercise === n))) };
}
function row(name, a, b) {
  const side = (e) => e ? { sets: e.sets.length, best: bestSet(e.sets), vol: volume(e.sets) } : null;
  return { name, then: side(a), now: side(b) };
}
export function compareMessage(view, cmp) {
  if (cmp.error) return { content: cmp.error };
  const { then, now, rows } = cmp;
  const r1 = (n) => Math.round(n * 10) / 10;
  const delta = (a, b, unit) => { const d = r1(b - a); return (d > 0 ? '+' : '') + d + (unit || ''); };
  const fields = rows.slice(0, 25).map((r) => {
    const t = r.then, n = r.now;
    const fmt = (s) => s ? s.sets + '× · best ' + s.best.w + '×' + s.best.r + ' · vol ' + Math.round(s.vol) : '—';
    let v = 'then  ' + fmt(t) + '\nnow   ' + fmt(n);
    if (t && n) v += '\nΔ     e1RM ' + delta(t.best.e1, n.best.e1) + ' · vol ' + delta(t.vol, n.vol);
    else v += '\n' + (t ? 'not in the newer session' : 'new since then');
    return { name: clip(safe(r.name), LIM.fieldName), value: clip('```' + v + '```', LIM.fieldValue) };
  });
  const days = Math.round((Date.parse(now.date) - Date.parse(then.date)) / 86400000);
  return { embeds: [{
    title: clip('Compare · ' + then.date + ' → ' + now.date, LIM.title),
    description: dayLabel(view, then.day) + ' then · ' + dayLabel(view, now.day) + ' now · ' + Math.abs(days) + ' days apart' + (then.deload || now.deload ? '\n⚠️ one side is a deload session' : ''),
    color: COLORS.amber,
    fields,
  }] };
}

/* ---------- push alerts ---------- */
export function alertKeys(data) {
  const prs = ((data && data.prHistory) || []).map((p) => p.exercise + '|' + p.date + '|' + p.e1rm);
  const flags = (((data && data.invest) || {}).flags || []).filter((f) => f && f.status === 'active').map((f) => String(f.id));
  const proposals = ((data && data.agents && data.agents.proposals) || []).filter((p) => p && p.status === 'pending').map((p) => String(p.id));
  const brief = (data && data.agents && data.agents.brief && data.agents.brief.date) || '';
  // Keyed on `at`, not `week`: S.agents.letter is replaced in place, so a letter rewritten for
  // the same Sunday would be invisible under `week` and would never reach the channel.
  const letter = (data && data.agents && data.agents.letter && data.agents.letter.at) || '';
  return { prs, flags, proposals, brief, letter };
}
/* Each alert kind goes to its own Discord channel, and each channel owns the part of the
   watermark it is responsible for. That pairing is the point: with one shared watermark, a post
   that failed in #alerts would hold back #prs's record too, and the retry would post the PR a
   second time. The channel -> watermark-keys map lives here so the two cannot drift apart. */
export const ALERT_CHANNELS = {
  prs: { keys: ['prs'] },
  alerts: { keys: ['flags', 'proposals', 'red', 'fired'] },
  brief: { keys: ['brief'] },
  // The weekly letter gets its own channel and its own watermark slice for the same reason as
  // the rest: sharing the brief's key would let a Sunday letter and that day's brief suppress
  // each other, since both would advance one scalar.
  letter: { keys: ['letter'] },
  // V7: the ops channels. Everything they post comes from the app's snapshot (diffOps()), never from the data file.
  health: { keys: ['ops', 'stale'] },
  activity: { keys: ['activity'] },
  directory: { keys: ['directory'] },
};
/* Returns {init, cur, keep, channels:{prs:[msgs], alerts:[msgs], ...}}. `cur` is the full
   current key set; the caller adopts each channel's slice of it only once that channel's posts
   succeed. A key is `undefined` while the snapshot has no section for it, so it is adopted the first time the section
   appears. `keep` is bookkeeping the caller stores whether or not anything posts. The FIRST run (no stored watermark)
   posts nothing, so months of history do not flood the channels on day one. */
export function diffAlerts(data, prevSeen, view, nowMs) {
  const ops = diffOps(view, prevSeen, nowMs);
  const cur = Object.assign(alertKeys(data), ops.cur);
  const channels = {};
  Object.keys(ALERT_CHANNELS).forEach((ch) => { channels[ch] = []; });
  if (!prevSeen || !prevSeen.init) return { init: true, cur, channels, keep: ops.keep };
  const had = (arr) => new Set(arr || []);
  const pSeen = had(prevSeen.prs), fSeen = had(prevSeen.flags), qSeen = had(prevSeen.proposals);

  const newPrs = (data.prHistory || []).filter((p) => !pSeen.has(p.exercise + '|' + p.date + '|' + p.e1rm));
  if (newPrs.length) {
    channels.prs = packEmbeds([{ title: '🏆 New PR' + (newPrs.length > 1 ? 's' : ''), color: COLORS.cyan,
      description: clip(newPrs.map((p) => '**' + safe(p.exercise) + '** ' + p.weight + '×' + p.reps + ' → e1RM ' + p.e1rm + (p.gain ? ' (+' + p.gain + ')' : '')).join('\n'), LIM.desc) }]);
  }
  const alertEmbeds = [];
  const newFlags = ((data.invest || {}).flags || []).filter((f) => f && f.status === 'active' && !fSeen.has(String(f.id)));
  const SEV = { yellow: 'ADVISORY', orange: 'WATCH', red: 'WARNING' };
  newFlags.forEach((f) => alertEmbeds.push({
    title: clip('🔎 ' + (SEV[f.severity] || 'FLAG') + ' · ' + safe(f.title), LIM.title),
    color: f.severity === 'red' ? COLORS.red : f.severity === 'orange' ? COLORS.amber : COLORS.zulu,
    description: clip((f.findings || []).map((x) => '• ' + safe(x)).join('\n'), 1500),
  }));
  const newProps = ((data.agents || {}).proposals || []).filter((p) => p && p.status === 'pending' && !qSeen.has(String(p.id)));
  if (newProps.length) {
    alertEmbeds.push({ title: '📋 ' + newProps.length + ' proposal' + (newProps.length > 1 ? 's' : '') + ' ready', color: COLORS.zulu,
      description: clip(newProps.map((p) => '**' + ((AGENT_META[p.agent] || {}).name || p.agent) + '** — ' + safe(p.title)).join('\n'), 3500) + '\n\nApprove or reject in the app.' });
  }
  // A Standard turning red and a watch firing share #alerts. `tracked` is false on a new key's silent first run.
  const tracked = (k) => prevSeen[k] !== undefined;
  if (tracked('red')) ops.fresh.red.forEach((e) => alertEmbeds.push(standardEmbed(view, e)));
  if (tracked('fired') && ops.fresh.fired.length) alertEmbeds.push(watchEmbed(view, ops.fresh.fired));
  if (alertEmbeds.length) channels.alerts = packEmbeds(alertEmbeds);
  const brief = data.agents && data.agents.brief;
  if (cur.brief && cur.brief !== prevSeen.brief && brief && brief.text) {
    // The short goes above the brief, never instead of it, and only when it is this brief's.
    const short = view && view.brief && view.brief.date === brief.date ? shortOf(view.brief.short) : '';
    channels.brief = packEmbeds(splitText((short ? '**' + short + '**\n\n' : '') + safe(brief.text), 4000).map((part, i) => ({ title: i === 0 ? '☀️ Daily brief · ' + brief.date : undefined, color: COLORS.zulu, description: part })));
  }
  const letter = data.agents && data.agents.letter;
  /* `undefined` means this deployment has never tracked the letter key at all -- the channel was
     added after the first run, so prevSeen.init is already true and the init guard above does not
     cover it. Posting here would fire off whatever letter happens to be sitting in state, quite
     possibly one from several Sundays ago. Adopt it silently instead; runAlerts() advances the
     watermark for a key it has never seen. Same reasoning as init, one level down. */
  if (prevSeen.letter !== undefined && cur.letter && cur.letter !== prevSeen.letter && letter && letter.text) {
    channels.letter = packEmbeds(splitText(safe(letter.text), 4000).map((part, i) => ({
      title: i === 0 ? '\u{1F4EC} Weekly letter' + (letter.week ? ' \u00b7 ' + letter.week : '') : undefined,
      color: COLORS.zulu, description: part })));
  }
  const health = [];
  if (tracked('ops')) ops.fresh.ops.forEach((e) => health.push(healthEmbed(e)));
  if (tracked('stale') && ops.fresh.stale) health.push(staleEmbed(ops.fresh.stale, view.generatedAt));
  if (health.length) {
    // The two facts /ironhub status shows, in the same places: the snapshot's age in the text (a footer cannot draw a
    // Discord timestamp) and its build at the foot, after the state line.
    const last = health[health.length - 1];
    last.description += '\n\n' + snapshotNote(view, nowMs);
    last.footer = { text: [healthLine(view, nowMs), 'build ' + (isBuild(view.build) ? view.build : '?')].filter(Boolean).join(' · ') };
    channels.health = packEmbeds(health);
  }
  if (tracked('activity') && ops.fresh.runs.length) channels.activity = packEmbeds(ops.fresh.runs.map(runEmbed));
  if (tracked('directory') && ops.fresh.directory) channels.directory = packEmbeds([directoryEmbed(ops.fresh.directory)]);
  return { init: false, cur, channels, keep: ops.keep };
}

/* ---------- V7: the ops side (docs/V7_OPS_SPEC.md) ----------
   Read from the app's snapshot: health, activity, events, directory (and, for the words on an #alerts post, standards
   and desk). Nothing here reads the data file, and every sentence about an event is composed from checked codes
   (kinds.js). The one thing the Worker works out for itself is that nothing has pushed for STALE_HOURS, which nothing
   that depends on a push could report. */
export const STALE_HOURS = 36;
const HOUR = 3600000;
const EVENTS_MAX = 20, SEEN_MAX = 80, RUNS_MAX = 3, RUN_SEEN_MAX = 10;
const SEV_ICON = { high: '🚨', warn: '⚠️', info: 'ℹ️' };
const SEV_COLOR = { high: COLORS.red, warn: COLORS.amber, info: COLORS.cyan };

const slotOf = (e) => (e.kind === 'standard-red' ? 'red' : e.kind === 'watch-fired' ? 'fired' : 'ops');
function trimMap(m) {
  const k = Object.keys(m);
  k.slice(0, Math.max(0, k.length - SEEN_MAX)).forEach((x) => delete m[x]);
  return m;
}
/* Build markers: date, then version number, then letters. A device that has not updated yet is older, not "changed". */
export function cmpBuild(a, b) {
  const p = (s) => { const m = /^(\d{4}-\d{2}-\d{2})-v(\d+)([a-z]*)$/.exec(s || ''); return m ? [m[1], +m[2], m[3].length, m[3]] : ['', 0, 0, '']; };
  const x = p(a), y = p(b);
  for (let i = 0; i < 4; i++) if (x[i] !== y[i]) return x[i] > y[i] ? 1 : -1;
  return 0;
}

export function diffOps(view, prevSeen, nowMs) {
  const prev = prevSeen || {};
  const cur = {}, keep = {};
  const fresh = { red: [], fired: [], ops: [], stale: 0, runs: [], directory: null };

  if (view && Array.isArray(view.events)) {
    const maps = { red: Object.assign({}, prev.red), fired: Object.assign({}, prev.fired), ops: Object.assign({}, prev.ops) };
    view.events.slice(0, EVENTS_MAX).forEach((raw) => {
      const e = readEvent(raw);
      if (!e) return;
      const k = KINDS[e.kind], map = maps[slotOf(e)], key = k.dedupAs ? eventKey(k.dedupAs, e.subject) : e.key, had = map[key];
      // New: never posted, or a later incident. Two devices dating one incident differently post it once.
      if (had !== undefined && !(e.since > had)) return;
      // A rolling kind moves its day with every snapshot: the next day is the same incident, remembered and not posted.
      const same = had !== undefined && !!k.rolling && daysApart(had, e.since) <= 1;
      delete map[key];                          // re-inserted last, so trimMap() drops the longest unchanged
      map[key] = e.since;
      if (!same) fresh[slotOf(e)].push(e);
      // Nothing posts for it, so no channel would save the newer day: it is bookkeeping (app.js stores `keep` anyway).
      else if (e.since > had) keep[slotOf(e)] = Object.assign({}, keep[slotOf(e)] || prev[slotOf(e)], { [key]: e.since });
    });
    cur.red = trimMap(maps.red); cur.fired = trimMap(maps.fired); cur.ops = trimMap(maps.ops);
  }

  const at = Number(view && view.generatedAt) || 0;
  if (at > 0 && nowMs) {
    // The server pushes too, so a view it wrote says nothing about the phone. When the snapshot says who wrote it,
    // judge from the newest one a device wrote (remembered to the hour, to spare KV writes).
    const writer = view.health && view.health.writer;
    const dev = Number(prev.devAt) || 0;
    if (writer === 'device' && at - dev >= HOUR) keep.devAt = at;
    const ref = writer === 'server' && dev ? dev : at;
    const last = Number(prev.stale) || 0;
    const isNew = nowMs - ref > STALE_HOURS * HOUR && ref > last + HOUR;
    cur.stale = isNew ? ref : last;
    if (isNew) fresh.stale = ref;
  }

  const runs = view && view.activity && view.activity.runs;
  if (Array.isArray(runs)) {
    const seen = Array.isArray(prev.activity) ? prev.activity : [];
    const found = runs.slice(0, RUNS_MAX).filter((r) => r && typeof r.id === 'string' && /^[A-Za-z0-9]{1,24}$/.test(r.id) && seen.indexOf(r.id) < 0);
    cur.activity = found.map((r) => r.id).concat(seen).slice(0, RUN_SEEN_MAX);
    fresh.runs = found.reverse();               // the snapshot is newest first; post oldest first
  }

  const d = view && view.directory;
  if (d && isBuild(d.build) && Array.isArray(d.switches)) {
    const on = d.switches.filter((s) => s && typeof s.key === 'string' && s.on === true).map((s) => s.key).sort();
    const was = prev.directory;
    const c = was ? cmpBuild(d.build, was.build) : 1;
    const changed = c > 0 || (c === 0 && on.join() !== (was.on || []).join());
    cur.directory = changed ? { build: d.build, on } : was;
    if (was && changed) fresh.directory = { d, was, on };
  }
  return { cur, keep, fresh };
}

function eventText(e) {
  const k = KINDS[e.kind];
  return safe(k.what(e)) + '\n' + k.why + (k.next ? '\n→ ' + k.next : '');
}
function healthEmbed(e) {
  const k = KINDS[e.kind];
  return { title: clip(SEV_ICON[k.sev] + ' ' + k.title(e), LIM.title), color: SEV_COLOR[k.sev], description: eventText(e) };
}
function staleEmbed(ref, generatedAt) {
  const k = KINDS.stale;
  // `ref` is older than the snapshot when the server wrote it: something did reach the gist, just nothing from a device.
  const what = ref < generatedAt ? 'No device has backed up since ' : 'Nothing has reached the sync gist since ';
  return { title: SEV_ICON[k.sev] + ' ' + k.title(), color: SEV_COLOR[k.sev],
    description: what + '<t:' + unix(ref) + ':f> (<t:' + unix(ref) + ':R>).\n' + k.why + '\n→ ' + k.next };
}
/* The state line under the health posts: codes and two numbers, each checked. */
function healthLine(view, nowMs) {
  const h = view && view.health;
  if (!h) return '';
  const bits = [], word = (s) => (typeof s === 'string' && /^[a-z]{2,8}$/.test(s) ? s : '');
  if (word(h.backup && h.backup.state)) bits.push('Backup: ' + h.backup.state);
  if (word(h.clock && h.clock.state)) bits.push('Server clock: ' + h.clock.state);
  const sp = h.spend;
  if (sp && typeof sp.dayUsd === 'number' && typeof sp.dayCap === 'number' && isDay(sp.day)) {
    // A snapshot can be days old, so "today" is said only when it is the day it was written on.
    bits.push('$' + sp.dayUsd.toFixed(2) + ' of $' + sp.dayCap + (sp.day === etDay(nowMs) ? ' today' : ' on ' + sp.day));
  }
  if (sp && typeof sp.usd === 'number' && typeof sp.cap === 'number') bits.push('$' + sp.usd.toFixed(2) + ' of $' + sp.cap + ' this month');
  if (h.auto === false) bits.push('Automatic runs off');
  return bits.join(' · ');
}
const etDay = (ms) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));
/* The #alerts posts carry the app's own words from sections the snapshot already has. The event itself holds none. */
function standardEmbed(view, e) {
  const k = KINDS['standard-red'];
  const rows = (view && view.standards && view.standards.rows) || [];
  const r = rows.find((x) => x && x.pillar === e.subject);
  const lines = [k.what(e)];
  if (r && r.why) lines.push(safe(r.why));
  if (r && r.clears) lines.push('Clears when: ' + safe(r.clears));
  if (r && r.motion) lines.push('Plan in motion: ' + safe(r.motion));
  if (lines.length === 1) lines.push(k.why);
  return { title: '✖ ' + k.title(e), color: COLORS.red, description: clip(lines.join('\n'), 1500) };
}
function watchEmbed(view, events) {
  const k = KINDS['watch-fired'];
  const fired = ((view && view.desk && view.desk.watches) || []).filter((w) => w && w.state === 'fired');
  const none = events.length === 1 ? k.what() : events.length + ' watches you set crossed their lines.';
  const lines = fired.length ? fired.map((w) => safe(w.text) + ' — ' + safe(w.progress)) : [none];
  return { title: '🔔 ' + (events.length === 1 ? k.title() : events.length + ' watches fired'), color: COLORS.amber,
    description: clip(lines.join('\n') + '\n→ ' + k.next, 1500) };
}
const count = (n) => (Number.isInteger(n) && n > 0 && n < 1000 ? n : 0);
/* The app's one or two sentence line for Discord (its msgShape switch). The only model text in the ops sections: already
   checked by the app, clipped and defused again here. '' when there is none. */
const SHORT_MAX = 200;
const shortOf = (s) => (typeof s === 'string' && s.trim() ? safe(clip(s.replace(/\s+/g, ' ').trim(), SHORT_MAX)) : '');
const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
function runEmbed(run) {
  const agents = (Array.isArray(run.agents) ? run.agents : []).filter((a) => a && Object.prototype.hasOwnProperty.call(AGENT_NAMES, a.id)).slice(0, 4);
  const lines = agents.map((a) => {
    if (a.reported !== true) return '**' + AGENT_NAMES[a.id] + '** did not report';
    const bits = ['reported'];
    if (count(a.requests)) bits.push(plural(a.requests, 'request'));
    if (count(a.refused)) bits.push(a.refused + ' refused');
    if (count(a.notes)) bits.push(plural(a.notes, 'Desk note'));
    const short = shortOf(a.short);
    return '**' + AGENT_NAMES[a.id] + '** ' + bits.join(' · ') + (short ? '\n> ' + short : '');
  });
  const day = /^\d{4}-\d{2}-\d{2}$/.test(run.day || '') ? run.day : '';
  const where = run.by === 'server' ? ' · on the server' : run.by === 'device' ? ' · on a device' : '';
  return { title: '🤖 Check finished' + (day ? ' · ' + day : '') + where,
    color: agents.some((a) => a.reported !== true) ? COLORS.amber : COLORS.zulu,
    description: clip(lines.join('\n') || 'No agent details.', 2000),
    footer: count(run.waiting) ? { text: plural(run.waiting, 'request') + ' waiting on you' } : undefined };
}
function directoryEmbed(x) {
  const d = x.d, label = {};
  const rows = d.switches.filter((s) => s && typeof s.key === 'string');
  rows.forEach((s) => { label[s.key] = safe(clip(s.label || s.key, 120)); });
  const was = x.was.on || [];
  const up = x.on.filter((k) => was.indexOf(k) < 0).map((k) => label[k]);
  const down = was.filter((k) => x.on.indexOf(k) < 0).map((k) => label[k] || safe(clip(k, 40)));
  const changes = [];
  if (d.build !== x.was.build) changes.push('New build (was ' + safe(clip(x.was.build, 20)) + ').');
  if (up.length) changes.push('Turned on: ' + up.join(', ') + '.');
  if (down.length) changes.push('Turned off: ' + down.join(', ') + '.');
  const fields = [];
  const list = (a) => (Array.isArray(a) ? a.filter(Boolean) : []);
  const add = (name, lines) => { if (lines.length) fields.push({ name, value: clip(lines.join('\n'), LIM.fieldValue) }); };
  add('Coaches', list(d.agents).slice(0, 4).map((a) => '**' + safe(clip(a.name, 20)) + '** ' + safe(clip(a.role, 120))));
  add('Analysts', list(d.analysts).slice(0, 8).map((a) => '**' + safe(clip(a.name, 20)) + '** ' + safe(clip(a.job, 80)) + ' (' + (AGENT_NAMES[a.lead] || '?') + ')'));
  if (x.on.length) add('On now (' + x.on.length + ' of ' + rows.length + ')', [x.on.map((k) => label[k]).join(', ')]);
  return { title: '🗂 System directory · build ' + d.build, color: COLORS.zulu, description: clip(changes.join('\n'), 1500), fields };
}

/* ---------- V5 stage 11: /ironhub standards, desk, plan, away ----------
   All four read ONLY the app's own snapshot (discord_view.json, built by discordView() in the app). The Worker works
   none of it out: a Standard, a verdict or a watch computed a second time here could quietly disagree with the app,
   which is the bulkRate() lesson the view exists for. A section the app has switched off is absent from the
   snapshot, and the reply says so rather than showing an empty card as a clean bill. A status is its colour plus an
   icon and a word, never the colour's name. Every string from the snapshot goes through safe(): coach posts and
   reasons are model or user text. */
const LVL_COLOR = { red: COLORS.red, amber: 0xE9B44C, ok: COLORS.cyan, held: COLORS.dim, nodata: COLORS.dim };
const LVL_RANK = { red: 2, amber: 1 };
function worstColor(lvls) {
  let w = null;
  lvls.forEach((l) => { if ((LVL_RANK[l] || 0) > (LVL_RANK[w] || 0)) w = l; });
  return w ? LVL_COLOR[w] : (lvls.some((l) => l === 'ok') ? COLORS.cyan : COLORS.dim);
}
function absentNote(view, nowMs, what) {
  if (!view || !view.generatedAt) return snapshotNote(view, nowMs);
  return what + ' is not in the snapshot: it is switched off in the app, or the app has not synced since the update. ' + snapshotNote(view, nowMs);
}
const field = (name, value, inline) => ({ name: clip(name, LIM.fieldName), value: clip(value || '—', LIM.fieldValue), inline: !!inline });

export function standardsMessage(view, nowMs) {
  const s = view && view.standards;
  if (!s || !Array.isArray(s.rows) || !s.rows.length) return { embeds: [{ title: 'Standards', description: absentNote(view, nowMs, 'The Standards card'), color: COLORS.dim }] };
  const fields = s.rows.slice(0, 10).map((r) => field((r.icon || '') + ' ' + safe(r.label) + ' · ' + safe(r.word),
    [r.why, r.motion ? 'Plan in motion: ' + r.motion : '', r.held ? 'Held until ' + r.held : '', r.clears ? 'Clears when: ' + r.clears : ''].filter(Boolean).map(safe).join('\n')));
  return { embeds: [{ title: 'Standards', color: worstColor(s.rows.map((r) => r.lvl)), fields, description: snapshotNote(view, nowMs), footer: { text: 'Worked out by the app from your data. Change anything in the app.' } }] };
}

export function deskMessage(view, nowMs) {
  const d = view && view.desk;
  if (!d) return { embeds: [{ title: 'Desk', description: absentNote(view, nowMs, 'The Desk'), color: COLORS.dim }] };
  const embeds = [];
  const an = Array.isArray(d.analysts) ? d.analysts : [];
  embeds.push({
    title: 'Desk — analysts', color: worstColor(an.map((a) => a.lvl)),
    description: an.length ? clip(an.map((a) => (a.icon || '') + ' **' + safe(a.name) + '** · ' + safe(a.word) + (a.since ? ' (since ' + safe(a.since) + ')' : '') + (a.line ? '\n' + safe(a.line) : '')).join('\n'), LIM.desc)
                           : 'Nothing flagged and nothing changed in the last two weeks.' + (d.steady ? ' ' + d.steady + ' analysts steady.' : ''),
  });
  const w = Array.isArray(d.watches) ? d.watches : [];
  if (w.length) embeds.push({ title: 'Watches', color: w.some((x) => x.state === 'fired' || x.state === 'broken') ? COLORS.amber : COLORS.dim,
    description: clip(w.map((x) => (WATCH_ICON[x.state] || '•') + ' ' + safe(x.text) + ' — ' + safe(x.progress)).join('\n'), LIM.desc) });
  const p = Array.isArray(d.posts) ? d.posts : [];
  p.slice(0, 5).forEach((x) => {
    const m = AGENT_META[x.agent] || { name: String(x.agent || '?').toUpperCase(), color: COLORS.dim };
    embeds.push({ title: clip(m.name + (x.title ? ' · ' + safe(x.title) : ''), LIM.title), description: clip(safe(x.text), 1500), color: m.color, footer: { text: String(x.day || '') } });
  });
  embeds[0].description += '\n' + snapshotNote(view, nowMs);
  return fitEmbeds(embeds, '');
}
const WATCH_ICON = { open: '👁', fired: '🔔', broken: '⚠️', done: '✓', ended: '–' };

export function planMessage(view, nowMs) {
  const p = view && view.plan;
  if (!p) return { embeds: [{ title: 'Plan of Record', description: absentNote(view, nowMs, 'The Plan of Record'), color: COLORS.dim }] };
  const embeds = [];
  const one = (title, wk) => {
    const items = Array.isArray(wk.items) ? wk.items : [];
    return { title: clip(title + ' · week of ' + wk.week, LIM.title), color: wk.by === 'zulu' ? COLORS.zulu : COLORS.amber,
      fields: items.slice(0, 5).map((it) => field((it.icon || '') + ' ' + safe(it.std) + ': ' + safe(it.check), safe(it.verdict))),
      footer: { text: (wk.line ? wk.line + ' · ' : '') + (wk.by === 'zulu' ? 'written by ZULU' : 'set by you from the app\'s suggestion') } };
  };
  if (p.now) embeds.push(one('This week', p.now));
  else embeds.push({ title: 'Plan of Record · this week', color: COLORS.dim,
    description: 'No plan for this week.' + (Array.isArray(p.suggest) && p.suggest.length ? ' The app suggests:\n' + p.suggest.map((s) => '• ' + safe(s)).join('\n') + '\nSet it on the Desk in the app.' : '') });
  if (p.last) embeds.push(one('Last week', p.last));
  embeds[0].description = (embeds[0].description ? embeds[0].description + '\n' : '') + snapshotNote(view, nowMs);
  return fitEmbeds(embeds, '');
}

export function awayMessage(view, nowMs) {
  const a = view && view.away;
  if (!a) return { embeds: [{ title: 'Time away', description: absentNote(view, nowMs, 'Holds'), color: COLORS.dim }] };
  const b = Array.isArray(a.blocks) ? a.blocks : [];
  if (!b.length) return { embeds: [{ title: 'Time away', description: 'No trip, sick days or exams coming up.\n' + snapshotNote(view, nowMs), color: COLORS.dim }] };
  const lines = b.slice(0, 10).map((x) => (x.now ? '‖ **Now** · ' : '• ') + safe(x.title) + ' · ' + safe(x.span) + ' (' + x.days + ' day' + (x.days === 1 ? '' : 's') + ')' +
    (x.gym && x.gym !== 'none' ? ' · ' + safe(x.gym) + ' gym' : '') + (x.held ? '\n  Held: ' + safe(x.held) : ''));
  return { embeds: [{ title: 'Time away', color: COLORS.dim, description: clip(lines.join('\n') + '\n\nThose days are not misses. Add or cancel a block in the app.\n' + snapshotNote(view, nowMs), LIM.desc) }] };
}

/* ---------- chart data ---------- */
export function chartSeries(view, exercise) {
  const pts = view && view.charts && view.charts[exercise];
  return Array.isArray(pts) ? pts : null;
}
