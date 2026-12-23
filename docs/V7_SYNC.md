# Sync: what could lose data, and what `v7n` does about it

V7 stage 2C, 2026-12-22. Reproduced on build `2026-12-22-v7m`, fixed in `2026-12-22-v7n`.

**Nothing here touched GitHub.** Every run used `scripts/sync_lab.js`: a fake of the gist API held in memory (GET and PATCH of
`ironhub_data.json`, revisions, `history[]`, a request that can be held, dropped or refused) and whole copies of the app as
devices, each with its own `S`, its own `localStorage` and its own module variables. His gist, his token and his state were not
read. A real two-device check on a scratch gist is still owed before this ships: the list is at the end.

**How to see it.** `node scripts/v7_sync_repro.js` prints CONFIRMED or NOT REPRODUCED for each item and exits 0. It honours
`IRONHUB_HTML`, so `IRONHUB_HTML=<a v7m copy> node scripts/v7_sync_repro.js` shows the defects and the plain command shows them
gone. The suite's "V7 STAGE 7" section holds the fixed behaviour in place.

| | What | On `v7m` | On `v7n` |
|---|---|---|---|
| 1 | A deleted session comes back | **CONFIRMED** (S1a, S1b, S1d, S1e); S1c not reproduced | fixed: tombstones |
| 2 | Two uploads in the air | **CONFIRMED** (S2a, S2b, S2c) | fixed: one upload at a time |
| 3 | The phone's storage refuses a write | **CONFIRMED** (S3a, S3b, S3d, S3e); S3c not reproduced | fixed: caught, and said |
| 4 | An unsent split, schedule or target change is reverted, silently | **CONFIRMED** (S4) | still reverted, now said in the Inbox |
| 5 | A cloud copy holding one row twice | **CONFIRMED** (S5a), but the app cannot write one itself | not changed: proposal below |
| 6 | One row changed on both devices | **CONFIRMED** (S6a, S6b, S6c) | the merge is not changed; the loss is now said in the Inbox. Proposal below |

On `v7m`: 16 checks confirmed, 2 not reproduced. On `v7n`: 4 confirmed (S5a, S6a, S6b and S6c: items 5 and 6, which were not
built), 14 not reproduced. S4 reads NOT REPRODUCED on `v7n` because the check is "replaced **and nothing says so**": the change is
still replaced.

---

## 1. A deleted session comes back

**What he would have seen.** He deletes a session (a wrong one, a duplicate). It disappears. A moment later, or the next time
he opens the app, it is back.

**Why.** "Absent on this device" cannot say "deleted on this device". A pull replaces `S` with the cloud copy and then only
ever ADDS rows; the stamp rule drops a local row the cloud lacks, but nothing drops a cloud row the device lacks.

- **S1a, CONFIRMED.** B uploads a weigh-in. A, which has not read it, deletes session 1002 with `delLog()`. A's own upload
  first applies B's copy, which still holds the session: after it the session was back on A and in the cloud.
- **S1b, CONFIRMED.** The same when the minute tick did the upload.
- **S1c, NOT REPRODUCED.** A deletes and uploads; B, which still holds the session, pulls, or uploads an unsent weigh-in.
  The session did not come back: B's copy of it was older than B's last upload, so the stamp rule dropped it. This already worked.
- **S1d, CONFIRMED.** B's upload is in the air (a PC going to sleep). A deletes the session and uploads. B's upload lands late
  and its repair runs (2 uploads from B): the session was back in the cloud, and on A after A's next tick.
- **S1e, CONFIRMED.** The same hole in every other delete of a history row: a pain flag (`painRemove()`), a Bench Practice entry
  (`bpDelete()`), today's check-in (`redoReadiness()`), a forecast made today (`fcRemove()`) and a forecast rating (`fcRateUndo()`).

**The fix: a delete is written down.** `S.tombs`, a new history collection with key prefix `d|`. Each delete writes one immutable
row `{id, at, coll, key, t}` (`tombAdd()`), where `key` is the deleted row's own `SYNC_HISTORY` key.

- A tombstone covers a row with that key **written at or before the delete**. A row written after it is a new row, so deleting
  today's check-in and doing it again keeps the new one.
- It is honoured in the one place rows arrive, `mergeHistoryWhere()`: the tombstones go in first, every row they cover goes out
  of `S` (`tombSweep()`), and no covered row is added. A pull, the check before a push and the late-push repair all merge through it.
- A tombstone is never "deleted elsewhere": the stamp rule does not apply to it, so a device that holds one always puts it back
  into a copy that lacks it.
- A row that fails `tombRowOk()` is ignored, never repaired.
- `S.tombs` **does not exist until the first delete**, so a state with no delete uploads byte for byte as before.
- `TOMB_KEEP` is 500, newest kept. A tombstone only has work to do until every device has synced past the delete (a device that
  pulls drops its old copy of the row by the stamp rule anyway), so 500 deletes is far more than that needs. A device offline
  for months still honours every delete among the newest 500.

---

## 2. Two uploads in the air

**What he would have seen.** He ends a session at the gym on a weak signal. Settings says everything is backed up. That night
the session is gone from his phone, and it was never in the cloud.

**Why.** `syncPush()` had no lock, and the two uploads shared one variable for "the stamp of what I uploaded".

- **S2a, CONFIRMED.** A weigh-in's upload is slow. He ends a session; a second upload starts. The first lands and takes the
  SECOND one's stamp as its own, so `pushedAt` says the session is in the cloud. The second never arrives. `changedAt <= pushedAt`,
  backup state "ok", nothing retries. When the other device next uploads, this device's pull drops the session as "deleted
  elsewhere": gone from the phone, never in the cloud.
- **S2b, CONFIRMED.** The two land in the wrong order: the older copy stays in the cloud, the state reads "ok", and the session
  is lost the same way.
- **S2c, CONFIRMED.** A tap on Push during the scheduled upload put two in the air.

**The fix: one upload at a time.** `syncPush()` is a gate. While an upload is in the air a second call does not start one and is
not dropped: one more upload follows with whatever `S` holds then, and the caller's promise settles when that one has. The flag
is released in `finally`. Each upload (`syncPushOnce()`) records **its own** payload's stamp, so `pushedAt` can never claim more
than that request carried. The late-push repair calls `syncPushOnce()` itself, because it runs inside the upload that found the
problem. An upload that never comes back would hold the gate, so after `SYNC_FAIL_MS` (30 minutes) Backup status calls it a
failure and says that closing and reopening the app starts a fresh one. No timeout was added to the request.

---

## 3. The phone's storage refuses a write

**What he would have seen.** With the phone's storage full: he taps Log and nothing happens, so he taps again and the set is
logged twice. He taps End session and nothing happens; a second tap saves the session twice. Push says "The quota has been
exceeded." Nothing anywhere mentions storage.

- **S3a, CONFIRMED.** Logging a set: the set went into memory, the screen did not change, an uncaught `QuotaExceededError`. A
  second tap logged the same set again (3 in memory, 1 in the saved draft). No alert.
- **S3b, CONFIRMED.** End session threw: the session was in memory and not in storage, LIVE was still open, no summary. A second
  tap saved it twice.
- **S3c, NOT REPRODUCED.** The app still opens with storage refusing every write (navigation and Today drawn, 0 uncaught errors).
- **S3d, CONFIRMED.** Storage full and the device behind: three tries, 0 uploads. The pull in front of every push died on its own
  `save()`. Push said "Nothing was pushed — this device could not read the cloud copy first (The quota has been exceeded.)".
- **S3e, CONFIRMED.** Storage full, nothing else wrong: the upload landed (1 PATCH) and Push still said "The quota has been
  exceeded.", because the line that marks it synced threw.

**The fix: a refused write costs only the write.** `storeWrite()` catches it; `save()`, `markSynced()` and `saveLiveDraft()` go
through it. `S` in memory is what the app runs on and what a push uploads, so the set is logged once, the session ends once and
the upload goes. What this device has seen of the cloud is kept in memory while storage refuses it, so its next upload does not
re-apply its own copy. **It is said, never silently and never with an `alert()`:** `syncHealth().store`, a red line in Settings
beside the backup state, and an Inbox failure "This device could not save" (`sync:store:`). The words depend on where his data
is: nothing lost when the cloud copy is current; keep the app open until it uploads; use Export when sync is off; finish the
session without closing the app when only the LIVE draft failed. It clears when a write works again.

---

## 4. An unsent change that is not history is reverted

**What he would have seen.** At the gym with no signal he adds a lift to a day, moves a weekday and raises his calorie target.
Back online, all three are quietly back to what they were. The target history still says he raised it.

- **S4, CONFIRMED.** Offline on A: a new lift on D1, Sunday set to D1, the calorie target at 3,300. B uploads a weigh-in. A comes
  back online: no lift, Sunday REST, target 3,000, and 3,000 in the cloud. `targetHist` still held the row saying 3,300. No Inbox
  item, no feed line, backup state "ok".

**The fix: detected and said, not merged.** Everything outside the history collections is still replaced whole by a pull. What he
sets by hand is `SYNC_PARTS`: the split, the schedule, the calorie and protein targets, the shared settings, the switches. This
device keeps a signature of each as of its last sync, in its own `localStorage` key (`ironhub:syncbase`; never in `S`). When a
pull lands, a part is "replaced" if this device changed it since that sync and the pull left something else. Then the Inbox says
"A change on this device was replaced", naming the parts, once (`sync:repl:`, kept per device for 7 days, at most 5).

- The same change made on both devices is not "replaced". A change that was uploaded and later changed elsewhere is not either.
- No signature yet (the first sync on this build) claims nothing. The boot takes one when the device opens with nothing unsent.
- It changes nothing in his plan. **There is no field-level merge**: the other device's copy still stands.

---

## 5. One row twice in a cloud copy

- **S5a, CONFIRMED, and not fixed.** A cloud copy edited from outside to hold one weigh-in date twice and one session twice is
  taken as it is: 2 weigh-ins for the date, 2 copies of the session, this week's chest sets 2 → 4, and the next upload sends
  both back. But the app cannot write one itself: `mergeHistoryWhere()` given the same new key twice adds 1, and every writer
  replaces by key. The one way two copies of a session arose in practice was S3b (End session saved twice, with two ids), which
  is fixed.

**Proposal, not built.** Drop later rows with a key already seen as a pulled snapshot is applied, keeping the first. About six
lines in `applyPulled()`. It is not in `v7n` because it would rewrite a cloud copy on the say-so of a rule that has never run on
his data: it wants a read of his real gist for duplicate keys first (`scripts/gist_restore.js show`, his step), and his yes.

---

## 6. One row changed on both devices

**What he would have seen.** He adds his lunch to today's intake a few seconds after the server uploaded the morning brief, and
today's total goes back to breakfast.

`mergeHistoryWhere()` only adds a row `S` lacks by key. So when both sides hold a row with one key, the cloud's copy stands,
whatever the stamps say.

- **S6a, CONFIRMED.** "Doesn't count" marked on A is lost when B had answered how the session felt (the same `sessionMeta`
  row) and uploaded first.
- **S6b, CONFIRMED.** A second plate added to today's intake while behind is lost (1,300 → 600), although B never touched intake:
  the cloud's copy of the row was this device's own earlier upload.
- **S6c, CONFIRMED.** Both weigh in today. A's later 168.2 loses to B's 167.0.

**In `v7n` the merge is unchanged, and the loss is said.** A row this device wrote since its last confirmed upload, whose key the
cloud copy holds with different content, is named in the same Inbox note, with its day: a weigh-in, a day's intake, a check-in,
a session's feel or mark (`SYNC_EDIT_ROWS`). An identical row and a row only this device holds are not named.

**Proposal, not built: the newer stamp wins for an unsent row.** In `mergeUnseenHistory()` only: for weigh-ins, intake and
check-ins (rows that are one whole value), a local row written since this device's last confirmed upload replaces the cloud's copy
of the same key when the local stamp is the newer. About ten lines, and it would fix S6b and S6c outright. It is not in `v7n`
because it changes a standing rule ("a row S already holds is never replaced"), it compares stamps from two devices' clocks, and
it cannot be replayed on his data. `sessionMeta` would need a field-by-field merge (S6a loses one field either way), which the
brief ruled out.

---

## What an older build does with the new state

Measured with `node scripts/v7_sync_same.js --a <v7m copy>`, the new build on one device and `v7m` on the other:

- **It carries `S.tombs` and does not act on it.** After pulling a copy that holds a tombstone, `v7m` held `S.tombs` (1 row), kept
  it through `load()` when closed and opened again (the app drew, 0 errors), and uploaded it unchanged. It never writes one.
- **It honours a delete it pulls** in the ordinary way: the pulled copy lacks the row, and its own copy is old.
- **It can put a deleted row back, for a while.** With its upload in the air while the new build deleted a second session, the old
  build's late upload put the session back in the cloud and dropped the newer tombstone (1 in the cloud, not 2): it does not know
  to keep them. The new build's next tick took the session out again and its upload restored both tombstones (2), and the old
  build's next pull dropped the session.
- So the fix holds as long as ONE device on `v7n` syncs after the old one. Both of his devices and the server load the same
  deployed file, so in practice an old build is a tab left open across the update.
- The two per-device keys (`ironhub:syncbase`, `ironhub:syncrepl`) are never in `S` or in an upload; an old build never sees them.

## With no delete, no overlap and no storage failure, nothing changed

`node scripts/v7_sync_same.js --a <v7m copy>` runs one scripted session (a session, weigh-ins, a split change, a target, intake, a
feel, a "doesn't count" mark, an upload from a device that is behind) on each build with a clock only the script moves, and compares
every upload and what each device holds in `localStorage['ironhub:v1']` after every step: **27 of 27 items byte for byte the same**,
on the lab's state (132,991 characters) and on the suite's shared fixture `V7FX` (336,422 characters). The only text that differs
between the builds is the build's own name inside `discord_view.json`, which the script sets aside. No `tombs` key is written.

## Checked

- Suite: the "V7 STAGE 7" section, 74 checks (6797 to 6871), all against the fake gist. Full suite 0 failed, and on three moved
  clocks (`2026-12-28T07:30`, `2026-12-27T23:30`, `2027-11-07T12:00`).
- Mutants: 46, one rule undone in each, every mutation confirmed to land exactly once, all red. Three were green on the first run
  and each showed a rule with no test: a pull that swept must upload (sy-12), a pull is a new starting point (sy-28), and a row
  already uploaded is not "replaced" (sy-34). Tests were added and the three went red.
- Stale references across `await`: `syncPushOnce()` and `syncRecoverOverwritten()` read `S` afresh after every await and carry only
  values across (the payload, its stamp, its signatures). The suite replaces `S` whole during the upload (sy-14) and during the
  repair's read (sy-9).
- The server: a headless copy runs `runnerTick('reload')` and `runnerFlush()` against the fake gist: its upload carries a
  tombstone (sy-35), and its upload landing late over a delete is repaired (sy-36).

## Found and not fixed

- Items 5 and 6 above, each with its proposal.
- **A history row replaced in place on a collection outside `SYNC_EDIT_ROWS`** (a forecast re-rated, for one) is neither merged
  nor named. Same cause as item 6.
- **A chat card's Undo of a fuel change puts back an old copy of `targetHist`** (`CHAT_UNDO_KEYS.adjust_fuel`), which takes a
  history row out with no tombstone. **Reproduced and fixed in `v7s`** (D17 in `V7_DEFECTS.md`): on a device that was behind, the row
  saying the target changed came back on both devices although the target itself was restored. `coachUndoProposal()` now writes a
  tombstone for each row the restore removes. Every other Undo key is not a history collection.
- **The target history can disagree with the target** after item 4: `targetHist` is history and is kept, the target is not. The
  Inbox note now tells him; nothing reconciles the two.
- **An upload that hangs for ever is reported, not cancelled.** A request timeout would end it, but a late PATCH that has been
  given up on can still land, which is the case the late-push repair exists for. Left alone on purpose.
- **A data fix that edits the split at boot** on one device before the other has run it could be named as "the split was
  replaced" once. None exists today.
- **The check before a push and the PATCH are still two requests**: another device can upload between them. That is what the
  late-push repair covers, and it now carries deletes too.

## What a real scratch gist should still cover before this ships

The lab is a fake: it answers instantly, never rate-limits, and returns `history` the way the code expects. On a scratch gist (his
to create, with a token of its own; never his real gist), two real devices or two browser profiles:

1. **`history[1]` is the revision the PATCH replaced**, on GitHub as in the lab, for two uploads a few seconds apart. The repair
   and its tombstone handling stand on that.
2. **Delete a session on the phone while the PC has uploaded since**; then the reverse. It stays deleted on both after two ticks
   each, and `S.tombs` holds one row.
3. **A PC put to sleep mid-upload** (lid closed during a Push on a throttled connection), a delete on the phone, the PC woken: the
   session stays deleted, the PC's feed says it took a delete, and the phone's weigh-in from the meantime survives.
4. **Two saves on a throttled connection** (DevTools "Slow 3G"): one PATCH at a time in the Network tab, the second after the
   first, and Settings never says backed up while a change is unsent.
5. **Airplane mode mid-upload**: Settings goes to waiting, then uploads when the signal is back, with the session still there.
6. **A full quota on iPhone Safari** (the real thing, not a stub): fill storage from another origin's page or use a private tab's
   small quota, log a set and end a session. One set, one session, the Inbox item, no alert.
7. **Offline split and target edits on the phone, an upload from the PC, phone back online**: the Inbox note names them, once, and
   clears like any other item.
8. **The server's run** (`scripts/agents/run.js` pointed at the scratch gist with a throwaway token) after a delete on the phone:
   its upload keeps the tombstone and does not bring the row back.
9. **A tab left open on the old build across the deploy**, then used: what it does to a delete made on the new build, and that
   the new build's next sync puts it right.
10. **GitHub refusing a request** (a 403 rate limit, a 502): the gate is released and the next tick uploads.
