/* Iron Hub ops: the fixed list of event kinds (docs/V7_OPS_SPEC.md). Pure, and the only copy: the Worker (core.js)
   and the Trello job (scripts/ops) both read it. The app's `events` section carries codes and counts only, so every
   sentence a person reads is written HERE, from fields that have each been checked. */

export const DEVICES = ['phone', 'computer', 'server'];
export const AGENT_NAMES = { zulu: 'ZULU', charlie: 'CHARLIE', delta: 'DELTA', echo: 'ECHO' };
export const PILLAR_NAMES = { bulk: 'Bulk pace', show: 'Showing up', lifts: 'Lifts', intake: 'Intake', recovery: 'Recovery' };
export const ROUTE_NAMES = { night: 'nightly check', brief: 'morning brief', letter: 'weekly letter', monthly: 'monthly review' };
/* What the app could not read, for `unread`: the names of its OPS_SOURCES. */
export const SOURCE_NAMES = { backup: 'backup state', clock: 'server clock', spend: 'API spend', agents: 'last check', calls: 'brief, letter and review calls', standards: 'Standards', watches: 'watches' };

const DAY_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const ID_RE = /^[A-Za-z0-9]{4,32}$/;
const BUILD_RE = /^\d{4}-\d{2}-\d{2}-v\d{1,3}[a-z]{0,2}$/;

const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const oneOf = (list) => (s) => list.indexOf(s) >= 0;
export const isDay = (s) => typeof s === 'string' && DAY_RE.test(s);
export const isBuild = (s) => typeof s === 'string' && BUILD_RE.test(s);

const tries = (e) => (e.count || 1) + ' ' + ((e.count || 1) === 1 ? 'try' : 'tries');

/* channel: the Discord channel. trello: whether it becomes a card. card: the kind whose card it files under. dedupAs: the
   kind it counts as for "already posted" in Discord. rolling(e): the app's `since` can move while nothing new has
   happened, by at most this many days at a step; a step that small is the same incident. */
export const KINDS = {
  'backup-failing': {
    sev: 'high', channel: 'health', trello: true, subject: oneOf(DEVICES),
    title: () => 'Backup is failing',
    what: (e) => 'The ' + e.subject + ' could not back up its data (' + tries(e) + ' since ' + e.since + ').',
    why: 'Changes made there exist only on that device until a push gets through.',
    next: 'Open Iron Hub on that device, then Settings › Sync, and read the error.',
    repro: ['On the device named, open Iron Hub › Settings › Sync.', 'Read the status line and the last error.'],
    accept: 'The status reads backed up, and this card gets no new occurrence for 7 days.',
  },
  'backup-recovered': {
    sev: 'info', channel: 'health', trello: true, card: 'backup-failing', subject: oneOf(DEVICES),
    title: () => 'Backup recovered',
    what: (e) => 'The ' + e.subject + ' is backing up again after ' + (e.count || 1) + ' failed ' + ((e.count || 1) === 1 ? 'try' : 'tries') + ' since ' + e.since + '.',
    why: 'Anything logged in between has now uploaded.',
    next: '',
  },
  'store-failing': {
    sev: 'high', channel: 'health', trello: true, subject: oneOf(DEVICES),
    title: () => 'This device could not save',
    what: (e) => 'The ' + e.subject + ' could not write to its own storage on ' + e.since + '.',
    why: 'Until a push gets through, a change made there may exist only in the open app.',
    next: 'Keep Iron Hub open on that device until Settings › Sync reads backed up, then free some storage.',
    repro: ['On the device named, open Iron Hub › Settings › Health.', 'Read what it says it could not save, and check the free storage.'],
    accept: 'Health no longer says this device is not saving, and this card gets no new occurrence for 7 days.',
  },
  stale: {
    sev: 'warn', channel: 'health', trello: false, workerOnly: true, subject: oneOf(['push']),
    title: () => 'Nothing backed up for 36 hours',
    what: () => 'Nothing has reached the sync gist in over 36 hours.',
    why: 'A session logged since then exists only on the device it was logged on.',
    next: 'Open Iron Hub on your phone, then check Settings › Sync.',
  },
  'clock-missed': {
    sev: 'high', channel: 'health', trello: true, subject: oneOf(['server']),
    title: () => 'Server clock is not starting runs',
    what: (e) => 'No server run has started on its own since ' + e.since + '.',
    why: 'The nightly check and the morning brief wait for a device.',
    next: 'Check the clock Worker’s GitHub token (clock/README.md).',
    repro: ['GitHub › Actions › Agents: compare the runs with the clock’s slots (9 PM, and 6:00 to 10:30 AM Eastern).', 'Cloudflare › Workers › ironhub-clock › Logs.'],
    accept: 'A scheduled slot starts a run on its own, and this card gets no new occurrence for 7 days.',
  },
  'clock-quiet': {
    sev: 'warn', channel: 'health', trello: true, card: 'clock-missed', dedupAs: 'clock-missed', subject: oneOf(['server']),
    title: () => 'Server clock has gone quiet',
    what: (e) => 'No server run has started on its own for over 30 hours. The last one was on ' + e.since + '.',
    why: 'The nightly check falls to a device.',
    next: 'Check the clock Worker’s GitHub token (clock/README.md).',
  },
  'runner-error': {
    sev: 'high', channel: 'health', trello: true, subject: oneOf(['agents']),
    title: () => 'Server run failed',
    what: (e) => 'The server’s agents run on ' + e.since + ' failed.',
    why: 'That night’s check or brief may not have been written.',
    next: 'Open GitHub › Actions › Agents and read the failed run’s log line.',
    repro: ['GitHub › Actions › Agents › the failed run › the agents job.', 'Read the line starting “runner failed” or “mode”.'],
    accept: 'The next scheduled run finishes green.',
  },
  'spend-80': {
    sev: 'warn', channel: 'health', trello: false, subject: (s) => MONTH_RE.test(s),
    title: () => 'API spend at 80% of the cap',
    what: (e) => 'API spend for ' + e.subject + ' has passed 80% of the monthly cap.',
    why: 'At the cap, automatic runs pause.',
    next: 'Check Hub › API spend.',
  },
  'spend-cap': {
    sev: 'high', channel: 'health', trello: false, subject: (s) => MONTH_RE.test(s),
    title: () => 'Monthly API cap reached',
    what: (e) => 'API spend for ' + e.subject + ' reached the monthly cap.',
    why: 'Automatic runs are paused until next month or a higher cap.',
    next: 'Raise the cap in Hub › API spend, or leave them paused.',
  },
  'spend-day': {
    sev: 'warn', channel: 'health', trello: false, subject: isDay,
    title: () => 'Daily API limit reached',
    what: (e) => 'The daily API limit was reached on ' + e.subject + '.',
    why: 'Automatic runs are paused until the next day; anything you tap asks first.',
    next: 'Change the limit in Hub › API spend, or leave it.',
  },
  'fix-refused': {
    sev: 'warn', channel: 'health', trello: true, subject: oneOf(['night']),
    title: () => 'Agent fixes refused',
    what: (e) => 'The app refused ' + (e.count || 1) + ' proposed ' + ((e.count || 1) === 1 ? 'change' : 'changes') + ' in one run on ' + e.since + '. Nothing was applied.',
    why: 'An agent is proposing something the app will not accept, so a prompt or a rule is off.',
    next: 'Read the refusal reasons in the agents’ feed.',
    repro: ['Open the agents’ feed for that run and read each refusal reason.', 'Reproduce the fix shape against agValidateFix() in the suite. Do not loosen it.'],
    accept: 'Later runs raise no refusal of that shape.',
  },
  'agent-missing': {
    sev: 'warn', channel: 'health', trello: true, subject: (s) => own(AGENT_NAMES, s),
    title: (e) => AGENT_NAMES[e.subject] + ' did not report',
    what: (e) => AGENT_NAMES[e.subject] + ' did not finish its check on ' + e.since + '.',
    why: 'Its area was not checked, which is not an all-clear.',
    next: 'Run the cycle again from the Hub if you want it checked.',
    repro: ['Open the agents’ feed for that day and read why the check did not complete.', 'GitHub › Actions › Agents, if the server ran it.'],
    accept: 'The agent reports on the next check.',
  },
  'model-call': {
    sev: 'warn', channel: 'health', trello: true, subject: (s) => own(ROUTE_NAMES, s),
    title: () => 'A model call failed',
    what: (e) => 'The ' + ROUTE_NAMES[e.subject] + ' call failed on ' + e.since + (e.status ? ' (HTTP ' + e.status + ')' : '') + '.',
    why: 'That run’s output is missing.',
    next: 'If it repeats, check the API key and its usage page.',
    repro: ['Open the agents’ feed for that day.', 'Run that route again by hand and read the error.'],
    accept: 'The same route completes, and this card gets no new occurrence for 7 days.',
  },
  'watch-broken': {
    sev: 'warn', channel: 'health', trello: false, subject: (s) => ID_RE.test(s),
    title: () => 'A watch could not be read',
    what: () => 'One of your watches could not be read.',
    why: 'It cannot fire while it cannot be read, so its silence means nothing.',
    next: 'Open the Desk, remove the watch and make it again.',
  },
  unread: {
    sev: 'warn', channel: 'health', trello: true, rolling: () => 1, subject: (s) => own(SOURCE_NAMES, s),
    title: (e) => 'Could not check: ' + SOURCE_NAMES[e.subject],
    what: (e) => 'The app could not check the ' + SOURCE_NAMES[e.subject] + ' on ' + e.since + '.',
    why: 'What it would have reported is unknown, which is not an all-clear.',
    next: 'Open Settings › Health on the device.',
    repro: ['Open Iron Hub › Settings › Health and find the row that reads Unknown.', 'Run that source of opsNow() in the suite to get the error.'],
    accept: 'The source reads again, and this card gets no new occurrence for 7 days.',
  },
  'standard-red': {
    // The app carries a level over a fixed window, so a red older than it is dated from the window's edge: that date
    // moves a day at a time (bulk pace, judged by the week, moves a week at a time).
    sev: 'warn', channel: 'alerts', trello: false, rolling: (e) => (e.subject === 'bulk' ? 7 : 1), subject: (s) => own(PILLAR_NAMES, s),
    title: (e) => PILLAR_NAMES[e.subject] + ' is off standard',
    what: (e) => 'The ' + PILLAR_NAMES[e.subject] + ' standard is off.',
    why: 'It stays flagged until its exit condition is met.',
    next: 'Open the Standards card.',
  },
  'watch-fired': {
    sev: 'info', channel: 'alerts', trello: false, subject: (s) => ID_RE.test(s),
    title: () => 'A watch fired',
    what: () => 'A watch you set crossed its line.',
    why: 'You asked to be told.',
    next: 'Open the Desk.',
  },
};

export const eventKey = (kind, subject) => kind + ':' + subject;
/* Whole days from one `YYYY-MM-DD` to a later one; negative when the second is earlier. */
export const daysApart = (from, to) => Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 86400000);
export function kindOf(kind) { return typeof kind === 'string' && own(KINDS, kind) ? KINDS[kind] : null; }

/* The Worker's read of one event from the view: a known kind, a subject that kind takes, and only checked fields kept.
   Null otherwise. Lenient about extra fields because it never shows them; the Trello job is strict (sanitize.js). */
export function readEvent(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const k = kindOf(raw.kind);
  if (!k || k.workerOnly || typeof raw.subject !== 'string' || !k.subject(raw.subject) || !isDay(raw.since)) return null;
  const e = { kind: raw.kind, subject: raw.subject, key: eventKey(raw.kind, raw.subject), since: raw.since };
  if (Number.isInteger(raw.count) && raw.count >= 1 && raw.count <= 999) e.count = raw.count;
  if (Number.isInteger(raw.status) && raw.status >= 100 && raw.status <= 599) e.status = raw.status;
  return e;
}
