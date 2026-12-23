/* Iron Hub's ops events as Trello cards (V7 stage 1D, docs/V7_OPS_SPEC.md). Run by the `ops` job in agents.yml.

   One-way: it reads discord_view.json from the sync gist (the `events` section, nothing else) and the agents job's
   result, and it writes to Trello and to its own file in the STATE gist. It never writes ironhub_data.json, never reads
   it, and nothing in Trello can change Iron Hub.

   The repo and its Actions logs are public: this prints counts, its own step names and HTTP status numbers. Never a
   card's text, an id, a key, a URL or an error message from the network. The Trello key and token go in a header. */
import { pathToFileURL } from 'node:url';
import { KINDS, eventKey, daysApart } from '../../discord/src/kinds.js';
import { sanitizeEvent } from './sanitize.js';

export const LISTS = ['Intake', 'Investigate', 'Planned', 'In Progress', 'Testing', 'Verified', 'Deferred'];
export const MAP_FILE = 'ops_cards.json';
export const DIVIDER = '--- ops: anything below this line is kept ---';
const VIEW_FILE = 'discord_view.json';
const TRELLO = 'https://api.trello.com/1';
const EVENTS_MAX = 20, DESC_MAX = 16000;

/* ---------- pure ---------- */
const cardKind = (ev) => KINDS[ev.kind].card || ev.kind;
export const cardKey = (ev) => eventKey(cardKind(ev), ev.subject);

export function viewEvents(view) {
  const events = [];
  let refused = 0;
  (view && Array.isArray(view.events) ? view.events : []).slice(0, EVENTS_MAX).forEach((raw) => {
    const s = sanitizeEvent(raw);
    if (!s.ok) refused++;
    else if (KINDS[s.event.kind].trello) events.push(s.event);
  });
  return { events, refused };
}

const etDay = (ms) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));
/* The card a failed agents run files for itself. Cancelled counts: a job past its time limit can end that way. */
export function jobEvent(env, now) {
  if (env.AGENTS_RESULT !== 'failure' && env.AGENTS_RESULT !== 'cancelled') return null;
  const raw = { kind: 'runner-error', subject: 'agents', key: 'runner-error:agents', since: etDay(now), at: now, count: 1, device: 'server' };
  if (/^\d{1,20}$/.test(env.GITHUB_RUN_ID || '')) raw.run = env.GITHUB_RUN_ID;
  if (/^[0-9a-f]{40}$/.test(env.GITHUB_SHA || '')) raw.commit = env.GITHUB_SHA.slice(0, 7);
  const s = sanitizeEvent(raw, { own: true });
  return s.ok ? s.event : null;
}

/* What a card's record becomes, or null when this is nothing new. New means: another failed run, a later `since` day,
   or a higher count on the same day. An older day is another device's copy of something already filed. */
export function occurrence(had, ev) {
  const n = ev.count || 1;
  if (!had) return { count: n, first: ev.since, since: ev.since, last: n, run: ev.run || '' };
  const to = Object.assign({}, had);
  if (ev.run) {
    if (ev.run === had.run) return null;
    to.count += 1;
    to.last = ev.since === had.since ? had.last + 1 : 1;
    if (ev.since > had.since) to.since = ev.since;
    to.run = ev.run;
  } else if (ev.since > had.since) {
    to.count += n; to.last = n; to.since = ev.since;
  } else if (ev.since === had.since && n > had.last) {
    to.count += n - had.last; to.last = n;
  } else return null;
  return to;
}

export const cardName = (issue, ev) => '[' + issue + '] ' + KINDS[cardKind(ev)].sev + ' · ' + KINDS[cardKind(ev)].title(ev);

const EVIDENCE = ['kind', 'key', 'since', 'at', 'count', 'status', 'build', 'device', 'commit', 'run'];
/* The part of a card the job owns, ending in DIVIDER. Built from sanitized fields and the registry's own words. */
export function cardBlock(rec, ev) {
  const K = KINDS[cardKind(ev)], E = KINDS[ev.kind];
  const lines = [
    'Issue: ' + rec.issue,
    'Key: ' + cardKey(ev),
    'Severity: ' + K.sev,
    'First seen: ' + rec.first,
    'Last seen: ' + rec.since,
    'Count: ' + rec.count,
    'Version: ' + (ev.build || (ev.commit ? 'commit ' + ev.commit : 'unknown')),
    'Incident: ' + rec.since + ' x' + rec.last + (rec.run ? ' run ' + rec.run : ''),
    '', 'What happened', E.what(ev),
    '', 'Why it matters', E.why,
    '', 'Evidence',
  ];
  EVIDENCE.forEach((k) => { if (ev[k] !== undefined) lines.push('- ' + k + ': ' + (k === 'at' ? new Date(ev.at).toISOString() : ev[k])); });
  lines.push('', 'Repro');
  K.repro.forEach((r, i) => lines.push((i + 1) + '. ' + r));
  lines.push('', 'Acceptance test', '- ' + K.accept, '', DIVIDER);
  return lines.join('\n');
}

/* A card's record read back from its own description, for when the card map is lost. Null for a card that is not ours. */
export function parseCard(card) {
  const d = String((card && card.desc) || '');
  const line = (name) => { const m = new RegExp('^' + name + ': (.+)$', 'm').exec(d); return m ? m[1].trim() : ''; };
  const key = line('Key'), inc = /^(\d{4}-\d{2}-\d{2}) x(\d+)(?: run (\d+))?$/.exec(line('Incident'));
  const count = +line('Count'), issue = line('Issue');
  if (!key || !inc || !(count > 0) || !/^IH-\d+$/.test(issue)) return null;
  return { key, issue, count, first: line('First seen'), since: inc[1], last: +inc[2], run: inc[3] || '' };
}

/* The new description, keeping everything he wrote under the divider. Null (leave it alone) when he removed the
   divider, or when the result would be too long. */
export function mergeDesc(old, block) {
  const i = String(old || '').indexOf(DIVIDER);
  if (i < 0) return null;
  const out = block + String(old).slice(i + DIVIDER.length);
  return out.length > DESC_MAX ? null : out;
}

export function nextIssue(map, cards) {
  let n = +map.next || 1;
  (cards || []).forEach((c) => { const m = /\[IH-(\d+)\]/.exec((c && c.name) || ''); if (m) n = Math.max(n, +m[1] + 1); });
  map.next = n + 1;
  return 'IH-' + String(n).padStart(3, '0');
}

/* ---------- thin IO ---------- */
export class OpsError extends Error {
  constructor(step, status) { super(step); this.step = step; this.status = status || 0; }
}
const says = (e) => (e instanceof OpsError ? e.step + (e.status ? ', HTTP ' + e.status : '') : 'unexpected');

async function json(fetchFn, step, url, init) {
  let r;
  try { r = await fetchFn(url, init); } catch (e) { throw new OpsError(step); }   // never the network's message: it can hold the address
  if (!r.ok) throw new OpsError(step, r.status);
  try { return await r.json(); } catch (e) { throw new OpsError(step, r.status); }
}

export function trelloClient(env, fetchFn) {
  return (step, method, path, body) => {
    const headers = { Authorization: 'OAuth oauth_consumer_key="' + env.TRELLO_KEY + '", oauth_token="' + env.TRELLO_TOKEN + '"', Accept: 'application/json' };
    const init = { method, headers };
    if (body) { headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(body); }
    return json(fetchFn, step, TRELLO + path, init);
  };
}

const ghInit = (env, method, body) => ({ method, body,
  headers: { Authorization: 'Bearer ' + env.IRONHUB_GIST_TOKEN, Accept: 'application/vnd.github+json', 'User-Agent': 'ironhub-ops', 'Content-Type': 'application/json' } });
/* One file of a gist, parsed. Null when the gist has no such file. */
async function gistFile(env, fetchFn, step, id, name) {
  const g = await json(fetchFn, step, 'https://api.github.com/gists/' + id, ghInit(env, 'GET'));
  const f = g && g.files && g.files[name];
  if (!f) return null;
  let text = f.content;
  if (f.truncated) {
    let r;
    try { r = await fetchFn(f.raw_url, { method: 'GET' }); } catch (e) { throw new OpsError(step); }
    if (!r.ok) throw new OpsError(step, r.status);
    text = await r.text();
  }
  try { return JSON.parse(text); } catch (e) { throw new OpsError(step); }
}

export async function runSync({ env, fetch: fetchFn, now, log }) {
  if (!env.TRELLO_KEY || !env.TRELLO_TOKEN || !env.TRELLO_BOARD_ID) { log('ops: Trello is not set up, nothing filed'); return 0; }
  const gist = env.IRONHUB_GIST_ID, state = env.IRONHUB_STATE_GIST_ID;
  let broken = false;

  let view = null;
  try {
    if (!gist || !env.IRONHUB_GIST_TOKEN) throw new OpsError('the gist secrets are missing');
    view = await gistFile(env, fetchFn, 'reading the sync gist', gist, VIEW_FILE);
  } catch (e) { broken = true; log('ops: could not read the snapshot (' + says(e) + ')'); }

  const { events, refused } = viewEvents(view);
  if (refused) log('ops: ' + refused + (refused === 1 ? ' event' : ' events') + ' refused by the sanitizer');
  // The failed run goes first and needs nothing from a gist: a broken gist token is a likely reason for the failure.
  const own = jobEvent(env, now);
  if (own) events.unshift(own);
  if (!events.length) { log('ops: nothing to file'); return broken ? 1 : 0; }

  let map = { v: 1, next: 1, cards: {} }, canSave = false;
  try {
    if (!state || !env.IRONHUB_GIST_TOKEN) throw new OpsError('the state gist secrets are missing');
    if (state === gist) throw new OpsError('the state gist is the sync gist');   // the ops side never writes the sync gist
    const had = await gistFile(env, fetchFn, 'reading the card map', state, MAP_FILE);
    if (had) {
      if (typeof had !== 'object' || !had.cards || typeof had.cards !== 'object') throw new OpsError('the card map is not one');
      map = had;
    }
    canSave = true;
  } catch (e) { broken = true; log('ops: no card map, finding cards on the board instead (' + says(e) + ')'); }

  const trello = trelloClient(env, fetchFn);
  const board = encodeURIComponent(env.TRELLO_BOARD_ID);
  let lists = null, boardCards = null, changed = false;
  const done = { created: 0, updated: 0, failed: 0 };
  const loadLists = async () => {
    if (lists) return lists;
    const all = await trello('reading the lists', 'GET', '/boards/' + board + '/lists?fields=name');
    const by = {};
    all.forEach((l) => { by[l.name] = l.id; });
    if (!by.Intake) throw new OpsError('no Intake list: run scripts/ops/trello-setup.js');
    lists = by;
    return lists;
  };
  const loadCards = async () => boardCards || (boardCards = await trello('reading the cards', 'GET', '/boards/' + board + '/cards/all?fields=name,desc,idList,closed'));

  async function file(ev) {
    const key = cardKey(ev);
    let rec = Object.prototype.hasOwnProperty.call(map.cards, key) ? map.cards[key] : null;
    if (!rec) {
      // Not in the map: look for it on the board before making a second one.
      const found = (await loadCards()).find((c) => { const p = parseCard(c); return p && p.key === key; });
      if (found) {
        const p = parseCard(found);
        rec = { cardId: found.id, issue: p.issue, count: p.count, first: p.first, since: p.since, last: p.last, run: p.run };
        map.cards[key] = rec; changed = true;
        map.next = Math.max(+map.next || 1, +p.issue.slice(3) + 1);
      }
    }
    // A rolling kind's day moves with every snapshot, so the next day is the same incident: remembered, not filed again.
    if (rec && KINDS[ev.kind].rolling && ev.since > rec.since && daysApart(rec.since, ev.since) <= KINDS[ev.kind].rolling(ev)) {
      map.cards[key] = Object.assign({}, rec, { since: ev.since }); changed = true;
      return;
    }
    const to = occurrence(rec, ev);
    if (!to) return;
    const L = await loadLists();
    let card = null;
    if (rec) {
      try { card = await trello('reading a card', 'GET', '/cards/' + encodeURIComponent(rec.cardId) + '?fields=desc,idList,closed'); }
      catch (e) { if (e.status !== 404) throw e; }             // deleted: filed again below, keeping its number and count
    }
    if (card) {
      const at = '/cards/' + encodeURIComponent(rec.cardId);
      const reopen = (!!L.Verified && card.idList === L.Verified) || (!!card.closed && card.idList !== L.Deferred);
      const patch = {};
      const desc = mergeDesc(card.desc, cardBlock(to, ev));
      if (desc) patch.desc = desc;
      if (reopen) { patch.idList = L.Intake; patch.closed = false; }
      if (Object.keys(patch).length) await trello('updating a card', 'PUT', at, patch);
      await trello('commenting on a card', 'POST', at + '/actions/comments',
        { text: (reopen ? 'Came back after it was put away: moved to Intake.\n' : '') + 'Seen again. ' + KINDS[ev.kind].what(ev) + '\nCount is now ' + to.count + '.' });
      done.updated++;
    } else {
      to.issue = to.issue || nextIssue(map, await loadCards());
      const made = await trello('creating a card', 'POST', '/cards', { idList: L.Intake, name: cardName(to.issue, ev), desc: cardBlock(to, ev) + '\n', pos: 'top' });
      to.cardId = made.id;
      done.created++;
    }
    map.cards[key] = to; changed = true;
  }

  for (const ev of events) {
    try { await file(ev); }
    catch (e) { done.failed++; broken = true; log('ops: a card was not filed (' + says(e) + ')'); }
  }

  if (changed && canSave) {
    try {
      await json(fetchFn, 'saving the card map', 'https://api.github.com/gists/' + state,
        ghInit(env, 'PATCH', JSON.stringify({ files: { [MAP_FILE]: { content: JSON.stringify(map) } } })));
    } catch (e) { broken = true; log('ops: the card map was not saved (' + says(e) + ')'); }
  }

  const parts = [done.created + (done.created === 1 ? ' card' : ' cards') + ' created', done.updated + ' updated'];
  if (done.failed) parts.push(done.failed + ' failed');
  log('ops: ' + (done.created || done.updated || done.failed ? parts.join(', ') : 'nothing new'));
  return broken ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runSync({ env: process.env, fetch, now: Date.now(), log: (s) => console.log(s) })
    .then((code) => process.exit(code), () => { console.log('ops: failed'); process.exit(1); });
}
