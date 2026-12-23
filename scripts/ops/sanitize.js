/* What may reach a Trello card: an allow-list, and nothing is cleaned up to fit it. An event with one field outside the
   list, or one value of the wrong shape, is refused whole (docs/V7_OPS_SPEC.md, "Privacy rules"). The reason is a code;
   the refused content is never returned or logged. */
import { kindOf, eventKey, isDay, isBuild, DEVICES } from '../../discord/src/kinds.js';

const int = (lo, hi) => (v) => Number.isInteger(v) && v >= lo && v <= hi;
const str = (re) => (v) => typeof v === 'string' && re.test(v);

const FIELDS = {
  kind: str(/^[a-z0-9-]{3,24}$/),
  subject: str(/^[A-Za-z0-9-]{1,32}$/),
  key: str(/^[a-z0-9-]{3,24}:[A-Za-z0-9-]{1,32}$/),
  since: isDay,
  at: int(1.6e12, 4.1e12),            // epoch milliseconds, 2020 to 2099
  count: int(1, 999),
  status: int(100, 599),
  build: isBuild,
  device: (v) => DEVICES.indexOf(v) >= 0,
};
// Only the events the job makes itself (a failed agents run) may carry these.
const OWN_FIELDS = { run: str(/^\d{1,20}$/), commit: str(/^[0-9a-f]{7,40}$/) };
const REQUIRED = ['kind', 'subject', 'key', 'since'];
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

export function sanitizeEvent(raw, opts) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, why: 'shape' };
  const own = !!(opts && opts.own);
  const out = {};
  for (const k of Object.keys(raw)) {
    const check = has(FIELDS, k) ? FIELDS[k] : own && has(OWN_FIELDS, k) ? OWN_FIELDS[k] : null;
    if (!check) return { ok: false, why: 'field' };
    if (!check(raw[k])) return { ok: false, why: 'value' };
    out[k] = raw[k];
  }
  if (REQUIRED.some((k) => !has(out, k))) return { ok: false, why: 'missing' };
  const kind = kindOf(out.kind);
  if (!kind || kind.workerOnly) return { ok: false, why: 'kind' };
  if (!kind.subject(out.subject)) return { ok: false, why: 'subject' };
  if (out.key !== eventKey(out.kind, out.subject)) return { ok: false, why: 'key' };
  return { ok: true, event: out };
}
