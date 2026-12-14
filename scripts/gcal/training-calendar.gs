/**
 * Iron Hub -> Google Calendar relay (V6).
 *
 * The app is one static file with no backend, so it cannot hold Google credentials. This script is the other half:
 * it runs as you, in your own Google account, and the app only POSTs a plain list of gym days to it. The app never
 * loads this file.
 *
 * IT ONLY EVER TOUCHES ONE CALENDAR: the "Iron Hub" calendar it makes for itself. Your own calendars are never read
 * or written, and deleting that one calendar removes everything this script ever did.
 *
 * ONE-TIME SETUP (about two minutes, on a computer)
 *
 * 1. Go to script.google.com > New project. Paste this file over Code.gs and save.
 * 2. Project Settings > Script Properties > Add script property:
 *      IRONHUB_SECRET = <a long random string you invent>
 *    Without it every request is refused.
 * 3. Deploy > New deployment > type "Web app":
 *      Execute as: Me        Who has access: Anyone
 *    "Anyone" is needed because the app is a page with no Google sign-in. The secret is what guards it.
 *    Google asks you to allow calendar access the first time.
 * 4. Copy the Web app URL (ends in /exec) into Iron Hub: Settings > Training calendar > URL + the same secret > Save.
 *    Then tap Write now. Nothing is written before that first tap.
 *
 * Editing this file does not change what the /exec URL runs: Deploy > Manage deployments > edit > New version.
 *
 * WHAT IT DOES
 *
 *   { "secret": "...", "from": "2026-12-14", "to": "2027-03-13",
 *     "days": [ { "date": "2026-12-14", "title": "D3 · Legs", "start": "17:00", "mins": 75 }, ... ] }
 *
 * It makes the Iron Hub calendar match that list from `from` to `to`: an event that is already right is left alone, a
 * missing one is added, and one that no longer belongs is removed. Sending the same list twice changes nothing. Days
 * before `from` are never touched, so past sessions stay. An empty start is an all-day event.
 */

var CAL_NAME = 'Iron Hub';
var MAX_DAYS = 200;
var BATCH = 40;   // new events per request: the app asks again while some are left, so no one request runs long
var DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function doPost(e) {
  var lock = null;
  try {
    var props = PropertiesService.getScriptProperties();
    var want = props.getProperty('IRONHUB_SECRET');
    if (!want) return reply({ ok: false, error: 'the IRONHUB_SECRET script property is not set' });
    var req = {};
    try { req = JSON.parse((e && e.postData && e.postData.contents) || '{}'); }
    catch (err) { return reply({ ok: false, error: 'body was not JSON' }); }
    if (String(req.secret || '') !== String(want)) return reply({ ok: false, error: 'bad secret' });
    if (req.ping) return reply({ ok: true, ping: true, calendar: CAL_NAME });

    var bad = check(req);
    if (bad) return reply({ ok: false, error: bad });

    // Two devices can send at once; without a lock both would add the same missing day.
    lock = LockService.getScriptLock();
    lock.waitLock(20000);
    var out = sync(ours(props), req);
    return reply({ ok: true, calendar: CAL_NAME, added: out.added, removed: out.removed, kept: out.kept, left: out.left });
  } catch (err) {
    return reply({ ok: false, error: String(err && err.message ? err.message : err) });
  } finally {
    try { if (lock) lock.releaseLock(); } catch (err2) {}
  }
}

/** Anything malformed is refused whole. Half a list would delete the other half's events. */
function check(req) {
  if (!DATE_RE.test(req.from || '') || !DATE_RE.test(req.to || '') || req.to < req.from) return 'the from and to dates are not valid';
  if (!Array.isArray(req.days)) return 'no days in the request';
  if (req.days.length > MAX_DAYS) return 'more than ' + MAX_DAYS + ' days in the request';
  var seen = {};
  for (var i = 0; i < req.days.length; i++) {
    var d = req.days[i] || {};
    if (!DATE_RE.test(d.date || '') || d.date < req.from || d.date > req.to) return 'a day has a date outside the window';
    if (seen[d.date]) return 'a date is listed twice';
    seen[d.date] = 1;
    if (!d.title || typeof d.title !== 'string') return 'a day has no title';
    if (d.start && !/^([01]\d|2[0-3]):[0-5]\d$/.test(d.start)) return 'a start time is not HH:MM';
  }
  return '';
}

/** The calendar this script made, found by the id it saved, never by name: another calendar called Iron Hub is not ours. */
function ours(props) {
  var id = props.getProperty('IRONHUB_CALENDAR');
  var cal = id ? CalendarApp.getCalendarById(id) : null;
  if (!cal) {
    cal = CalendarApp.createCalendar(CAL_NAME, { timeZone: CalendarApp.getDefaultCalendar().getTimeZone() });
    props.setProperty('IRONHUB_CALENDAR', cal.getId());
  }
  return cal;
}

function sync(cal, req) {
  var tz = cal.getTimeZone();
  var at = function (date, time) { return Utilities.parseDate(date + ' ' + time, tz, 'yyyy-MM-dd HH:mm'); };
  var key = function (d) { return [d.date, d.start || '', d.start ? (+d.mins || 60) : '', d.title].join('|'); };
  var want = {};
  req.days.forEach(function (d) { want[key(d)] = d; });
  var out = { added: 0, removed: 0, kept: 0, left: 0 };
  var end = new Date(at(req.to, '23:59').getTime() + 60000);
  cal.getEvents(at(req.from, '00:00'), end).forEach(function (ev) {
    var k = ev.getTag('ironhub');
    if (!k) return;                              // an event he added to this calendar himself stays
    if (k.slice(0, 10) < req.from) return;       // an event running past midnight into the window
    if (want[k]) { delete want[k]; out.kept++; return; }
    ev.deleteEvent();
    out.removed++;
  });
  Object.keys(want).forEach(function (k) {
    if (out.added >= BATCH) { out.left++; return; }
    var d = want[k], ev;
    if (d.start) {
      var s = at(d.date, d.start);
      ev = cal.createEvent(d.title, s, new Date(s.getTime() + (+d.mins || 60) * 60000));
    } else ev = cal.createAllDayEvent(d.title, at(d.date, '12:00'));
    ev.setTag('ironhub', k);
    out.added++;
  });
  return out;
}

/** GET exists only so opening the /exec URL in a browser says something useful. */
function doGet() { return reply({ ok: true, note: 'Iron Hub calendar relay is deployed. It only answers POSTs.' }); }

function reply(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
