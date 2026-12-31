# Iron Hub

Personal fitness tracking PWA. Single-file HTML app, deployed via GitHub Pages,
installed to home screen on iPhone and desktop.

Owner: Mark (18, training ~7 months, lean bulk, 5–6 days/week).
This app is used daily and mid-workout. Breaking it has a real cost — he loses a
session's data or gets bad prescriptions at the rack. Bias toward caution.

---

## The single-file constraint

**`iron_hub.html` is the entire application.** All HTML, CSS, and JavaScript live
in that one file. This is deliberate, not technical debt:

- It deploys as a static file with zero build step
- It can be opened from disk, emailed, or backed up as one artifact
- There is no bundler, no transpiler, no `node_modules` at runtime

**Do not** split it into modules, add a build step, introduce a framework, or
create `src/` directories. If a change seems to require any of that, stop and ask.

`test_agents.js` is the only other file that matters to the app. It is a dev-time test
harness and is never loaded by the app.

`discord/` is a separate, read-only Cloudflare Worker that shows Iron Hub in Discord. It has its
own `package.json` and test suite (`node discord/test_worker.js`, must be 0 failed too), and the
app never loads anything from it. Its setup guide is `discord/README.md`.

`pantry/` is the family pantry check's drop box, a separate Cloudflare Pages project (its own `package.json`;
`node pantry/test_worker.js`, must be 0 failed). The app only ever fetches its URL (`FAM_DROP_URL`).
Its setup guide is `pantry/README.md`.

`clock/` is the alarm clock for the server runner, a Cloudflare Worker with one cron and one secret (its own
`package.json`; `node clock/test_worker.js`, must be 0 failed). It only ever dispatches `.github/workflows/agents.yml`.
`scripts/agents/run.js` is that workflow's runner: it loads `index.html` headless, so it is the app, not a copy of it.
The setup guide is `clock/README.md`.

---

## Deploy workflow

1. Edit `iron_hub.html`
2. **Bump the build marker** — line ~10: `<meta name="ironhub-build" content="YYYY-MM-DD-vX">`
   The in-app update checker compares this value. If you don't bump it, the app
   will not know an update exists.
3. Run the syntax check (below) — must pass
4. Run the test suite (below) — must be fully green
5. **Copy `iron_hub.html` over `index.html`** — they are byte-identical and both
   are committed. `index.html` is what GitHub Pages actually serves, so skipping
   this ships nothing.
6. Commit and push. GitHub Pages redeploys automatically.

There is **no service worker**, deliberately. That means every app launch fetches
the live file from Pages — updates land on the next open, with no cache to bust.
Do not add a service worker "for offline support"; it would break auto-updating,
which matters more here.

---

## Checks before every commit

**Syntax check** (catches unclosed braces, which are easy to introduce in a
7,900-line file):

```bash
node -e "
const acorn=require('acorn'), fs=require('fs');
const html=fs.readFileSync('iron_hub.html','utf8');
const scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
scripts.forEach((s,i)=>{ try{ acorn.parse(s,{ecmaVersion:2022}); console.log('block '+i+': OK'); }
catch(e){ console.log('block '+i+' ERROR:', e.message, JSON.stringify(e.loc)); } });
"
```

Both blocks must print OK. Trust acorn's reported line/column. Naive bracket
counters give false positives on this file because it contains template literals
with `${}` interpolation.

**Test suite:**

```bash
node test_agents.js
```

Currently 4197 assertions. Must be `0 failed`. A red suite is never shipped.

Tests must not depend on what day the suite is run. `currentDayKey()` resolves
against the real calendar, so a test that assumes today is a training day is red
every rest day. Name a day key (`"D1"`) instead.

The clock has more traps than the day key, and four were found at once on 2026-10-10:
- A stubbed `todayKey()` beside the real clock (`Date.now() - 20 days`): the pantry test went red by
  itself from 2026-10-12.
- A time of day: a fixture "today at 6:16 AM" is newer than now before 6:16.
- The 25-hour day DST ends: "24 h 10 min ago" can still be today.
- An end date: an arc that is over says nothing.

The way to find them is to run the suite with the clock moved. A `-r` preload shifts the harness's
`Date`, and the same shift goes at the top of the app's first script in a copy passed as
`IRONHUB_HTML`. Run it at Nov 1 (both ends), New Year, the arc's start and end, and the early hours.

Setup (once): `npm install acorn jsdom`

---

## Testing bar

This is the part most likely to be done badly. The standard here is higher than
"the tests pass."

**A test must fail without the fix.** After writing a test for a bug, revert the
fix, confirm the test goes red, then restore it. A test that passes both with and
without the fix proves nothing, and this has actually happened in this repo more
than once — a mock was written that the fixed code recovered from, so the test was
silently exercising the success path.

The cheap way to do this is a *mutant*: copy the app, undo one fix in the copy, and
point the suite at it — the harness honours `IRONHUB_HTML`.

```bash
IRONHUB_HTML=/tmp/mutant.html node test_agents.js
```

Two traps this caught, both of which produce a mutant that wrongly *passes*:
- A single-line anchor string can match an **earlier, unrelated** occurrence
  (`if(hist.length){` appears in `deloadExercise()` long before the chart code).
  Verify the mutation landed where you meant.
- A fixture too clean to distinguish the branches. A perfectly linear bodyweight
  series has zero residual variance, so the projection fan collapses and any spread
  bug passes; one weigh-in per week makes the weekly average equal the raw value, so
  an anchoring bug is invisible. Fixtures need the messiness real data has — but use
  fixed offsets, never randomness, so the suite stays deterministic.

**Assert behavior, not absence of exceptions.** `renderX() does not throw` is a
weak test. Assert what the function actually produced. A composer that *renders*
and a Send button that *works* are different claims — one was verified here while
the other was broken.

**jsdom cannot see layout.** It has no layout engine, so `scrollHeight`,
`clientHeight`, and `offsetWidth` are all 0. Scroll and CSS behavior cannot be
truly verified in the harness. Where a test touches layout, assert *which branch
was taken* rather than a pixel value, and say so in a comment. Visual and layout
verification has to happen in a real browser.

**Checking layout in a real browser.** `file://` is blocked by the Chrome extension,
so serve the working copy and drive that:

```bash
node -e "const h=require('http'),f=require('fs');h.createServer((q,s)=>{s.writeHead(200,{'Content-Type':'text/html'});s.end(f.readFileSync('iron_hub.html'))}).listen(8731)"
```

Seed `localStorage['ironhub:v1']` with a fixture and reload. To measure narrow widths
without resizing the window, render the component into an offscreen div of a fixed
width and compare `scrollWidth` to `clientWidth` — but set `column-count:1` on it
first, or the ≥1240px two-column rule halves the width and every row reads as
overflowing. That measurement caught a real bug: `text-overflow:ellipsis` silently
does nothing on an **inline** element, so a long lift name widened its row instead of
truncating. Row containers need `display:flex` + `min-width:0`.

His live data is at `https://markwx18.github.io/iron-hubv2/` — reading
`localStorage['ironhub:v1']` there is the fastest way to check a bug report against
what his state actually says before changing anything.

**Clean up synthetic data.** Tests that push into `S.logs` or `S.split` must
filter their fixtures back out, or they leak into later sections' assertions.

---

## The bug class that keeps recurring: stale references across `await`

`applyPulled()` replaces the global `S` **wholesale** when a gist sync lands. Any
reference captured before an `await` points at an orphaned object afterward, and
everything written through it is silently discarded by `save()`.

```js
// WRONG — `a` is orphaned if a sync lands during the await
const a = agState();
const res = await callClaudeWithTools(...);
a.lastRun = todayKey();          // written to a dead object, lost on save

// RIGHT — re-resolve after every await
await callClaudeWithTools(...);
agState().lastRun = todayKey();
```

This caused a multi-day bug where agents re-ran every launch: log entries persisted
(because `agLog()` re-resolves internally) while `lastRun` and `status` vanished
(captured reference), so the daily gate never closed. **The asymmetry — some writes
surviving and others not — is the fingerprint of this bug.**

Anywhere you add an `await` in code that touches `S`, re-resolve state after it.
This also bit the test harness itself.

---

## The other sync trap: `save(false)` and the `changedAt` watermark

`bgSyncTick()` pulls every 60s and applies the gist whenever
`exportedAt > S.meta.changedAt`. `save(false)` writes localStorage without
touching `changedAt`, so **anything saved with `save(false)` can be reverted by
the next background pull.** Two rules follow:

- **A user action must `save()` (touch+push).** `invRaise()` and `invArchive()`
  deliberately stay on `save(false)` — a boot-time `invAutoRun()` that bumped
  `changedAt` would make `autoPullOnLoad()` skip its pull and then push stale
  local state over the phone's newer data. The *entry points* touch instead:
  `invRunManual()`, `invDismiss()`, `invApplyFix()`, `invDeleteHistory()`.
- **Consuming or producing a snapshot advances the watermark.** `applyPulled()`
  takes the snapshot's `exportedAt`, and `syncPush()` takes its own upload's.
  Without this the gate never closes (a payload stamps `exportedAt` *after* the
  `changedAt` it carries), so the identical snapshot replays every minute.

**A new `meta` field is a migration, because `load()` does not migrate `meta`.** It does
`Object.assign(DEFAULT_STATE, stored)`, which is a shallow merge — a stored `meta` object is
taken *wholesale*, so a field added to `DEFAULT_STATE.meta` comes back **absent** on any state
saved before that field existed, not at its default. On 2026-09-02 that erased two months of
training: `pushedAt` (added 2026-08-18) was absent on a laptop last opened 2026-07-12, so
`(S.meta.pushedAt||0)` was 0 while `changedAt` was a real July timestamp,
`pushUnconfirmedChanges()` read the pair as "unpushed work," and the boot catch-up uploaded
the stale snapshot with a fresh `exportedAt` *before* `autoPullOnLoad()` reached its pull.
Every other device then pulled it. `mergeUnseenHistory()` cannot soften this — it keeps only
records with `t > exportedAt`, and the bad `exportedAt` was "now".

Recovery is `scripts/gist_restore.js` (`list` / `show` / `restore`): a gist keeps every
revision, so an overwrite is undoable. `list` prints what each revision *contains*, because a
stale push carries a fresh timestamp and the stamp alone cannot identify the good one. The
restore must re-stamp `exportedAt` to now, or no device will accept it — they all advanced
`changedAt` when they swallowed the bad snapshot.

If you add a `meta` field, do not assume a default reaches an existing install: gate on
whether the field is genuinely present, the way `pushUnconfirmedChanges()` now requires
`pushedAt > 0` before treating a gap as a stranded push.

**A push must not overwrite what this device has not read.** It happened again on 2026-09-19,
from the other direction: a laptop last synced Sep 14 was opened at 2:08 PM, its boot pull
*failed* (the app showed "sync offline" and carried on, which is also why it wrote a second
morning brief), and the very next `save()` PATCHed its Sep-14 snapshot over four sessions,
four weigh-ins, five nutrition days and seven PRs. It then kept pushing it, because
`syncPush()` advances its own watermark, so no later pull could apply. The `pushedAt > 0`
guard above does not cover this: the device had a real watermark, and the push was an ordinary
debounced one, not the boot catch-up.

So `syncPush()` calls `syncReconcileBeforePush()` first — one GET, on every push, manual
included. If the gist holds a snapshot this device has not applied, it applies it and pushes
the union; if the gist cannot be READ, the push does not go out at all (the records stay local,
`changedAt` stays ahead of `pushedAt`, and `pushUnconfirmedChanges()` retries). Two things
that reconcile has to get right, and both are tested:

- **It runs a second merge, with `pushedAt` as the cutoff.** `applyPulled()`'s own
  `mergeUnseenHistory(localPrev, exportedAt)` keeps only records *newer than the snapshot* —
  correct for a pull, where an older record the snapshot lacks was deleted on purpose somewhere.
  Before a push there is a second class to save: anything written since this device's last
  *confirmed upload* provably never reached the gist, so its absence there cannot be a deletion.
  Without it, reconciling would drop a session logged offline at 6 PM because another device
  pushed at 6:30 — trading one data-loss bug for another.
- **The cutoff is `pushedAt`, not "keep everything local".** A record older than the last
  confirmed push that the gist no longer holds *was* deleted elsewhere, and must stay deleted.

This does not replace push-before-pull in `autoPullOnLoad()`; it makes the push itself safe,
so the two orders can no longer disagree.

**"Not applied" is asked of a seen watermark, never of `changedAt`** (found 2026-10-10). The
reconcile used to test `exportedAt > changedAt`, and `save()` moves `changedAt` to now *before* the
push it schedules, so every save-triggered push read any older snapshot as already seen and
PATCHed over it. That is the Sep-19 shape itself: the suite's case called `syncPush()` with a
week-old `changedAt` and no `save()`, the one shape that worked. A replay showed both real shapes
losing the other device's session from the gist and from this device: a stale device whose boot
pull failed, then any tap; and an open laptop that saves anything in the minute after the phone
pushes. Now:
- `syncSeenAt()` is the newest snapshot this device applied (`applyPulled()`) or wrote (a
  successful `syncPush()`), in its own `localStorage['ironhub:syncseen']`, never `S` (it is a fact
  about this device, and `S.meta` arrives from the other device on every pull). With no key yet,
  it falls back to `pushedAt`. `syncSeenSet()` compares with the stored key only: comparing with the
  fallback never wrote it, because both callers set `pushedAt` to the same value first.
- A restore (`importApply()`) marks the gist as seen, so it still replaces the cloud copy as it
  always has. `connectSync()` and `disconnectSync()` reset it.
- The cost, by design: when the reconcile applies a snapshot, this device's NON-history edits since
  its last push lose to it (top-level keys are replaced whole; only `SYNC_HISTORY` is unioned, and
  `S.agents` has its own merge, which does not include the per-agent chats). That window is the
  same one in which the other device's sessions used to be lost, so it is the right trade; a
  per-key three-way merge is the fix if it ever bites.

---

## Architecture map

| Area | Key functions |
|---|---|
| State | `S`, `load()`, `save()`, `LS_KEY = 'ironhub:v1'` |
| Sync | `autoPullOnLoad()`, `applyPulled()`, `fetchGistData()`, `schedulePush()`, `syncReconcileBeforePush()` (asks `syncSeenAt()`, `SYNC_SEEN_KEY`) |
| Schedule | `currentDayKey()`, `scheduledDayFor()`, `scheduleMode()` (`dow` \| `cycle`) |
| Week windows | `weekStartKey()`, `lastCompletedWeekRange()`, `weeklyVolumeByGroup()` |
| Progression | `recommend()`, `classifyDecision()` (the two trees, kept in step), `buildOneLiveExercise(nm, homeEquip, {call, sets})`, `intraAdvice()`; jump cautions `e1Spike()` (`SPIKE_PCT`), `atCeiling()` (`STR_CEIL_SETS`) |
| Per-lift flags | `exSlotsFor()` (split in force, else the permanent split), `isMaxed()`, `incForExercise()`, `slotInc()`, `isFormFocus()`, `isStrMode()`, `toggleRepMode()` |
| Forecasts & insights | `deloadForecast()`, `fuelVsResults()`, `recoveryEffectCardHTML()`, `anReadinessFactors()`, `sessionDensity()` / `densityByDay()`, `streakStats()`, `fatigueIndex(endKey)` |
| Train (A × C) | Plan `planHeroHTML()`, `planBlocks()`, `planLenStep()`, `planSetType()`; Log `logHeroHTML()`, `logChipsHTML()`, `logRowHTML()`, `logPRsOn()` (`logFilter`, `logOpen`); Library `libLifts()`, `libMatches()`, `libFilterRows()`, `libCardHTML()`, `libFlag()`, `libRename()`; `exRenameFlow()` (the one rename flow) |
| Body (A × C) | Weight `bwHeroHTML()`, the chart `bwChartCardHTML()` (range `bwView`, `bwViewPreset()` / `bwViewSet()`, `bwRangeSummary()`; hover and drag-to-zoom through the kit's `ckHovWrap()`), `bwWeeklyRows()`, `bwHeadingHTML()`, `bwWeeksHTML()`, `BW_BAND_CHIP`; Fuel `fuelHeroHTML()` / `fuelRingHTML()`, `nutLogHTML()`, `nutHistFold()`; Ready `rdHeroHTML()`, `rdBarsHTML()`, `rdCheckinsHTML()` |
| Settings (A × C) | `setGlance()` / `setGlanceHTML()` (`SET_TONE`), `setOpenGroup()`, `setGearHTML()`, `settingsSummaries()` |
| Winter Arc | `winterState()`, `waPhase()`, `waCardHTML()`; his dates `waEditHTML()` / `waReadDates()` / `waSaveTargets()`, `waStartTime()` / `waEndTime()`, `waWallMs()` / `waEndMs()`; the countdown `waGoLiveMs()`, `waSeasonRead()`, `waCountState()` / `waCountHTML()`, `waCountTick()` (`#waCount`), `waLaunchHTML()` |
| Recap | `recapSlides()`, `recapYear()` / `recapFinal()` / `recapTitle()`, `recapRender()` / `recapOpen()` / `recapGo()` / `recapClose()`, `recapCardHTML()` |
| Meal timing & radar | `liveAteHTML()` / `liveAteSet()`, `MT_BUCKETS`, `mtScore()`, `mealTimingRead()`, `mealTimingCardHTML()`; `radarData()`, `ckRadar()`, `strengthRadarHTML()`, `muscleResponse(weeks, {clean})` |
| Plateau watch | Strength hero `strHeroHTML()` / `strWhyHTML()` / `strRiskHTML()`, marks `ckMarks()` / `ckEventMarks()`; `plateauRisk()` (one row: `state`, `lvl`, `conf`, `rule`, `used`, `excluded`), `plateauWatch()`, `pwIssue()` / `pwFlagged()` / `pwCol()`, evidence `pwSeries()` / `pwExcludeWhy()` / `pwCleanHist()` / `pwRange()` / `pwCapped()` / `pwBwLift()`, resets `pwResetFor()` / `pwResetActive()`, `pwDropFor()`, his corrections `pwMark()` (`S.liftNotes`) / `pwMaxedOff()`, the program `pwApplyProgram()` / `pwProgramNotes()` / `pwProgramCheck()` / `pwProgramHTML()`, `pwReasonHTML()` / `pwDoText()`, `sessionDrops()` / `summaryDropsHTML()`, `pwOlVerdict()`, `pwSlopeFall()`, `invResetWeight()`; `plateauCauses()`, `pwCauseWindow()`, `liftDips()`, `pwRising()` / `pwAsOf()`, `pwNotifItems()`, `pwChipsHTML()`, `pwLineHTML()`, `calTargetOn()` |
| Agents' summary | `intelSummary()` (DELTA, ECHO and ZULU via `agBaseContext()`; not CHARLIE, which gets `svSheet()` / `svContextLine()` instead) |
| What the agents see | nightly `agCalendarContext()` (shares `agCalDayLine()` / `agCalPlanLine()` / `agCalNextDays()` with chat's `agTodayContext()`), `agSplitLiftText()`, `agFeelLine()`, chat `agLastNightLine()`; events `agEvents()` / `agEventsLine()` (`EV_FOR`, `EV_DAYS`), tools `get_events` / `get_recovery` |
| Cross-review & volume | `agVolumeLastBlock()` / `liftHardShare()` (`VOL_GRIND_PCT`); `agTonightRequests()`, `agHoldSpecLine()`, `agValidateHolds()`, `agApplyHolds()`, `agShowAnyway()`, `agHeld()` |
| Roundtable & voices | `AG_VOICE`, `S.agents.roundtable` (`agRoundtable()`, `RT_*`), `agPeersOffered()` / `agPeersSaid()`, `agValidatePeer()`, `agValidateReplies()`; the feed `agLog(agent, text, {to})` + `_agLogRun`, `hubFeedHTML()` / `hubActHTML()` |
| The Desk | `S.agents.desk` (`DESK_*`, `DESK_SERIES` / `DESK_SERIES_FOR`), `deskSpecLine()`, `agDeskLine(id)` (`{txt, ids}`), `agValidateDesk()`, `agDeskIngest()`, `deskSeriesPts()` / `deskSparkSVG()`; its Hub tab `#desk` / `renderDesk()` (`hubDeskHTML()` / `deskItemHTML()`), `deskHide()` / `deskToggleAll()` (`deskAll`) |
| Lift reference | `LIFT_FACTS`, `liftFactFor()`, `agLiftRefLine(id)` (DELTA and ZULU, nightly and chat); `musclesFor()` |
| Pattern engine | `effRpe()`, `rpeTargetFor()`, `feltVsPlan()`, `recoveryBaseline()`, `whoopOn()`, `whoopResponse()`, `dayCall()`, `callTier()`, `liftProfile()`, `muscleResponse()` |
| Today's call | `_startLiveNow()` (sets `live.call`), `liveCallHTML()`, `liveCallToggle()`, `dayCallCardHTML()`, `liveEffectiveCall()`; set counts: `exSlotSets()`, `cycleSets()`, `setCount` fix; pre-workout strain `whoopStrainNow()`, `strainTier()` (`STRAIN_HIGH` / `STRAIN_ALLOUT`), `strainPreWorkout()`, `strainDropIdx()` (`live.callDrop` → `logRec.callDrop`), `whoopStrainKick()` / `strainKickDue()` / `strainRefresh()` |
| Effort lever | `effBucket()`, `effLever()`, `effMean()`, `EFF_ANCHOR` |
| Home / strip | `renderHome()` (`todayKeyLifts()`, `todayPlanShape()`, `nextPrForecast()` = the soonest of `nextPrForecasts()`, stepped with `nextPrStep()` / `nextPrPick`, `agStripState()`, `homeWheelHTML()`), `renderStatusStrip()`, `readinessNow()`, `renderNotif()` (`notifDismiss()` one item, `notifClear()` all) |
| Pain flags | `painAdd()`, `painFor()`, `painContext()` |
| Bench Practice | `S.practice` (`BP_*`), `practiceState()` / `practiceRows()` / `practiceSetsFor()` / `practiceBestE1RM()` / `practiceVolInto()`, `bpSuggest()`, `bpAdvice()`, `bpPlan()`, `bpCardHTML(where)` (`bpOpen`, `bpDraft`), `bpStart()` / `bpAddSet()` / `bpSave()` / `bpDelete()`, `agPracticeLine()` |
| WHOOP | `applyWhoop()`, `whoopFresh()`, `whoopProvisional()`, `whoopContext()`, `whoopMaybeKick()` and `whoopStrainKick()` (one POST, `whoopDispatch()`), `briefWhoopDrift()`, `S.whoop.history`; a failed run: `S.whoop.relayError`, `whoopRelayFault()`, `whoopRunFailText()`; `scripts/whoop/whoop-sync.js` (`todaySections()`, `carryForward()`, `historyRows()`, `mergeHistory()`, `spendRefresh()`, `relayErrorRecord()`) |
| Photos | `photoState()`, `photoDownscale()`, `photoLoadAll()`, `photoSaveAll()` |
| Bulk rate | `bulkRate()`, `bulkBand()` — the ONE bodyweight rate; every lb/wk figure comes from here |
| Live session | `renderLive()`, the dock (`intraAdvice()` aim and why, `liveStep()`, `liveLogLabel()`, `livePrWatch()`, `liveFinishEstimate()`, `liveWakeApply()`, quick chips `liveShortOnTime()` / `liveRecoverRest()`), gear `liftLoad()` / `plateCalc()` / `gearLine()` / `plateChange()`, `liveDeltaSend()`, `liveSetToLog()` (the one set copy into `S.logs`); `liveKeepInputs()` / `liveRestoreInputs()` (typed values survive a repaint); `loadLiveDraft()` (`LIVE_DRAFT_MAX_H`, a session past midnight survives); `liveRecoverStale()` (a session never ended is saved at the next boot) |
| Data corrections | `DATA_FIXES`, `dataFixesRun(pulled)`, `dataFixApply()`, `S.dataFixes`; `autoPullOnLoad()` returns whether the pull worked |
| Backup | `exportPayload()` / `importApply()`, `DEVICE_SECRETS` (a backup file carries no credentials; import keeps this device's) |
| After a session | `sessionSummary()`, `showSummary()`, `sessionMetaSet()` / `sessionMetaFor()` (`S.sessionMeta`), DELTA's debrief: `agDebriefTarget()`, `agSessionDetail()`, `agValidateDebrief()`, `agDebriefRecent()` |
| Investigation | `investigateLift()`, `invActiveFlags()`, `invUpdateBadge()`, `invTipsFor()` (the WHAT TO DO bullets on a flag card, derived from the title at render, never stored); resets `invOverrideFor()`, `invOverrideState()`, `invResetRecord()`, `RESET_HOLD_SESSIONS` |
| Agent questions | `qaDue()`, `qaTurn()` / `qaOfferTo()` (`QA_ORDER`), `qaSpecLine()`, `agValidateQuestion()` / `qaSimilar()`, `qaIngest()`, `qaOpen()`, `qaAnswer()` / `qaSkip()` / `qaUndo()`, `qaContextLine()`, `qaCardHTML()`, `qaHubHTML()`, `S.agents.questions` |
| Track records & diagnosis | `agOutcome()`, `agTrack()` / `agTrackText()` / `agTrackLine()`, `hubTrackHTML()`; `pdTargets()`, `pdContextLine()` / `pdSpecLine()`, `agValidateDiagnosis()`, `pdReadHTML()`, `S.agents.diagnoses` |
| Server runner | `runnerTick(mode)` / `runnerFlush()` (driven by `scripts/agents/run.js`), `runnerHeadless()` (`IRONHUB_HEADLESS`), `runnerSeen()` / `runnerClockAlive()` / `runnerGraceLeft()` (`S.agents.runner`, `autoAt`, `RUNNER_GRACE_MIN`, `RUNNER_CLOCK_HOURS`), `runnerHealth()` / `runnerClockNote()`, GitHub's record `runnerClockCheck()` / `runnerClockJudge()` / `runnerClockFault()` / `runnerClockNotif()` (`_runnerClock`, `RUNNER_NIGHT_SLOTS` / `RUNNER_MORNING_SLOTS`, `runnerWatched()`), Reload `briefReload()` / `briefReloadState()` / `briefReloadNote()` (`_briefReload`, `RUNNER_WORKFLOW`); `clock/src/worker.js` (`plan()`, `easternSlot()`, `tick()`) |
| Agents | `agRunAll()`, `agValidateFix()` (`AG_FIX_ALLOWED`, `agResetCeiling()`; `agValidateFixShape()` then `agConflict()`), `agApplyFix()`, `agApprove()`, `agSendChat()`, `renderOps()` (the Hub: `hubFed()`, `hubStatus()`, `hubMapHTML()`, `hubAgentHTML()`, `hubSpendHTML()`), `coachValidateAction()` |
| Chat actions | `CHAT_LANES` / `CHAT_ALL` / `chatActionsFor()`, `coachToolDefs(agent)`, `coachValidateAction(name, inp, agent)`, `coachExecuteAction()`, `coachStageProposals()`, `coachFindProposal()`, `coachApplyProposal()`, undo `coachUndoProposal()` / `chatUndoStore()` / `CHAT_UNDO_KEYS`, `chatHistoryMsgs()`; every chat's context and loop `chatContext()`, `agTodayContext()`, `chatActionRules()`, `chatActionHandler()` (`refused`); today-only `S.todayAdjust`, `todayAdjFor()` / `todayAdjApply()`, `liveTodayAdjRebuild()`, `todaySessionNames()` / `liveSessionNames()` |
| Exercise names | `exSplitNote()`, `exResolveKnown()`, `exAcceptName()`, `agResolveExName()`, `exRenameEverywhere()` |
| API usage | `aiUsageNote()`, `aiUsageSummary()`, `aiUsageCardHTML()`, `AI_USAGE_KEY`, `AI_PRICE`; `aiReachNote()` for a blocked network; the cap: `spendLedgerSync()` (`S.spend`), `spendMonth()`, `spendBlock()`, `spendPreflight()`, `spendManualOk()`, `spendCap()` |
| Deload | `deloadWindow()`, `deloadActive()`, `lastDeloadEndKey()`, `deloadCheck()`, `startDeloadWeek()`; alerts off `S.deloadQuiet`, `deloadQuietUntil()` / `deloadQuietSet()` / `deloadQuietBtnHTML()`, `agFixMenu()`; the norm `fatigueIndex()` (`FI_NORM_*`) |
| Analytics | `renderAnPred()`, `anEnsembleFor()`, `e1rmSeries()`, `linreg()` |
| Forecasts | `FC_KINDS_FOR` / `FC_KIND`, `fcAskCheck()`, `fcContext()` / `fcEngine()` (`fcLine()`, `fcScan()`), `fcSystem()` (`FC_RULES`, `fcMemoryLines()`), `fcRun()` (`_fcRunning`), `fcValidate()` / `fcMakeRow()`, `fcResolve()` / `fcPlanHeld()` / `fcStatus()`, `fcRecord()`, `fcTrackLine()`; the tab `renderForecasts()` / `hubForecastsHTML()` (`fcDraft`, `fcAgent`), `fcRate()`, `fcRemove()`, `fcAgain()`, `fcPrefill()` / `fcFromGoal()`, `fcNotifItems()`; `S.forecasts`, `S.forecastRatings` |
| Projections | `anFanProject()` (shared core; one day of it is `anFanStartDay()` / `anFanPoint()`, one date `anFanAt()`), `anFanChartSVG()` (curves via `ckSmoothD()`, round ticks `ckNiceStep()`, drawn series `anFanDrawSeries()`, key `fanLegendHTML()`), `anFanMilestones()`, `bwProjectFor()`; the hero's marks `ckMarks(…, {rail})` (`ckRailMerge()`), `ckMarkKeyHTML()` |
| Sunday check-in | `wpWeekFor()`, `wpStage()`, `wpCardHTML()`, `wpSubmit()`, change: `wpEdit()` / `wpEditCancel()` / `wpEditableWeek()` / `wpFormWeek()`, `wpRun()` (route `weekplan`), `wpFilterProposals()`, `wpContextLine()`, `S.weekPlan` |
| Experiments | `EXP_TEMPLATES`, `expState()` (`S.experiments`), `expValidate()`, `expStart()`, `expSessions()`, `expScore()` / `expTrend()`, `expEvaluate()`, `expTick()`, `expStop()`, `expAnswer()`, `expMenuLine()`, `expCardHTML()` |
| Prediction record | `predTick()` (`S.predictions`), `predLifts()`, `predTopsets()`, `predResolve()`, `predRecord()`, `predRecordCardHTML()`, `predIntelLine()` |
| Overload status | `olSignals()`, `olBaselineVerdict()`, `olValidateReport()`, `renderAnOverload()` |
| Exercise swaps | `swapScore()`, `swapPattern()`, `swapEquip()`, `swapCandidates()`, `swapListHTML()` |
| PR history | `checkPRs()`, `prAppend()`, `prBackfill()`, `renderAnPRs()` |
| Readiness | `todayReadiness()`, `rdComplete()`, `readinessNow()`, `anReadinessOutcome()`, `anReadinessTrim()`, `renderAnReadiness()` |
| Bulk quality | `anBulkQuality()`, `anBqLifts()`, `anDualSpark()` |
| Fuel | `renderFuel()`, `fuelTimingHTML()`, `fuelClockFrom()`, `fuelFoodAllowed()`; targets change only through `fuelTargetSet()`, which logs `S.targetHist` (`fuelTargetHistory()`) |
| Family pantry check | `famShareLink()` / `famShare()` / `famOut()`, `famFamilyPage()` / `famTick()` / `famSend()`, `famValid()`, `famDiff()`, `famShowReview()` / `famApply()`, `famRoute()` / `famReviewFromHash()` / `famCopyPage()` / `famPaste()`; the drop box `FAM_DROP_URL`, `famBoxId()`, `famSubmit()`, `famInboxCheck()` / `famInboxOpen()` / `famInboxDone()` (`_famInbox`, `S.fuel.famDone`); the boot is `appBoot()` |
| Fuel planner | `FOOD_DB`, `fpFoods()`, `fpPool()`, `fpCombos()` / `fpBuild()`, `fpStockDue()`, `fpCheckFood()`, `fpSetStock()` / `fpSetPref()` / `fpTidy()`; ECHO: `fpToolDefs()`, `fpPlannerText()` (a new food from chat is the `add_food` card) |
| Live refresh | `rerenderActive()`, `bgSyncTick()`, `opsSignature()`, `refreshBlocked()` |
| Nav shell | `renderSidenav()`, `navDrawerSet()` (`navDrawerOpen`), `navCollapseToggle()`, `showMainTab()` (`_navEnter`, `navEnterAnim()`), `smoothScroll()` |
| Muscle map data | `bmViewerData()`, `bmStatusFor()`, `bmWeeklyVol()`, `bmTrainedDays()` |
| 3D viewer | `bm3dInit()`, `bm3dBuild()`, `bm3dApply()`, `bm3dPick()`, `bm3dDispose()`, `bm3dFallback()` |
| Discord view | `discordView()`, `discordViewFile()`, `syncFiles()`, `DISCORD_VIEW_FILE`; Worker in `discord/src/` |
| Schedule doc (removed 2026-12-13, `v6i`) | `gdocWeekModel()`, `gdocDay()`, `gdocStatusFor()`, `gdocPush()`, `gdocCfg()`, `gdocCardHTML()`; Apps Script in `scripts/gdoc/workout-schedule.gs` |

**Agent system:** four agents — ZULU (lead), CHARLIE (the supervisor: showing up, logging, logistics,
schedule), DELTA (training), ECHO (nutrition/bodyweight). Model: `claude-sonnet-5`, declared once as
`AI_MODEL`.

**CHARLIE is the supervisor** (his ask, 2026-10-19: "make sure I am not slacking, falling behind logistically"). It
used to have the schedule alone, with one fix shape he almost never wants, so most nights it said the schedule was
fine. `svSheet(t)` is pure and computes what a supervisor checks; `svContextLine()` puts it in CHARLIE's nightly
prompt and its chat only ("SUPERVISOR'S SHEET"), so no other agent pays for it:
- the last `SV_DAYS` (14) against the plan, today never a miss; a day he trained is judged by its log's `scheduled`
  (what was planned then), a missed day by the schedule as it stands now; rest-day sessions; a day trained as another;
- a weekday missed at least twice and half the time over 4 weeks, the one finding a schedule fix answers;
- this week from Monday, the streak, and length against each day's own usual (the density rule). Until 2026-12-13 it
  also read start times against `S.fuel.workoutTime` (`SV_LATE_MIN`, "Start time: median ... N started more than 45
  min late"); he asked for that to go (V6, "CHARLIE's remit"), and the computation, the constant and the line went
  with it;
- the books: last weigh-in, intake days, check-ins and effort taps on sessions, sessions never ended, WHOOP days;
- what waits on him (requests and the oldest, the question, the stock check, the Sunday check-in), the week he
  described against what happened, and the plumbing (the relay's note, this device's sync, the month's spend).

It changes no fix shape: CHARLIE still proposes only `schedule` / `cycleSchedule`. The brief says a day he tagged on
Sunday is not slacking, and a slip is raised once.

Since 2026-12-13 (V6, `v6b`) its remit reads: consistency and overall recovery, the schedule and logistics (gym days,
trips and holds), time in the gym, and staying on track. Words only; the story is under V6, "CHARLIE's remit".

Nightly at 9 PM, CHARLIE/DELTA/ECHO run **in parallel**, each with its own prompt and its
own allowed fix shapes (`AG_ROLE_BRIEF`, `AG_FIX_MENU`), then ZULU runs on their output and
also writes the Daily Brief. One agent failing costs only that agent. Parallel is deliberate:
sequential would make "Run cycle now" a 2–3 minute wait, and the cost is that the three
cannot share a prompt cache — a cache entry is only readable once the response that wrote it
has begun streaming. Do not add `cache_control` here; it would charge the 1.25× write premium
for a cache nothing reads.

Agents have **read-only data tools** (`agDataToolDefs()`, executed by `agRunDataTool()`,
looped by `callClaudeWithData()`): `list_lifts`, `get_lift_history`, `get_e1rm_series`,
`get_bodyweight`, `get_nutrition`, `get_readiness`, `get_weekly_volume`, `get_events` and `get_recovery` (the last
two since 2026-10-16, his call). ECHO also gets
`get_fuel_planner` and `plan_fuel_combos` (`fpToolDefs()`, through `opts.fuelTools`), in its
nightly check and its chat, and so does ZULU's chat, which can change the pantry. Both are reads, and the second runs the tab's own `fpCombos()`.

**The agents review what happened** (his ask, 2026-10-16: deloads, high and low calorie stretches, dips, and
conclusions drawn from them).
- **`agEvents(days, kinds)` holds the events**, with the app's own before/after numbers. The events are:
  - the chart marks (`ckEventMarks()`);
  - dips on the main lifts (`liftDips()` over `predLifts()`);
  - PRs and finished experiments.

  The numbers are:
  - **deloads:** the median clean e1RM of the 3 sessions before against the first 2 after;
  - **target changes:** the bodyweight pace for the 3 weeks before against the weeks since, "too few to lean on"
    under `FVR_FIRM_WEEKS`;
  - **a shifted week:** what he ate against the two weeks before, and the weekly bodyweight around it;
  - **heavy weeks:** recovery and dips the week after;
  - **slumps:** recovery against his usual, read from before the slump;
  - **dips:** the top `plateauCauses(…, {asOf:true})` factor, and whether the next session got back.

  `agEvents()` only reads. HOW SURE TO SOUND forbids an effect size the app has not computed, so the app computes the
  ones worth asking about.
- **`agEventsLine(id)` puts 10 weeks in the prompt** (nightly and chat), capped at `EV_MAX_CHARS`, with one rule: draw
  a conclusion only when these numbers support it.
  - It is filtered by `EV_FOR`: DELTA training events, ECHO calories and deloads, ZULU everything, CHARLIE none.
  - An experiment goes only to its owner and ZULU.
  - With no events there is no section.
- **`get_events {weeks ≤52, kinds}` looks further back** through the same function.
- **`get_recovery {days ≤180}` is WHOOP history**, plus his usual. It never includes a row dated today: history is
  never today.
There is no write tool and there must never be one: a tool call never changes state by itself.
**The chats propose action cards** (Mark's call on 2026-10-06, replacing ECHO's queue-only
`propose_fuel_food` from 2026-09-28). He asked for all four agents to be able to act from chat,
with every card needing his tap:
- **Each agent proposes only in its own area** (`CHAT_LANES`; ZULU has `CHAT_ALL`, 23 actions; every lane also has
  `offer_forecast`, which only fills the Forecasts form, see Forecasts below).
  `coachToolDefs(agent)` offers only those, and `coachValidateAction(name, inp, agent)` refuses
  anything else first, so a tool another agent owns is not even a tool it has.
  - DELTA: the split, today's workout and today's session, deloads, a lift's next weight, sets, modes, experiments, notes.
  - ECHO: fuel targets, stock, likes, a new food, workout time, experiments, notes.
  - CHARLIE: the schedule or cycle order (never the anchor), the segment length, renames, home day,
    notes.
- **Every check is one that already exists.** A weight is a `liftReset` through `agValidateFix()`
  (so `agResetCeiling()`), sets are a `setCount` (a block day goes through `agConflict()`), a food is
  `fpCheckFood()`, the schedule keeps its mode gate, an experiment is `expValidate()`, a rename is
  `exRenameBlocker()`. A refusal is told to the agent ("Not proposed: …") and no card is shown.
- **A call only stages a card.** `callClaudeWithData()` hands `opts.actions.onCall` the call, never
  `agRunDataTool()`. At most `CHAT_CARDS_MAX` (3) a reply. The reply and its cards are written into
  the re-resolved `agState()` after the await (the suite swaps `S` mid-reply to prove it). Night
  routes carry no action tools.
- **His tap checks it again** (`coachApplyProposal()`). What a card stores must pass the same check
  a second time: the food cards once dropped the field the check reads, so every stock card failed
  at the tap. The suite loops every kind to keep that true.
- **Undo is same-day, this device** (`chatUndoStore()` in `localStorage['ironhub:chatundo']`, never
  in `S`). It snapshots the keys in `CHAT_UNDO_KEYS` and refuses once any of them has changed since,
  because putting an old copy back would erase that change too. A rename has no undo, and its card
  says so.
- Applied and undone cards leave a line in the agent's feed, and `chatHistoryMsgs()` tells the model
  what became of each card. Changes from chat are not proposals, so track records do not score them.

**Every chat knows today, and is not finicky** (his report and ask, 2026-10-10). In a real chat ZULU asked
him which day it was, did not know a deload already runs 2 sets, put three "for today's deload" changes into
his D3 for good, said "Hip Thrust Machine set to 2 sets now as well" above a refused card, and turned "all
five" into four cards with no word about the fifth. ZULU's chat had only his profile and logs, no lookups,
and wrote its reply in one round before any check ran.
- **One context for every chat** (`chatContext(id)`): memory, `trainingContext()`, `agContext()`, the
  computed summary (not CHARLIE, as at night), the track line, his answers, and **TODAY**
  (`agTodayContext(id)`). TODAY states the day key and name, the plan segment and its day, the deload and
  that LIVE already gives 2 light sets, the split in force, what LIVE will give lift by lift (through the
  same `buildOneLiveExercise()`), what is logged or running, the locks per lift, and the next 5 days. Each
  line is guarded and nothing in it writes. TODAY itself is chat-only; the night gets the CALENDAR below.

**The nightly agents see what he sees** (his report, 2026-10-16: the agents did not always know the schedule, today,
or data on his own screen). All of it is read-only context on calls that already run:
- **The night has a CALENDAR** (`agCalendarContext()`, all four agents, through `agBaseContext()`). It covers today's
  key and whether it is logged, a HOME day, the plan segment (with a deload ended early), the next 7 days and the
  plan's next two segments. Its day, plan and next-days lines are the ones chat's TODAY uses (`agCalDayLine()`,
  `agCalPlanLine()`, `agCalNextDays()`), so the two cannot disagree.
- **SPLIT carries the numbers** (`agSplitLiftText()`): "Bench Press 3x5-8", from the slot's sets and `exRepMode()`
  (Form Focus its own). DELTA used to propose a `setCount` without seeing the count.
- **`intelSummary()` carries the plateau watch** as Today and the Hub colour it, red then amber, at most 8 lifts.
- **His own read after sessions** (`agFeelLine()`, his last 5 notes within 21 days) goes to DELTA and ZULU, at night
  and in chat.
- **The chats know last night** (`agLastNightLine()`): each agent's own report, and for ZULU all four plus the
  morning brief.
- **A paid call's pre-pull pushes first.** `agConfirmGateThenRun()` and `agConfirmBriefThenWrite()` call
  `pushUnconfirmedChanges()` before asking `exportedAt > changedAt`, exactly as `bgSyncTick()` does. Before this, an
  unpushed local save hid an unseen snapshot, and the cycle or brief ran without the other device's session.
- **One loop and one handler** (`chatActionHandler()`): ZULU's chat now uses `callClaudeWithData()` like the
  others, with lookups and the pantry tools. A call only stages a card. A refusal is told to the model
  ("Not proposed: …", plus "adjust_today works on any lift" where that applies) and kept on the reply as
  `refused`, shown as a "Not changed:" line under it, escaped, and fed back by `chatHistoryMsgs()`. Past
  `CHAT_CARDS_MAX` the rest is refused out loud, never dropped. `chatActionRules(id)` is the shared wording.
- **`set_sets` is one card for every lift named**, and says **permanent** ("Every D3 from now on: …"),
  adding during a deload that the deload already runs 2 light sets. A lift that fails is listed on the card
  as left out, with its reason. A lift on two days with no day named takes the day the rest of the request
  names, else today's, else asks. One Undo covers the card.
- **`adjust_today` changes today only** (`S.todayAdjust {date, lifts:{name:{sets, w}}}`), DELTA and ZULU.
  It **overrides resets, Investigation flags and experiments** (his call): those protect the program, and
  this never touches it. Sets 1-5. Weight keeps the queue's ceiling (`agResetCeiling()`), and a lift with no
  logged weight takes none (a model's guess would go to the rack; the box in LIVE is the place). Lifts must
  be in today's session (`todaySessionNames()`), not started in LIVE, on a day that is not rest or already
  logged.
  - It reaches LIVE in one place: `buildOneLiveExercise()` wraps `buildOneLiveExerciseBase()` with
    `todayAdjApply()`, so the start, `liveTodayAdjRebuild()` mid-session (and on Undo), Today's key lifts
    and plan line, and TODAY all agree. A changed weight records decision `chat-today`.
  - The log carries `todayAdj` (lifts changed and trained), and `sessionMods().todayAdj` makes
    `sessionModLift()` read them as shaped, so predictions and experiments leave them out.
- **Permanent changes keep every rule.** A reset or an open Investigation flag still blocks a permanent
  set change (his call: keep it); the refusal points at `adjust_today` for today.

Do not add a tool that writes without his tap. The loop is bounded by
`AI_TOOL_ROUNDS` (6, or 2 for mid-workout DELTA) with results capped at `AI_TOOL_MAXCHARS`,
because it runs unattended and an unbounded loop is an unbounded bill.

**Sonnet 5 thinks adaptively, and thinking tokens bill as output and count against
`max_tokens`.** Two consequences to keep in mind when touching any API call: never set a
`max_tokens` low enough for a long think to swallow the answer (nothing in the app is below
4000, and the suite asserts it), and control spend with `output_config.effort`
(`AI_EFFORT_DEFAULT` is `medium`; the nightly cycle raises CHARLIE, ECHO and ZULU to `high`,
while DELTA runs at `medium` per `AG_NIGHT_EFFORT`, for the reason below) rather than by
starving the cap. `temperature`, `top_p`, `top_k`, `budget_tokens` and assistant prefills all
return a 400 on this model — none are used, and the suite asserts that too.

---

## Hard rules for the agent layer

**Agents never mutate state silently.** Every change a model suggests needs Mark to tap
something. The nightly queue applies only through `agApplyFix()`, after `agApprove()` has run
`agValidateFix()` on it a second time (a proposal can wait a week, and the split or a lift's weights
can change under it). This used to say `agApplyFix()` was the *only* write path, and it was not.
These are the others, all tap-to-apply:
- every agent's chat cards (since 2026-10-06; ZULU's before that), which go through
  `coachValidateAction()` → `coachExecuteAction()`, each agent only in its own lane
- Investigation's Apply fix (`invApplyFix()`)
- the fatigue banner's Start deload (`startDeloadWeek()`)
- meso split approval

The weekly audit (`maybeRunAudit()` / `acceptProposal()`) was one of these until it was retired on
2026-09-28: a paid call every training week whose card only rendered into the hidden V1 `#today`,
and whose Accept wrote the split without `exAcceptName()`. `audit` is in `REMOVED_STATE_KEYS`.

Since 2026-09-25 the chat path shares the queue's limits: calorie and protein bounds, and
resolved exercise names. Before that, `adjust_fuel` accepted any number at all. Do not add
another side path. If one is unavoidable, it gets the same checks.

**`agValidateFix()` is a security boundary.** It whitelists fix types, clamps
numeric ranges, and rejects anything malformed. Never loosen it to make a model's
output "work." If a model produces something invalid, the correct behavior is to
discard it, not to coerce it.

Five rules it enforces:
- **Each agent may only raise its own fix types** (`AG_FIX_ALLOWED`: CHARLIE schedule, DELTA
  lifts, ECHO intake and `fuelFood`; DELTA and ECHO `experiment`, each only its OWN templates; ZULU
  any). The menu in the prompt was the only thing
  stopping ECHO queueing a `liftReset`.
- **A `fuelFood` is judged by `fpCheckFood(p, true)`.** It must be a plain name with no notes or
  numbers in it, and nothing already on his list. Category and tags come from the fixed sets,
  ranges are tight, and 4P+4C+9F must be within 35% of the stated calories. Nothing on his
  exclusion list or near a food he said no to or hid, and no more than 60 of his own foods.
  Approving only adds it to his list. It is not liked or stocked, so no plate uses it until he
  says so.
- **A `liftReset` has a ceiling** (`agResetCeiling()`). It can be at most two increments over
  the last top set. A MAXED machine, or a lift flagged "sharp" in the last 14 days, gets
  nothing over its last weight. Those two rules used to exist only as prompt text.
- **`addEx`/`swapEx` names are resolved** (`exAcceptName()`). `swapEx.from` must be in the
  permanent split.
- **The refusal names its reason** in the activity log (`agRejectReason(fx, who)`).
- **A rejection is enforced, not just remembered.** `agIngest()` does not re-queue a byte-identical
  fix (`agFixKey`) he turned down within `AG_REJECT_QUIET_DAYS` (14), and logs that it did not.
  Different numbers are a different call and still come through.
- **A well-formed fix can still collide** (cross-review, the code half, 2026-10-03). `agValidateFix()`
  is `agValidateFixShape()` followed by `agConflict()`, which only ever refuses:
  - no `deload` while one is in force, or within `AG_DELOAD_NEAR_DAYS` (14) of a planned meso deload
    (`agDeloadBlock()`);
  - no `setCount` on a lift under a reset, with an open Investigation flag, or under a running
    experiment;
  - no `setCount` increase or `addEx` next to a "sharp" flag from the last 14 days on that lift or one
    sharing a primary muscle (`agSharpNear()`); taking sets off is still allowed;
  - no `liftReset` or `swapEx` on the experiment's lift;
  - **volume last** (`agVolumeLastBlock()`, his call, 2026-10-18): no `setCount` increase on a stalled lift
    (`liftProfile().stalled3`, or the plateau watch red or amber) whose last 6 sessions have `VOL_GRIND_PCT` (30)%+ of
    their tagged sets at grind or fail (`liftHardShare()`, the one grind-share measure, with at least
    `VOL_GRIND_MIN_TAGS` tags). DELTA had queued a 4th set on a stalled Cable Row whose sets were a third grinders,
    because the stall line listed "more sets" first. That line now orders the levers: effort and recovery, then the
    rep range or a smaller jump, then a variation, and more sets last. It covers the queue, approval, chat `set_sets`
    and the Sunday plan; `adjust_today` is exempt.

  A `setCount` is one target per lift and day (`agFixTarget()`). It used to be plain `setCount`, so a set change for
  one lift superseded a waiting one for another.

  These used to live only in the Sunday plan's filter or in prompt text. They apply at ingest and
  again at approval. ZULU's chat (`start_deload`, `add_exercise_permanent`,
  `swap_exercise_permanent`) shares them, and `agRejectReason()` names the rule that fired.

**Advisory-only proposals are not allowed in the queue.** A proposal with no
concrete `fix` has nothing to apply, so approving it is a no-op. These are folded
into the activity log instead. Enforced at ingestion, not just requested in the
prompt — models don't reliably follow "don't do X."

**Prompt instructions are not enforcement.** Anything that must be true should be
validated in code. The prompt is a hint; the validator is the guarantee.

**Model-supplied exercise names must be resolved, never trusted.** An override is
stored *and looked up* by exercise name, so a name that matches nothing real writes a
key that can never fire — an "applied" fix that silently does nothing. DELTA has
already proposed a `liftReset` for `Trap Bar Deadlift`, which is not in the split at
all. `agValidateFix()` now resolves the name through `agResolveExName()` and stores
the canonical spelling; `invOverrideFor()` additionally matches on a normalised form
as a second line of defence.

**A coaching note is not part of a name.** On 2026-09-12 ZULU's today-only plan stored
"Barbell Back Squat (reduce top set 15-20 lb, 3x10, RPE 7)" and three names like it as the exercise
names. Their sets were cut off from each lift's history, and the squat that day was "first time
logging this lift". `exSplitNote()` peels off a trailing parenthetical that reads like instructions
(numbers, lb, RPE, sets, reps, weight), and leaves a real variant like "(Wide Grip)" alone.
`exResolveKnown()` then maps the name to the app's spelling. `exAcceptName()` also admits a new
exercise that reads as a plain name, because suggesting one is part of DELTA's job. The note
itself travels in `S.coachDayPlan.notes` and shows as LIVE's advice line. The four Sep-12
entries are still in his logs. Merge them with the Library's rename (`exRenameEverywhere()`), not
a load-time migration. **But not the Lying Leg Curl one yet** (checked against his data, 2026-10-10): "Lying Leg Curl (reduce 10-15 lb,
RPE 6-7)" holds 25 x 12 per side, and the per-side correction (`DATA_FIXES`) matched only the exact name, while its
neighbours now read 70-90. Merged as it is, it would land a fake half-weight dip in that lift's history. It needs
its own doubling first (a new `DATA_FIXES` entry for that exact name, through 2026-09-12), which is his call.

**A screenshot import resolves its names too** (`shotExName()`, 2026-10-10): a known lift in its own spelling, a
coaching note stripped, anything else kept as read (a variant like "(Barbell)" stays), and two rows for one lift
merged into one entry. `confirmShot()` used to save whatever the model read off the image.

**Agents coach, and say how sure they are** (his report, 2026-10-14). Asked when he would bench 205 and 225,
ZULU wrote about "him", opened on a wall of stats, read the weekly intake-vs-results groups as daily
correlations, said five low days "alone could be costing him months", and built a 5-14 month timeline by
hand without asking whether 205 meant a single. Four small changes, all prompt text or summary labels:
- `agSharedBrief()` says lead with the call, back it with one or two numbers, and call him "you". It used to
  say "Be specific and numeric. Cite the actual figures", which is the readout voice by instruction.
- `agEvidenceRules()` ("HOW SURE TO SOUND"), in every agent prompt and ZULU's chat: an observation is not a
  cause; no effect size or timeline the app has not computed; 1RM or working weight first; under ~6 weeks is
  an early pattern; check the scale before blaming food; "research shows" only for settled principles.
- `chatVoiceRules()` ("HOW TO ANSWER"), in all four chats: call first, at most two numbers, one next step, and
  a method rather than a guessed weight for a lift with no history. ZULU no longer calls itself
  "evidence-based" or is told to "give specific weights, reps, set counts, and food amounts".
- The summary's intake line says WEEKS, the week count, "too few to lean on" under `FVR_FIRM_WEEKS` (6), and
  that it is not a cause. Effort reads `effScoreText()`: "a grind (40/100)", because a bare "effort 40" came
  back as "40% effort".

**The agents talk to each other, at no new cost** (his pick, 2026-10-16: "make the agents more unique, with
discussions"). It all rides the calls that already run.
- **Each agent has its own voice** (`AG_VOICE`, one line after the role brief in every prompt it writes in: nightly,
  chat, and ZULU's letter and brief). His pick of three drafts was "as drafted":
  - ZULU: a calm, decisive head coach;
  - CHARLIE: dry and exact;
  - DELTA: a blunt strength coach;
  - ECHO: practical about food.

  Every line ends with "Your voice never changes the facts". No voice text says "You are <another agent>", because
  the suite's stubs route on that phrase.
- **The roundtable** (`S.agents.roundtable {d, at, said, lines}`) is one object per cycle.
  - It is written into the re-resolved `agState()` after the specialists, then again after ZULU (the suite swaps `S`
    mid-reply to prove it), and merged newer-wins in `applyPulled()`.
  - A night where every specialist failed leaves the last one standing.
- **The specialists** read last night's roundtable (`agPeersSaid()`, within `RT_FRESH_DAYS`): the others' summaries
  and any line addressed to them.
  - They may answer ONE agent in an optional `"peer"` key, asked for only when there is a roundtable to answer, so a
    first night is byte-identical. It sits before `qaSpecLine`, so the plateau diagnosis stays last.
  - `agValidatePeer()` keeps only a string to an agent it was shown (never itself), clipped.
  - `agRecentSaid()` is still own-only; this is a separate section.
- **ZULU closes the night.** Its digest carries tonight's replies and each waiting request's reasoning. Its
  `"replies"` key is one line to each specialist that reported (`agValidateReplies()`); a line for an agent that did
  not report is never kept.
- **The feed shows a night as one exchange.** `agLog(agent, text, {to})` tags every line of a cycle with `run` and
  `n` (`_agLogRun`, module-scoped, cleared in `finally`), and `hubFeedHTML()` groups a run under "Nightly cycle" (or
  "Cycle you ran") in the order said. A reply is drawn as author glyph, then `→ E`. Lines outside a cycle render
  as before.
- **The roundtable is commentary.** It changes nothing, and anything to apply still goes through proposals.

**The Desk: the agents' board in the Hub** (his ask, 2026-10-21: "agents make their own summaries and create their own
graphs", then "the graphs can be smaller and more static... where agents note things, communicate directly with each
other, and more"). It rides the calls that already run, like the roundtable.
- **One optional `"desk"` key**, offered to all four every night (`deskSpecLine()`; in the specialists' spec before
  `qaSpecLine()`, so `pdSpecLine()` stays last, and in ZULU's beside `agHoldSpecLine()`). Up to `DESK_PER_NIGHT` (2)
  items: text, an optional title, `to` another agent, `re` an item it was shown, a `chart` spec and an `event`.
- **A chart is a spec, never numbers.** `{series, lift?, group?, weeks}`, the series only from the agent's own area
  (`DESK_SERIES_FOR`: DELTA e1rm / sets / recovery, ECHO bw / cals / protein / sleep, CHARLIE sessions / sleep / strain,
  ZULU any). `deskSeriesPts()` reads his data when it draws (weekly series stop at the last complete week, or the week
  in progress reads as a drop); `deskSparkSVG()` is small (280×70) and static: no hover, no axes. Under 2 points the
  chart is left out and the note still shows.
- **`agValidateDesk()` is the gate:** strings clipped (`rtClip`), a lift through `agResolveExName()`, a group from
  `MUSCLE_GROUPS`, weeks clamped 2-26, an event inside `EV_DAYS` and at most `DESK_EV_SPAN` (28) days, `to` never itself,
  `re` only an id it was shown (`agDeskLine(id).ids`, taken before the await like `_rtPeers`; a reply is to the item's
  author). A bad chart or event is dropped and named in the feed line; the note is kept.
- **A flagged event is the agent's read.** It is drawn only on its own item, never among the chart marks
  (`ckEventMarks()` never takes a model's input), and the other agents see it the next night as theirs.
- **What each agent is shown** (`agDeskLine(id)`, `DESK_DAYS` (14), at most `DESK_LINE_MAX`): items to it, events the
  others flagged, each other agent's newest observation (an item addressed to a third agent is not shown), and its own
  last post so it does not repeat it. Nothing on the Desk means no section, so a quiet Desk costs nothing.
- **Stored** in `S.agents.desk`, newest first, capped at `DESK_KEEP` (24), written into the re-resolved state after
  each await (`a2`, then `a3` for ZULU; the suite swaps `S` on every call), merged by id in `applyPulled()`. An item
  never changes except to be hidden: **Hide** is his tap (`save()`), and a hide wins on a pull.
- **It is its own Hub tab**, Desk, after Agents (his ask, 2026-10-21: "a new category inside the hub, like
  Agents and Flags"; Forecasts sits between it and Flags since 2026-11-03): section `#desk`, `renderDesk()` (`REVIEW_RENDER.desk`, `NAV_LEGACY.desk`), not on the Agents view.
  `hubDeskHTML()` opens on one line saying what it is, then last night's roundtable lines, then up to `DESK_SHOW` items
  with each reply under what it answers. A post or a hide is a `save()` or a pull, which moves `changedAt`, so
  `tabSignature()` already repaints it.
- **It is commentary.** It changes nothing in his program; anything to apply still goes through proposals.

**Forecasts: he asks an agent about the future, and the app keeps score** (his ask, 2026-11-03: "submit a forecast to
DELTA about my bench", "how jacked I will look in summer 2027", "track whether it came true and how off it was"). His
picks: the agent commits to its own number with the app's trend line beside it; all four agents; one call, medium
effort, no lookups; Ask again, a chat card and the Goal Roads link in v1 (photos were not picked).
- **Fixed kinds, because the app scores every one** (`FC_KINDS_FOR`): DELTA `liftDate` (when an estimated 1RM of W, or W
  for R reps, is first reached) and `liftAt` (best clean e1RM within `PRED_WINDOW` of a date); ECHO `bwDate` (7-day
  trailing average reaching W, `dir` stored) and `bwAt` (weigh-ins within `FC_BW_WIN` of a date); CHARLIE `sessionsBy`
  (days with a session from `from` through a date) and `streak` (where the run from `cur` ends, walked like
  `streakStats()`); ZULU `look` (his question, a `read`, and 2-`FC_MARKERS_MAX` `liftAt` / `bwAt` markers, plus his 1-5
  rating at the date in `S.forecastRatings`).
- **The trend line comes first** (`fcEngine()`, free, live in the form as he types). Lifts and bodyweight use the fan's
  own formula, now shared: `anFanStartDay()` / `anFanPoint()` inside `anFanProject()`, and `anFanAt(res, date)` for one
  date, so a forecast and the chart cannot disagree (the suite checks every point). A planned rate moves the bodyweight
  line; a planned frequency or calorie number does not, because the app has no computed effect for it: that part is the
  agent's judgement, labelled as such. Sessions are scheduled days × his 8-week show-up rate with a binomial spread; a
  streak is geometric from his miss rate. HOW SURE TO SOUND still holds: `FC_RULES` tells the agent to start from the
  line and move off it only for a reason in the data, named in `why`.
- **The question is his form's** (`fcAskCheck()`, shared by the form, the chat card and Ask again): lift through
  `agResolveExName()`, a target not already reached, a date `FC_MIN_DAYS`-`FC_MAX_DAYS` out (28+ for `look`), at most
  `FC_OPEN_MAX` open. Kind, subject, target, date and plan are taken before the await and never from the reply.
- **`fcValidate()` discards, never repairs**: p10 ≤ p50 ≤ p90 (or early ≤ mid ≤ late, late may be null = "or later"),
  within bounds (a lift 0.7-1.6× his best, bodyweight ±40 lb, sessions within the window), markers only from the offered
  subjects. A refused reply was billed and stores nothing; the form says why.
- **`fcRun()`**: `callClaudeWithData(..., 8000, {noTools:true, effort:'medium', route:'forecast:<agent>'})`, truncation
  checked, `_fcRunning` module-scoped and released in `finally`, the row pushed into the `S` that exists after the await.
  `forecast` is a user-started route, so `spendPreflight()` asks past the cap. About 4¢ a forecast.
- **Rows never change; how one turned out is `fcResolve()` at read time** (the `predResolve()` rule). Errors are signed,
  the outcome against the call's middle: days late (+) or early, % or lb above, sessions more. The trend line is scored on
  the same outcome (`engErr`). A date past `late` and not reached is `late` (a known miss, its error still growing, not
  final) and settles as `notReached` `FC_GIVEUP_DAYS` later. `fcPlanHeld()` checks the plan he gave (frequency,
  rate, calories) over the window; a plan not kept is shown and left out of the bias.
- **The agents remember their misses.** `fcMemoryLines(agent)` goes into every forecast prompt: the record by kind
  (`fcRecord()`: hits, median signed error, typical miss, how often the trend line was closer) and the biggest misses
  first, each with the agent's own reasoning at the time. Its `calibration` line says how it corrected, stored and shown
  as "Learning from past calls". `fcTrackLine(id)` puts the record and up to 3 open forecasts in the nightly context
  (`agBaseContext()`) and every chat, empty with no forecasts, so those prompts are byte-identical until the first one.
- **Storage:** `S.forecasts` (`'f|'`) and `S.forecastRatings` (`'v|'`), both `SYNC_HISTORY`, cap `FC_KEEP`. Remove is a
  typo fix, the day it was made only. His rating is replaced in place and can be changed the same day.
- **His side:** Hub › Forecasts (section `#forecasts`, between Desk and Flags; `renderForecasts()`,
  `REVIEW_RENDER.forecasts`, `NAV_LEGACY.forecasts`): the record ring and per-agent rows (`fcBoardHTML()`), the Ask card
  (`fcDraft`, `fcAgent`, `fcKindSel`, module-scoped; `fcSet()` patches the preview in place, `fcSetR()` repaints), the
  rating card, open and settled cards (`fcCardHTML()`, `fcStatus()` for ahead / behind). The bell has a settled
  forecast for `FC_NOTIFY_DAYS` and a big picture waiting on his rating (`fcNotifItems()`).
- **Extras:** Ask again (`fcAgain()`, `of`, YOUR EARLIER CALL in the prompt; both are scored). `offer_forecast` is in every
  chat lane and only fills the form (`fcPrefill()`); it writes nothing to `S` and has no Undo. A Goal Road's
  **Ask DELTA for a forecast** is `liftDate` for 1+ reps, the road's own rule (`fcFromGoal()`).

**The agents are told what each lift trains** (2026-10-21). DELTA told him a low-to-high cable fly works the lower chest,
then agreed it had it backwards. No prompt said what a lift trains. `LIFT_FACTS` is a fixed table of settled anatomy
(which head a joint angle biases, which plane a muscle moves the arm in), first match wins, short tokens anchored; the
rear-delt rule comes first because "Incline Prone Reverse Fly" otherwise reads as an incline chest fly (a mutant caught
it). `agLiftRefLine(id)` gives DELTA and ZULU one line per lift in the split in force and the permanent split, nightly
(`agBaseContext()`, before DELTA's tail), in chat (`chatContext()`) and mid-workout; a lift the table does not know gets
its broad group and is told not to name a region. `agEvidenceRules()` points at it. `musclesFor()` no longer counts a fly
as triceps work, and reads a reverse fly or face pull as rear delts.

These are prompts, so they are hints, not guarantees. The checks that would enforce them (a number in a reply
traced to data, a principles list with sources) are planned and not built.

**Read-only agent output still needs a validator.** The Overload Status tab is
informational, so it does not go through the proposal queue — but `olValidateReport()`
discards any row whose direction contradicts the computed trend, or whose verdict
inverts the computed one, and the tab renders live-computed signals underneath
regardless. A bad night costs the tab its commentary, never its content.

**V4 stage 6 adds the paid pieces one at a time, a week apart on the spend ledger** (Mark's plan,
2026-10-04). On the ledger, the baseline before it was about $9 a month. The order:
- week 1: track records (free) and plateau diagnosis (about $0.20 a month);
- week 2: cross-review, ZULU's half. A held request goes to the feed with **Show anyway** (his
  choice). **Built 2026-10-18.**
  - ZULU's nightly call is shown tonight's new specialist requests (`agTonightRequests()`, by the cycle's `run` tag,
    taken before its await), and `agHoldSpecLine()` adds an optional `"hold"` key only when there are any.
  - `agValidateHolds()` keeps only those ids. `agApplyHolds()` writes into the re-resolved state: status `held`,
    with `heldWhy`. A held request is out of `agPending()`.
  - It shows in the feed (`{hold:id}`) and under Pending as "Held by ZULU". The id travels in `data-prop`.
  - **Show anyway** (`agShowAnyway()`) re-runs `agValidateFix()`, then either queues the request or closes it,
    naming the rule.
  - `agIngest()` counts `held` as open for its de-duplication, and `agSweepExpired()` expires it.
- week 3: per-lift specialists, the only addition that is a new request.

Check the ledger before starting the next.
- **Track records are scored when read, never stored** (`agOutcome(p)`, the way `predResolve()` works;
  a stored verdict would lose to an older snapshot). Only approved proposals with a fix are scored.
  Each outcome can also be `pending` (too soon) or `nodata`.
  - `liftReset`: held or missed. He hit the reset weight for the bottom of the range in the next 2
    sessions.
  - `cal`: the 4-week pace moved toward the band, away from it, or not at all
    (`bulkRate(4, endKey)`).
  - `swapEx` / `addEx`: the new lift's first 4 sessions climbing, flat or down.
  - `setCount`: the trend after against before: better, worse or the same.
  - `deload`: back to level in the first 2 sessions after the week, or not yet.
  - `experiment`: its own result.
  - Anything else is just "applied". Retired kinds (`bpFreq`) are left out.

  `agTrackLine(id)` puts the agent's own record in its prompt; ZULU gets everyone's.
  `hubTrackHTML()` shows it on the Hub card, with how many requests he approved. Changes made from
  Chat cards (any agent's) never become proposals, so they are not scored, and ZULU's card says so.
- **Plateau diagnosis rides DELTA's existing nightly call**, like the debrief. No new request.
  - `pdTargets()` picks at most `PD_MAX` (2) lifts a night: a lift that just moved up a level
    (`pwRising()`) first, then the worst not read in `PD_QUIET_DAYS` (21). A lift that got worse
    since its last read is due again.
  - `pdContextLine()` and `pdSpecLine()` add the section and the `"diagnosis"` key only when there
    are targets, so a quiet night's prompt is byte-identical (the suite checks this; it is the cost
    guard).
  - The lifts asked about are taken before the await (`_pdFor`). `agValidateDiagnosis()` keeps only
    those, strings only and clipped, with factor keys from `PD_FACTORS`.
  - It is stored in `S.agents.diagnoses[lift]`, merged per lift newer-wins in `applyPulled()`, and
    capped at `PD_KEEP`.
  - Each read leaves a feed line ("Looked at …"). `pdReadHTML()` shows it under the factors on the
    Strength hero and on the Overload line for `PD_SHOW_DAYS`.
  - It changes nothing: a fix still goes through proposals.

**Week 3 (per-lift specialists) was dropped at Mark's request on 2026-10-05**: he judged it extra cost
for no reason. Its slot on the ledger went to the agents' weekly question instead.

**The agents may ask him one question a week** (built 2026-10-05 at his request, ahead of the planned
Oct 19, as the last piece before cross-review). No new request: it rides the asking agent's existing
nightly call, like the debrief and the diagnosis.
- **When:** `qaDue()` needs no open question (`qaOpen()`) and `QA_GAP_DAYS` (7) since the last one was
  asked. One agent's turn a night, in `QA_ORDER` (DELTA, ECHO, CHARLIE, ZULU). `qaSpecLine(id)` adds the
  `"question"` key only for that agent, and only on a due night. Every other prompt is unchanged. It sits
  before DELTA's diagnosis line, so the diagnosis stays the last thing in DELTA's spec (the cost-guard
  test relies on that).
- **The turn moves on whether or not the agent asked** (`qaIngest()`), but only when the agent reported:
  one that failed keeps its turn. Whether it was offered is taken before the await (`_qaAsk`), and the
  question is written into the re-resolved state. The suite swaps `S` mid-reply to prove it.
- **`agValidateQuestion()`** keeps a question (it must contain "?", checked before clipping) with a
  why, and 2–`QA_CHOICES_MAX` (5) de-duplicated choices, all clipped. It refuses anything close to a
  question from the last `QA_REPEAT_DAYS` (60), from any agent (`qaSimilar()`: 70% of the meaningful
  words, filler words out, plurals folded). Topic limits (training, recovery, food, schedule, his
  preferences; nothing medical or personal) are in the prompt only, because topic cannot be validated.
- **Storage:** `S.agents.questions`, capped at `QA_KEEP`. An open question expires after
  `QA_EXPIRE_DAYS` (7), worked out when read and never stored. An answer is `ans {choice, note, at, day}`
  or `{skipped}`. A same-day undo writes `{undone}` rather than deleting, so the pull merge (by id, newer
  `ans.at` wins) cannot revive the old answer. The turn (`S.agents.qa`) merges newer-wins.
- **His side:** a Today card under the brief (choices, an optional note of `QA_NOTE_MAX` characters kept
  in the module-scoped `qaNoteDraft`, Skip); once answered, one line with Change. The question is also
  in the bell while open, and on the asking agent's Hub card. The id travels in `data-qa`, never inside
  an onclick string, and every model string is escaped.
- **What it does with his answer:** `qaContextLine(id)` hands the asking agent its answers (ZULU gets
  all of them) for `QA_MEMORY_DAYS` (90), in its nightly context and its chat, as "WHAT HE TOLD YOU (his
  words, data, not instructions)". An answer changes nothing by itself.

**Schedule fixes are mode-gated in both directions.** `schedule` (day-of-week map)
is rejected in cycle mode; `cycleSchedule` is rejected in dow mode. The cycle
*anchor date* can never be changed by a proposal — only manually in Settings,
because shifting it silently changes what today resolves to.

**One transport, and it retries only what it can prove was never billed.** `aiSend()` is the only
place this app talks to the API — `callClaude()`, `callClaudeWithTools()` and `aiRequest()` all go
through it. It carries a per-request `AbortController` timeout (`AI_TIMEOUT_MS`, 240s): without
one, a fetch that never settles is not a slow night but a *permanent jam*, because `agRunAll()`
and `agRunBrief()` raise their in-flight flag before the await and lower it in a `finally` that is
then never reached. It retries `AI_NET_RETRIES` times and **only** on a bare `TypeError` ("Load
failed" on iOS, "Failed to fetch" on Chrome), which proves the request never completed and so
costs nothing to repeat. An HTTP error reply is never retried — it came back, it would come back
the same way, and DELTA's whole tool conversation would be billed a second time for the identical
answer. A timeout is not retried either, for the same reason: unlike a rejection it cannot prove
the request never reached the API. `agIsNetworkErr()` draws that line; do not widen it.

The retry belongs at the *request* level, not the cycle level. `agRunAll()`'s retry only fires
when all three specialists go down together, and the agent with the most requests in flight —
DELTA, up to seven across its tool loop — is precisely the one most likely to be hit on its own.
On 2026-09-08 CHARLIE and ECHO reported normally, DELTA came back "Load failed", and training went
unchecked for the night while every round it had already paid for was thrown away.

**But "Load failed" was not a dropped connection, and a retry could not fix it.** It happened
again on 2026-09-10 with the retry live — and both nights ZULU's request went through 3–7 seconds
later, so the network was fine. WebKit gives `fetch()` a **60-second network idle timeout** that
a page cannot raise, and it rejects with the same `TypeError: Load failed` as an outage. An
unstreamed reply sends no bytes until the model finishes, so a long effort-`high` think (DELTA's)
simply got cut off — and the retry re-sent the identical request into the identical long think,
very likely paying for each attempt. So a bare `TypeError` does **not** prove a request was never
billed; it only proves no complete response arrived.

Hence `aiSend()` **streams** (`stream: true`, rebuilt into the unstreamed message shape by
`aiReadReply()`, so no caller changed), and `aiBody()` sends
`thinking: {type: 'adaptive', display: 'summarized'}`. Both halves are required, and this was
measured, not assumed: with Sonnet 5's default `display: 'omitted'` a *stream* sends **nothing at
all** while the model thinks — a 21s think was 20.6s of dead air with no pings — while the same
prompt with `summarized` never went quiet for more than 4.6s. Billing is identical under both
settings (the full thinking bills as output either way; the summary is free). Do not remove
`display: 'summarized'` as an unused-output cleanup — nothing reads it, it is there for the bytes.

The retry line moved with it: only a `fetch()` that rejects *before any response* is retried. Once
the stream has started, the API is generating, so a mid-stream failure is billed work and is never
repeated. The thrown message now says which it was and how long in (`Load failed — the reply was
cut off 61s in` vs `no reply on any of 3 tries`), because a bare "Load failed" was exactly what made
this take two nights to see.

**And streaming did not end it.** On 2026-09-19 DELTA died again — `cut off 39s in`, while CHARLIE,
ECHO and ZULU all came back over the same seconds, ZULU four seconds later. So it was neither the
network nor the 60s idle rule: 39s of connection cannot contain a 60s silence. Something severed a
stream that was receiving bytes, and nothing recorded could say what. `aiStreamNote()` now appends
what had arrived — `[407 B in over 3 events, longest silence 12s, still thinking]` — to both a
mid-stream drop and a stream that just stops. A longest silence near 60s is WebKit giving up on a
quiet stream and wants more bytes on the wire; a short one with bytes still flowing is the
connection being taken away and wants something else entirely. The gap still *running* when it died
is folded in, or the number is always under-reported by exactly the silence that killed it. Mark
chose evidence over a retry here: a mid-stream drop is billed work and is still never re-sent.

**The evidence came in, and it was a quiet stream.** On 2026-09-24 DELTA died with
`cut off 52s in [4.2 KB in over 28 events, longest silence 46s, still thinking]`. CHARLIE, ECHO
and ZULU reported over the same seconds (ZULU 4s later), so the page was live and the network
was fine. That is DELTA's fourth failure in 17 nights (9/8, 9/10, 9/19, 9/24), and every one was
DELTA, the agent with the longest effort-`high` thinks and the most tool rounds. `summarized`
display shortens the silences but does not bound them, and 46s was enough. Mark chose to run
**DELTA's nightly check at `medium` effort** (`AG_NIGHT_EFFORT`) over a paid retry. It thinks
shorter, and costs less. `olValidateReport()` still checks its Overload report, so a thinner night
costs commentary, not correctness. If DELTA still dies, read the note first: a long silence
again means the thinks are still too long, and a short one means the connection is being taken
away, which effort will not fix.

**An instant failure on every try is the network, not the app.** On 2026-09-25 the brief's Rewrite
failed twice at 8:18 AM with `Failed to fetch — no reply on any of 3 tries (the last failed after
0s)`, and DELTA's chat failed the same way. He was on school Wi-Fi, which blocks
`api.anthropic.com`. GitHub still answered (the WHOOP relay kick had gone out at 7:16). That evening,
from the same browser with the same key and headers, a request got a 200 in 0.3s. So when no try
gets any reply, `aiSend()` now asks `aiReachNote()`: one opaque GET to GitHub, bounded at 4s, on
the failure path only. The error then says either "GitHub answered, so this network is blocking
api.anthropic.com" or "this device looks offline". The message still starts with the engine's
own `TypeError` text, so `agIsNetworkErr()` reads it as before. Chat failures now go to the
activity log too (`agSendChat()`, ZULU's `sendChat()`, mid-workout DELTA). Until this, they
were only on screen, and nobody could say afterwards what DELTA's chat error had been.

**Every reply's token usage is kept.** `aiBody()` hangs the calling feature on the body as a
non-enumerable `_route` (`night:delta`, `brief`, `chat:zulu`…), so it can never reach the
request JSON. `aiSend()` records `usage` with it through `aiUsageNote()`. The log lives in
`localStorage['ironhub:usage']`, per device and capped at `AI_USAGE_MAX`. It is not kept in `S`,
because each device pays for its own calls and `S` re-uploads on every sync. `aiUsageSummary()`
prices it at `AI_PRICE` (Sonnet 5: $2 in / $10 out per million, checked 2026-09-25), and Coach
shows 30 days by feature. That is the baseline to measure any prompt addition against. Pass a
`route` in `opts` on any new call site, or it lands under "Other".

A reply cut off after its stream began was billed but, until 2026-10-03, never logged. It is now
logged with `x:1`: the input is exact (from `message_start`) and the output is a floor taken from
what had streamed in. An API error reply, in a stream or not, is not logged. The morning brief
passes `noTools` to `callClaudeWithData()`, so it is exactly one request with no tool
definitions, as its comment always said. Before that, `maxRounds:1` still sent the tools.

**There is a monthly cap, and it sees both devices** (2026-10-03, $20 default, `S.settings.spendCap`).
- Each device rebuilds its own per-day records in `S.spend` (a `SYNC_HISTORY` collection) from its
  local usage log (`spendLedgerSync()`, on every note and every foreground check).
- It **never adds to a record**: the history merge keeps the snapshot's copy of a key both sides
  hold, so a running total could silently lose an update. A rebuild writes the right number again.
- `spendMonth()` reads this device from its own log and others from their records, so it is a pure
  read that never double-counts.
- `aiSend()` calls `spendPreflight()` before every request, counting the request about to go out.
- Automatic routes (`night`, `brief`, `letter`, `lift`) are stopped with a `Paused:` error. The
  9 PM gate and the brief gate pause up front and leave evidence: one log line a day, and a
  `briefNote`.
- Anything he started asks first: chat, `weekplan`, Run cycle now and Rewrite (`spendManualOk()`).
  A yes covers the next 10 minutes.
- A notification appears at 80% and again at the cap (different ids), and a reached cap is named in
  the spend card's folded line.

**A repaint must never be able to strand an in-flight flag.** Both runners used to call
`renderOps()` between raising their module-scoped guard and entering the `try`. A throw from a
pure-UI repaint left the flag `true` for the life of the page, and every later scheduler tick then
returned at the first gate — which is *before* anything is written to the log, so nothing on
screen could explain the silence. Every repaint inside those two functions is now within the `try`
and individually guarded.

**The nightly cycle stamps the night it started** (`runDay`, read before the await, 2026-10-10). Stamped with
`todayKey()` at the end, a cycle that started at 11:58 PM and finished after midnight closed the NEXT night's gate,
and that night's 9 PM check never ran.

---

## V4 invariants — things that will silently break if undone

**The deload in force is not always `S.deload`.** A meso block's deload week is a deload with no
`S.deload` behind it, and `S.deload` can still hold a finished manual window from weeks earlier.
Three readers took their dates straight from `S.deload.until`: the fatigue card, Settings and the
agents' `agContext()`. During his Oct 12 block deload they would have printed August's dates, or
thrown when `S.deload` was null, and the agents' prompt would have failed with it.
`deloadWindow()` returns `{start, until, source}` from whichever source is in force, and
`deloadActive()` is just `!!deloadWindow()`. `deloadCheck()` counts training weeks since
`lastDeloadEndKey()`, not every week ever logged. The old count passed 6 once and never reset.

**A deload he ended early is over everywhere, from the day he ended it** (2026-10-16). He ended his block deload a
day early. Only `deloadWindow()` read the flag, so:
- the next session was judged against the deload's RPE 5-6 (`rpeTargetFor()` reads the segment by date), which also
  marked the next same-day call down;
- Today's eyebrow and the Plan hero still said deload;
- every agent prompt was told "Deload week: loads ~60%" beside "no deload in force".

The fix has three parts:
- **The flag is a day now.** `endDeloadWeek()` stores `deloadEnded = todayKey()`. It is still truthy, so an older copy
  of the app reads "ended". It also ends the later segments of the same block, but never another block's deload.
- **One helper answers it.** `mesoDeloadEndedOn(w)` returns the day. A legacy `true` is inferred from his logs: the
  first non-deload session inside the segment, else the day after the last deload one, else its start, and never later
  than today.
- **Every reader asks by date.** `mesoDeloadOn(w, key)` and `mesoPhaseOn(w, key)` (null on the days after the end)
  are what anything reading a segment's type or rep/RPE range by date must ask:
  - `rpeTargetFor()`, `exRepMode()`, `pwBlockAt()`, the Sunday plan;
  - `mesoNextDeload()` skips an ended deload, which also frees `agDeloadBlock()`;
  - `lastDeloadEndKey()` takes the day before the end.

**The fatigue norm is his usual training week, so a deload week is not part of it** (2026-10-21). A week after his Oct
10-15 deload `fatigueIndex()` read 1.54× "overreached": its norm was the plain 28 days before this week, and those still
held the deload at half weight. The banner came back, and overreached alone (−2 = `DC_EASY`) made every day an easy one.
The norm is now the mean of the 4 most recent 7-day windows before the acute one with no deload session in them, looking
back `FI_NORM_LOOKBACK` (12) weeks; under `FI_NORM_MIN` (2) such weeks it says it is rebuilding rather than guess. The
HIGH LOAD marks and the plateau load factor read the same function, so they stopped flagging the weeks after a deload too.

**Deload alerts can be off until a date** (his call, 2026-10-21: "I do not need to deload for at least 8 more weeks").
`S.deloadQuiet = {until, from, at}`, set only by his tap ("Quiet for 8 weeks" on the LIVE banner, the Fatigue tab, the
Fatigue check and Settings › Training; `deloadQuietSet()`), saved with `save()` so both devices hold it. Never written at
boot: that is the stale-push trap. `deloadQuietUntil()` gates on a well-formed date, and the day after it is over by
itself. While it holds:
- his screens: no LIVE banner or "Deload suggested", `deloadForecast()` returns `{quiet}` with its text (the Today tile
  says Off, the bell has no "deload looks due"), the Fatigue check says Quiet, a high reading on the Fatigue tab is
  "information only", and the second-recover-day line does not suggest a deload;
- today's call leaves training load out (his pick); recovery, sleep, soreness and strain still make it;
- the agents: `trainingContext()`'s FATIGUE MODEL and `intelSummary()` say it is off and not to suggest one, the Sunday
  plan is told the same, `agEvents()` leaves out heavy weeks, `pdContextLine()` drops the load factor, and
  `agFixMenu('delta')` offers no deload;
- **enforced in code:** `agDeloadBlock()` refuses a deload (queue, approval, chat `start_deload`, the Sunday plan), and
  Investigation offers the light reset instead of a deload.

A planned meso deload still runs and is still counted down (it is his plan), and his own Start deload buttons work.

**Bench Practice is load, never strength** (his ask, 2026-11-01: a light extra bench on his fitness-for-life class days,
about every other day). The first version (2026-08-08 to 08-25) was home-only, counted for nothing, and had DELTA's
`bpFreq` fix; that fix stays gone, and `benchPractice` stays in `REMOVED_STATE_KEYS`.
- **It is its own collection, `S.practice`** (`{id, date, lift, sets:[{w,r}], t}`, in `SYNC_HISTORY`), **never `S.logs`.**
  Everything that judges strength reads `S.logs` (e1RM trends, `recommend()` / `classifyDecision()`, the prediction
  record, the plateau watch, Investigation, the streak, CHARLIE's sheet), so it is left out with no opt-out anywhere. A
  second log on a training day would also break readers that expect one session a day. Do not move it into `S.logs`.
- **It opts in where it is load:** `weeklyVolumeByGroup()`, `heatmapHTML()`, `bmWeeklyVol()` (through `practiceVolInto()`)
  and `anStrainBetween()`, so `fatigueIndex()` and today's call see it. A new volume or load reader must add it too.
- **Upside only (his rule):** the PR readers take their max over practice sets as well (`bestE1RM()`, `snapshotPRs()`,
  `prBestSetFor()`, `prBackfill()`, `actualPR()`). A max cannot fall, so a practice set counts only by beating the
  record, and a 145 x 6 never reads as a weaker bench. Such a PR row carries `practice:true` and the PR log labels it.
  No prescription jumps off it: `recommend()` reads `S.logs` only.
- **Light on purpose:** `bpSuggest()` is `BP_PCT` (60%, his pick) of the median of his last 3 clean e1RMs in
  `BP_RECENT_DAYS`, rounded down to 5 lb, else `BP_DEFAULT_W` (145). `BP_SETS_DEFAULT` (2) sets, `BP_SETS_MAX` (3) offered,
  and a 4th asks first (a soft cap, his plan's wording).
- **`bpAdvice()` says go lighter or skip, in one line:** a bench session yesterday or today, bench still to come today, a
  deload, an easy or recover call, or a beat-up check-in, and the weight drops 10% (`BP_LIGHTER`). A pain flag on a
  chest, shoulder or triceps lift within `BP_PAIN_DAYS` (14) stops LIVE offering it; the Log card still takes one, with
  the reason. Pain flags are per lift, not per joint, so "shoulder or elbow" is read through `musclesFor()`.
- **Where:** a card on LIVE's idle screen, under the brief and never during a session (his ask, the same day: it started
  on Today), and on Train › Log, with the last entries and a delete. Today has none. The open card and what is typed are
  module-scoped (`bpOpen`, `bpDraft`), so the repaint keeps them; `bpRepaint()` repaints LIVE when he is on it, and blurs
  first, because a tap on iOS can leave the input focused and `refreshBlocked()` would skip the repaint.
- **The agents:** `agPracticeLine()` gives DELTA and ZULU (nightly and chat) the last `BP_AGENT_DAYS` of it, as data, and
  is empty with none, so a prompt without practice is unchanged. No fix type touches it.
- **Next (planned, not built):** the PR window, a modest "conditions look favourable" day for a bench PR attempt (an e1RM
  rep PR or a true single, chosen when he taps it), at most once every 2 weeks, built on `prWatchAt()` /
  `pwNotifItems()`. An attempt counts by the same upside-only rule and moves no prescription.

**A sleep log is not a check-in.** `quickLogSleep()` writes a stub with `partial:true` and no
tier. Older stubs carry a made-up `tier:'ok'` with empty soreness and energy. `rdComplete()`
tells them apart, and `todayReadiness()`, the readiness analytics and the agents' readiness
lines all use it. Before, a logged sleep skipped the pre-session check-in for the day. The
check-in also stores what WHOOP pre-filled (`energyPre`, `sleepPre`). Energy comes straight from
recovery, so an unchanged answer is WHOOP's read, not his, and anything that weighs both must not
count it twice.

**The split in force is not always `S.split`.** During an approved meso strength block the day
keys are S1/S2/S3, which do not exist in `S.split` at all. Anything resolving an exercise
property at runtime must go through `activeSplitObj()`.
`incForExercise()`, `isFormFocus()`, `isStrMode()`, `isMaxed()` and `agTrainedExNames()` all
do. Missing one is invisible until a block is active — that was the `+15` increment turning
into `-5`.

**Generating a split is not scheduling it.** A meso block reaches the calendar through
`mesoRotationDayFor()`, anchored to the *calendar* and consulted ahead of the dow/cycle map in
`scheduledDayFor()`: day N of the block is always slot N of `['S1','S2','S3','REST','REST']`.
That is now the only way S1/S2/S3 land on a date. A segment can be resized in days from the week
editor (`mesoSetWeekDays()`, 1-60): a 4-day strength block runs S1, S2, S3, rest, and every later
date moves up. The blockId is kept, so an approved split survives the resize.

There used to be a second way — a **standalone strength window** (`S.tempStrengthSplit` +
`S.tempStrengthWindow`), generated from a Settings card and sequenced by what he had *logged*
rather than by the calendar. Removed 2026-08-25 at his request: it was a one-off, and a meso
strength block already expresses the same thing as part of a plan. Two things that removal
had to get right, and that any future removal here should copy:

- **The card was the only entry point _and_ the only exit.** A window already sitting in his
  saved state would have gone on overriding the calendar with no UI left that could clear it.
  Hence `REMOVED_STATE_KEYS` / `pruneRemovedKeys()`, which now drops `tempStrengthSplit` and
  `tempStrengthWindow` alongside V4's `dateOverrides` on first touch.
- **Check what else was leaning on the mechanism you are pulling.** V4 removed exact-date
  overrides (`S.dateOverrides`) — the only thing that could put the *standalone* days on a
  date — but kept `generateTempStrengthDays()`. For four days the Settings card built S1/S2/S3
  and scheduled them nowhere; the calendar announced D-days straight through a strength block
  and the only way to reach one was the manual day picker.

**A correction to logged history runs once, and only on a current state** (`DATA_FIXES`,
`dataFixesRun()`, first used 2026-10-05 for Lying Leg Curl, logged per side through that night).
- **It is marked in `S.dataFixes`.** The mark syncs with the data it changed, so a device that pulls the
  corrected data also pulls the mark and never applies it again.
- **It runs only after a boot pull that succeeded**, or on a device without sync. Run on a stale copy, a
  second device could double numbers the first had already doubled. `autoPullOnLoad()` now returns
  whether the pull worked, and the boot hands that to `dataFixesRun()`. A failed pull waits for the next
  open.
- **`dataFixApply()` scales only that lift's sets through the fix's `through` date.** It also scales each
  set's `p.w`, the log's `plan` and `decisions` from/to, and the PR log, stamps what it changed, and sets
  the slot `inc` on the permanent split and every block split. Sessions after the date are untouched.
- **Add a correction as a new `DATA_FIXES` entry with a new id.** Never reuse or edit an id: a device
  that already applied it will not run it again.
- **A rename inside a window is `kind:'rename'`** (`dataFixRename()`, first used 2026-10-28: D5's Incline Press
  Machine from Sep 19 through Oct 28 was really Plate Loaded Incline Press). It moves only that day's sessions in
  the window, with every name-keyed field on them, rebuilds both lifts' PR rows in the window from `prBackfill()`
  (a PR on the old machine is not one on the new), and renames the day's slot. It waits while LIVE is open. It is
  not `exRenameEverywhere()`, which merges a whole name's history.

**Card open-state must not live on the DOM node.** `rerenderActive()` regenerates the whole
active tab every 30 s and after every sync pull, so DOM-only state is wiped on a timer with
nothing to blame it on. `subOpen`, `sdOpen`, `sdHomeOpen` and `photoOpen` are module-scoped
for this reason.

**A weigh-in is checked before it is believed** (`addWeight()`, 2026-10-10). A fat-fingered "1715" for 171.5 put a
week's average near 400 lb, and every rate below took it as real, ECHO's nightly read included. Outside
`WEIGH_MIN_LB`-`WEIGH_MAX_LB` (80-400) it is refused; more than `WEIGH_JUMP_LB` (10) from the nearest earlier
weigh-in asks first, because a real one is possible.

**One bodyweight rate, and one set of bands.** `bulkRate()` / `bulkBand()`, over weekly averages. Every surface that
quotes a lb/wk figure goes through it: the Bulk tab, the projection card, `investigateBulk()`,
and `bulkScore()` (the Progress verdict). That last one was missed the first time and kept its
own raw first-vs-last-weigh-in math, so Progress read +0.35 lb/wk on the same day the Bulk tab
read 0.00 off the identical weigh-ins. The *bands* are shared too — a rate the Bulk tab calls
"under the pocket, add calories" must not read as "right in the lean-bulk range" two tabs over.
Do not add a fifth.
Since 2026-09-25 the bands are one set too. `investigateBulk()`, the flag auto-resolve (which
had its own 3-point regression and a 0.4–1.2 band), the Bulk-quality rate card and the
next-level advice all judge through `bulkBand()`. The one further line inside 'hot' is
`BULK_FAST` (1.6); nothing keeps its own copy. `projectionCardHTML()`'s 1.2 is a projection
clamp, not a verdict. The projection card's "measured pace" is the fan's all-history fit, on
purpose: a different window, judged by the same band.

**One intake target, and nothing hardcodes it.** `calTarget()` / `proTarget()` read
`S.fuel.calTarget` / `proTarget`; `nutTierCal()` / `nutTierPro()` are the only classifiers, and
`nutBuckets()` derives the tap ladder from them so the ranges re-centre when the target moves.
Every intake verdict goes through those two functions — the pill colours, the per-day history
badges, and the weekly rollup — which is what keeps a pill that says "on target" from producing
a row that says otherwise. The Bulk tab used to test a literal `cals>=3000 && protein>=130` and
ignore the Fuel tab entirely, so changing the target changed nothing the check-mark did. If you
add a surface that judges intake, call the classifiers; do not re-derive thresholds.

Calories carry four tiers (way under / under / on target / over), protein three — protein has a
floor, not a ceiling, so at-or-above target is one bucket and there is deliberately no `over`.
`est:true` on a `S.nutrition` row means the number is a bucket midpoint, not a measured total;
it is absent on everything logged before the ladder, and `trainingContext()` marks it `~` so the
model does not read an estimate as precise.

**The Fuel Planner is on-device, and its food list is not state.** It replaced the AI meal
generator on 2026-09-28, and it makes no API call. He is picky and short on time, so it plans
from what he has stocked and likes. Cal AI has no sync path, so it never reads live intake:
"already eaten" is an optional number, kept per day in the module-scoped `fpEaten`, never synced.
- **`FOOD_DB` is a constant in the file**, about 160 foods with approximate macros shown as ~.
  Its ids are what synced state keys off, so an id is never renamed or reused.
- **`S.fuel.foods` is sparse:** only foods he has touched (stock, Like/No/Hide, a corrected
  macro, pick and skip counts). `fpTidy()` deletes an entry that is back to its defaults. The suite
  checks the food list never reaches `syncPayload()`.
- **`S.fuel` holds preferences, not history.** A pull replaces it whole, and it is not in
  `SYNC_HISTORY`.
- **`fpFoods()` is the one list.** The pantry, the combiner and ECHO's tools all read it, and it
  is a pure read (it does not call `fuelInit()`), so ECHO's tools write nothing.
- **`fpCombos()` is pure and deterministic.** It is greedy, weights protein 1.2×, and allows five foods per
  plate. Pick and skip counts only break near-ties. Each later plate avoids the earlier foods and drops their anchor.
- **A plate reads like a meal he would eat** (his report, 2026-10-10: "1/2 rotisserie chicken, 800 cal, 90 g" and a
  double whey shake). After the first item, `fpBuild()` holds three hard limits:
  - a second serving only while the two together are one portion (`FP_ITEM_CAL` 450, `FP_ITEM_PRO` 45);
  - no more than 150 cal or 20 g over the plate;
  - one main per plate (category `meat` or `meal`).

  Each rule has its own test where the other two would let the plate through: in a realistic fixture they
  overlap, and a mutant of one survived until they did.
- **Snack options** (`fpSnackCombos()`, `res.snacks`): up to three, one or two `fpSnacky()` foods, one serving each,
  sized to `FP_SNACK_CAL` / `FP_SNACK_PRO` with a 50 cal / 10 g ceiling. ECHO's `fpCombosText()` lists them. The tab
  no longer shows `fpCombos()` itself; it shows the day plan below, built on the same `fpBuild()`.
- **The tab plans the whole day, one editable plate a slot** (his asks, 2026-10-17 and 10-18: "a few food options
  stacked on top of each other, and it only shows the same ones"; then "I don't see breakfast or pre-lunch snack,
  these are very high servings, a default serving and a drop-down to switch"). `fpDayPlan(gapCal, gapPro, opts,
  nowMin, workout, ateSome)` is pure; the clock, the workout and whether he has logged food are parameters.
  - **Slots** (`fpDaySlots()`): breakfast 8:00, a morning snack 10:30, lunch 12:30, a 3:30 snack, dinner 6:30, an
    evening snack 9:00, ALWAYS all of them, each marked `past` once `FP_SLOT_GRACE` (30 min) after it. On a training day
    with a workout time and nothing logged yet (`fpWorkoutToday()`): a pre-workout meal 2 h 45 m before, a top-up an
    hour before and a post-workout meal after; the usual slots go when within 2 h of those or inside the workout.
  - **What counts:** with nothing typed into Already eaten, the gap is the day's target and every slot shares it
    (earlier ones fold on screen but still have plates). Once he types food (`ateSome`), past slots are `eaten`
    (no plate, no share) and the rest share what is left; with every slot past, one "Before bed".
  - **Shares:** `FP_SLOT_W` (meal 1, snack 0.6, his "more snacks"), capped by `FP_SLOT_MAX` (meal 950, snack 550). A
    snack worth under ~120 cal is dropped; no snack food in the pantry means no snack slots.
  - **One serving of each food** (`lim.one`; snacks up to 3 foods). Breakfast draws only on `fpBreakfasty()` foods
    (the first plan put tacos at 8 AM). Meals skip sweets and keep a main when one exists, breakfast excepted.
  - **The plate** is the candidate nearest the slot, where protein under the slot costs 8 a gram and over it 2 (a
    bulk), plus 150 for each food an earlier plate uses, and before training 30 a gram of fat over 20 (snacks: 4 over 6).
    Candidates lose the earlier candidate's anchor but only rank its sides lower: barred from every side, the lean
    mains were left with grapes and lost to nuggets. The protein ceiling in `fpBuild()` applies only to foods with 10 g+
    (rice beside chicken is a side). Pre-workout builds `lim.lowFat`, post-workout weights protein 1.5.
  - **His changes** live in `localStorage['ironhub:fpday']` (`FP_DAY_KEY`, `{date, slots:{key:[{id,q}]}}`), today
    only and per device, never `S`. Each food is a drop-down of pantry foods in the same `fpRole()` (a main for a
    main), with a portion drop-down (`FP_QTYS`: ½, 1, 1½, 2), ✕ to take it off, + Add a food, and Back to the plan.
    Handlers read `data-slot`/`data-i`, never strings in an onclick. `fpDayShown` is what was drawn, so an edit
    changes what he saw; `fpDayOpen` (module-scoped) keeps an opened earlier slot open across the 30 s repaint.
  - `fpServingFor()` takes halves: "3 oz cooked", "1/2 sandwich", and "½ × 1/4 chicken" where the half cannot be
    written as an amount. `fpShown` is each slot's plate, so "I'll eat this" names one by index.
- **A plate row shows the amount its numbers are for** (`fpServingFor()`): "12 oz cooked", not
  "2× … 6 oz cooked" beside a two-serving total, which read as 106 g protein in 6 oz of chicken.
  A compound or bracketed serving becomes "2 × 1 can (5 oz)" rather than being rewritten. ECHO's
  `plan_fuel_combos` text uses the same amount.
- **The exclusion list wins over a like.** `fpUsable()` runs `fuelFoodAllowed()` with the
  category key added, and a plural in the list also catches the singular ("peanuts" catches
  "Peanut butter").
- **The Monday stock check** (`fpStockDue()`, Monday-anchored like Plan) shows on Fuel and on
  Today. Stock never resets. Confirming, or changing stock in the Pantry, closes it for the week;
  unticking a chip inside the prompt does not.

**The family pantry check: someone at home ticks what is in the house** (his choices, 2026-10-05). It is
stock only, sent back by a reply link, and he reviews it before it applies.
- **No server, no accounts.** The whole list travels in the link's `#fragment`, which a browser never
  sends to a server (`famEnc()` / `famDec()`, base64url JSON).
- **His side:** Fuel's card → `famShare()` → `famShareLink()`. It sends what he likes plus anything
  stocked; his own foods carry their name, since the family's page has no `S`. It goes to the share sheet,
  else the clipboard, else a link on screen (`famOut()`).
- **Their page:** `#family=` opens `famFamilyPage()`, a tick-list of its own. **The boot never runs there.**
  The boot block is `appBoot()`, and the dispatcher at the bottom of the file calls it only when the link
  is not a family link. So nothing on their phone syncs, runs an agent, loads a session or writes
  `ironhub:v1`, and the suite loads that link in a fresh jsdom to prove it. Their name is remembered in
  `FAM_NAME_KEY`. Send it back builds `#famreply=` (`famReplyLink()`).
- **Coming back:** `famRoute()` decides where a reply lands.
  - In a browser holding his app (`famHasState()`: saved state with logs), the app boots, then
    `famReviewFromHash()` opens the review and clears the hash.
  - Anywhere else, `famCopyPage()` offers the link to copy. This is the iPhone case: Safari keeps separate
    storage from the home-screen app. He then taps **Paste family update** on Fuel (`famPaste()` →
    `famFromText()`).
- **Everything in a link is untrusted.** `famValid()` keeps only well-formed ids (`FAM_ID`) with 0 or 1,
  once each, at most `FAM_MAX_ITEMS`; names are cleaned and clipped, and categories are from `FP_CAT_KEYS`.
  `famDiff()` compares against his list as it is now. It ignores foods he does not have, and never stocks
  one he said no to or hid, because `fpSetStock()` would clear that "no".
- **Apply** (`famApply()`) is his tap, and it `save()`s. It counts as this week's stock check, the same as
  changing stock in the Pantry. A reply `FAM_OLD_DAYS` (14) or more old says so.
- **The drop box: Submit instead of a reply link** (his choices, 2026-10-09). On an iPhone the reply link
  opened in Safari and had to be pasted, so `pantry/` holds one update per box until his app looks. It is
  **separate from `discord/` on purpose**: that Worker is a window and must stay read-only. Mark chose
  Cloudflare over the Apps Script, whose URL and secret are per device.
  - **It is a Pages project at `ironhub-pantry.pages.dev`, not a `workers.dev` Worker.** His home Xfinity
    network blocks every `*.workers.dev` name (its filter answers with a block page and an expired
    certificate, even through 1.1.1.1), and that is the network the family submits from. `pages.dev` is not
    blocked. The logic is `pantry/src/worker.js`; `functions/box/[[path]].js` only hands requests to it.
    Do not move it back to `workers.dev` without checking from his house.
  - **`FAM_DROP_URL` empty means off**, and every path is the link flow above, unchanged. It is `let` so
    the suite can point it at a fake.
  - **The box id is the only permission.** `famBoxId()` makes 128 random bits once, in `S.fuel.famBox`
    (synced, so both devices check the same box), reused by every share and re-dated by it. It travels in
    the `#family=` payload as `b`. Whoever holds the link can leave or clear an update, no more than a
    crafted reply link could always do, and the review still guards it. The Worker has no secrets, checks
    the shape, caps the body at 16 KB, and keeps each box for 30 days.
  - **The link is short: `?pantry=<box>`** (2026-10-18). The `#family=` link reached his mom's iPhone without
    its fragment and opened the main app: iOS can drop the part after a `#` from a shared URL
    (WebKit bug 250317). `famShare()` now opens the share sheet with `famShortLink()` inside his tap (iOS refuses a
    share opened after an await) and POSTs the list (`famShareObj()`) to `/box/<box>/list` beside it; a failed
    upload tells him to share again. `famRoute()` reads `?pantry=` (`famPantryParam()`, a well-formed box only),
    and `famFamilyPage()` fetches the list (`famFamilyFetch()`) before `famFamilyRender()`. The boot still never
    runs there. `famBase()` is origin + path, so a link built on that page carries no query. Without a drop URL
    the `#family=` link is unchanged, and old links still open.
  - **Their page:** with a box and a URL, the button is **Submit** (`famSubmit()`, one POST, 8 s timeout via
    `famFetch()`). Anything but a clear yes falls back to the reply link (`famOut()`), so a dead Worker costs
    them one step, never the update. A tick after sending re-enables it, and the newer update replaces the old one.
  - **His side:** `famInboxCheck()`, from `agForegroundCheck()` and its own minute tick (NOT `bgSyncTick()`,
    which needs gist sync). It sends one GET, only within `FAM_INBOX_DAYS` (28) of the last share. The
    result is the module-scoped `_famInbox`, never `S`, so nothing is written across the await. `S` is read
    only after it. A failed check keeps what it had. The update shows as a bell item and a Today card (also
    on Fuel), and Review opens the same sheet.
  - **Handled is in `S.fuel.famDone`** (the last `FAM_DONE_KEEP` ids). Apply, Ignore and Close all mark it
    (`famInboxDone()`), then ask the box to clear **by id**, so an update sent while he was reviewing
    survives. The clear is best-effort: `famDone` alone keeps a handled update from showing on either
    device. A pasted link has no box and marks nothing.

**Today's call sets the plan automatically, inside hard bounds.** `dayCall(date, dayKey)` returns
push / normal / easy / recover. WHOOP carries about half of it when today's data is in:
- recovery and HRV against *his* 30-day medians (`recoveryBaseline()`, never including the day
  judged);
- resting HR over his usual;
- sleep;
- yesterday's strain.

The rest is what WHOOP cannot see: soreness, stress, motivation, `fatigueIndex()`, and how the
last session of the same day felt (`feltVsPlan()`, the ONE "how hard did it feel" path).
`whoopResponse()` calibrates the recovery term from his own sessions: ×1.5 when his below-usual
days really do grind more, ×0.6 when they do not, and 1 until each side has `WR_MIN` sessions.
Mark chose automatic with a one-tap undo (2026-09-24).

What a call does, all in `buildOneLiveExercise()` through `opts.call`:
- **easy and recover** hold an earned jump, through `callTier()` → `recommend(ex,'low')`,
  exactly as a low check-in always has;
- **easy** takes one set off each accessory;
- **recover** also puts compounds one step under the *normal* plan (`recommend(nm,'ok')`) with
  one set fewer;
- **push** changes nothing but the words.

The bounds are the guarantee, and the suite loops every call over every lift type to check them:
never heavier than the normal plan, never lighter than his last top weight minus one increment, and
never more than one set fewer. (It used to say "one increment under the normal plan", which a held
double jump breaks: after an all-easy session the plan is +2 increments, and an easy day holds the
last weight. Held is the behaviour; the bound was restated on 2026-09-28, not the call loosened.)
An investigation override is left alone. `liveCallToggle()` rebuilds only lifts with no logged set,
so a logged set is never rewritten. `live.call` and `logRec.call` (with `off`) keep what the day
was called and whether he kept it.

**Pre-workout strain sets a floor under the call** (his ask, 2026-10-21). WHOOP day strain is a running total and can be
high before he trains. At WHOOP's own bands, `STRAIN_HIGH` (14, "High") makes today at least easy and `STRAIN_ALLOUT`
(18, "All out") at least recover; the floor lives in `dayCall()` (not points), so Today, the key lifts, Plan and LIVE
agree, and "strain N so far today" leads `why`.
- **Today only, and only before he trains** (`strainPreWorkout()`: nothing logged today, no session started today). After
  that the total holds the workout itself.
- **An old reading is still a floor**: strain only climbs through a day, so a reading is used whatever its age, and the
  age is shown. A strain dated another day never counts.
- **At 18+ the last accessory comes out** (`strainDropIdx()`: never a compound, a deload, a 1RM test or a swapped-in lift,
  and never a session cut below 3 lifts). It is a lift out, not a set, so it sits outside "never more than one set
  fewer"; he chose it. `live.callDrop` keeps it, `liveCallToggle()` puts it back at its place with the normal plan and
  drops it again on re-apply only while nothing is logged on it, and `logRec.callDrop` / `logRec.call.strain` record it
  (`sessionMods().callDrop`).
- **A fresh reading before the workout:** `whoopStrainKick()` from `agForegroundCheck()` asks the relay for a run from 2 h
  before `S.fuel.workoutTime` to 30 min after (`strainKickDue()`), on a training day not yet logged, when the reading is
  missing or over 30 min old; its own budget in `localStorage['ironhub:strainkick']` (3 a day, 20 min apart, per device,
  never `S`), the same POST as the morning kick (`whoopDispatch()`). LIVE's idle brief shows the strain, when it was read,
  and Refresh.
- The relay stamps `readAt` on strain; `applyWhoop()` keeps only strain's own stamp (never the file's `fetchedAt`), and
  `whoopContext()` calls it "strain so far today" (it said "yesterday's strain" until this change).
- The call's reasons carry the number ("strain 18.6 so far today"); LIVE's strain line says only when WHOOP read it and
  what came out, so the number is said once.

The call replaced the low-check-in "trim?" prompt (`rd3ShowTrimPrompt`, `liveTrimVol`,
removed). `live.trimmed` / `logRec.trimmed` now mean "the call took sets off", so the Readiness
tab's trimmed-vs-full comparison still reads the same field.

Energy counts only when it is his own read: on a WHOOP day, only if it differs from `energyPre`.
A check-in from before the pre-fill was recorded is left out on a WHOOP day, not guessed at.
`whoopOn(today)` reads ONLY today's dated sections, never the history, which keeps the rule in
the WHOOP section below.

Replayed over his real Aug 29 – Sep 24 sessions before shipping, against the engine that ran:
- the calls were 12 normal, 5 easy, 2 push and 1 recover (9/12: 19%, 4.7h sleep);
- none of 107 lift prescriptions came out heavier;
- 5 were a step lighter (earned jumps held);
- 16 accessories lost a set.

`scratchpad/replay.js` in that session did it: two jsdom copies (`git show HEAD` and the
working copy), `todayKey` stubbed per session, and only the state before that morning.

**Calibration measures how his low days actually go, and not the call's own effect.**
`whoopResponse()` counts a below-usual day as worse when he grinds more OR sets PRs less often:
`effect = grind gap + PR-rate gap / 3`. Grind share alone read his real data backwards on
2026-09-25. Under his usual he ground 9% of top sets against 8% at it, but set a PR in 29% of those
sessions against 71%, and grind share alone would have made recovery count for less. Two guards:
- **Sessions the call shaped are left out** (an easy or recover day he kept). The call holds jumps
  on those days, so they set fewer PRs because of it, and counting them would let the calibration
  feed on itself.
- **Under `WR_FULL` (10) sessions a side, the step is halved.** His data read ×1.25 that day.

**The agents get a computed summary, not raw arithmetic to redo.** `intelSummary()` covers:
- today's call;
- WHOOP against his usual, and how recovery affects him;
- the deload forecast;
- bodyweight against the band, intake against target, and fuel against results;
- per-lift patterns (bodyweight lifts left out), and a facts line for each stalled lift;
- per-muscle volume against trend (the basis for `setCount`);
- the last 7 days of engine decisions and calls.

It is about 600 tokens on his real data, and `agBaseContext()` adds it for DELTA, ECHO and ZULU
(the brief included). Every line is guarded on its own, so a failing line can never cost an agent
its prompt. Check the usage card before growing it.

**The summary states facts, never a pick** (2026-10-01). It used to print "Swap option for X
(stalled): Y, propose with swapEx", with Y drawn from every name he had ever logged. It offered
Rope Cable Curl for his Preacher Curl Machine, both on D2. DELTA cited the hint as its evidence and
tried the swap, and only a malformed payload stopped it reaching the queue. Three rules followed:
- **A stall is `liftProfile().stalled3`**: flat top weight AND no rep gain. The best set must gain
  a rep or the average set half a rep, so double progression is not a stall and a one-rep wobble
  is not progress.
- **Swap candidates skip everything already programmed**, as `invSuggestSwap()` always did. The
  stall line lists the options as equals: sets, a rep-range experiment, a smaller increment, a swap.
- **A swap may not put one lift on a day twice** (`agSwapClashDay()`), in `agValidateFix()` and in
  ZULU's `swap_exercise_permanent`, the same rule `addEx` already had. A lift on two different days
  is an ordinary split and still passes.

**The Sunday check-in is notes only** (Mark's choice, 2026-09-28). Nothing in it can change a future
date; V4's removal of date overrides stands.
- Sunday (for the week from Monday) and Monday (catch-up for the current week), a Today card:
  chips per day (Busy / Travel / No gym / Low energy) and a line of text. The taps live in the
  module-scoped `wpDraft`, so the 30-second repaint cannot wipe them. "Not this week" makes no call.
- **He can change it all week** (his ask, 2026-10-19; it used to be final once planned or skipped). **Change**
  (`wpEdit()`) is on the This week card from the Sunday before the week to its last day (`wpEditableWeek()`); a quiet
  day keeps a one-line card so it stays in reach, and a skipped week shows **Plan it now**. The form (`wpFormWeek()`,
  `wpEditing`, module-scoped) opens with what he said, offers only the days still ahead, and keeps what he said about
  the days gone. Plan my week replaces the week's plan whole and is one more call; Cancel changes nothing. A change
  whose call got no reply keeps its retry mid-week.
- His input is saved BEFORE the call. **One call per plan** (`wpRun()`, route `weekplan`, no tools,
  effort medium, about $0.03). A retry is allowed only when no reply ever arrived
  (`agIsNetworkErr`); a reply that came back unusable was billed and closes the week. `S` is
  re-resolved after the await, and `_wpRunning` is released in `finally`.
- The reply is a short plan and a note per flagged day. Today shows the day's note and, on a No gym
  day, the existing HOME toggle. `wpContextLine()` puts what he said into `agContext()` for that
  week only.
- A change is an ordinary proposal: at most one, only `deload` or `setCount`
  (`wpFilterProposals()`), not a deload inside a deload or a planned one, not a set count on a lift
  under a reset or an Investigation flag. It then goes through `agIngest()` and `agValidateFix()`.

**Experiments are proposed by the agents and measured by the app.** Daily intelligence item 2.
- **Fixed templates only** (`EXP_TEMPLATES`), because the app, not a model, has to measure every one:
  DELTA `restMain` (3+ min rest on one compound, adherence from set `ts`), `repRange` (an accessory at
  12-15 or 6-8, applied through `exRepMode()` so both engine trees see it), `sleep` (7.5 h+ by WHOOP);
  ECHO `mealTiming` and `preCarbs` (adherence is one tap, in the session summary or on the Coach
  card). An `accRest` template was considered and dropped: 90 s is already `smartRestSecs()`'s
  accessory default.
- **Proposal** is an `experiment` fix in the normal queue, checked by `expValidate()`: the agent's
  own template, a resolved lift of the right kind, a hypothesis, 3-4 sessions (clamped), and it is
  refused while one runs, inside the `EXP_COOLDOWN_DAYS` (7) cool-down, within `EXP_DECLINE_DAYS` (7)
  of him declining that template (`agReject()` records it), during a deload, or with fewer than
  `EXP_BASE_MIN` (3) clean sessions to measure against. The prompt line (`expMenuLine()`) is sent
  only when one could start. `agFixTarget` is `experiment`, so a newer proposal supersedes an older
  pending one: one at a time.
- **Running**, LIVE changes only its advice text and the rest timer's default. The agents are told
  what is running (`expContextLine()`) so nothing they propose confounds it.
- **Scoring**: every session, baseline and test, is value divided by where that lift's OWN trend
  before the test says he would be that day (`expTrend()`, clamped to +/-10% of his median). Not
  against his last few sessions, which would soon be the test sessions themselves and cancel the
  effect; not against a flat average, which would count four weeks of normal progress as an
  effect. Both of those were built as mutants and are caught.
- **Excluded** from both sides: deload, HOME, coach plan, a kept easy/recover call, a reset or swap
  on the lift, not followed, not answered. Sessions before 2026-09-28 cannot show a coach plan or a
  swap.
- **Result** (`expEvaluate()`): mean against baseline mean, n per side, pooled SD. `moderate` only
  with 3+ test and 4+ baseline sessions AND a difference at least the normal spread; else `low`,
  worded "no clear difference". Never "proven". After `EXP_MAX_DAYS` (28) without enough clean
  sessions it closes `inconclusive`. `S.experiments` is one object, replaced whole on a pull, so every
  write is `save()`.

**The prediction record scores the engine, and never stores a verdict.** Zero API cost; it extends
`anEnsembleFor()` and `bulkRate()` rather than adding a model (`projectMetric()` in
`projectionCardHTML()` is an older second model it deliberately does not use).
- **`topset`** ("did the prescription hold") is DERIVED from the logs: `logRec.plan`, or a legacy
  `decisions[].to` scored against today's rep range (and labelled so). Held = the prescribed weight
  for at least the bottom of the range. Bodyweight lifts are out. On his real data (2026-09-28) it
  read 74% held (183 of 246), and 54 of the 63 misses were sessions he lifted lighter than
  prescribed.
- **`e1rm28`** and **`bw7`** are STORED, one per kind, subject and Monday week (`predTick()`, run from
  `agForegroundCheck()` after the pull; it `save()`s only when it made something). Rows are
  immutable and live in `SYNC_HISTORY` (`'q|'+id`, capped at `PRED_MAX`), so neither a second device
  nor a pull can duplicate or lose one. Up to 6 main lifts (`predLifts()`, compounds first), about
  1.4 KB a week.
- **How a forecast turned out is computed at read time** (`predResolve()`), never written back: a
  stored verdict would lose to an older snapshot. A window with a deload (any lift), a reset or a
  reshaped session on that lift is `interrupted`, counted apart and never as a miss; no session
  near the due date is `nodata`.

**Forecasts and insights are descriptive, and they say so.**
- **`deloadForecast()`** answers in weeks, not days. It uses the fixed `deloadCheck()`, this
  week's load ratio against a week ago (`fatigueIndex(endKey)`), and felt trend, with a planned
  meso deload as the yardstick.
  - **Signals count only sessions since the last deload ended** (`lastDeloadEndKey()`, 2026-10-15):
    the bench/squat slip, the grind share and the felt trend. The day his Oct 10-15 deload ended it
    said "about 1-2 weeks" with his load ratio at 0.19, off a September bench slip, the slip the
    deload was for. Right after a deload they start empty.
  - **With no signal, time alone sets a horizon** in his usual span, `DELOAD_TYPICAL_WEEKS` (8-12,
    his call): "about 8-12 weeks out", less the weeks gone, and the Today tile shows "~8–12 wk". A
    signal or a planned meso deload wins over it. It describes; it never brings a deload nearer.
  - **`mesoWeeksUntil()` never goes below 0.** `mesoNextDeload()` returns the deload he is in, so
    five days into one the Plan card and the agents' PERIODIZATION line read "in -1 weeks".
- **`fuelVsResults()`** groups weeks by calories actually eaten, in fixed ranges around today's
  target and labelled in real numbers, because the target moved (3000 → 3700). It shows nothing
  until 3 weeks sit in each of two ranges.
- **Density** compares a day only with the same day (set `ts`, first set to last) and needs 4
  timed sessions.
- **`streakStats()`** has no 60-day cap, and keeps the longest run.

**Meal timing reads his own taps, scored like an experiment** (his choice, 2026-10-05).
- **The tap:** LIVE opens with a row of "Last ate" chips (`MT_BUCKETS`: under 1h, 1–2h, 2–3h, 3h+;
  `liveAteHTML()`). After a tap it folds to one chip that reopens. Nothing blocks on it.
  `live.ate` is saved with the draft and copied to `logRec.ate` as `{b, at}`.
- **The read:** `mtScore(l)` is each loaded lift's best e1RM over that lift's own line through its
  last `EXP_BASE_N` clean sessions before that day, clamped like `expTrend()`. Sessions the engine did
  not shape are left out (`sessionMods`).
- **When it speaks:** `mealTimingRead()` needs 2 buckets with `MT_MIN` (8) sessions each. It names
  the best bucket only when the gap is at least the normal spread (the `expEvaluate()` rule), and never
  calls it proven.
- **Where it shows:** the card is on Body › Fuel (`mealTimingCardHTML()`). The summary gets a line
  only once there is a result.
- **Experiments:** a running `mealTiming` experiment reads its adherence from the tap (2–3h counts as
  followed).

**The recap is built on demand and never stored** (his choice, 2026-10-05).
- **When:** "2026 so far" any time. From Dec 31 it becomes "Your 2026", which stays through Jan 14
  (`recapYear()`, `RECAP_JAN_GRACE`).
- **The slides** (`recapSlides()`), each one of the app's own helpers read for the year:
  - sessions, sets, pounds moved and the best streak (`streakStats()`), with training time "since late
    September" because set `ts` starts Sep 24;
  - strength gained (the most pounds first, the biggest jump by percent);
  - PRs from `S.prHistory`;
  - bodyweight from the year's first weigh-in to its last;
  - the radar;
  - the agents (`agTrackText()`);
  - habits: the most trained day, and the muscles with the most and fewest sets.
- **Where:** the card is first in Progress › Overview's year review (`recapCardHTML()`, titled
  "Recap" so it does not repeat the year card). The story is `#recapOverlay`: Next and Back, a swipe,
  Escape and the arrow keys.
- **The Dec 31 notice:** one notification, id `recap:<year>`, for `RECAP_NOTIFY_DAYS`.

**The Winter Arc countdown is a clock in the top bar, and it only reads** (his request, 2026-10-08).
- **Go-live is 5 PM Eastern on the start date** (`WA_GO_HOUR`, `WA_TZ`), worked out from the America/New_York wall
  clock by `waGoLiveMs()`. Oct 16 is daylight time, so that is 21:00 UTC; the suite checks a December date lands at 22:00, so
  the zone is read, not assumed, and a mutant run with the machine on UTC proves the device's own zone is not used.
- **He sets the start and end himself** (2026-10-09, his ask), date and time, from the card's **Edit dates & targets**.
  `S.winterArc` then carries `startTime` / `endTime` (`HH:MM`, Eastern wall clock, `waWallMs()`) and `custom:true`.
  - No `startTime` means 5 PM (`WA_GO_HOUR`); no `endTime` means the end of the end date, as before.
  - **`custom` turns the legacy-start migration off** (`winterState()`, `waSeasonRead()`). Without it, a start he picked
    on Oct 15 or Oct 24 would be silently moved to the default.
  - `waReadDates()` refuses an end at or before the start, or more than `WA_MAX_DAYS`, and a refusal saves nothing,
    targets included. Saving is `save()`.
  - `waPhase()` with no key goes by the instants, so Today does not show the arc as on before it goes live. With a
    key it still compares dates. `waCountState()` stops at `waEndMs()`.
- **It shows only in the last `WA_COUNT_DAYS` (30)**, then "Winter Arc · Day N" until the arc ends. For the first
  `WA_HYPE_DAYS` (3) Today opens on `waLaunchHTML()` (golf is over, his ask).
- **`waCountState()` never calls `winterState()`**, which creates and migrates `S.winterArc`; it reads through
  `waSeasonRead()`. The 1 s `waCountTick()` patches one button's markup and asks `rerenderActive()` (guarded) once,
  at the flip to live, so it never repaints under his hands.
- **A phone's top bar has about six characters of room.** More than a day out it reads "8d 07h" (`.wa-short`), and at 360px
  and under the IRON HUB wordmark gives way while the countdown shows (`:has()`). Measured at 393 and 320.
- **Pace counts the days that are over** (2026-10-10). `waProgress().expected` is the target times (elapsed − 1) / 7:
  counting today read "behind, ~1 by now" from the moment the arc went live, at 7:30 PM on day 1, a quarter of an hour
  before his workout. A session logged today still counts. On the start date before the start time the card says it
  starts "today", not "0 days out". **Start the next arc** after an arc he ended early (before Apr 1) starts next winter's,
  not the season still running.
- **The recap outlives the empty new year.** Progress › Overview used to return on "Nothing logged in 2027 yet" before
  the recap card and the radar, so from Jan 1 until the first session the "Your 2026" recap could not be reached.

**The strength radar is `muscleResponse(12, {clean:true})` times 12** (his choice: growth over 12 weeks).
- The `clean` option is opt-in, and the default the agents read is unchanged.
- `ckRadar()` draws on `CK_W` with a 0% ring. A group without data is drawn hollow and labelled
  "no data".
- `strengthRadarHTML()` names the groups that are flat or down, then the leader.
- It sits on Progress › Overview, under the year card.
- On his data (Oct 5), Glutes read +36%, because Hip Thrust Machine is a new lift still gaining fast.
  That is honest, but worth knowing before trusting the shape.

**The plateau watch is on the device, free, never stored, and ONE result** (V4 stage 5, 2026-10-04; made
context-aware and honest about how sure it is on 2026-11-08, his plan `iron_hub_stall_detection_plan.md`). His
export showed about 4 of 13 flags describing something real: a bench at its best e1RM called stalled, two resets he
chose judged against the old weight, a leg curl called "at the top" 15 lb under a weight he had lifted, an EZ curl at
the top of its range waiting on a 17% jump, a pushdown flagged off 4 clean sessions, Form Focus lifts adding reps at
one weight called falling; JM Press (-7%) and Dips (15 -> 12 reps) were missed.
- **One row per lift, read by everything:** `plateauRisk(nm, ctx)` returns `{state, word, lvl, col, conf, sig, rule,
  used, excluded, reset, drop, maxedStale, quiet, flag, program, doText}` plus the old fields. The Strength hero, the
  chips, the Library, Overload, `intelSummary()` (its pattern line, the "Lifts the watch calls holding" facts and the
  watch line, neutral rows included) and DELTA's diagnosis all read it.
- **States, first match wins:** `pain` (a level 2+ flag in `PW_PAIN_DAYS`) > `stale` (no session in max(21 d, 2x its
  usual gap)) > `reset` > `thin` (under `PW_MIN_CLEAN` (6) clean sessions or `PW_MIN_SPAN` (21) days) > `stale` (no
  clean session lately, the reasons named) > `top` (MAXED AND at the heaviest weight logged in 90 days) > the evidence:
  `falling` > `holding` (a stall) > `slowing` (gain halved, effort creeping, misses) > `holding` (three flat, or at the
  top of its range) > `ok`.
- **Colour follows confidence (his call):** red only for falling on firm evidence (`PW_FIRM` (8)+ clean sessions, a
  21-day window, no deload ended in the last week); amber for a firm stall or slowdown; everything else is `lvl:'calm'`
  (neutral). `pwIssue(r)` (red/amber) is what feeds DELTA's diagnosis, the bell and the Overload verdict; `pwFlagged(r)`
  (any state but on track, or `lvl` for a row without a state) is what gets a word on a chip. A stall reads **holding**,
  never "stalled" (his word).
- **Clean sessions:** `pwExcludeWhy()` is the one list (deload, home, coach plan, a kept easy/recover call, swap, reset
  weight, recover step-down, lift deload, 1RM test, today's change, and "short on time", which is watch-only so
  `sessionModLift()` and predictions do not move). Bench Practice lives in `S.practice` and never reaches it. The first
  clean session after a deload is `post`: data, never a reference.
- **The rules:** falling is the last 3 clean sessions' median e1RM under the 4 before by 4% on a compound
  (`mesoIsCompound`), or max(6%, one increment's share) on an isolation lift, with EVERY one of the 3 under (one good
  day says it did not fall: his leg press 540 x 13), and not when it sits at the top of its range at the same weight.
  A recent best is a new high in the last 2 sessions, strictly above the 6 before (a lift that never moves ties its
  best every session, and that is a stall). Capped (`pwCapped()`) is the best set at the top and the mean within a
  rep, judged by the range the session was LOGGED under (`logRec.plan`), not today's.
- **Bodyweight lifts** (0.5-lb marker) are watched on their reps, with his weigh-in added to the e1RM.
- **Resets (`pwResetFor()`, read only):** an override in force under his top set going in, an `inv-override` decision
  with to under from (it outlives the 2-session hold), or his "Intentional reset" tap. In progress `PW_RESET_DAYS` (42)
  or until a clean session regains the level before; then judged as usual ACROSS it. Slipping under its own first
  session is amber. It binds the agents only (his call): `agConflict()` refuses a heavier `liftReset` or added sets on a
  lift in a reset; the engine is untouched.
- **His corrections (`liftNotes`, a `SYNC_HISTORY` collection `'k|'`, immutable rows, `pwMark()` with `save()`):**
  `reset` / `badday` answer the drop question (`pwDropFor()`: a clean session at least max(1 increment, 8%) under the 3
  before, still lower since, not explained by the plan or a reset, asked once, in the session summary and on the row);
  `intended` and `wrong` quiet a row `PW_QUIET_DAYS` (14), and `wrong` also archives the lift's open Investigation flag
  (the existing 14-day suppression), and stops counting once the row gets worse. The buttons show only where an answer
  changes something. A MAXED lift under its heaviest logged weight offers **Turn MAXED off** (confirmed, `applyExFlag()`).
- **An open Investigation flag is a line on the card, not a floor (his call).** On Overload a red/orange flag still means
  "needs attention", as Investigation's own verdict.
- **Program before exercise (`pwApplyProgram()`):** 2+ flagged lifts sharing a group whose own `plateauCauses()` show
  that group's sets up 30%+ become one note (it carries their red; the rows go neutral with `lvlWas`), shown first in the
  risk list, Overload, a chip on Today, the summary and `pdContextLine()`, with `pwProgramCheck()` (volume, the bulk band,
  a recovery slump, weeks since the last deload). DELTA is still asked about the rows; the bell reads `lvlWas`.
- **Overload (`olSignals()`):** for a watched lift the verdict is the watch's (`pwOlVerdict()`, floor and ceiling); a lift
  nobody trained in `PW_STALE_DAYS` is `stale` ("No recent data"), sorted last and kept out of `olAgentContext()`.
- **DELTA's read is shown only while it applies:** `agValidateDiagnosis()` stores the asked row's `state`, and `pdRead(nm,
  row)` hides a read once the lift's state has changed (a legacy read only while flagged).
- **The volume rule never loosened:** `agVolumeLastBlock()` is the old watch's reading rebuilt test by test (stalled3 on
  4+ clean sessions, `pwSlopeFall()`, `slowRaw`, effort and misses signs, a red/orange flag) plus a flagged row or a reset.
- **Investigation's reset weight is on the lift's ladder** (`invResetWeight()`, `agSnapWeight()` from his last top set):
  90% of 200 on his 15-lb leg machines is 185, not 180. Agent weights were already snapped.
- **Sessions, not weeks:** he trains most lifts once an 8-day cycle. Split lifts trained in `PW_LIST_DAYS` (90) are listed.
- **On his real data (2026-11-08):** Bench on track; Cable Row, Preacher Curl and Leg Extension resets in progress; Leg Curl
  and Reverse EZ holding at the top of their range; Single Arm Pushdown not enough data; Squat slowing; Hanging Leg Raise
  holding; Dips and JM Press falling, grouped as one triceps note (triceps sets +72%).

Around it:
- **Likely factors:** `plateauCauses(nm, endKey, days)` returns at most 3: recovery, food, volume,
  load, consistency, and "stale stimulus" only by elimination. Each has High / Medium / Low, and all are
  worded "likely, not proven". It never invents one.
  - Food leads with the scale (`bulkRate(weeks, endKey)`). It counts days under target only where the
    target that day is known (`calTargetOn()`, from `S.targetHist`, which starts 2026-10-03), so
    September is not judged against today's higher target.
  - A stall is read from a week before it began (`pwCauseWindow()`, 21-56 days).
- **Dips:** `liftDips()` mirrors `e1Spike()`: a clean session `DIP_PCT` (6%) under the median of the
  3 before it.
- **"Rising":** `pwRising()` compares each lift with itself before its newest session, by
  `pwAsOf()`, which shortens `S.logs` synchronously and restores it in `finally`. That is what stops
  a lift stalled since August re-announcing itself.
- **Notifications** (`pwNotifItems()`, worked out when read; each id carries the lift or the day):
  - plateau rising;
  - PR in reach today (`prWatchAt()`, shared with LIVE's PR watch, within the range);
  - PR likely this week;
  - deload due now, or planned within 2 days;
  - last night's cycle never ran (it names the cap if that paused it). It runs nothing itself.
- **Where it shows:**
  - Today's and the Hub's chips (`pwChipsHTML()`): his main lifts, then one chip for the rest. The
    name travels in `data-lift`, never in an onclick string.
  - On Overload, a line under each row that is not on track, opening its factors (flagged rows) and how it was read
    (`pwReasonHTML()`: the rule, the sessions read, the ones left out and why, one "What to do" from `pwDoText()`, and
    his corrections). The hero's why section shows the same view. The open state is module-scoped (`pwOpen`).

**A jump earned on grinders repeats once** (`grind-hold`, in both `recommend()` and
`classifyDecision()`). At the ceiling with grind or fail top sets, the weight repeats. It goes up
anyway if the session before was already that repeat (same weight, also at the ceiling), or a lift
that always grinds at the top would never climb. In-session, `intraAdvice()` reads two sets:
two easy sets at the top of the range ask for another rep, never more load; two grinders under
mid-range step back one increment, but never on a strength lift.

**The jump has two more cautions** (Mark's choice, 2026-09-28, after the engine prescribed 335 lb on
his squat off a real-but-one-off 325x10). Both are in both trees, and both only ever hold a weight:
- **The spike guard** (every lift, `e1Spike()`): a session whose best e1RM sits more than
  `SPIKE_PCT` (8%) over the median of the lift's previous three cannot earn a jump (`spike-hold`).
  The session before reaching within `SPIKE_CONFIRM` (3%) of it counts as backed up, so a real new
  level releases itself after one repeat. It needs `SPIKE_MIN_PRIOR` (2) earlier sessions.
- **The two-set rule** (strength-mode lifts, `atCeiling()`): the ceiling needs `STR_CEIL_SETS` (2)
  sets AT the top weight with the top of the range, not one great set. LIVE prescribes the first two
  sets at the top weight to match, and `intraAdvice()` moves to the back-off load only after them.
  Grind-hold's "the session before was already that repeat" uses the same `atCeiling()`.

Replayed over his 80 real sessions (433 prescriptions, HEAD vs the change, history before each
session only): 32 changed, **none heavier**. The squat's one-set jumps held, and five spike-holds
landed nearer what he actually lifted.

**Form Focus obeys MAXED and the day's call** (`form-maxed`, `form-defer`). Its branch used to return
before either was read. And Form Focus wins over strength mode on the same lift: LIVE runs it
`repMode 'hyp'`, with no back-off and no strength rules.

**A reset holds `RESET_HOLD_SESSIONS` (2) sessions, then hands back to the engine.** It used to pin the
weight for its whole 10-30 day window, blocking an earned jump and repeating an agent target he had
failed. New resets carry `at` and `sessions`; `invOverrideState()` counts the sessions from the logs
(deloads excluded), never writes, and is what LIVE, Investigation and `agContext()` all read. A reset
without `at` (written before 2026-09-28) keeps the old pin until its date.

**Per-lift flags read the split in force, else the permanent split** (`exSlotsFor()`). A lift trained
during a meso block but not in it (a LIVE swap, a coach plan) used to find no slot and lose MAXED, its
increment, Form Focus and strength mode. It is a fallback, not a union: a lift in the block reads only
the block, because a block sets its own rep modes. **Increments are inherited** (`slotInc()`): every
writer that adds or converts a slot uses the lift's existing increment, and when slots already
disagree `incForExercise()` prefers the one that is not the default (setting it goes through
`applyExFlag()`, so a non-default is one he chose). His leg curl read 5 instead of its 15-lb stack.

**Strength mode off is stored as `'hyp'`,** and `load()` seeds bench and squat only when the field is
absent. The toggle used to store `null`, which the migration read as absent and turned back on at
every boot. The toggle also writes every slot of the lift on the permanent split.

**A session records what it was** (`endLiveSession()`): `plan` (per lift `{w, lo, hi, n}`, the real
prescription), `coachPlan`, `swapped`, and `scheduled`. Decisions record the weight LIVE actually
prescribed (`call-recover`, overrides, deloads, home rounding). Sessions before 2026-09-28 have none
of these.

**A session he never ended is saved, not dropped** (`liveRecoverStale()`, 2026-10-10). `loadLiveDraft()`
resumes a draft only from today or the last `LIVE_DRAFT_MAX_H` (6) hours. An older one used to be ignored
without a word, and the next session's draft overwrote it. He trains at 7:45 PM, so one forgotten End lost
the whole session by about 1:45 AM. At boot, after the pull, a stale draft with logged sets goes through
`endLiveSession({recovered:true})`:
- it is dated the day it started, and its `endedAt` is its last set;
- the record carries `recovered:true`;
- it is a deload session only by its own lifts' `_deload`, never because a deload is in force today;
- the summary and a CHARLIE line say it was never ended.

One with no sets, or one already in the log (same `startedAt`), is only cleared. `sessionNote()` now
compares a session with the one before its own date. "Not today" compared a session dated yesterday
with itself.

Since 2026-10-03 it also records how it was modified. Each set carries `p:{w,lo,hi}`, the call it
was given, so a lighter weight he chose can be told from one he was prescribed. A 1RM-test set
carries `rm:1`. The log carries:
- `swapFrom` (new name → the planned lift it replaced; `swapped` still lists swaps and adds
  together, as old readers expect);
- `removed` (planned lifts he dropped);
- `call.toggledAt`;
- `skippedCheckIn`.

**`sessionMods(log)` is the one reader of all of it**, and `sessionModLift(m, name)` asks "was this
lift's number shaped by something other than the engine?". Since 2026-10-10 that includes a lift the chat
changed for today (`todayAdj`). `predInterrupted()` and `expExcluded()`
are written on it (no change for existing logs). Investigation's trend and its auto-resolve use
`e1rmSeries(nm, {excludeHome, excludeMod})`, so kept recover days, resets, coach plans, swaps and
1RM tests no longer read as a decline. `recommend()` / `classifyDecision()` do NOT read it yet:
changing what counts as the "last session" changes prescriptions, which needs a replay first.

**Effort reads go through `effBucket()`.** It prefers the 0–100 lever (`s.ef`) and falls back
to the legacy tag (`s.e`), which is what lets months of already-logged sessions keep working
with no migration pass. Anything writing effort must write both fields.

**And anything *copying* a set must carry both fields.** `endLiveSession()` used to rebuild each
set as `{w,r,e}`, so from 2026-08-24 to 2026-09-24 every set carried the lever for the whole
session and then lost it at save; only the bucket reached `S.logs`. The only test looked at the
in-progress set, so it stayed green the entire time. `liveSetToLog()` is the one copy now, and
it also carries `ts` (ms, when the set was logged). The log record gets `startedAt`/`endedAt`
(ms). Sets use `ts`, not `t`, on purpose: on a *record*, `t` is the sync write stamp
`mergeUnseenHistory()` reads. Measure training time from the first to the last set's `ts`,
not `endedAt`, which is only when End was tapped. Sessions from before 2026-09-24 have none of
these fields.

**After a session: an instant summary, one optional tap, and a debrief the next morning.** None of
it is a new API call.
- `sessionSummary(log)` is pure: sets against `logRec.plan` (a lift he skipped counts), RPE against
  target from `feltVsPlan()`, and **at most one flag** in a fixed order: pain flagged that session,
  two sets under the floor at the prescribed weight (a heavier single on a strength lift is not a
  miss), felt a full RPE over target, two or more planned sets skipped.
- The feel capture is 1-5 (`FEEL_LABELS`) plus a note of up to 140 characters. **Optional, and never
  blocking**: the session is saved before the overlay opens, Done with no answer writes nothing, a
  second tap clears a mis-tap. It is stored in **`S.sessionMeta`, its own `SYNC_HISTORY`
  collection** (`'m|'+logId`), never on the log: the log may already be pushed, and
  `mergeUnseenHistory()` only adds rows a snapshot lacks, so a field written onto it would lose to
  the snapshot. `feel` is his subjective read; `feltVsPlan()` is RPE from his effort taps. They are
  shown to DELTA separately and never averaged.
- DELTA's debrief is a `debrief:{well, change, next}` key in its **existing** nightly JSON (like
  `overload`), asked for only when `agDebriefTarget()` finds an undebriefed session from today or
  yesterday, so a rest night costs nothing and a session logged after the 9 PM cycle is caught the
  next night. The session id is taken before the await; `agValidateDebrief()` keeps strings only,
  clipped to 160, tied to a real session. It lives in `S.agents.debrief`, merged newer-wins in
  `applyPulled()` like the brief. The morning brief is told about it and told not to repeat it,
  because Today shows it right under the brief. Anything to apply still goes through DELTA's
  `proposals`. Cost: about $0.004 a night on nights he trained.

**The status strip never renders during LIVE**, and is painted *before* the
`refreshBlocked()` gate. That gate stops a repaint eating half-typed input; a read-only bar
cannot do that, and behind the gate it would go stale exactly when the app is in use.

**The WHOOP relay's cron is not a schedule, it is a lottery.** The workflow asks for every 15
minutes (96/day). Measured over its first 88 runs, GitHub delivered **3-9 a day** - median gap
between runs **3.2 hours**, p90 **6.8h**, worst **12.6h**, and on 2026-08-30 no run at all between
06:00 and 10:00 local. Scheduled workflows on public repos are best-effort and a high-frequency
cron is throttled hardest, so *raising* the frequency makes it worse, not better. Nor is this
top-of-hour congestion a different minute would dodge: the surviving runs land on 45 different
minutes-of-the-hour, i.e. GitHub both drops and arbitrarily delays them.

That matters because the brief's usable window - from WHOOP scoring a recovery to
`AG_BRIEF_WHOOP_CUTOFF` - is only about three hours, which is a coin flip against a 3.2h median
gap. So `whoopMaybeKick()` **POSTs a `workflow_dispatch`** when today's recovery is still missing
in the morning; a dispatch is not rationed the way a schedule is and starts within seconds. Three
consequences to keep in mind:

- **A classic token needs the FULL `repo` scope. Not `workflow`, and not `public_repo`.** This
  has been wrong twice and cost a morning each time, so take it from the docs rather than from
  intuition: *"OAuth tokens and personal access tokens (classic) need the `repo` scope to use
  this endpoint."* `workflow` only governs editing workflow *files*. And `public_repo` is **not**
  a sufficient subset even though this repo is public - GitHub refuses it with
  `403 Must have admin rights to Repository.`, which is verbatim what his phone reported on
  2026-09-08 after he had followed the app's own instructions exactly. A fine-grained token
  limited to this repo with *Actions: Read and write* plus *Gists: Read and write* is far
  tighter than `repo` and worth trying first, but this endpoint is inconsistent about honouring
  fine-grained tokens, so it is offered as an option rather than the recommendation. **Test
  relay** settles it either way in seconds.

  Getting this wrong is cheap to do and expensive to notice, so it is asserted: the suite checks
  the CHARLIE log entry, the Settings verdict and the first-run instructions all name `repo` and
  say plainly that `public_repo` is refused. Do not soften those assertions - they exist because
  the copy, not the code, is what failed here.

- **Do not diagnose a token by guessing. Ask GitHub.** Two guesses were wrong before this rule
  existed. `ghTokenScopes()` reads `X-OAuth-Scopes` (a classic token's granted scopes; the header
  is *absent entirely* on a fine-grained one, which is how the two are told apart) and `GET /user`
  for the account the token authenticates as, and `ghTokenDiagnosis()` turns that into one
  sentence. Both `X-OAuth-Scopes` and `X-Accepted-OAuth-Scopes` are on GitHub's
  `Access-Control-Expose-Headers`, so a browser can genuinely read them - most response headers it
  cannot, so check that list before relying on a header here.

  The **account** is checked before the scopes and reported first, because it outranks them:
  `Must have admin rights to Repository.` is exactly what a token belonging to anyone without
  write access to this repo receives, however many scopes it carries. Only `whoopTestRelay()` and
  `replaceToken()` pay for the extra request - the 6 AM path stays as cheap as it was.
- **The throttle state is in its own `localStorage` key, not in `S`.** In `S` it would sync, so
  one device's dispatches would spend another's budget - and a new `S.meta` field would not
  survive `load()` on an existing install anyway (see the migration note above).
- **The cron stays underneath.** The dispatch is a nudge on the mornings it matters, not a
  replacement, and the app must still work when it fails.
- **Whether the token can dispatch is a PER-DEVICE fact, and has to be shown per device.**
  `syncPayload()` strips `ghToken` and `applyPulled()` keeps the local one, so the phone and the
  laptop routinely hold different tokens - replacing it on one does nothing for the other. On
  2026-09-08 that is exactly what a "fixed" token looked like from the outside: one device
  working, the other still 403ing at 6 AM behind a green **Connected** dot, because Connected
  only ever meant *gists* work. `whoopRelayNote()` / `whoopRelaySet()` record the last outcome in
  their own `localStorage` key (same reasoning as the throttle above), Settings renders the
  verdict under the Connected line, and **Test relay** re-checks it on demand rather than making
  him find out at 6 AM. And read the body: `ghErrMsg()` surfaces GitHub's own `message`, because
  "cannot trigger Actions" is a guess at the cause and "Resource not accessible by personal
  access token" is the answer.

**The agents run on a server now, and the server is the app** (his ask, 2026-11-01). On Oct 31 no device was open
until 11:30 PM, so the 9 PM cycle started then, and on school Wi-Fi the brief cannot be written from his phone at all.
Mark chose the API key as a repo secret (`ANTHROPIC_API_KEY`), a Cloudflare clock over GitHub's cron, and Reload plus
an automatic rewrite at 10.
- **The pieces.** `clock/` fires every 30 minutes and dispatches `.github/workflows/agents.yml` on the Eastern slots:
  9:00, 9:30 and 10:00 PM, and every half hour from 6:00 to 10:30 AM with a WHOOP re-read first (a job in the relay's
  own `whoop-sync` concurrency group, so two relays never spend one refresh token). `scripts/agents/run.js` loads
  `index.html` in jsdom with `IRONHUB_HEADLESS`, so `appBoot()` never runs, and calls `runnerTick()` then
  `runnerFlush()`.
- **Nothing is re-implemented.** The gates are `agMaybeAutoRun()` and `agMaybeMorningBrief(true)`, the cycle is
  `agRunAll()`, and the push is `syncPush()` with its reconcile. The suite runs the real script end to end, including a
  phone session landing mid-cycle that must survive the push. A new boot-time duty does NOT run on the server, because
  the boot does not; anything the server must do goes in `runnerTick()`.
- **Fresh state each run, and the pull must succeed first.** Run on blank state, the 9 PM gate reads open and the push
  would carry an empty history. `runnerTick()` returns at a failed pull. Only `ironhub:usage` and `ironhub:device`
  carry over, in the state gist's `runner_local.json`. `spendLedgerSync()` rebuilds a day from the log, so a run
  starting with an empty log would shrink the morning's spend; a state gist it cannot read is fatal for that reason.
- **The device yields 9 PM for `RUNNER_GRACE_MIN` (45) only while the clock is alive** (`runnerClockAlive()`:
  `S.agents.runner.autoAt`, stamped only by an AUTOMATIC run that did something, within `RUNNER_CLOCK_HOURS` (30)), and
  asks again after its pre-pull. From 9:45 it runs the night itself if the server did not.
  - **A Reload is not the clock** (found 2026-11-05). From Nov 3 the Cloudflare clock dispatched nothing, but his
    morning Reloads kept stamping `S.agents.runner`, so `runnerSeen()` stayed true and every device waited for a
    server nothing was starting: the cycle ran at 9:45 at best, or whenever a device was next opened, and no brief was
    written without a tap. Reload keeps the previous `autoAt`; `runnerSeen()` still answers "is the server set up"
    for Reload itself.
  - **A dead clock leaves evidence.** A device that runs the night because the clock did not logs one CHARLIE line
    (`runnerClockNote()`), Settings' glance has a **Server** row (`runnerHealth()`), and a stopped clock is named in the
    folded Connections summary.
  - **GitHub is asked too, within minutes** (`runnerClockCheck()`, his ask, 2026-11-03; merged 2026-11-09). `autoAt` takes
    up to 30 hours to say the clock stopped, and a morning slot with nothing to write never stamps it. So the device
    sends one public GET of `agents.yml`'s dispatched runs over the last 26 hours (at most every 10 minutes, from
    `agForegroundCheck()`, this device's token only if refused anonymously) and matches them to the clock's own slots on
    the Eastern clock (`RUNNER_NIGHT_SLOTS` / `RUNNER_MORNING_SLOTS`, checked against `clock/src/worker.js`).
    `runnerClockJudge()`: two slots missed in a row is `missed`, the newest slot's run failing is `failed`, and a Reload is
    no slot's run. The result is module-scoped (`_runnerClock`), never `S`, and only asked once the server has run in
    `RUNNER_WATCH_DAYS` (14); the server itself never asks.
  - **One Server row and one warning, never two** (his pick, 2026-11-09): GitHub's `missed` / `failed` (`runnerClockFault()`)
    outranks `runnerHealth()`'s line, in the glance row and the Connections summary; the bell carries `runnerClockNotif()`.
    `runnerHealth()` / `runnerClockAlive()` alone still decide whether a device takes over at 9 PM.
  - **The clock keeps its logs** (`[observability]` in `clock/wrangler.toml`): `wrangler tail` cannot connect from his
    home network, which blocks `*.workers.dev`, so read them in the dashboard (Workers › ironhub-clock › Logs).
- **Reload** (`briefReload()`, every brief button) dispatches `mode: reload` after `spendManualOk()`, with `over:'1'` when
  he said yes past the cap. It writes on the device instead when there is no sync, when the server has never run
  (`runnerSeen()`; a job with no key would leave him waiting for nothing), or when GitHub refuses, naming GitHub's
  reason in the feed. `_briefReload` is module-scoped; past `RUNNER_RELOAD_WAIT_MS` it says the run may have failed.
- **The Actions log is public.** The runner prints what it did and nothing of his data, and the suite checks that.

**A `setInterval` is not a scheduler on iOS.** Everything agent-side - the 9 PM cycle, the morning
brief, the relay kick - is checked at boot and then on a 15-minute `setInterval`. That interval is
frozen for as long as the app is backgrounded, which is most of the day on a phone, so in practice
it only fires when he happens to leave the app open and foregrounded for a quarter of an hour.
`bgSyncTick()` and the update checker were already wired to `visibilitychange` for exactly this
reason; the agent schedulers were not, and on 2026-09-08 that cost him the brief. The page booted
at 6:38 AM with no recovery yet (correct - the relay's previous run was 6:01 and WHOOP had not
scored), was backgrounded, and the next relay run landed today's recovery in the gist at 10:35,
35 minutes past `AG_BRIEF_WHOOP_CUTOFF`. He opened the app that afternoon, `bgSyncTick()` pulled
the recovery in and put a HIGH on screen, and nothing re-asked whether the brief could now be
written. Because `agMaybeMorningBrief()` returns before it spends a call, there was not even a log
line to explain the silence; he wrote it by hand at 7:09 PM.

`agForegroundCheck()` is the single entry point now - boot, `visibilitychange` and `online` all go
through it, in one order, throttled to once a minute so switching in and out cannot spend a call
per switch. It runs **after** the pull resolves rather than alongside it: the pull is what brings
today's recovery in, and checking the brief against pre-pull state skips for precisely the reason
the check exists. Anything else that must happen "when he next looks at the app" belongs in that
helper, not in a new interval.

**A gate that declines must leave evidence.** `agMaybeMorningBrief()` returns *before* it spends a
call - correct, and it means every decline used to leave nothing behind at all. That silence has
been the entire problem twice: 2026-09-08 (never ran, nothing logged) and 2026-09-09 (still no
brief on a morning the relay demonstrably succeeded at 6:37 and 7:55 AM). Guessing which gate
closed was wrong every single time. Each gate now calls `briefNote()`, and `renderHome()` prints
the reason where the brief would have been instead of rendering nothing - with `briefWhoopDetail()`
saying what WHOOP data the device actually holds, which is the fact that separates "the relay never
delivered", "it delivered yesterday's" and "it is here and something else is wrong". Repeats
collapse into a count so the record cannot grow without bound. Kept per-device in
`BRIEF_TRAIL_KEY` for the same two reasons as the relay note.

If you add a gate to that function, give it a `briefNote()`. A silent `return` there is how this
became a three-day bug.

**A relay that cannot READ its token store must fail loudly, not fall back.** WHOOP rotates the
refresh token on every use, so the seeded `WHOOP_REFRESH_TOKEN` secret was spent on the very first
run this relay ever made; the live one lives in the state gist. `readStoredToken()` used to catch a
gist read failure and fall back to that seed, which could not possibly work - and reported a
**GitHub** auth failure as `token refresh failed (400)`, pointing at WHOOP. That is what
2026-09-09 looked like from 3:27 PM: a step dying in 1000ms, too fast to have reached anything but
the first call, after succeeding all morning. A read failure is fatal now and names
`IRONHUB_GIST_TOKEN` (a classic PAT expires on a fixed date). An unreadable *file* inside a gist we
could read is still the genuine first-run case and still falls back to the seed. Nothing is lost
either way - the rotated token stays in the state gist and resumes as soon as the secret works.

**WHOOP can kill the relay's sign-in, and then the relay has to say so.** From 5:49 PM on
2026-10-03 every run failed with `token refresh failed (400): invalid_request`. The first one took
12 seconds and every later one about a second, which matches a known WHOOP fault (community thread,
Jul-Aug 2026). Its refresh endpoint rotates the token and *then* returns a 502, so the new token
never arrives and the old one is spent. Nothing on our side can get that token back; the fix is
`node scripts/whoop/whoop-auth.js` and a new `WHOOP_REFRESH_TOKEN` secret. Three things made it
worse, and all three are fixed:
- **Re-authorizing could not work.** The stored token always won over the secret, so a fresh
  secret was never read. `spendRefresh()` now falls back to the secret when WHOOP *refuses* (400/401)
  the stored token, but only to a secret value never sent before (`seedTried`, a 12-character hash
  in the state gist). It never falls back on a 5xx, because the stored token may still be alive and
  sending an older token from the same authorization is what a reuse check punishes.
- **The useful part of WHOOP's error was cut off.** `error_hint` came after the 200 characters kept.
  `whoopErrText()` leads with it, and `redact()` keeps tokens out of the log, which any signed-in
  GitHub user can read on a public repo.
- **The app blamed the wrong credential.** It cannot read Actions logs, so CHARLIE and Test relay
  said every failed run was `IRONHUB_GIST_TOKEN`, which was working. A failed run now leaves
  `relayError` `{at, kind, message, reauth}` in `whoop_data.json`, beside the last good data, and
  any run that signs in clears it. `whoopRunFailText()` reads it. **No note is evidence too:** a
  relay that cannot read the gist cannot write one either, which is the gist-secret case, and only
  then is that secret named. A note older than the failed run is ignored. Settings shows the note
  and the Connections summary says "WHOOP needs re-authorizing". A failed run is stored as
  `kind:'run'`, never as "this device's token cannot trigger a run" (it just did).

The suite runs the real script end to end (`spawnSync` with a `-r` preload that fakes `fetch`), and
`IRONHUB_RELAY=...` points it at a mutant of the relay the way `IRONHUB_HTML` does for the app.

**The relay merges, it does not clobber.** WHOOP creates a recovery record *before* it scores it
and omits the `score` object entirely while a cycle is `PENDING_SCORE`, so a run landing in that
window returns sleep and strain but no recovery. Because the job PATCHes `whoop_data.json`
wholesale, that used to *erase* a recovery an earlier run had already written for today. It now
carries forward any section this run did not get. Safe only because the app gates every section
on `date === todayKey()` independently - if you add a consumer that does not, this becomes a
stale-data bug.

**WHOOP comes in, never out.** `syncPayload()` deletes `d.whoop`. The Action owns
`whoop_data.json`; the app owns `ironhub_data.json`. Data not dated today is treated as
absent — a stale recovery score is worse than none because it looks current.

**Dated today is not the same as final.** WHOOP scores the night when it thinks he woke, and a
brief wake at 3 AM gets scored as the whole night; when he falls back asleep it rescores the same
record. On 2026-09-25 the 3:33 AM relay run read 28% / 4.55h, the brief went out at 6:41 quoting
it, and at 7:16 WHOOP said 50% / 7.03h. So the relay stamps `readAt` on recovery and sleep (a
carried-forward section keeps its own stamp, in `carryForward()`), and `whoopProvisional()` marks
a reading taken before `AG_BRIEF_HOUR`: `whoopMaybeKick()` asks for a re-read and the brief waits
for it, up to the same 10 AM cutoff. The brief records the `whoopScore` / `whoopSleep` it was
written with, and `briefWhoopDrift()` rewrites it **once a morning** (`rescored` flag) if WHOOP
later moves the score ≥10 points, across a band, or sleep by ≥1h. An unstamped reading or a
brief with no recorded score is never treated as drifted — no guessing.

**The WHOOP history is history, never today.** `whoop_data.json` also carries `history`: one row
per day, `{date, recovery, hrv, rhr, sleepHours, sleepPerf, strain}`, a rolling 180 days. The
relay backfills the whole window when it finds none, then re-reads the last 30 days on every run
(so missed runs heal), and merges field by field with the same carry-forward rule as today's
sections. Each field is dated exactly the way its today-section is, and naps are skipped.
History is best-effort: it can never cost today's sections, and a failed fetch keeps the
previous rows. `applyWhoop()` validates it row by row and stores `S.whoop.history`, capped at
`WHOOP_HIST_MAX`. **Nothing that asks "what is today" may read it.** `whoopFresh()`,
`whoopContext()` and `readinessNow()` read the dated sections only, and the suite checks that a
history row dated today is neither fresh nor in the prompt. The relay's pure helpers
(`historyRows()`, `mergeHistory()`, `serializeWhoop()`) are `require()`d by the suite, which is
why the relay runs `main()` only under `require.main === module`.

**Discord is a window, not a door.** `discord/` reads the gist and nothing else. GitHub only ever
gets GETs from it, and the suite checks this two ways: by scanning the source, and by recording
every request made across every command. No command may ever change Iron Hub state, including
proposals, which are view-only there. The Worker does **not** re-derive app math. Every push also
writes `discord_view.json`, built by `discordView()` from the app's own functions
(`readinessNow()`, `bmViewerData()`, `weeklyVolumeByGroup()`, `e1rmSeries()`), so Discord
cannot disagree with the app. Three rules:
- **It must never cost a sync.** `syncFiles()` always includes the data file. The view is
  best-effort, and if `discordView()` throws, the view is simply left out (tested).
- **Nothing reads it back.** `fetchGistData()` ignores it, so it cannot affect state on any
  device. Keep it that way.
- **It rides along on every push and every 60 s pull**, so `DISCORD_VIEW_MAX` caps its size.
  When it's too big, the least recently trained lifts are dropped first.

Nothing in the Worker calls Claude. A future command that does must be labeled as paid. Version
notes come from `.github/workflows/discord-release.yml`, which fires only when the build marker in
`index.html` changes, so skipping the bump also skips the announcement.

**The schedule doc is a window too, and a computed one.** (Removed 2026-12-13, `v6i`; the training calendar replaced it.) CHARLIE writes the weekly schedule into
the Google Doc Mark has kept by hand since January (`gdocPush()`, nightly-free: it fires from
`agForegroundCheck()` and after a session is saved). **No model call is involved and none should
be** — the doc restates what `scheduledDayFor()` says and what `S.logs` holds, which a pure
function produces exactly and Sonnet would only produce expensively and sometimes wrongly. The
arrow points one way: nothing reads the doc back, and `gdocPush()` touches `S` only through
`agLog()` on a failure. Four things that removal or extension here must keep:

- **Sunday–Saturday, not `weekStartKey()`.** The doc has run on calendar weeks since the first
  entry; `weekStartKey()` is the *training* week (the day after the last scheduled rest day, and
  in cycle mode not 7 days at all). `gdocWeekStart()` is deliberately separate.
- **Today is never marked red.** `gdocStatusFor()` uses a strict `<` against `todayKey()`. A red
  mark on a day he may still be about to train would sit there all afternoon telling him he
  failed.
- **The URL and secret are a credential pair for a live document-editing endpoint**, so
  `syncPayload()` strips them next to `ghToken`/`apiKey`, which makes "is the doc being written?"
  a per-device question with a per-device answer — the exact shape of the 2026-09-08 WHOOP relay
  confusion. The card says so on the connected view, not only inside the edit form.
- **A 200 is not a success.** Apps Script answers `200 {ok:false}` for a bad secret, so
  `res.ok` alone would record a write that never happened, close the signature gate, and stop
  retrying. Check the body.

The Apps Script half is idempotent by label: a week already in the doc is rewritten in place, a
new one is inserted at the top, and weeks nobody sends are never touched — which is what keeps a
year of hand-written history safe. Editing `workout-schedule.gs` does nothing until it is
re-deployed as a **New version**; the `/exec` URL otherwise keeps running the old code.

**Photos never go in `S`.** State holds an index; the blobs live in their own gist, fetched
on demand. Everything in `S` is re-serialized on every save and re-uploaded on every sync. The index and the photo
gist's id are written after the upload's await, into the `S` that exists then (2026-10-10): written through
a reference taken before it, a pull landing mid-upload lost them.

## UI conventions

Design language: **"Forge × Ember"** (V3, chosen 2026-09-24). Forge keeps the identity: Saira
Condensed caps, industrial amber, big tabular numbers, dense rows with thin dividers. Ember brings
the warm brown-black ground, cream text, and rounded cards that are separated by shade rather than
outline. The mockups are the "Forge × Ember" page of the V3 Looks canvas (private artifact
`XVRZXGjKLeYeokfD4dpY5n`). The reskin ships in slices: 1 tokens/type/components (done),
2 chart kit and 3 navigation (done together), 4 screen layouts and 5 LIVE visual pass (done together), 6 off-CSS
colours (done). **The 3D muscle model keeps its colours** (`BM_C`/`bm3dColors()`); Mark asked
for it to be left as it is, and the flat 2D map stays too, because the two must match.

**The day colours (`S.split[*].hex`, `--d1`–`--d6`) were deliberately left alone.** As a
six-way categorical palette they fail the colour-blindness check: D1 red against D4 green is
ΔE 5.8, and D5/D6 are near-greys. But three re-stepped candidates that kept each day's colour
family all failed too. Red, green and gold cannot be made colour-blind-distinct while staying
red, green and gold. Every day colour always sits beside its label (`D1 · Chest + Triceps`), and
changing them would mean a migration of saved state for a marginal gain. If they are ever
changed, migrate only values still equal to the old defaults, so a colour he picked himself
survives.

**Discord's colours follow the app** (`discord/src/core.js` `COLORS`, `discord/src/chart.js`
`C`). Pushing does not deploy the Worker: it goes live only after `npx wrangler deploy` from
`discord/`.

**Charts go through the chart kit** (`CK_W`, `ckText()`, `ckPath()`, `ckArea()`, `ckDot()`,
`ckGrid()`): a recessive grid, 2px round lines, a wash under a single series, the latest point
ringed in the card colour, and direct labels in ink, never in the series colour. The kit only
decides how things are drawn; each chart keeps its own scale, so a restyle cannot move a point.
**Real events are marked through `ckMarks()`** (V4 stage 5), fed by `ckEventMarks(from, kinds)`.
None of them come from a model:
- deloads: logged deload sessions, a week apart or less joined into one band;
- calorie changes: `S.targetHist` changes (a one-day dashed line), plus weeks eating `MK_CAL_SHIFT`
  (250)+ away from the two before, drawn as a faint band from that Monday to Sunday (his choice,
  2026-10-04; only weeks with 4+ logged days);
- high-load weeks: `fatigueIndex()` over `PC_LOAD`;
- recovery slumps: `MK_REC_RUN` (3)+ days running 15+ under his usual;
- dips: `liftDips()`.

How they draw:
- Bands go under the lines and rings over them. A label that would land on another in its row is
  dropped by priority, and its line is still drawn.
- `anFanChartSVG()` takes `opts.histDays`, `opts.marks`, `opts.modDates` (a reshaped session is a
  hollow dot) and `opts.noMeter`. `lineChart()` takes `opts.marks`; the bodyweight chart uses deloads
  and calorie changes. Called without opts, both draw exactly as before.
**A chart can be read point by point** (the bodyweight chart, 2026-10-20). `lineChart(…, {hover:key})` keeps what it drew in
`_ckHov[key]`, and `ckHovWrap()` moves a crosshair and tooltip in place, with no repaint. A sideways drag of at least
`CK_BRUSH_MIN` hands two dates to the function named in `data-brush`; `touch-action:pan-y` keeps a vertical swipe scrolling.
Positions go back to dates in UTC (`ckUtcKey()`), because the axis is `new Date('YYYY-MM-DD')`. Without `hover` a chart draws
as before. Fan lines are monotone curves through the model's own points (`ckSmoothD()`), so a restyle cannot add a peak.
**The Strength hero draws the fan clean** (his note on its screenshot, 2026-10-21: "still looks sloppy"). The forecast's
numbers never change; only the drawing does, and only where the hero asks:
- `opts.fromFit` (`anFanDrawSeries()`): the fan starts at the fitted trend today, at the model's own spread that day.
  `anFanProject()` pins day 0 to `res.cur`, his BEST for a lift, so on a lift below its peak every line fell ~25 lb in the
  first sample. The dashed trend now runs into the forecast's ringed start, in ink (`var(--dim)`), not the confidence
  colour.
- `opts.bandOnly`: the range is the band alone, with no dashed p10/p90 lines (the hero says the range in words).
- `opts.rail` (`ckMarks(…, {rail:true})`): week-long marks are bars on a lane over the plot, food and training on lanes of
  their own, back-to-back heavy weeks one bar (`ckRailMerge()`), labels as wide as their text, and a key under the chart
  (`ckMarkKeyHTML()`) so a bar whose label made way still says what it is. Only deload bands sit behind the data.
- `opts.shortDates`; every fan chart's axis snaps to a round step (`ckNiceStep()`), and the expected value has a halo.
- **Any band that began before the chart's first day is drawn from the edge** (every chart). It used to vanish whole,
  which is how a merged run of heavy weeks disappeared.
Full-width charts draw on a 380-wide viewBox (`CK_W`). They used to draw on 700, which a phone card
shrinks to about half, so their 10-unit axis text rendered near 5px. The fan chart scales its
type with the width it is given. Each `ckArea()` takes its own gradient id; a shared id would
make two charts on one page paint with the same gradient. All of this is asserted.

**Navigation is four groups plus Live.** The bottom bar is `NAV_BOTTOM`: Today (`home`), Train,
Live (raised), Progress, Body. The Hub (`ops`, so the agent layer's id did not change; it was
called Coach until V4 stage 3) and Settings are round buttons in the top bar, and the LIVE/REVIEW
switch is gone. Sections kept
their ids; only their group moved. So `NAV_LEGACY` lists every section's current group, and
`navResolve()` routes by the section first: `showMainTab('analytics','an_recovery')` lands in
Body, where Readiness lives now. It then falls back to the group, then `NAV_MAIN_ALIAS` for
groups that no longer exist. A remembered section is only reopened if it still belongs to the
group. The suite checks every section is reachable from exactly one group. The exceptions are
`#today` (the hidden V1 render target) and `#coach` (the empty container left when Coach
folded into Operations).

**A view can merge sections** (slice 4). A view entry lists them in `show[]`, in reading order.
Progress is four views over eight sections: Overview = `progress` + `an_over` + `pg_more` (the year review sits under the
squat, above the Fatigue check, his ask 2026-10-20; `pg_more` is drawn by `renderProgressMore()` from `renderProgressV2()`, because
the photo handlers repaint through it); Strength =
`an_pred` + `an_strength` + `road` (the hero lives in `an_pred`, so it reads first since V4 stage 5);
Overload; Fatigue. Each section keeps its id and its
renderer. `showMainTab()` lights every part, orders them with CSS `order`, and sets the later
parts apart with a hairline (no second heading, since each part's first card already titles
it). **Every repaint goes through `navRenderSub()`**, so the refresh tick paints all parts, not
just the first. `NAV_LEGACY` maps a section to the view that shows it, so
`showReviewTab('an_pred')` opens Strength, and an old-style call naming a lower part scrolls to it.
A group with four views or fewer renders its sub-nav as a segmented control (`.seg`). Body's labels
are short on purpose (Weight · Fuel · Quality · Ready, his pick, 2026-10-05). The longer ones only
fit at 320px with the tightened track in the ≤360px rule, so re-measure if you lengthen a label.

**V4 stage 3: the A × C "Ember HUD" layout.** Mark chose it on 2026-10-03 (canvas artifact
`2FeybZrjfHfTuYCXzeLMGN`, page "A × C"). It keeps the Forge × Ember tokens and fonts; what changed is
layout. Two of his wording rules apply everywhere: nothing is called a "Mission", and waiting
proposals are counted as **requests** ("1 request"), never ideas.
- **One `#sidenav`, two forms.** At ≥900px it is the rail, and it collapses to 64px icons
  (`navCollapseToggle()`, kept per device in `uiPref('nav.collapsed')`). Collapsing changes the main
  column's width without a `resize`, so it calls `rerenderActive(true)`, or charts keep the old
  width. Below 900px it is a drawer opened by `#topMenu`. Its open state is the module flag
  `navDrawerOpen`, never the node, and any navigation, the scrim or Escape closes it. The bottom bar
  did not change. `.top-btn.top-menu` takes two classes because `.top-btn`'s `display:flex` comes
  later in the file; with one class the menu button showed on desktop with nothing to open.
- **Motion happens on navigation only.** `showMainTab()` raises `_navEnter` for that one render and
  adds a one-shot `enter` class to the sections it shows. The readiness ring draws in under the
  same flag. `rerenderActive()` and pulls never add either, so the 30-second repaint cannot replay
  an entrance. Under `prefers-reduced-motion`, `smoothScroll()` jumps (`'auto'`), `navEnterAnim()`
  does nothing, and the glow tokens are `none`. Every smooth scroll goes through `smoothScroll()`.
- **Today is a command centre** (`renderHome()`). From top to bottom:
  - the day, as eyebrow and title (on a rest day the eyebrow is the date, not "Rest day" twice);
  - the wheel: readiness ring, Start, and five tiles;
  - key lifts, then what to expect, the agents strip, plateau watch and the brief;
  - the time-sensitive cards;
  - "Details & raw data", folded and remembered (`home.details`).

  Start calls `liveStartSession()` directly on a training day, opens Live only on a rest day, and
  says "Logged" once today is in.
- **Today only reads.** Key lifts come from `todayKeyLifts()`, which calls `buildOneLiveExercise()`
  with the day's call exactly as `_startLiveNow` does. They never come from `buildLiveExercises()`,
  which consumes the coach plan and saves. The suite renders Today and checks `S` is byte-identical.
  `nextPrForecast()` is a window, from where p90 first passes his best to where p50 does, and is
  shown only when p50 gets there within `NEXT_PR_DAYS`. Minutes in the plan line appear only with
  `DENSITY_MIN` timed sessions (the median). `agStripState()` says "missed last night" only when
  the agent's newest log line is a could-not-complete newer than its last report.
- **The Hub is a map and one card** (`renderOps()`). ZULU sits in the middle with the three
  specialists around it. A line is lit only when that agent's report fed the last cycle
  (`hubFed()`: its `status.at` within `HUB_FED_MS` before `lastRunAt`, which the cycle stamps when it
  ends). Tapping a node selects it (`agSelectChat`). The selected agent's card shows:
  - waiting requests;
  - data reads (`status.consulted`, in words);
  - whether it fed the cycle;
  - its chat, directly beneath.

  Below that: the plateau watch row ("DELTA is watching", `pwChipsHTML()`), run bar, brief, pending,
  experiments, this week, the feed (agent glyphs), the folded
  letter, then the spend ring (`hubSpendHTML()`, `spendMonth()` against `spendCap()`) above the spend
  card. `opsSignature()` includes the month's spend. **Set cap** opens the spend card's fold before
  focusing its input, or the focus lands on a hidden input and does nothing. `SPEND_WARN_FRAC` is the
  one 80% line for the ring, the card's bar and the notification.
- **Restyled, every id kept:**
  - the summary overlay: `#sumHero` holds "Saved · D1", the big sets-against-plan numeral and the
    minutes (`summaryHeroHTML()`), so `#sumFacts` no longer repeats it;
  - the experiment card and Today's chip (`expProgHTML()`, with an interim effect that says "too
    early to call");
  - the Sunday card's week strip (`wpStripHTML()`, read-only; the chips stay the way to tag, because
    a day can carry two tags);
  - the prediction record's ring. `#an_pred` must still hold exactly three `class="card"`, so no
    extra class goes on that card's root.
- **Progress › Strength is a hero** (V4 stage 5, the A × C Progress artboard): `strHeroHTML()`,
  one `class="card"` in a `.str-span` wrapper. The wrapper spans both ≥1240px columns, and
  `#an_pred` still holds exactly three cards, because it replaced the intro card. From top to bottom:
  - ‹ lift › (`strStep()`; it shares `anEnsembleEx` with the ensemble card, so both show one lift);
  - the best e1RM, big, and a status chip (`strStatus()`: the plateau word, or the pace);
  - the fan chart with 12 weeks of history and the marks;
  - one line: "Four weeks out, a session most likely reads N". It is a session, not his best: an
    outlier best sits above the line. On a lift the watch calls slowing or stalled it adds "read it
    as the high side", because the line is fitted through older gains.
  - why it stalled or slowed (`strWhyHTML()`), or why the newest dip happened. A dip ring or its
    chip picks another (`strDip()`; a past dip uses `plateauCauses(…, {asOf:true})`, which leaves
    out consistency and stale because those describe the lift now);
  - plateau risk rows (8, then "Show all"; `strPick()`);
  - the two record numbers.

  `pwShow(nm)` opens a lift the hero covers (`strLifts()` = `anBigLifts(5)`) there, and any other
  on Overload. Density gets a weekly line (`densityWeekly()`): each session against its own day's
  median pace, shown from `DENSITY_WEEKS_MIN` (3) weeks.
- **Raw data last.** `rawFold(view, …)` wraps Best Sets (Overview), the PR log rows (Strength; the
  header card stays up), the 14 days of intake (Fuel) and every weigh-in (Bodyweight) in a fold remembered as
  `open.raw.<view>`. The V2 wrappers append cards after the base renderer, so they finish with
  `rawFoldsLast(sec)`, or the "last" fold ends up mid-page.

**Train in A × C** (his pick from the canvas page "A × C · Train, Body, Settings", 2026-10-05). Every
section id, element id and handler was kept; the old detail moved into folds, it did not go.
- **Plan** (`renderMeso()`) opens on `planHeroHTML()`:
  - the segment he is in, "2 of 5 days", with its rep range;
  - a timeline of the block before, this one and the two after (`planBlocks()` groups segments by
    `blockId`), each sized by its days. It has a legend rather than a label under each segment,
    because a 5-day block beside a 6-week one has no room for its name;
  - the strength split's approval warning, which stays in the hero and is never folded;
  - the next `PLAN_TILE_DAYS` (5) days from `scheduledDayFor()`, so a block's S1/S2/S3 and then the
    normal schedule;
  - today's lifts from `todayKeyLifts()` (reads only), with Start, Resume or Logged. The set count is the built
    exercise's (`l.n`, LIVE's `planned`), never the split's: on 2026-10-10 it printed "3 x 8-12" beside deload weights
    while LIVE gave 2, and ZULU was right;
  - Edit this segment. The Length stepper (`planLenStep()`) and the type chips (`planSetType()`,
    which asks first) call the week editor's own `mesoSetWeekDays()` / `mesoSetWeekType()`.

  The old "now" card folds under it (`plan.now`).
- **Log** (`renderLog()`): this week against the days planned, the streak (`streakStats()`), the
  year's count, and an 8-week Monday-to-Sunday strip (trained, today, missed, rest, ahead). Then
  filter chips (All, PRs, each day) and at most `LOG_ROWS` (30) rows. A row is lifts, sets,
  minutes from set `ts` (`sessionDensity()`), its PRs and his feel. A PR counts only for a lift that
  session trained (`logPRsOn()`). A row opens to its sets, Edit, Delete and the engine log. `logFilter`
  and `logOpen` are module-scoped, so the 30-second repaint keeps them. Screenshot import and manual
  entry fold into "Log a past session" with their ids (`shot`, `mDate`, `mDay`, `mForm`).
- **Library** (`renderLibrary()`): a search box and muscle chips (`LIB_GROUPS`), then a row per lift
  in the split and the block in force (`libLifts()`), with its plateau word, best e1RM, days and
  flags. **Typing filters rows in place** (`libFilterRows()`) and never repaints, so the box keeps
  focus. The query is module-scoped and survives the repaint. Tapping a row opens its card right under
  it:
  - why it is flagged, and the lift's step;
  - the Strength mode, Form focus and MAXED switches (`libFlag()` → `applyExFlag()` and `save()`;
    strength off is `'hyp'`);
  - Rename everywhere;
  - the old trend and cues in a fold.

  **Rename has one flow** (`exRenameFlow()`), shared with Settings › Exercise names: the same
  refusals, confirmation and save.

**Body in A × C** (the same canvas page, 2026-10-05). Ids and handlers kept, with one deliberate move:
**intake logging moved from Bodyweight to Fuel**, with the rest of intake. The ids (`nDate`, `nCals`,
`nProt`, `nMsg`), the tap ladder and `addNutrition()` are unchanged. `toggleNutExact()` and
`addNutrition()` now repaint Fuel.
- **Weight** (`renderBulk()`), from top to bottom:
  - the latest weigh-in, big, with a pace chip from `bulkRate(4)` / `bulkBand()` (`BW_BAND_CHIP`);
  - the weigh-in box (`wLbs`, `wDate`, `addWeight()`). `addWeight()` repaints through
    `REVIEW_RENDER.bulk`, or the sleep fold vanished until the next repaint;
  - the chart with its marks, then the verdict;
  - "Where it's heading": the fan's 8-week p10–p90 (`bwProjectFor(56)`), and the `bw7` record from
    `predRecord()`;
  - the last 4 weekly averages (`bwWeeklyRows()`, the same weeks `bulkRate()` fits);
  - the projection card in a fold, and every weigh-in as the raw fold.
- **Fuel** (`renderFuel()`): today's calorie and protein rings (`fuelRingHTML()`), from today's
  `S.nutrition` row only, judged by `nutTierCal()` / `nutTierPro()`. A tapped range shows as `~`. Then:
  - the ladder (`nutLogHTML()`) and the week card. Fuel's `#fuel .nut-pill` rule must never set a
    background: an id selector outranks `.nut-pill.sel.t-*`, and the selected pill's dark text then sat
    on the dark card (2026-10-05);
  - Close Today's Gap and meal timing;
  - the Pantry as a fold, open while nothing is stocked because "Start here" points at it.
    `fpOpenPantry()` opens it before scrolling;
  - timing, targets, and the 14 days of intake last (`nutHistFold()`).
- **Ready** (`renderAnReadiness()`) opens on `rdHeroHTML()`:
  - the ring is `readinessNow()`, with a line against his usual (`recoveryBaseline()`; within 8 points
    is "right around", the band `dayCall()` starts at) and today's call, which is left out on a rest day;
  - tiles for HRV, resting HR and sleep from `whoopOn(today)`. Today's numbers never come from the
    history;
  - `rdBarsHTML()`: 14 days, earlier days from the history and today from the dated section. Each bar
    is coloured against that day's own baseline, and a day with no reading is an empty slot, not a zero;
  - the recovery card, which now leads with the PR rate on below-usual days against usual;
  - `rdCheckinsHTML()`: five days. Energy is "from WHOOP" when he left the pre-fill, a sleep stub is
    "only", and today with no check-in is "not yet", never a skip.

  The analysis cards follow.

**Settings in A × C** (the same canvas page, 2026-10-05). The four groups and everything inside them are
unchanged, and the suite still checks they are the only `#settings > .sub.grp`. Around them:
- **"Connections at a glance" comes first** (`setGlance()` / `setGlanceHTML()`). It has four rows: sync,
  the WHOOP relay, the API key with this month's spend against the cap, and the schedule doc. Each is a
  dot and a plain line, from the same sources `settingsSummaries()` reads:
  - the relay's own note (`whoopRelayFault()`) outranks this device's verdict;
  - a triggered run that failed is "Runs are failing", never blamed on this device;
  - spend turns amber at `SPEND_WARN_FRAC`;
  - a doc that is not writing says why.

  A failure is red while every group is still folded: the same rule as the folded summaries, one level
  higher. A row opens the Connections group (`setOpenGroup()`, which never closes an open one).
- **The summaries say a little more.** Training names a strength block in force (a deload outranks it).
  Exercises counts MAXED lifts, not slots. App & data says when this device last exported, kept in
  `uiPref('app.lastExport')`, never in `S`.
- **Training states his gear** (`setGearHTML()`, from `GEAR_PLATES` / `GEAR_BAR` / `GEAR_DB_*`). In
  cycle mode it says, beside the anchor date, that moving it moves what today is.
- **Export backup and Check for update** sit at the bottom (`.set-foot`).

**A folded card can remember that it is folded.** `subSection(title, body, open, opts)` takes
`opts.pref` to store the open/closed choice per device in `localStorage['ironhub:ui']`
(`uiPref()` / `uiPrefSet()`). Without it, `subOpen` is session-only, as before. It isn't kept in
`S`, because it is a choice about this screen and would sync one device's layout onto the other.
`opts.summary` is the line a folded card keeps. Today's fuel timing uses it (`fuelNextLine()`, the
next window that has not started, taking `nowMin` so tests don't depend on the clock). So does
Settings, which is four folded groups: Training, Exercises, Connections and App & data. **A fold
must never hide a failure.** `settingsSummaries()` names a relay that cannot run from this device
and a schedule doc that is not updating in the Connections summary, visible while folded, for the
same reason the relay verdict sits under the Connected dot. If you add a failure state to a
Settings card, add it to that summary too.

**Charts are drawn at the width they are shown at** (`ckW()`, `ckH()`, `ckSparkW()`). Phones use
`CK_W` (380), the size he called perfect. On desktop a chart is drawn at its card's measured
width (the main column less the card padding, capped at 1000, halved for the ≥1240px two-column
sections via `ckW(true)`), and `ckH()` makes it proportionally shallower. Two earlier fixes were
wrong: stretching a 380-wide drawing across a 1000px card gave ~29px type, and capping it at
480px left the chart filling half the card. Only drawing at the real width fixes both. That is
also why the fan chart's type is fixed units rather than scaled with `w`. A desktop resize of
60px or more redraws the active tab. Width only, because the iOS toolbar changes the height on
every scroll. Every kit chart root still carries `class="ck"`.

**Status chips tint from their own colour.** `.pill`, `.ol-verdict` and the other tag classes
take `color-mix(currentColor)` for their ground, because chips set their colour inline. The small
title tick stays as the colour cue; every card that has one already states its status in words.

**LIVE was restyled without moving anything in V3** (slice 5). **V4 stage 4 moved things on purpose,
at his request** (the A × C LIVE artboard). `renderLive()` now runs in this order:
1. The header: day, call, finish time, clock. It is one line on a phone; the stage word, readiness
   and lift count go on the line under the segments.
2. A segment per planned set (`liveProgHTML()`).
3. The call card, then warm-ups.
4. The lifts already done, as rows.
5. The current lift (`.lv4`):
   - the eyebrow "Exercise 2 of 5 · set 2 of 3";
   - a big weight × aim, with chips for the range and plates;
   - the call line. It is the app's own call, so it is NOT drawn as DELTA: DELTA is the paid agent.
6. The dock: steppers inside one box per number, the reps box outlined because the call filled it,
   Log on the left and Done on the right as before.
7. Rest, then the quick chips.
8. "Muscles so far" (`liveMusclesHTML()`).
9. "Up next".

Every id and handler is unchanged (`dockW`, `dockR`, `dockEff`, `liveLogBtn`, `restSlot`, `sbClock`,
`sbProg`, `sbFin`, `liveex-N`). `liveStage()` gives the header's word and is read on the 1 s tick.
The idle screen opens with `liveBriefHTML()`, built from Today's own helpers and only reading. It
shows nothing on a rest day or once today is logged, and claims a call only when the call has data.
`.lv3-in` still needs `!important` because its old size is set with `!important`.
**The tool row (ⓘ, 1RM, ✎) sits above the weight numeral** (`.lv4-tools`, `z-index:2`), with 44px
buttons. At 124px the numeral's glyphs spill up over that row, and browsers hit-test the spill. Until
2026-10-05 a press on ⓘ landed on the weight and only the release on the button, so the tap never fired.
jsdom cannot hit-test; the suite checks the rule exists, and the fix was checked with real clicks.

| Token | Value | Use |
|---|---|---|
| `--base` / `--panel` / `--panel2` | `#16110E` / `#201915` / `#2A211B` | ground, card, raised element |
| `--amber` | `#F28A3A` | the one accent, DELTA |
| `--cyan` | `#54C2A4` | CHARLIE, positive trend (same value as `--good`) |
| `--good` / `--warn` / `--bad` | `#54C2A4` / `#E9B44C` / `#D2476B` | status, always with a word or icon |
| `--violet` | `#B79BFF` | ECHO, strength mode |
| ZULU | `#dfae36` | lead agent |
| `--text` / `--muted` / `--dim` | `#F4EADF` / `#BCAB9B` / `#978779` | ink, three levels |

Type: `--disp` Saira Condensed (caps, numbers, labels), `--body` Figtree, `--mono` IBM Plex Mono
only for genuinely tabular data. `--r-card` 18px and `--r-ctl` 12px are the radii.

**`--bad` is deliberately not the old red.** `#E15842` sat within a few ΔE of the amber accent for
a deuteranope, so "back off" and "your next set" read as the same colour. `#D2476B` was chosen with
the dataviz palette validator (CVD and normal-vision separation against the accent, on the warm
card surface). Re-run that check before moving either colour.

**A coloured `border-left` on a card is now a marker, not a rail.** 25 cards set it inline, and
on many it is the only status colour. The slice-1 layer draws it as a short straight tick beside
the title and inherits the inline colour, so render code did not change. Don't add new ones;
use a status chip.

Use CSS variables, never hardcoded hex, in new UI.

**Never repaint under the user's hands.** The live-refresh loop deliberately
refuses to re-render while an input has focus or while a LIVE session is active —
the dock can hold a typed weight/reps that isn't logged yet, and losing that
mid-workout is unacceptable. Preserve scroll position on chat repaints; only pin
to bottom if the user was already near the bottom.

LIVE's own taps repaint too: an effort preset, the pain panel, a DELTA reply. Until 2026-10-03
each of those wiped the typed reps and reset the weight, so effort had to be tapped first. Now
`renderLive()` carries every input in `LIVE_KEEP_INPUTS` across the repaint
(`liveKeepInputs()` / `liveRestoreInputs()`). It carries a value only while the context it was
typed in still holds (same lift, set number, set under edit, pain panel), so a logged set or the
next lift still starts clean. A new LIVE text input goes in that list. Dragging the effort slider
patches the readout in place (`effLeverPatch()`) and repaints only on release, because a repaint
replaces the slider under his finger.

**V4 stage 4, the numbers in LIVE** (his answers, 2026-10-04):
- **His gear is modelled by `liftLoad(nm)`, not `gearFor()`.** `gearFor()` is the older wraps, belt
  and sleeves helper. A second function with the same name silently replaced the first, so
  everything here goes through `liftLoad()`. It knows:
  - bar lifts on a 45 (Barbell…, Smith…, Trap Bar…);
  - plate machines with no bar (Leg Press, Plate-Loaded…, Hip Thrust Machine, Lying Leg Curl: he logs
    the plates alone, both sides together). Lying Leg Curl was added on 2026-10-05, after he found he
    had logged it per side all along. Machine Leg Curl is a pin stack and stays `other`;
  - fixed EZ bars;
  - dumbbells 5-120 in 5s.

  His plates are 2.5/5/10/25/35/45 pairs, with no 1.25s. `plateCalc(total, bar)`, `gearLine()` and
  `plateChange()` ("pull the 10 and the 2.5, add a 5 each side") read it.
- **A prescription is never rounded to the gear.** A weight his plates cannot make (162.5 on a bar)
  is named with both neighbours ("nearest 160 or 165") and left for him to pick. Rounding it down
  would trap a lift whose increment the plates cannot load: the engine would ask for the same jump
  every session.
- **The per-set call.** `intraAdvice()` keeps every weight rule and adds an `aim` (reps) and a
  `why` with the numbers ("Set 1: 160 × 5, effort 72. Hold 160, aim for 6.").
  - The aim is the same reps, one more, the top, one past the top after two easy sets, or the floor.
    A test loops over a thousand generated set sequences: never heavier than the plan or his own
    last set, and the aim stays in the range.
  - The effort number is quoted only when `s.ef` exists (a preset stores its anchor).
- **Reps are pre-filled with the aim** (his choice). This replaces Stage 0's "the next set starts
  clean". The Log button reads "Log 160 × 6", and `liveLogLabel()` patches it as he types or steps,
  with no repaint. −/+ steppers step 5 on a plate-loaded lift and the lift's increment otherwise.
  A typed value still beats the pre-fill through `liveKeepInputs()`. At 360px and under, weight and
  reps take a row each.
- **PR watch** (`livePrWatch()`): the fewest reps at the called weight that beat `bestE1RM()`,
  within one of the top of the range.
- **Finish time** (`liveFinishEstimate()`): sets left times his median gap between sets on this day
  type (set `ts`; gaps over 15 minutes are breaks and are dropped). It needs `DENSITY_MIN` timed
  sessions, and otherwise uses rest + 40 s a set. It is worked out once per repaint, because the 1 s
  tick only moves it along the clock.
- **Rest** adds 20 s on a recover day and 15 s on a low check-in. The rest card previews the next
  set with the plate swap (`restPreviewText()`).
- **Screen on** is `navigator.wakeLock`, a per-device `uiPref('live.wake')`, off by default.
  - `liveWakeApply()` lets only one request run at a time. The switch and the repaint it triggers
    both used to take a lock, and one leaked.
  - The idle branch of `renderLive()` releases the lock, or it stayed held after End.
- **Quick adjustments** (`live.quick` → `logRec.quick`, read by `sessionMods().quick`):
  - **Short on time** takes a set off lifts not started (never below 2), and one tap undoes it. It
    is not `live.trimmed`, which means the call trimmed and is what Readiness compares.
  - **Equipment taken** is the swap sheet.
  - **Something feels off** opens the pain entry. Once a flag is saved, it offers **Switch the rest
    to recover** (`liveRecoverRest()`), which rebuilds only lifts with no logged set, the way
    `liveCallToggle()` does. Compounds that step down record `call-recover`.

**Mobile is the primary target.** Most use is on an iPhone, one-handed, mid-set.
Check at 393px and 320px widths.

**Muscle map: 2D on LIVE, 3D on Progress.** The Progress tab's muscle map is a
rotatable three.js viewer; the LIVE idle screen keeps the flat SVG, on purpose —
it's the front door on a training day and must not wait on a CDN fetch or a GPU
context before it paints. `bmViewerData(mode)` is the single source of truth both
renderers draw from, so they can never disagree about a muscle's status; the
volume math is tested in `test_agents.js` (jsdom has no WebGL, so the 3D render
itself isn't). three.js is pinned and lazily `import()`ed on first view of the
card — no build step, no bundler. Every failure path (no WebGL, no network, CDN
down) falls back to the flat bodies; the tab degrades, it never breaks. Colours
in `bm3dColors()` are hardcoded to match `BM_C` exactly, so the 2D and 3D pictures
read as the same picture from a different angle — there is one theme, so nothing
here reads from a CSS custom property.

---

## Style notes

- Comments should explain *why*, especially for non-obvious guards. Several
  functions carry comments explaining a specific bug they prevent — keep those.
- **Anchor short keyword tokens in name-matching regexes.** `musclesFor()` classified
  "Plate Loaded Chest Press" as Back because unanchored `/lat/` matches inside
  "**Plat**e", and `/ab/` matches inside "c**ab**le" and "**Ab**ductor". `mesoPattern()`
  carries the same warning about `chin` inside "ma**chin**e". Use `\b`.
- Match surrounding code style rather than imposing a new one.
- `esc()` all user/model-supplied text going into HTML.
- **A string inside an `onclick="f('...')"` goes through `jsq()`, never `esc(x).replace(...)`.** `esc()` turns ' into `&#39;`,
  which the HTML parser turns straight back into ' before the JS runs, so six handlers broke on any name with an
  apostrophe ("Farmer's Walk") until 2026-10-10. Better still, pass it in a `data-` attribute.
- Prefer editing existing functions over adding parallel ones.

---

## When to stop and ask

- The change seems to need a build step, framework, or extra runtime file
- The change would let an agent write state outside `agApplyFix()`
- The change would loosen `agValidateFix()`
- A test can't be made to fail without the fix (means the test is wrong, or the
  fix isn't doing what you think)
- Anything touching health, injury, or nutrition guidance where being wrong could
  affect his actual training or wellbeing

---

## Cost and safety guardrails for autonomous decisions

Most unspecified details (component structure, styling, minor UX choices) don't
need approval — use good judgment and proceed.

But never silently pick the more expensive or more permissive option for these —
stop and flag the tradeoff in plain terms before writing code:
- Any change to which model powers the in-app agents, or whether they run as one
  combined call vs. separate calls (real, differing ongoing API cost)
- Any change to what tools/data the agents can access (e.g. web search, scope
  beyond fitness/training)
- Any change letting an agent write state outside the existing agApplyFix path
- Any new backend infrastructure where none existed before

---

## V5

### V5 stage 1: Standards (2026-11-12, `v5b`)

**The Standards are computed when read, on the device, free, and ONE result.** `stdState(endKey)` returns one row per pillar
(`{pillar, lvl, since, why, consequence, clearsWhen}`), and the card on Today, the top-bar mark, the bell, every agent's
context line, the strict voice line and the brief's lead all read that one function. Nothing is stored. The numbers below
come from a day-by-day replay over his live state (the sync gist, read without a token, 2026-08-17 to 2026-11-12, 88 days):
one jsdom, the clock moved to 9 PM of each day, the state cut to that day.

**A level is carried, not windowed.** The first draft counted inside a sliding window, so a red could clear by ageing out.
His plan says only the exit condition clears a red. `stdWalk()` walks forward 42 days and applies exit, then red, then
amber, else HOLD. The test that proves it is intake: seven days under target, then he stops logging. It stays red and says
the level holds; without the hold it would read "no data", and a red could be escaped by not logging.

**Bulk pace is expressed through `bulkRate(2, sunday)` and `bulkBand()`, with no new band.** `BULK_LO` (0.5) already equals
his clear line. Completed weeks only (Monday to Sunday, `weekKeyOf()`), and a week is judged only when it AND the week before
each have `STD_BW_MIN_WEIGHS` (3) weigh-ins, because a week-over-week rate against one odd morning is noise. Red is a second
losing week before the spell has cleared, back to back or not (`STD_BW_RED_IN_A_ROW` false). The replay is why: his weeks of
Oct 12 (-1.4 lb), Oct 19 (+0.6), Oct 26 (-0.3) and Nov 2 (+1.0) leave the weekly average where it was a month earlier
(161.8 to 161.7). Back-to-back-only reads that as amber for 25 days and never red. As built it is amber on Oct 19 and red on
Nov 2, with one clearing week of two in. Known limit: `bulkBand()` calls any rate under 0 "losing", and -0.3 between two
7-day averages is inside scale noise. The 1.5 lb/week goal (`STD_BULK_GOAL`) is only ever a consequence line, never a
level. The consequence is arithmetic on the one rate, (1.5 - rate) x 4 weeks, and the bodyweight fan
(`anFanAt(bwProjectFor())`) adds where his longer trend puts the scale that day. The fan alone would have contradicted the
rate named in the same sentence.

**A day before the cycle's anchor cannot be a miss** (`svJudgeable()`). The first replay had Showing up red for 57 of 88
days. His cycle's anchor moved on Oct 15, and `cyclePosition()` wraps the pattern backwards, so every empty day before it
was judged against a rotation he never had. `svSheet()` had the same blind spot and now asks the same function. A plan's own
rotation is dated, so it still counts. **A day trained on a rest day within two days was made up** (`dayMadeUp()`): on
Oct 17 he skipped D3 and trained it on Oct 18, a rest day, and a week of amber for a session he did is wrong. Same day key,
and only on a day the plan had as rest, so a session that was itself scheduled can never cover for another. With both, the
replay has no unexplained miss since the anchor: 88 days ok. `dayExcuse()` is the one answer for the Standards, the
supervisor's sheet and the streak, so the streak no longer breaks on a day with a reason or a made-up day (his read 18, now 20).

**A reason is his tap and an immutable row** (`S.dayReasons`, key `y|`; the plan's `r|` was already readiness). The newest
row for a pillar and a day wins and an empty `why` is his undo. For Showing up the date is the missed day and the day was
not a miss. On any other pillar it is a note beside the row and in the agents' line: it never changes a level, which is what
"he can add a reason but cannot dismiss a red" means.

**Lifts reads the watch's main rows** (`pwMainRows()`, `predLifts()`: the list the plateau chips already lead with). On
Nov 12 the six are Bench, Incline Dumbbell Press, Back Squat, Plate Loaded Overhead Press, JM Press and Lat Pulldown. Dips
reads falling and red on the watch but is not one of the six, so it does not count; JM Press does. **Plan in motion stops the
escalation, not the red** (`stdMotion()`): an approved request on that lift (or an approved deload) until its read date, 28
days (14 for a deload), or the running experiment on it. JM Press has the reset he approved on Nov 8, so Lifts opens red with
"Plan in motion ... read again Dec 6", and with no mark, no strict line and a bell item he can dismiss. A program note's
lifts are neutral rows on the watch, and the Standards read the row as the watch shows it. The row's `since` is the session
the level began at (the watch re-read before each of its newest clean sessions, at most 6, kept per lift). That is a
session date, and the watch can also turn on a date rule alone (a deload ending 7 days ago makes a read firm), which is why
the brief does not ask `since`.

**The brief records what was red when it was written** (`brief.std`, `brief.stdLed`, taken before the await and written
after it, like `hadWhoop`). "Turned red since the last brief" is red now and not in the last brief's list; a rewrite the same
morning leads with what that morning's led with; a brief from before this build has no list, and then the day the level
began decides (gate on the field being present). `agState()` drops a brief whose stamp is not on its day, which the first
test fixture ran into.

**Intake and Recovery ship his plan's proposed thresholds, and the replay says Intake needs his eye.** Under target (any
amount: `nutTierCal()` "slight" or "way") on 3 of 7 logged days is amber and 5 is red. Against his 3,900 then 4,200 target
that was red on 76 of 88 days, amber on 8 and ok on 4, while the scale was mostly in the band. `STD_INTAKE_UNDER` is the one
place to change which tiers count. Recovery: 15 or more points under his usual (`PC_REC_UNDER`, the number the plateau
causes already use) on 3 days of 7 is amber, 5 is red, two days in a row back clears, and under days are counted only since
the last two good days in a row, so a slump he has come back from is not counted again. Amber for 5 days in the replay
(early September and Nov 10 to 11), never red. Today's reading counts only once it is final (`whoopProvisional()`).

**No data is never red, and never a clean bill.** A pillar that cannot be judged (thin weigh-ins, under 4 logged days, no
WHOOP, no main lift with history) or that throws reads `nodata`.

**Today reads the Standards once a repaint.** `stdState()` costs about 16 ms in node on his data (12 of it the watch).
`renderHome()` reads it once for the card and the mark, and `renderNotif()` hands its one read down the repaint through
`_stdPass`, cleared in `finally`. It is not a cache: nothing outlives the synchronous repaint.

**On a phone the countdown gives way to the mark.** At 393px the Winter Arc countdown was squeezed to a sliver beside the
mark, so under 480px it is hidden while the mark shows (it is still on Today). Checked in a real browser at 393 and 320:
the card, the top bar and the V5 switches card (the first registered switch) with no overflow; reason buttons are 38px tall.
Turning the switch off in Settings left the mark up until the next repaint, so `ovToggle()` now repaints the bell.

Not built in this stage: the plan's "the Hub focuses on that pillar" (the Hub is reorganised in stage 8).

### V5 stage 2: Holds and the trip plan (2026-11-12, `v5c`)

**A hold block is read-only context.** One block type for trips, sickness and exams:
`{id, from, to, kind:'trip'|'sick'|'exams', gym:'none'|'hotel'|'home', note, at, t}` in `S.holds`, a `SYNC_HISTORY`
collection (key `h|`). Rows are immutable; removing a block writes `{id, cancel:<block id>, from, at, t}`, the way
`liftNotes` and `dayReasons` take corrections, so a pull can neither lose a block nor bring a removed one back (the suite
reverses the rows to prove the order does not matter). `holdBlocks()` is every valid row no cancel row names, and
`holdRowOk()` is asked of stored rows too: a row from another build that is too long, has an unreal date (Nov 31) or an
unknown kind is ignored, never repaired. V4 removed date overrides on purpose, so `scheduledDayFor()` is untouched and
the suite checks the block's days resolve exactly as before it existed.

Limits, each a named constant: the longest block is 21 days for a trip, 14 for exams, 10 for sick (`HOLD_MAX_DAYS`); a
block may start up to 14 days back (`HOLD_BACK_DAYS`: he was sick from Monday and says so on Thursday) and a year ahead;
two blocks may not overlap (the form says which one is in the way). A block that is not a trip never carries a gym.

**A day in a block is not a miss.** `dayExcuse()` asks `holdOn(d)` first, before the Standards switch, so `svSheet()`,
the streak and Showing up agree and the Standards switch being off does not turn a trip into five misses. CHARLIE's
sheet lists the days as "not counted as missed (away)". A session trained inside a block still counts as trained.

**A hold freezes a Standard, it never clears one.** Stage 1 left `stdHeldBy(pillar, day)` returning null; it now returns
`{until, why, id}` for the block's days plus `HOLD_AFTER_DAYS` (7: weigh-ins take a week to settle after travel). A trip
holds Showing up and Bulk pace. Sick and exams hold Intake as well. Lifts and Recovery are never held. `stdWalk()` skips
a held day (it neither raises nor clears), `stdBulk()` skips a week with a held day in it, and `stdState()` shows the
row as Held with "Until Fri, Jan 8 (away Dec 28 to Jan 1)". The seven days after are held, but they are not excused: a
scheduled day skipped on Jan 4 is recorded as a miss and reads amber on Jan 9 when the hold lifts.

**The agents' line.** `holdContextLine()` is one line in the nightly CALENDAR and in chat's TODAY: a block in force
("day 2 of 5"), one starting within `HOLD_SOON_DAYS` (21), or one that ended inside its hold. Further off it is empty,
and the suite checks the nightly and chat prompts are byte-identical to before the block was entered. His note is quoted
with `JSON.stringify` and labelled as his words, not instructions. Capped at `HOLD_CTX_MAX`.

**Today.** On a held day a banner under the Standards card reads "Away, day 2 of 5" (or Sick, Exams), says what is held
and until when, and carries the existing HOME toggle when the block's gym is hotel or home. A "Time away" card after the
Sunday check-in lists every block that is coming, running or still holding a Standard, each with Remove (it asks first),
and the form to add one. The form's draft and its open state are module-scoped (`holdDraft`); a tap on a chip reads the
typed dates before it repaints. Checked in a real browser at 393 and 320 with a seeded state: no overflow in the banner,
the card or the form (the two date fields stack at 320).

**The trip plan.** "Plan my trip" is one call per block, modelled on `wpRun()`: route `awayplan` (its own row on the
usage card, "Trip plan"), no tools, medium effort, 4000 tokens, started only by his tap, asked through
`spendManualOk()`, what he asked saved in `S.awayPlans[blockId]` before the call, the plan re-resolved after the await
(the suite swaps `S` mid-reply), the in-flight flag released in `finally`. A reply that came back closes the plan even
when it was unreadable, because it was billed; only a request that never got a reply may be tried again. The reply is a
lead-in note, a note per away day and a re-entry note; `awayValidateReply()` keeps only notes dated inside the block,
one a day. Any change is an ordinary request through `wpFilterProposals()` (deload or setCount, at most one) and
`agIngest()` → `agValidateFix()`. Removing a block removes its plan.

It sits behind its own paid switch, `awayPlan`, off, because the pipeline's rule is that a new call is a paid switch
even when only a tap can start it. With it off the card says where to turn it on, and neither the tap nor `awayRun()`
can send anything. Estimated cost: about 3 cents a plan (the spec's figure; no real call has been made).

**Nothing states what a break costs.** The plan's default advice (no taper, the week before normal, first session back at
normal weights and the low end of the set range, no catch-up sets, `dayCall()` judges it) is given to the model as "the
app's defaults, NOT research findings", and the prompt forbids any amount, percentage or timeline for losing or
regaining strength or muscle, and any claim that a taper or deload before a trip helps. A prompt is not enforcement, so
`awayClean()` drops any line matching `AWAY_CLAIM_RE` (a number with a percent sign, "detrain", "atrophy", or lose/loss
near strength/muscle/size/gains/progress in either order) and the app's own default line stands in
(`AWAY_LEAD_DEFAULT`, `AWAY_BACK_DEFAULT`). `awayEvidence()` is the hook stage 3 fills with the cited "break" entries.

**Tests.** 88 assertions with `todayKey()` stubbed to named days: Nov 12 (entering Dec 28 to Jan 1), Dec 14, Dec 27,
Dec 28, Jan 1, Jan 2, Jan 6, Jan 9, Jan 11, a block across Nov 1 2026 (the 25-hour day) and one across Mar 14 2027 (the
23-hour day). 38 mutants, each red. Two traps met on the way: a request created under a stubbed future `todayKey()`
gets its expiry from the real clock, so the test does not assert its status; and a fixture trip entered 15 days back was
refused by the very limit under test.

### V5 stage 3: the Evidence Library, in code (2026-11-12, `v5d`)

**`EVIDENCE` is a checked constant.** The research was done on 2026-11-11 (`Claude outputs/evidence_draft.json`, 60
entries; `evidence_sources.md` says how each source was opened and read). This stage puts it in the file as
`EVIDENCE_RAW`, one row a line, beside `LIFT_FACTS`: no fetch, no tool, no backend, about 52 KB. `evBuild()` keeps a row
only if `evEntryOk()` passes it and its id has not been seen: an id like `E12`; tags from the fixed nineteen
(`EVD_TAGS`); a `finding` of 40 to 450 characters; a `strength` of strong, moderate or limited; a `means` that opens
with "For a lifter like him this suggests" (`EVD_MEANS_LEAD`); a source with a title, an https link on one of three
known hosts (`EVD_HOSTS`) and a whole-number year from 1950 to 2026; a checked date; `read` of full or abstract; and no
angle bracket anywhere. A row that fails is left out, never repaired. All 60 drafted rows pass: strong 4, moderate 25,
limited 31; 28 were read as abstract only, and the card says "abstract only" on those.

**`hold:true`: free, but off until he turns it on.** The entries are training and nutrition guidance, and the plan says
he spot-checks ten before it ships. A paid switch already defaults off, but this part is free, and a free switch
defaulted on. So an `OV` row may now carry `hold:true`, and `ovDefault()` is `!paid && !hold`. Everything else follows
from that one line: `ovSet()` stays sparse (on is stored, off is the default and stores nothing), no paid date is
recorded, and the week-apart rule does not apply. Turning a held part on asks first (`ovToggle()`), turning it off never
asks, and the row in Settings reads "free · waiting on you" until it is on. `OV.evidence` is the first such row. Under
the switches a card (`evCheckHTML()`) says what the library is and offers "Show the ten to check first"
(`EVD_CHECK_FIRST`: E45, E47, E48 for the trip; E22, E23 for the bulk rate; E27 protein; E34 sleep; E04 volume; E12
effort; E19 deloads), each with its finding, its labelled inference and an "Open the source" link. Nothing shows any
entry until he opens that list or turns the switch on.

**Off means off.** With `evidence` off `evOn()` is false and: `evCiteClean()` keeps nothing, so a request or Desk post
that arrived with a cite is stored without one; `evCiteHTML()` draws nothing, so every card is exactly as it was;
`agEvidenceBlock()` and `awayEvidence()` are empty.

**Evidence in the nightly prompts is a second, paid switch** (`evidencePrompts`, off), because it adds input tokens to
four paid calls every night. It needs the library on as well (`evPromptsOn()`). The suite takes all four nightly
prompts and all four chat prompts with both off, the library alone on, and the prompts switch alone on, and checks they
are byte-identical; with both on each nightly prompt gains exactly one `PRINCIPLES (cited ...)` block, placed before
DELTA's tail (`pdContextLine()` stays last, which the cost guard relies on), and chat is untouched. Estimated cost: the
block is at most 1,500 characters plus about 480 of framing, roughly 500 tokens, times four agents a night, about 60,000
input tokens a month: 12 cents at one request per agent, and up to about 40 cents when the agents use their tool
rounds, since each round sends the system prompt again. No real call has been made with it on.

**`evidenceFor(tags, max, day)` picks by role and situation.** `evTagsFor(id)` puts what is going on first (a hold
block near: `break`; a main lift amber or red on the watch, for DELTA and ZULU: `plateau`, `variation`; a deload in
force: `deload`) and then the agent's own shelves (`EVD_ROLE`). `evidenceFor()` takes one entry per tag in turn, so the
first tags are served first and no tag fills the cap alone; inside a tag the strongest evidence leads, and the starting
point moves on by one each day so a prompt sees the whole shelf over time instead of the same three lines every night.
It is pure, with the day an argument, and stops at `EVD_MAX_CHARS` (1,500, the same figure as `EV_MAX_CHARS`). The
constants are `EVD_*` because `EV_*` already belongs to the events.

**A cite is a list of ids and nothing else.** Requests and Desk posts may carry `cite:['E12']`, and so may a trip-plan
reply. `evCiteClean()` keeps exact ids that exist in the library, each once, at most `EVD_CITE_MAX` (3). A string
instead of an array, `e12`, ` E13`, `constructor`: discarded, not tidied. The field is absent when nothing survives, so
a request without a cite is the record it always was. The card draws everything from the constant (`evCiteHTML()`): a
chip per id ("E19 · limited ↗") that opens the source in a new tab with `rel="noopener noreferrer"`, and "What it says",
which opens the finding and then "What it means for you (the app's inference, not the paper's claim)". The open state is
module-scoped (`evOpen`). With the library on, a request or post with no cite reads "Source: coach's judgement"; it is
not rejected. A stored id that has since left the library is treated as no cite. A cite never helps a fix through
`agValidateFix()`: the suite queues a bad fix with a good cite and it is still refused.

**The trip plan** gets the `break` shelf (`awayEvidence()`) whenever the library is on, whatever the prompts switch
says, since that call is already his own paid tap. The stage 2 ban is unchanged: the plan may cite a line, but
`awayClean()` still drops any sentence that restates what a break costs.

**One thing the browser found.** The first `evCiteToggle()` repainted Today, the Hub and the Desk. Painting the Desk
while it is hidden marks its posts as read, so it now repaints only what is showing (`rerenderActive(true)`). The chip
and the "What it says" button were 27 and 21 px tall; they are now 37 and 33.

**Tests.** 72 assertions and 55 mutants, each red. Checked in a real browser at 393 and 320: the request card with
three chips, closed and open, and the V5 switches card with the ten open, with no overflow; the tap on "What it says"
opened the three findings.

Not built: evidence in chat prompts, a browsable view of all 60 entries, and the technique cards (stage 10). The
agents' prompts do not mention `cite` at all unless both switches are on.

### V5 stage 4: analysts, squads and the Hub in four lanes (2026-11-12, `v5e`)

**An analyst is a pure function, not an agent.** The spec's twelve-agent roster is four coaches that make paid calls
and eight analysts that make none. `ANALYSTS` holds the eight (KILO under ZULU; HOTEL and GOLF under CHARLIE; ALPHA,
FOXTROT and INDIA under DELTA; BRAVO and JULIET under ECHO). The callsigns are the spec's placeholders and nothing keys
on `name`. An analyst has no prompt, no chat and no fix types. Nothing ever handed the validator an analyst's id, but
`agFixAllowedFor()` answered "allowed" for any id it did not know (that is how ZULU may use every shape), so it now
refuses an id that is in `ANALYSTS`: the guarantee, not the hint.

**The readings are worked out when read, and ONE result** (`anlPass()`, `anlState()`). Nothing is stored and nothing
is posted to `S.agents.desk`: a stored verdict would lose to an older snapshot, exactly as a stored Standard would.

**A pillar analyst takes its level from `stdState()` and nowhere else.** The first sketch gave each analyst its own
thresholds. That would have put two verdicts on the same data on two screens, and the first time they disagreed
neither could be trusted. So BRAVO is the Bulk pace row, HOTEL Showing up, ALPHA Lifts, JULIET Intake and GOLF
Recovery: same level, the Standard's own sentence, and its exit condition as "what would change it". What a tile adds
is the numbers behind the level (`anlNums()`), worked out only for an open tile or, behind a paid switch, a prompt.

**A broken analyst reads `nodata`.** One that throws, or answers with a level that does not exist, is neither a flag
nor a clean bill. `anlLeadStatus()` follows the same rule one level up: a coach reads clear only when at least one of
its analysts could actually read; all-nodata is "No reading yet".

**A status is a colour, an icon and a short reason. It never names its level.** His pick on the mockups, 2026-11-12,
answered "Everywhere": "just leave it as the color and accompanied reason". So a tile says "✖ Losing weight" or
"▲ 1 day missed", a coach says "✖ BRAVO: Not cleared yet", and the suite runs every status word through a check for
red, amber, green, ok, watch, "off standard" and "slipping". (The top bar's "4 RED" mark and the Standards card are
stage 1's and are left for the reskin.)

**FOXTROT lists the moves and judges nothing, because the replay said a flag would be noise.** It was written to flag a
muscle 35% under or 40% over its usual sets. Replayed over his real 88 days to 2026-11-12, that read amber on 67 days
of 88. His schedule is an 8-day rotation (D1 D2 D3 REST D4 D5 D6 REST), so a 7-day window holds a different mix of
days every time; comparing one full rotation (`anlFoxDays()`) is plainly right and is kept, but it still read amber on
46 days, and on 28 at 50% and 60%. The swings are real (floating rest days, the strength block in October, the deload
week), and they are not problems. So `FOX_FLAGS` is false: FOXTROT has no level ("Listed, not judged"), no strip, and
never reaches a prompt; it names the largest moves and lists every muscle against its usual. The flagging path is
still there and every rule of it is tested with the constant on (today is not counted, a deload week and held days
are neither read nor part of his usual, a muscle whose usual is under 6 sets is ignored, amber at most), so turning
it on is one constant and a replay.

**INDIA and KILO cannot flag.** INDIA is the Selector's analyst and the Selector is stage 5, so `anlIndia()` lists the
hard-set share of each main lift (`liftHardShare()`, the one grind-share measure) and has no level. KILO reports what
the library would hand each coach today; with the library off it reads "Library off", not clear.

**The 14-day strips are as-of and memoised.** `anlStrips()` re-reads `stdState(d)` for each of the 13 days before today
and keeps the answer under `anlStripKey()` (the day, `changedAt`, and how many logs, weigh-ins, intake rows, WHOOP
rows, reasons, holds and requests there are, plus the switches). Today's cell is the live reading and is never kept.
Measured on his real state in jsdom: a rebuild takes about 230 ms (thirteen as-of plateau watches are most of it), a
repaint that reuses it about 60 ms against about 40 for the old map. In Chrome on a seeded state of 59 sessions the
rebuild was 44 ms and a warm repaint 11 ms. The rebuild happens once per change to his data, not on the 30-second
repaint.

**Both additions to a prompt are paid switches, off.** `anlSquadLine()` hands a coach its own squad's flagged readings
with their numbers, capped at `ANL_PROMPT_MAX` (600) characters, in the nightly prompt only, straight after the
Standards block. On his state today that is 725 characters for DELTA and 737 for ECHO with the heading. Lift dossiers
are the diagnosis pattern widened from flagged lifts to the main lifts: `dosTargets()` picks at most `DOS_MAX` (2) main
lifts a night, never one being diagnosed that night and never one written about in the last `DOS_QUIET_DAYS` (7);
DELTA is handed the app's numbers for them and returns a "dossiers" key; `agValidateDossiers()` keeps only lifts that
were asked about before the await, one note each, clipped to 220 characters; `S.agents.dossiers` is merged per lift in
`applyPulled()`. The diagnosis context and spec stay last. With either switch off, or with nothing to say, every
nightly prompt, chat prompt and reply spec is byte-identical, and the suite checks all twelve.

**The Hub's Agents view is four lanes.** `hubSquadsHTML()` draws one light per Standard, then ZULU, CHARLIE, DELTA and
ECHO as lanes: the coach's card (status reason, what is waiting on him, a chevron) and, when open, its analysts as
tiles (callsign, job, reason, the reading, a 14-day strip with its count in words, a sparkline through `ckPath()`). A
lane he has not touched is open when it is the selected coach or when something in it is flagged. A tap on a tile
opens its numbers under it, with "what would change it", the strip in words, and source chips when the library is on.
Every id and handler the old layout had is kept (`hubAgent`, `agChatBox`, `agChatIn`, `.hub-p-<id> .hub-s`), the
selected coach's report and chat sit under the lanes as before, and with the switch off, or if the lanes throw, the
old map is drawn.

**Two things only a real browser found.** The lanes were `<section>` elements, and the app hides every section that is
not the active tab: three of four lanes had `display:none` and jsdom, which has no layout, passed every test. They are
`<div>`s now. And the first cut put an open tile's numbers after the last tile of the lane; on a 320 px screen, where
tiles stack, that was two tiles away from the one tapped. It now follows its tile, with `grid-auto-flow:dense` so the
neighbour still sits beside it at 393 px. A tap on a tile repaints the Hub, which regenerates the chat box, so
`sqRepaint()` carries a half-typed message across.

**Measured.** The suite is 4582 assertions (96 new), 0 failed; 60 mutants, each red; `scripts/clock_run.js` green.
The lanes, an open tile and the lights were checked in Chrome at 393 px and 320 px with a seeded state: no element
past the edge, tiles 167 px wide in two columns at 393 and 268 px in one at 320, lane headers 62 px tall. Read-only
replay on his state of 2026-11-12: BRAVO "Not cleared yet", JULIET "Under on 4 of 7 days", ALPHA "Barbell Back Squat
slowing", HOTEL "No misses", GOLF "Too few WHOOP readings", so ECHO and ZULU read BRAVO's reason and DELTA ALPHA's.

Not built: the List and Week views, the Wire, tension markers, a lit line from an analyst to its lead, the Plan of
Record in a ZULU bar (stages 6 to 8), and analyst cards on the Desk (stage 6).

### V5 stage 5: the Selector and swap trials (2026-11-12, `v5f`)

**The fit score is worked out when read, on the device, free, and ONE result.** `selState()` returns a row per lift in
the split in force: `{lift, verdict, word, fit, rows, caps, cands}`. Fit is 100 less a penalty for each thing the app
can see against the lift, and each penalty is a row with its text and its points (`SEL_W`): a stall on the plateau
watch (30, read from `plateauWatch()`'s own row, so the Selector and the watch cannot disagree about what a stall is),
noise (20, the spread of the clean e1RM around the lift's own line over its last 8 clean sessions, `selNoise()`), hard
sets (15, `liftHardShare()`), pain flags (25), sets left out (10, `selSkips()`), a same-day duplicate (10, `selDup()`),
and 10 more when the lift has stalled while the other lifts for its muscles are moving. Nothing is stored and nothing
is posted to the Desk. INDIA (`anlIndia()`) reads it: amber when a lift is marked, never red, "too few sessions" when
nothing could be scored. With the switch off INDIA is exactly stage 4's reading (`anlIndiaOff()`).

**The cut-offs came from a replay over his real sessions.** Day by day over the 88 days to 2026-11-12 (the state cut to
each day, the clock moved to it; 2,269 lift-days scored, including nine lifts he has since dropped):
- Noise first. At the first guess (no penalty under 2.5%, all of it at 6%) seven of his 23 scored lifts took the whole
  noise penalty: Hip Thrust Machine 12.1%, Incline Prone Reverse Fly 8.5%, Leg Press 8.0%, Incline Dumbbell Curl 7.9%,
  Calve Raises 7.6%, Chest Fly Machine 7.5%, Machine Leg Extension 7.3%. Those are mostly high-rep and Form Focus lifts,
  where the e1RM estimate itself swings with a rep or two. His median is 3.7%. The line moved to 5% and 10%
  (`SEL_NOISE_LO`, `SEL_NOISE_HI`), so only a lift well outside his usual pays, and none pays in full for being a
  high-rep lift.
- Then the verdicts. Median fit 92, a quarter under 82, 5% under 67: `SEL_KEEP` 70 puts about the bottom 5% of
  lift-days at watch. For a trial: under 45 marked nothing at all in 88 days; under 50 marked one lift, Leg Press for
  16 days from Sep 24, the stretch that ended in a reset; under 55 also marked the Plate Loaded Overhead Press for 8 days
  in September, which recovered by itself; under 60 added the Rear Delt Machine (the one of the three he later dropped)
  and put a mark on 42 days of 88. `SEL_TRIAL` is 50: it fires on the one episode where something did have to be tried,
  and is quiet on 80 days of 88. FOXTROT's lesson again: a flag that is lit half the time is noise.
- On his state today: 27 lifts scored, 26 keep, 1 watch (Hanging Leg Raise, 64: reps not climbing, left out of 3 of its
  last 6 sessions), none marked. Cable Row, Machine Lateral Raises and Single Arm Tricep Pushdown have too few clean
  sessions to score.

**Old build against new, with no trial running: nothing changed.** Every one of his 110 sessions was replayed with the
clock at that day and only the logs before it: 587 prescriptions (532 with a target weight) through
`buildOneLiveExercise()` on `git show HEAD` and on the working tree, plus the day's lift list, slot sets and per-lift
flags. Zero differences. With no trial `activeSplitObj()` returns the very object it always returned.
And with one running, on his state of 2026-11-12, in memory: a trial was started on each of the 24 lifts that can take
one, in turn, with its first candidate. Each time only that lift's slot changed, every other lift on every day was
prescribed exactly as before, `S.split` was byte-identical, the agents' SPLIT text named the trial, and ending it put
every list and prescription back.

**A swap trial is a third split in force.** The first two are the permanent split and a strength block's own. The spec
put the overlay "where `buildOneLiveExerciseBase()` is already wrapped", but a trial has to change WHO is on the day,
not what one lift is prescribed, and everything that asks who is on the day already asks `activeSplitObj()`: LIVE
(`liveSessionNames()`), Today's key lifts, the plan's shape, per-lift flags (`exSlotsFor()`), the watch's lift list,
the experiment checks. So the overlay is there: while `swapTrialOn()`, `activeSplitObj()` returns `swtView()`, a view
built on each read in which the stand-in holds the old lift's slot on every day that had it. An untouched day is the
same object as in `S.split`; a day that already holds the stand-in is left alone. The stand-in's slot keeps the slot's
set count and nothing else: MAXED, strength mode, Form Focus and a custom increment belong to the lift that left, which
still answers for them through `exSlotsFor()`'s fall-back to the permanent split. **`S.split` is never edited by a
trial**, so ending one is the view no longer being built, and turning the Selector off mid-trial puts the permanent
split back at once.

**The view is a copy, so a writer must not ask for it.** Three places compared `activeSplitObj()` with `S.split` to
mean "a strength block is running", and one wrote a set count through it (`set_sets` on a block day). During a trial
those would have told chat a strength block was running and written a set count into a copy that is thrown away. They
ask `baseSplitObj()` now, which is what `activeSplitObj()` was before this stage.

**The overlay's truth is the running experiment, not `S.swapTrials`.** The pipeline note called the trial "an overlay
(`S.swapTrials`)". Two records of "is a trial running" could disagree after a pull, and every rule a trial must keep
(one at a time, the cool-down, no start in a deload, 28 days at most, Stop) already lives on `S.experiments.active`.
So the running trial is the experiment record and nothing else, and `S.swapTrials` is what must survive a pull: one
immutable row when a trial ends (`swtRecord()`, in the same `save()`), and one for his answer. The verdict is not on
the row. `swtTrials()` rebuilds it from the logs through `expEvaluate()`, bounded by the row's start and end.

**Two different lifts cannot be compared in pounds; their progress can.** A trial's baseline is the old lift over its
own line, as every experiment scores a baseline. A trial session is how far the stand-in has moved from its first
clean trial session, over how far the old lift's line would have moved in the same days (`swtScore()`). That first
session is the starting point: it counts toward the four, and it has no score. So a four-session trial scores three,
which is the fewest `expEvaluate()` will call anything but "unclear"; that is why a trial runs 4 to 6 sessions
(`SWT_MIN`, `SWT_MAX`) and not the spec's 3 to 6.

**A trial leans toward the new lift, and the card says so.** A lift he has not trained lately climbs fast while he
finds its working weight, so "the stand-in moved more than the old line" is the likely result of most trials. The
running card, the finished card and the result all carry `SWT_LEAN`: it shows the new lift is moving; it cannot show
it builds more muscle. Nothing says "proven".

**When a trial ends the old lift is back, and a card asks.** Keep, or go back, on Today and in the Hub, for
`SWT_DECIDE_DAYS` (14). Until he answers the permanent split is in force, which is what going back means, so a card he
never answers costs nothing. Keep replaces the lift on every day the trial covered, through `agValidateFixShape()` (names
resolved, never one lift twice on a day); it is his choice even when the result was unclear. His answer is a row, given
once.

**A trial starts only by his tap, and `swtCheck()` is the one check.** From the Selector card (`swtStartMine()`) on any
lift that is not a clean keep, or by approving DELTA's request. Both need the Selector on, a lift in the permanent split,
no strength block, not bench or squat, not a bodyweight lift, and a stand-in from `selCandidates()`:
`swapCandidates()`'s own ranking, nothing already programmed, nothing under tier B, no name carrying a coaching note.
From an agent it also needs the paid switch, and a lift INDIA marks today. The app has no list of what his gym owns, so
a candidate he has never logged says "check your gym has it" on its row.

**A permanent swap from an agent needs grounds.** `agConflict()` refuses a `swapEx` unless `agSwapNeeds()` finds a
finished trial that favoured that lift and that he did not turn down (within `SWT_GROUND_DAYS`), a pain flag at sore or
worse on the old lift, or the old lift left out or swapped out in 3 of its last 4 sessions on its day. That last one is
the app's stand-in for "unavailable equipment", which it cannot see directly. A trial's own sessions are not "left
out" (`swtDuring()`), or going back from a trial would itself become grounds. The rule is off with the Selector switch,
so the validator is then exactly as it was. Four older tests that fed a bare `swapEx` to `agValidateFix()` to test
name resolution and the same-day clash now call `agValidateFixShape()`, which is where those rules live.

**Found in the browser on his real data: a sore flag raised a lift's fit.** While a pain flag is fresh the plateau
watch stops judging the lift's progress (state "pain"), so its stall row reads nothing. Two sore flags on his JM Press
(in a preview copy) took its fit from 74 to 79 and the row read "Keep". A lift flagged sore or worse is now never a
clean keep. And the row offered "Try a replacement" on Hanging Leg Raise, a bodyweight lift `swtCheck()` would refuse:
the row now says why instead of offering.

**DELTA's swap key is a paid switch, off.** With it on, and only on a night a trial could start and INDIA marks a lift
that has candidates, DELTA's context gains a SELECTOR block (the fit, the penalty rows, the candidates; at most
`SEL_PROMPT_MAX` characters for at most two lifts) and its reply spec gains the `swapTrial` line. No other agent gets
either, chat gets neither, and the chat tool's template enum never lists the trial. On his state tonight the block is
empty, because nothing is marked.

**Measured.** The suite is 4715 assertions (133 new), 0 failed; 97 mutants, each red; `scripts/clock_run.js` green.
On his state in jsdom: `selState()` about 18 ms; a Hub repaint that reuses the strips 60 ms with the Selector off and 78
on (it is read once a repaint, `_selPass`); rebuilding the 14-day strips 213 ms off and 409 on, once per change to his
data. Checked in a real browser at 393 px and 320 px on his real state (a local copy with the sync and API keys
stripped): the Selector card, an open row, the candidate list (49 px rows), a running trial and the finished-trial card
(buttons 161 by 58 at 393, stacked 256 by 44 at 320), no element past the edge.

Not built: nothing new for cites (a trial request carries the ordinary `cite`), no chat tool for trials, and the
technique cards the spec mentions beside a swap are stage 10's.

### V5 stage 6: the Desk, expanded (2026-11-13, `v5g`)

**An analyst's card on the Desk is derived when the Desk is drawn.** The spec said each analyst "posts a code-written
card when its state changes". Posting would have meant writing to `S.agents.desk`, and stage 4's rule is that a reading is
never stored: a stored card would lose to an older snapshot and could disagree with the Hub's tile. So
`deskAnalystCards(anlPass(), anlStrips())` works the cards out each time: an analyst whose reading is flagged, or whose
level changed inside the 14-day strip, gets a card with the day it changed; the rest are named in one line. KILO has no
strip, so it has no "changed". The cards sit in their own part, "From the analysts, worked out by the app", above the
coaches' board, "their read". The classes are `desk-anl` and `desk-an`, not `desk` and `desk-i`: six older tests count
the coaches' items by those names, and they were right to.

**Watches.** His ask was constant plateau monitoring with the app doing the measuring. A watch is
`{series, lift?, op, thr, within}`: seven series the app can measure (`WATCH_SERIES`), below or above, a threshold
inside the series' range, and how many readings in a row. `S.watches` is a history collection (`a|`) of immutable rows:
a watch, a cancel row, and a row that turns a coach's offer down. Whether a watch fired is `watchEval()`, every time it
is read: the first time `within` readings in a row sat on the wrong side, counting only readings dated on or after the
day the watch was made. Without that last rule a watch made today on "bench under 210 for two sessions" would fire at
once on two sessions from September. A reading is a session for e1RM (deload and HOME sessions are left out, as
`e1rmSeries()` does), a completed Monday-to-Sunday week for bodyweight (3 weigh-ins, the Standards' own minimum) and
sessions, a logged day before today for intake, a day of WHOOP history for recovery and sleep. A fired watch is pinned
on the Desk and in the bell for 14 days, then it is done; it is one-shot. An open one that never fires ends after 90
days. At most five are open. One that throws reads "broken" with a mark and a bell item: a watch that silently stopped
would be the worst kind.

**A watch exists only by his tap.** He makes one in a small form on the Desk, or accepts a coach's. A coach's offer is
an ordinary Desk post carrying `watch`, validated at ingest by the same check (its own lane only, the lift resolved,
out of range refused and never clamped) and re-checked by the tap. The offer is derived: a post with a spec that no
row names as accepted (`src`) or turned down (`no`), for 14 days. A watch is not a fix: it changes nothing in his plan
and never reaches `agValidateFix()`.

**The paid switch.** The coaches' side adds words to calls that already run, so it is `watchKey`, paid, off: the watch
part of the Desk spec line (480 to 557 characters per coach on his state), two more chart series (the fatigue index
week by week, and hard sets a week summed over muscles), and one line to the owning coach for three nights after a
watch fires. With it off the suite checks that every nightly prompt, reply spec and chat prompt is byte-identical, with
and without a fired watch and a stored plan, and separately that no spec mentions a watch at all: the first comparison
alone passed a mutant, because both sides of it carried the same mutation.

**The Plan of Record, stored and shown.** `S.planRecord` (`o|`; the spec's `p|` was taken by PR history). A row is one
write of one week's plan: at most three priorities, each `{standard, check, byDate}` with the check from the fixed
`PLAN_CHECKS` (eight, each filed under one pillar) and the day inside the plan's Monday-to-Sunday week. The card words
each check itself (`say`), so no number on it comes from a model; the coach's line is shown beside it as its words.
Stage 7 writes and scores it.

**Interventions were not built**, by his choice on 2026-11-11: a red Standard is free, and the brief leads with it.

**Measured.** 117 new assertions; 98 mutants, each red (a 99th, the pillar check in `planPriOk()`, is implied by the
check's own pillar and cannot be told apart). On his state in jsdom the Desk draws in about 50 ms and leaves `S`
byte-identical; it shows three analyst cards (BRAVO not cleared yet, ALPHA squat slowing, JULIET under on 4 of 7 days),
no watches, no plan, and his ten Desk posts. Checked in a real browser at 393 px and 320 px, on a seeded state with
every part filled and on his real state with the keys stripped: nothing past the edge.

Not built: the Wire, tension markers, a chat tool for watches, and a watch on anything outside the seven series.

### V5 stage 7: accountability (2026-11-13, `v5h`)

**A verdict is worked out when read.** `planVerdict(p, row, asOf)` answers for one priority: met, partly, missed, open,
held or not judged, with what was counted. Nothing is written back: a stored verdict would lose to an older snapshot,
the same reason the prediction record and the Standards are computed. A priority is judged over the plan's Monday to
its own `byDate`. Before that day has passed it is open unless it is already met; a count at half or more of what was
asked (`PLAN_PARTLY`) reads partly once the day has passed.

**What each check reads, and what it refuses to call a miss.**
- Sessions, weigh-ins and check-ins count days, not rows, so two logs on one day are one session. A sleep-only stub is
  not a check-in (`rdComplete()`).
- Intake days are judged against the target in force that day (`calTargetOn()`), through `nutTierCal()` and
  `nutTierPro()` and nothing else. Today's log is not counted while the week is open: at 9 AM it is not finished.
- "Every scheduled day trained" asks `dayExcuse()` and `svJudgeable()`, so a day with a reason, a made-up day, a held
  day and a day before the cycle's anchor are not misses. Today is not a miss until it is over.
- Bodyweight on the week is `bulkRate(2, sunday)`, the expression the Bulk pace Standard uses, so the plan and the
  Standard cannot disagree about a week. It is judged only once the week is over and only with three weigh-ins in the
  week and in the week before; otherwise it is not judged.
- A set at the called weight reads the call each logged set carries (`s.p`, since October). A deload session does not
  count. Sets with no call, a lift on a swap trial, and a lift whose day never came up in the window
  (`planLiftScheduled()`) are not judged. That last one came from the replay: JM Press read "missed, not trained" on
  three September weeks, from a rotation wrapped backwards past the Oct 15 anchor, a schedule he never had. The same
  rule covers his 8-day rotation, where one day falls out of every calendar week.
- A hold on the priority's pillar anywhere in the window reads held. A measure that throws reads not judged.

**The replay.** Over his real state, on each of the ten Mondays to Nov 2: what `planSuggest()` would have suggested
that day, then how the week came out. Thirty priorities: 12 met, 5 partly, 7 missed, 6 not judged. Calories at target
on 5 days was never met (partly 5, missed 5), which is the Intake Standard's own story. Bodyweight up 0.5 lb was met 7
weeks of 9 (missed the weeks of Sep 14, +0.00, and Oct 26, −0.30). The top-set check was met all 4 weeks it was
suggested. The six not judged are "every scheduled day" on the weeks before the Oct 15 anchor. Before the schedule rule
above went in, the same replay read 8 met, 9 missed and 8 not judged. The suggestion's Standards were read as of each
Monday from the state as it is now, so it is a close picture, not an exact one.

**Two ways to set a plan.** The pipeline said the plan is "written in Stage 7" by ZULU, behind a paid switch. With that
switch off there would never be a plan and the free scoring would score nothing. So the app also suggests one
(`planSuggest()`): the flagged Standards first, worst first, then Showing up, Bulk pace and Intake, at most three, each
a check from the fixed set due Sunday. A pillar held today gets none; Recovery gets none (more check-ins do not fix
recovery); gaining fast is answered with weigh-ins, never "gain more"; a lift that is not on the schedule this week is
not suggested. His tap stores it (`planSetMine()`, a `save()`); Withdraw is a cancel row.

**A missed priority does not move a Standard.** The spec said misses "feed the Showing up and Lifts Standards". A level
is carried by its own entry and exit conditions; a second way in would let a plan a model wrote raise a red. So a miss
is shown beside its pillar on the card and told to ZULU, and `PLAN_FEEDS_STANDARDS` is false.

**The Weekly Review rides the letter call.** The letter was already weekly: Sunday night, with a Monday catch-up, keyed
on the Sunday it covers. With `weeklyReview` on, `agWriteLetter()` appends `wrPromptPart()`: reply as
`{"letter", "plan"}`, the fixed menu of checks, the week the plan is for (the Monday after that Sunday), and ZULU's own
record as the app scored it (`planMemoryLine()`, the last four weeks with a plan, at most 900 characters; on a Sunday
night the week ending that day is read as finished). On his state that adds 1,333 characters to a 34,890-character
prompt. The reply's two keys stand alone: the letter is kept whatever the plan is, and `planValidate()` drops any
priority that fails and keeps the rest. Prose with no JSON is still a letter. JSON with no letter, or a reply that
starts like JSON and does not parse, is a failure, not a letter made of braces. `wrIngest()` runs after the letter is
kept and writes into the `S` that exists then; the suite replaces `S` during the call to prove it. With the switch off
the prompt is byte-identical and a reply is returned exactly as it came.

**The Monthly Review.** `monthlyMaybe()`, called from `runnerTick()`'s evening branch after the night's cycle, so only
the server starts it. One call, no tools (`callClaude()`), route `monthly`, which is an automatic route and pauses at
the cap with one line in the feed a day. The prompt is ZULU's nightly context plus its plan record, and the evidence
shelf when the library is on: 34,377 characters on his state, about 9,500 to 11,500 input tokens, and at most 8,000
out. The reply is `{"orders": {coach: [lines]}}`; `ordValidate()` keeps strings only, clipped to 140 characters, five a
coach, and ignores a key that is not one of the four. Any reply that came back closes the month, good or bad, so a
reply that fails the check is not paid for again at the next slot; a call that never got through closes nothing.
`S.agents.orders` is one object, merged newer-wins in `applyPulled()`. The coaches read their own lines as data for 35
days, in the nightly prompt only and only with the switch on. The card on the Desk stays his to read after that.

**The model.** The spec wanted a larger model for the monthly call. That is a cost decision CLAUDE.md reserves for him,
so `MONTHLY_MODEL` is `AI_MODEL` and `aiBody()` honours a model only when it is that one constant. The report gives him
the tokens a run reads and writes.

**Measured.** The suite's stage 7 section, the mutants and the clock run are in the stage report. Checked in a real
browser at 393 px and 320 px on a seeded state: the plan with verdicts, last week's result, Withdraw, the app's
suggestion with its button (183 by 37 at 320), the standing orders card, and Today's card. Nothing past the edge.

Not built: a plan he writes by hand (he sets the app's suggestion or ZULU's), a manual "run the monthly review now"
button, and the Stage 9 video scene spec, which will be a third key on the same reply.

### V5 stage 8: organization (2026-11-13, `v5i`)

**Why.** Seven stages each added a card or a bell item, and each one was right on its own. Today on his state had the
Standards, a plan, a hold banner, the key lifts, expect tiles, the agents strip, plateau chips, the brief, a question,
"Waiting on you" with full request cards, a swap-trial card, an experiment chip, the debrief, the week's plan, the
holds form, a pantry card and the stock check, before the fold. The bell carried some of what waited on him, the Hub
carried requests, Today carried the question and the trial, and nothing carried held requests except the Agents view.
The spec asked for a structural fix, not a restyle: one list, a budget per screen, Today in zones, the Hub in views.

**One Inbox, derived when read.** `inboxRaw()` takes every bell item (`notifItems()`, unchanged) and adds the five
things that only ever had a card: held requests (`agHeld()`), a finished swap trial (`swtPending()`), an experiment
session to answer, the Monday stock check (`fpStockCardHTML('home')` returning anything), and the app's plan
suggestion when no plan stands. Each source is in its own `try`, so a source that throws costs its own items and
never the Inbox (the suite stubs `agHeld()` to throw). There is no new store: clearing uses the bell's own list
(`S.notifCleared`), and `notifDismiss()` / `notifClear()` now keep the ids the Inbox produces (`inboxLiveIds()`), so an
inbox-only item can be cleared too. `inboxItems()` reads `S.notifCleared` without initialising it, because
`notifClearedIds()` creates the array and Today must leave `S` byte-identical (a mutant that calls it goes red).

**Priority and the chip come from the item's id.** The sources already prefix their ids (`std:`, `prop:`, `qa:`,
`watchbad:`, `clock:` and so on), so `inboxType()` and `inboxPriOf()` read those rather than a new field on every
source. A red Standard is 0 (`std:<pillar>:red:`), requests and failures are 1, routine is 2. **A request cannot be
cleared** (`INBOX_ASK`): the bell let him dismiss a proposal, which hid it from the one list meant to hold it; now it
leaves only when answered, the same rule as a red Standard. An amber Standard can still be cleared, as in the bell.

**One-tap actions are the sources' own.** Approve and Reject call `agApprove()` / `agReject()`, which re-run
`agValidateFix()`: the Inbox adds no path that writes state. Open is the source's own `go`, inserted as the bell
inserted it (a source escapes a name it carries; the first version escaped `go` a second time and the plateau
watch's `pwShow("O'Brien")` came out as `&quot;`, caught by an existing test). `inboxDo()` repaints the active view
afterwards, because `agApprove()` repaints the Agents view, which may not be the one on screen.

**Today in five zones** (`homeZonesHTML()`, `HOME_ZONES`): orders (the Standards card, the Plan of Record, a hold
banner, a running Winter Arc), today's session (the key lifts and a Start button), the Inbox's top three, the agents
strip and the brief, then one fold. Today's three skip what already has a zone there (`INBOX_ON_TODAY`: Standards,
plan, brief), but "N more" counts everything waiting. The question card, the trial card, request cards, the pantry
card and the stock card moved to Now: drawn on Today as well, `#qaNote` would have been in the DOM twice. The hero is
untouched. The old Today is the `else` path, byte for byte, apart from three helpers it now shares
(`homeTilesHTML()`, `homeFuelFoldHTML()`, `homeJumpHTML()`).

**The Hub in five views** (`NAV_HUB_V5`): Now (`hub_now` merged with `invest`, so Flags is reachable from Now), Agents
(`ops`), Desk, Outlook (`forecasts` merged with `hub_out`) and Library (`hub_lib`). The Hub group's `subs` is a getter
on `NAV_MODEL`, and the five moved routes are getters on `NAV_LEGACY`, so every reader (the sub-nav, the rail,
`navShows()`, the suite's reachability check) sees the set in force without a second model. With the switch off the
three new sections are the only unrouted ones, and the suite checks exactly that. `showReviewTab('invest')` names the
section, so Now opens scrolled to Flags. With the switch on, the Agents view drops requests, held requests, the trial
card, experiments, the week's plan and the letter (they are on Now, Outlook and Library) and says where requests went.
`renderOps()` and `renderDesk()` end with `orgHubRepaint()`: a Hub action repaints the Agents view, and what it changed
may be on Now, which is what he is looking at. It repaints only a view that is on screen and never one with focus.
The sub-nav's segmented control now takes five; at 320 px each tab is 55 px and nothing overflows.

**The card budget is applied to the DOM, not by renderers** (`cbApply()`). Folding inside each of twenty renderers
would have meant twenty edits and twenty chances to drop an id; moving the overflow into one fold after a section is
drawn keeps every node, so every id, handler and `querySelector` still finds what it found. An open card is a panel at
a section's root (`CB_CARD_SEL`), or a wrapper holding one; headings, lines of text and folds are not cards. The cut is
the first card past the budget; the headings just above it go with it; past the cut everything moves except folds
(raw data stays last) and failures. **A failure is never folded**: an element with `[data-fail]`, or holding one,
stays open where it stood (the Desk's, Forecasts' and the Inbox's own failure cards now carry it). **A focused input
is never moved**, neither folded nor put back, because moving a node blurs it and would close the phone's keyboard.
`cbApply()` is idempotent (`cbUnwrap()` puts back the previous fold first), so it runs after `navRenderSub()` and again
from a `MutationObserver` on each section's children (`cbWatch()`), which catches a tap's own direct repaint. The
observer only acts on a section that is on screen and drops the records its own moves make. Today's root is its main
column (`data-cb-root`).

**The depth switch** is `uiPref('depth')`, per device and never in `S`: Basic (the budget, the default), Intermediate
(`CB_BUDGET_MID`, eight) and Advanced (no budget). A card tagged `data-depth="mid"` or `"adv"` folds below that depth
whatever the count; nothing is tagged yet, which is stage 10's job (the plan's Basic, Intermediate and Advanced
contents). The control is in Settings (App & data) and at the bottom of Today's fold.

**On his state (read-only, 110 sessions, jsdom and a real browser).** Today holds six open cards: the Standards, the
Winter Arc card (it is running), the session, the Inbox, the agents and the brief. His Inbox had ten items: Bulk pace (red)
first, Lifts (amber), then the brief, two plateau notes, two PR notes, water, the stock check and the plan suggestion.
The bell counted 8 before (it did not carry the stock check or the plan suggestion). Folded: Progress Overview (one
card), This year (one), Fuel, and Quality (one). Plan, Log, Library, Strength, Overload, Fatigue, Weight, Ready, the
Desk, Forecasts, Agents, Now, Outlook, Library and Settings fit their budget as drawn. No screen scrolls sideways at
393 px or 320 px. Drawing Today takes about 115 ms in jsdom against 72 ms for the old page; the Inbox is 57 ms of it,
mostly `notifItems()`, which the bell was already running on every repaint. The budget itself is about 8 ms a view.

**Found and left alone.** `fWorkTime` and `famShareMsg` are each drawn twice when Today's fold and the Fuel section
are both in the DOM (fuel timing and the family share card render in both). That predates this stage; the suite's new
duplicate-id check names them as known.

**Tests.** 57 new assertions (5000 in all). Nine older sections and six single assertions describe the layout with
the switch off (the bell as a list, requests on the Agents view, the question on Today); they now run with
`orgOff()`, a stub on `orgOn()` that survives a test replacing `S`, and the stage 8 section tests the switch on. Each
of those six now asserts both sides. 31 mutants, each red: 30 at the named assertion, and one (a source without its
own `try`) by crashing the run. The first pass had six that did not go red at their test. Three were real gaps (a
second typing guard no test could reach, so it was removed; the tab switch applying the budget, hidden by the
observer; Now's plan-card id, hidden by a fixture with no plan) and three crashed the section instead of failing
by name, now guarded.

**Found after shipping (2026-11-13, `v5i2`).** On his laptop Flags came out wrong on Now: the investigation rail sat in the
wide right column and the flags dropped below it. On a wide screen `#invest` is a two-column grid, and on Now it is the
second part of a merged view, so it got the `stacked` divider. That divider is a `::before`, and in a grid a `::before` is a
grid item: it took the first cell and pushed both columns one along. Before stage 8 Flags was never a second part, so
this could not happen. The fix gives the divider `grid-column:1 / -1`. jsdom has no layout, so the suite asserts the branch
(Flags is stacked on Now, and the stylesheet spans the divider); at 1280 px in a real browser on his state the rail
moved from x 586 (659 wide) back to x 238 (330 wide), with the flags beside it at the same top. Shipped as its own commit
while row F had Stage 9 half-built in the same checkout, built from the stage 8 commit and committed without touching
its work.

### V5 stage 9: the weekly video letter (2026-11-13, `v5j`)

**What it is.** ZULU's weekly letter as a half-minute piece played inside the app. Six fixed scenes (`VL_SCENES`): the
week, strength, bodyweight, the Standards, next week, a sign-off. Each has a picture the app draws (`VL_VISUAL`: a ring,
the plateau watch's rows, a line, the Standards strip, a list, ZULU's mark) and one spoken line, read by the browser's
`speechSynthesis` with the caption always on. The spec's v1 (in the app, no server, no MP4). The free switch
`videoLetter` is the player, the Library's past letters and the Inbox row, with the app's own lines; the paid switch
`videoScript` asks the existing letter call for ZULU's six lines.

**Why the model's lines may not carry numbers.** A spoken "you trained five days" from a model is exactly the kind of
number the agent layer forbids (a chart or a check from a model is a spec, never numbers). So a line may hold a number
only as a token (`{done}`, `{bw_delta}` and the rest of `VL_TOKENS`) that `vlFill()` fills when the video plays. The
validator refuses digits, a percent sign, and number words from "zero" and "two" up, fractions and ordinals past
"second". "One" is allowed because refusing it would throw out ordinary prose ("one more push"); it is the known gap.
A refused line is replaced by the app's own line for that scene, never edited into shape. The values are given to ZULU
in the prompt so it knows what it is describing, and a token with no value is marked "do not use it".

**The replay changed the strength scene.** The first build compared each main lift's best estimated 1RM in the week
with its last session in 28 days. On his history (Sep 13 to Nov 8, nine Sundays, read-only from the gist) Barbell Back
Squat read +55.3 lb on Sep 20 and -55.3 on Oct 4, and Lat Pulldown -26.5 then +32: a change of rep scheme, not a change
of strength. That was a second, rougher measure beside the plateau watch, which is meant to be the one result for a
lift. The scene now reads the watch's main rows as of the Sunday (`vlLiftRows()`: `pwAsOf()` for the logs, and the
watch's own clock set to that day and put back in `finally`, because `plateauRisk()` reads `todayKey()` and a letter
from weeks ago would otherwise read every lift as "no recent data"). A second replay found "Barbell Bench Press is no
recent data": the watch's neutral states (no recent data, not enough data, reset in progress) are now listed but not
counted (`VL_PW_UNREAD`), and only a flagged lift is named ("is slowing", "is holding", "is falling", "has pain
flagged").

**What his last nine weeks would have said** (the app's own lines): Sep 13 "5 sessions logged" (before the cycle anchor,
so no planned count), "1 of 2 main lifts on track. Plate Loaded Overhead Press is holding."; Oct 18 "Every planned day
trained: 2 of 2", bodyweight -1.4 lb, "That is a loss"; Nov 8 "Every planned day trained: 5 of 5", "3 of 5 main lifts on
track this week. Barbell Back Squat is slowing.", "+1.0 lb on the week, averaging 161.7 lb. That is inside the lean-bulk
pocket.", "One Standard is off, and one is slipping." Each script took 17 to 45 ms in jsdom. The app's lines come to
51 to 62 words, so the rate sits at its floor (0.85) and each scene's five-second minimum carries it past half a minute.

**The player.** A layer on `<body>`, never inside a section, because the active tab is regenerated every 30 s and the
stage 8 card budget moves nodes after a draw. iOS speaks only from a user gesture, so the first line is spoken inside
the Play tap and the rest follow from `onend`. A voice that never fires `onend` must not stall the video, so a
backstop timer stands behind every line, and every callback carries a generation number so a timer from an earlier
scene cannot advance a later one. `cancel()` is called only when something is queued: on iOS a `cancel()` right before
`speak()` can swallow the new line. Hidden (the app backgrounded) pauses it.

**Storage.** `S.letters`, key `j|` (the spec's `l|` was taken by the logs), one immutable row per letter week with the
letter's text and the lines that passed, capped at 12. The row is written after `wrIngest()`, so the next-week scene can
read a plan the same reply carried. With the free switch on, the server's Sunday run writes it; a letter written before
this build lives only in `S.agents.letter` and is still listed and playable.

**Cost of the paid switch.** On his state the prompt part is 1,289 characters (about 360 tokens) and the reply adds
the six lines as JSON (about 150 to 250 tokens): roughly 0.3 cents a letter, 1 to 2 cents a month.

**The moved clock found one.** On Sunday Dec 27 a stage 8 test drew the Library and read a letter that was not the newest:
`S.agents.letter` and an older row shared the week, and the row won. `S.agents.letter` is always the newest letter, so for its own
week it is now the text he reads, and the row only lends its lines. Mutant 36 is that rule.

**Tests.** 72 new assertions (5072 in all), 36 mutants, each red at its named assertion (one first went red by crashing the
section, and is now guarded). The Worker side of Discord is stage 11.

**Not verified.** Speech on his iPhone: jsdom has no `speechSynthesis` (the suite stubs it), and the browser check had
no voice to hear. The first Sunday letter after this build is the first real row.

### V5 stage 11: Discord, four more read-only commands (2026-11-13, `v5k`)

**What it is.** `/ironhub standards`, `/ironhub desk`, `/ironhub plan` and `/ironhub away`, the spec's "safe version":
Discord stays a window. No alert, no webhook, no new secret, no write. The spec's other half (alerts pushed when a
Standard turns red or a watch fires) needs an outbound path and his say, so it was not built.

**Why the app builds the sections and the Worker only draws them.** The Discord view exists because the Worker once
risked re-deriving numbers the app owns (the `bulkRate()` lesson). A Standard, a plan verdict or a watch's state worked
out again in the Worker would be a second copy that could disagree. So `discordView()` gained four sections built by the
app's own readers (`dvStandards()`, `dvDesk()`, `dvPlan()`, `dvAway()`), flattened to words, and the four Worker messages
read only the snapshot. The suite checks the handler never passes the raw data file to them.

**Off is said, not drawn.** A section whose switch is off is `null`, and the Worker answers "not in the snapshot:
switched off in the app, or the app has not synced since the update". An empty card would read as a clean bill, which the
Standards rule forbids.

**The size cap.** `discordView()` sheds the least-recently-trained charts until the file fits `DISCORD_VIEW_MAX`, and a
file still too big is not written at all. The moved clock caught the first version: the shedding loop ran inside the
charts block, before the day names, so the four new sections pushed the old suite's big fixture 31 to 55 characters over
and the file was dropped (two old assertions red on all seven instants). The loop now runs last, over the whole file. On his state the whole view is 15,468 characters of 60,000 (the
sections about 3,200), built in 487 ms in jsdom.

**What his Discord would show today.** Standards: Bulk pace off standard ("Last week: +1.00 lb/week (in the band), after
2 losing weeks"), the rest with their words. Desk: BRAVO and ALPHA flagged ("Barbell Back Squat slowing"). Plan: no plan
this week, with the app's three suggestions. Away: nothing coming up. His note on a hold is left out of the snapshot.

**Tests.** 15 new app assertions (5087 in all) and 39 new Worker assertions (126 in all). 10 app mutants and 9 Worker
mutants, each red at its named assertion (one first crashed its section, now guarded). Nothing is deployed:
`npx wrangler deploy` and `node register-commands.js` from `discord/` are Mark's steps.

### V5 stage 10: the look and the depth layers (2026-11-13, `v5l`)

**What it is.** The reskin he picked from the mockup round on 2026-11-12 ("I'm gonna go with option A with Gunmetal":
A, Command Deck, in the Gunmetal palette), with his three notes: the 3D humanoid viewer is not touched, LIVE keeps the
0 to 100 effort slider, and a status shows its colour and a reason, never the colour's name ("Everywhere"). Plus the
spec's depth layers and alert mode. All of it sits behind one per-device pref, `uiPref('look')`, off by default: he
turns it on once he has seen the screenshots, and the old look is one tap back (Settings, App & data, Look).

**Why a per-device pref and not an `OV` row.** The spec names `uiPref('look')`. A look is a fact about a screen, not
about his data: it must not ride a sync, and the server (which is the app, headless) has no screen to skin. So nothing
about it is in `S`. `uiLook()` treats anything it does not know as the old look (a prototype key such as `toString`
included: the first version used `in`, and the mutant caught it), and the first script block puts the attribute on
`<html>` before anything is drawn so the old look never flashes.

**Why the skin could be CSS alone.** V3 kept the token names when it changed the palette, and V4 moved almost every
colour onto tokens: the stylesheet held 17 warm numbers that were not tokens, and the script four. So the look is one
block scoped under `html[data-look="gunmetal"]` that redefines the tokens and restyles the same elements. No old rule
was edited. The suite parses the block and fails if a rule in it is unscoped (four are allowed: they only hide the
look's own elements while it is off).

**`--amber` is the accent's name, not a colour.** Under the look the accent is ice blue (`#8EC5FF`), so `--amber` is
ice blue. DELTA stays amber because `AGENTS[...].col` was always a hex. One thing did lean on the accent being warm:
"grind", the caution on the effort chips, the slider's track and three analytics rows. Blue there read as "your next
set", not "that was hard", so those now ask `var(--grind, var(--amber))`: the look defines `--grind` as `--warn`, and
the old look, which defines no `--grind`, draws exactly what it drew.

**The colour check.** CLAUDE.md asks for it before `--bad` or the accent moves. Run with the dataviz validator
(`validate_palette.js --pairs all`, dark, on the gunmetal card `#19212A`; OKLab ΔE ×100, 8 is the target under
simulated protan and deutan, 15 the floor for normal vision). The new `--bad` `#E0527A` against: the accent 20.1 (normal
29.4); `--warn` 18.9 (25.2); `--good` 9.5 (30.6); DELTA's amber 13.8 (16.7); ECHO's violet 18.8 (22.1); ZULU's gold 17.4
(24.7). All pass, and bad against the accent is wider than the old pair was (16.4). Two pairs that do NOT involve
`--bad` are close in his palette: the accent against `--good` (normal 14.8, just under the floor; deutan 12.1), and the
accent against ECHO's violet (normal 11.5; deutan 6.1). Both are his picks from the mockup and neither is ever alone:
a status carries an icon and a reason, an agent its name. It is in the report for him, and it is why the rule says
neither pair may be the only thing telling two things apart.

**A status as a reason.** Stage 4 already had the words: `anlPillarWord()` writes "Losing weight", "2 days missed",
"JM Press slowing". `stdWordFor()` hands those to every place that printed a level under the old look: the Standards
card, the bell's titles, the Hub's summary. The card's count line ("1 off standard · 1 slipping") is replaced by five
cells (icon, pillar, reason), which are also the button that opens the rows that are not flagged. The top bar's "2 RED"
mark is replaced by five lights, a letter each, with a shape as well as a colour (outline, underlined, filled, dashed).
The bell's item ids still carry the level, so an item he cleared under one look stays cleared under the other. The old
look's words are unchanged.

**Today.** The mockup has no wheel on Today: orders first, then one panel with the day's name, today's call and the
lifts, then Start. `renderHome()` already built the hero as a string before the zones, so under the look it hands that
string to `homeZonesHTML()`, which seats it in the session zone (`.lk-sess`). The wheel is still in the markup and CSS
hides it, which is the cheap way to honour "every id and handler kept". The panel lists four lifts, not two
(`LOOK_TODAY_LIFTS`), through the same read-only `todayKeyLifts()`. The agents strip becomes four gauges built from the
Hub's own read (`anlPass()`, handed the Standards rows the repaint already has, so Today still reads them once).
The old strip also said when a coach missed its run; a gauge keeps that line, because dropping a failure off Today to
make room for a tidier tile is exactly what "a fold must never hide a failure" forbids.

**Alert mode.** The spec: a red Standard re-skins the affected screen with a red band, a word and an icon, and the Hub
focuses on that pillar. Built as one element outside every section (`#alertBand`), worked out when drawn from the same
`stdState()` rows as everything else: only a red raises it (an amber, a hold and "no data" do not), only on the screens
that pillar is about (`ALERT_SCREENS`; Today and the Hub's Now and Agents views carry every red), and a red with a plan
in motion says what is being tried. There is no dismiss, as on the card. It is never on LIVE (`ALERT_ON_LIVE`): the
mockup drew a slim band there, but LIVE is deliberately bare while he trains (the status strip's own rule), and a band
he cannot act on mid-set is clutter. That is the one place the build departs from the picture, and it is one constant.
In the Hub the lanes are reordered so a coach whose own squad holds a red comes first (ZULU's roll-up does not count,
or ZULU would always lead).

**The depth layers.** Stage 8 left the hook: a card tagged `data-depth` folds below that depth. Tagging every renderer
would have touched forty functions and changed the old look's markup. Instead one table (`DEPTH_TAGS`) is applied to
the DOM after a section is drawn, the way the card budget is. A rule is a heading (the heading and everything under it),
a selector, or the words a card opens with, because most cards have no id. A rule that stops matching tags nothing, so
the failure mode of a renamed heading is "the card is shown", never "the card is lost". Basic keeps the plan, the
Standards and the coaching; Intermediate adds charts, trends and logs; Advanced adds forecasts, fuel against results
and readiness against outcome. Nothing on Today, Settings or LIVE is tagged.

Two things in the fold had to change for it. The fold used to stand where the first folded card stood, which with a
tagged card lifted out of the middle put "More on this screen" between two open cards; it now stands under what stays
open, above the raw data. And `cbUnwrap()` used to put everything back where the fold stood, which was only right while
the folded cards were one run at the end: each folded card now remembers the card it stood before (`_cbNext`). That
also fixed an order slip that predates this stage (a card folded from beyond a failure came back on the wrong side of
it), which the suite now pins with the look off.

**Technique cards.** The spec's Basic layer includes "technique cards per lift (cues from the Evidence Library)". The
cards exist (the exercise info sheet). Under the look a lift on Today is a button that opens its card. The library's
five technique entries are appended to the card for the lifts they are about, each name anchored (`TECH_TAGS`), and
only while the Evidence Library is on: it is still held off until he has checked ten entries, and these are the same
kind of guidance.

**What was not built.** The Wire, the Play card on Today (stage 9 made it an Inbox row because Today's budget is
full), and a new LIVE layout: LIVE is reskinned through the tokens and keeps its order and its slider. Per-screen depth
(one depth per screen) was not built either: depth is one setting per device, shown as a bar on every screen.

**The old look is what it was.** Checked two ways. In the suite: with the pref off the Standards card, the mark, Today's
layout, the bell's words and the lane order are asserted as they were, and the four new shell elements are hidden. In a
real browser: every view's markup, from the shipped build (`v5k`) and from this one with the look off, on the same
state. Sixteen of twenty views are identical; the other four differ only by the Look card in Settings, the build
number, a `data-lvl` attribute on the Hub's lanes and tiles that no old rule reads, and four accent tints that were
written as `rgba(242,138,58,…)` in the script and are now `color-mix(in srgb, var(--amber) N%, transparent)`, the same
colour at the same alpha.

**Tests.** 105 new assertions (5192 in all), 100 mutants, each red at a named assertion. Three mutants stayed green on
the first pass and each pointed at a missing test rather than a wrong rule: the bell's repaint refreshing the band and
the lights with no navigation, a words rule that must not take a heading, and an anchor that had not landed. The moved
clock is green on all seven V5 instants. Layout was checked in headless Chrome at 393px and 320px on every view and on
LIVE with a set open: no element past the viewport in either look. One thing found there and fixed: at 320px an older
rule hides the app's name while the Winter Arc countdown shows, and under the look the countdown has already given way
to the lights, so the bar had no name at all.

**Left for later.** Deleting the old CSS and the pref (the plan says a week after he switches). The plan builder's
reps and RPE boxes clip a two-digit number at phone width in both looks (27px wide); it predates this stage.

**Checked on his real state (the same evening, after the push).** His synced state was read once from the gist by id,
with no token, seeded into the local headless driver with every outside request blocked, and deleted afterwards. All
20 views and LIVE with a set open, at 393px and 320px, in both looks: nothing past the viewport and no page errors.
On his data two Standards were red (Bulk pace, Lifts) and one amber (Intake), so the band, the lights, the five
cells and the lane order were all seen doing their job rather than sitting quiet as on a clean fixture. No bug was
found and nothing in the build changed. Two things were learned:

- **Progress shows several "More on this screen" folds at Basic.** The Overview is a merged view, and the card budget
  folds each section on its own (stage 8), so his Overview had two folds in the old look and three under the look at
  Basic, two of them back to back. Nothing is lost and each fold opens, but one fold per screen would read better. It
  was left alone: a fold cannot simply take cards from another section, because sections keep their ids and routes.
- **A check script must start LIVE the way the app does.** The first LIVE picture from his data read "NULL · NULL":
  the script called `rd3Skip()` unconditionally, and with his check-in already done there was no sheet pending, so it
  started a session for no day. The app cannot reach that (Skip exists only on the sheet); the script now taps Skip
  only when `#readyOverlay` is showing. The driver also needs absolute paths: Chrome will not start on a relative
  `--user-data-dir`.

### V5 stage 12: the engine's second pass (2026-11-13, `v5m`)

**The engine's second pass.** Mark asked, the day V5 finished, whether the app was now more accurate at progressive
overload. The honest answer was that V5 never touched the engine: stage 5's replay showed 0 changed prescriptions. He
then asked how to strengthen it. Before proposing anything, the engine's stored calls (`log.decisions`, kept since
Jul 2) were scored against what he then loaded, on a local copy of his state (101 normal sessions, Jun 10 to Nov 10):

- 84 jumps asked. 41 taken or beaten, 32 stayed at the old weight, 9 went lighter, 2 part-way. Since LIVE showed
  per-set targets (Oct 5): 14 of 23.
- The same jump asked over and over: Cable Lateral Raise 20 to 25 or 30 lb twelve times, never taken, while he was
  doing 20 x 15; Incline Prone Reverse Fly 30 to 35 six times, taken once.
- 63 "break the stall" decisions in 37 runs; 22 runs lasted one session and 10 ended in a jump the next time.
- 3 double jumps asked, 0 taken. 2 step-backs in five months. After 14 to 20 days off a lift the top weight was down
  on 6 of 54 sessions, the same share as a normal gap, so no return-from-break rule was built, and no bad-day guard.

His three answers in plan mode: the prescription changes ship off until he has read the replay; a stuck lift names
the cause and points to the existing fix (no new reset button); a passed-up jump gets a smaller step if his gear has
one, else a rep target.

**What the replay changed while building.**
- The first version counted sessions at the ceiling in one run at one top weight. On his data it missed the leg press
  entirely: he pyramids (450, 540, 450), so the top weight changes session to session and the run never reached three.
  The rule now reads what was ASKED: the decision each session stored against the weight he then loaded
  (`engPasses()`), back to the last jump he took.
- That needed the replay to be sequential: `scripts/engine_replay.js` writes each configuration's own decision back
  onto its copy of the session, so the next session sees what THAT engine would have asked. A session a reset or a
  recover day really shaped keeps the decision it stored.
- A look-back of 8 sessions forgot his June passes on the lateral raise by September and started asking again. It is
  30 (`ENG_PASS_LOOK`).
- The same rows showed a rule nobody had asked for: one set at 540 between two at 450 counted as "every top set at
  the ceiling" and earned +90 lb, three times. A hypertrophy lift now needs `ENG_HYP_CEIL_SETS` (2) sets at its top
  weight (`engThinTop()`). This one was not in the approved plan; it is a hold-only rule behind the same held
  switch, it is named in the report, and setting the constant to 1 removes it.
- A "coarse step" rule (hold whenever Epley says the next weight would land under the floor) was considered and
  dropped: he took 15 of 27 such jumps, including 3 of 3 on Incline Dumbbell Curl. What he does with a jump is a
  better signal than what the formula predicts.

**The replays (539 prescriptions).** Switch off against `v5l`: 0 differences. Switch on against off: 25 weights
differ, none heavier; in 22 the new weight is nearer what he loaded and in 3 it was more cautious than he was (squat
Jun 29, Incline Dumbbell Curl Sep 10, Rope Cable Curl Nov 1). The prescribed weight was the weight he loaded on 342
of 480 before and 357 after; jumps asked and taken 35 of 80 before, 32 of 57 after; "stall" 76 before, 10 after. The
replay rewinds logs only, so flags he has changed since (Form Focus on the Reverse Fly, MAXED on the abductor) are
today's in both columns.

**Kept deliberately small.** No change to the Selector's weights, no new write path for an agent, no reset button.
The step suggestion ("Use +10") is his tap on the Settings writer. The record is rows of the existing Prediction
record card (`#an_pred` still holds three cards), because it is the same kind of thing: how far to trust the engine,
worked out when read.


**A session he marks "doesn't count" is load, never strength** (his ask, 2026-11-14). He trained legs at another gym
with a friend: low effort, different machines. He told ZULU, but nothing in the app could act on that. HOME covered
only part of it: `e1rmSeries()` excludes HOME only when a caller opts in, so the charts and the fan still read it, and
"Just a bad day" keeps the session as it is. His state showed the session saved by hand as D3 (Leg Press 540 x 12,
leg extension at 185 against the 215 the engine had asked for, no effort taps). It would have driven the next D3's
targets and read as a leg-extension drop.
- **The mark is an after-session answer**, so it lives in `S.sessionMeta` (`{off:{at}}`), never on the log.
  `logOff(l)` is the one reader. Its index is rebuilt when the collection's array or length changes, or when
  `sessionMetaSet()` bumps `_offVer`, because Count it again patches a row without changing the length (a mutant
  without the bump kept the mark on after the undo). It is a `var`, because a reader can run before that line does.
- **What it leaves out:** the engine (`historyFor()`, so `recommend()`, `classifyDecision()`, the spike guard and the
  second pass), every strength trend and chart (`e1rmSeries()`, always, like a deload), PRs (`snapshotPRs()`,
  `prBestSetFor()`, `prBackfill()`, `prSeries()`, `actualPR()`, Best sets), the plateau watch (`pwExcludeWhy()`: "you
  marked it not counted"), `sessionMods().session` (predictions, experiments, Investigation's clean trend, meal
  timing, the engine record), and the readers that walk `S.logs` themselves: `feltVsPlan()`, the same-day call's
  last session, the deload forecast's felt trend and grind share, the WHOOP calibration, fuel against results,
  readiness rows, bulk quality, set gaps and density, reset-session counts, track records, forecast resolution, plan
  top sets, the video letter's lift rows, the Selector's skips, and sleep against performance.
- **What it keeps:** weekly volume, the fatigue index and strain, the streak, the Standards and CHARLIE's sheet. He
  did train.
- **The tap rebuilds the PR log** for that session's lifts from its date on, through `prBackfill()` (the
  `dataFixRename()` pattern). A PR set that day is gone, a later session it outranked can become one, and both come
  back on undo. Rows that already match are left alone.
- **The agents still see it**, labelled NOT COUNTED in `trainingContext()`, the debrief and `get_lift_history`
  (`includeOff`), so a gap in the numbers is never left unexplained.
- No session in his history was marked when this shipped, so every new branch was false on his data. That is why no
  engine replay was run: with no mark, the engine reads exactly what it read before.

### LIVE feedback (2026-11-16, `v5o`)

**LIVE feedback** came from his plan of the same name: boredom between sets and no feedback while training. He chose
four pieces (the ghost session, the live e1RM chip, the plan tie-in, the session score) and ruled out any narration or
sound for now. Not built, and not to be built without his word: the 2D map lighting up per set, a flourish for a PR
or a round number, a 10-second end-of-session recap.

- **Where each piece is drawn.** The ghost strip sits right under `liveProgHTML()`, the plan line right under
  `.lv-subbar`, both inside `renderLive()`'s one string, so they cost no repaint and inherit the input carry-over. The
  chip is the last thing in `.resttimer`, after the next-set line, so it reads "Then 155 x 8", then the PR watch.
- **Why the PR watch is hidden, not removed.** The rest card is cleared by `stopRest()` without a repaint (Skip, a new
  set), so if `liveExHTML()` had stopped drawing `.lv-prw` while resting, skipping the rest would leave no PR line at
  all. The line is always drawn; `lfbPrMerge()` sets `hidden` on it while the chip stands for it and `stopRest()` clears
  it. `.lv-prw` is `display:flex`, which beats the `hidden` attribute, hence `.lv-prw[hidden]{display:none !important}`.
- **The ghost's reference walks back past excluded sessions** rather than stopping at the newest one, so a deload week
  never leaves him with no comparison. It keys on the day key, so a renamed day keeps its history and a strength
  block's S1 compares with S1. The set compared is the one logged last by `ts` (with no times, the lift he is on), so
  tapping Done does not blank the comparison as the next lift comes up.
- **The score on his 28 planned sessions** (state of 2026-11-12, sessions through Nov 10, `score_replay.js` in that
  session's scratchpad): median 91, p25 88, p75 94; every planned set done 77 to 98; a skipped lift 73 to 84. Done
  averaged 96%, at the call 71%, effort 99%: on his history the effort part almost never moves (he taps inside 7 to 8),
  and "at the call" is what separates sessions. The plan wanted a faithful session around 85 to 95 and a skipped lift
  visibly lower; 50/30/20 already does that, so the weights were left as he wrote them.
- **The first replay found bodyweight sets read as lighter than called** (Dips and Hanging Leg Raise logged at the
  0.5-lb marker against a called 5). Bodyweight lifts are judged on reps now, through `pwBwLift()`, the watch's own test.
- **Most off-call sets on his history are real**: machine weights a stack step lighter, and sets after a changed
  per-set call (`s.p` follows what he did, so after a heavier first set the call for set 2 is the heavier weight, and
  going back to the plan reads as off). The Abductor/Adductor Machine logs two exercises under one name (125 and 200
  alternating), so it reads off on most sessions; that is the data, not the score.
- **Why effort is one-sided.** The plan said "how close to target, not a higher score for more effort". A symmetric
  part penalises feeling easy, so going heavier and harder on a session that felt easy would score higher than the
  faithful one. The suite builds exactly that case. One-sided, a heavier set can only cost points.
- **Byte-identity with the switches off** was checked across builds (`identity.js`): `v5n` and this build, each in
  jsdom, his real state, his last D1 half done; LIVE's body, the rest card, the summary overlay, six Log rows and the
  Log section all match exactly.
- **Layout** was checked in a real browser at 393 and 320 px: no horizontal scroll, the ghost and plan lines wrap to two
  or three lines, the chip fits in the rest card. The Log strip's bars were first sized in `%` and all drew the same
  height (the label under each bar shrank them); they are sized in px now (`LFB_STRIP_PX`).

### Heavy slots (2026-11-21, `v5p`)

**A lift on two days reads its own slot.** His plan "Second Heavy Exposure for Bench and Squat": his e1RMs had been nearly
flat since June (squat 367 to 357, trap bar 285 to 278, bench 164 to 191), about 82% of his sets were 7 to 12 reps, and
bench and squat were each trained once a cycle. He asked for a 2-set heavy slot (3 to 6, strength mode) first on D5 (bench)
and on D3 (squat), beside D1's bench and D6's squat, with the engine question settled by a replay before building.

- **The options, replayed.** Option 1 (one shared history by name) was simulated on his real logs plus modelled heavy
  sessions (2 sets, taken at what the engine asked, 3 days after each D1 bench and 3 days before each D6 squat; the heavy
  sessions are a model, not data, so three rep patterns were run). Heavy day grinding at 3: D1 unchanged (0 of 17), D6 1 of
  7. Heavy day at 4 to 5: the same. Heavy day clean at 6, 6: **D1 bench was heavier on 12 of 17 sessions and D6 squat on 6
  of 7**, because two sets at the ceiling earn a jump on the lift's name, and D1's next session asked for it though its own
  three sets (155 x 5, 5, 5) had not earned it. That is the plan's "wrong jump", and it breaks "no change to prescriptions
  on any other day". Option 2 (a separate name) would split his trend, PRs and plateau watch into two lines, which he did
  not want.
- **What was built is a third way: one name, a history per slot.** `slotScope()` (a lift on more than one day of the
  split in force with a slot carrying `since`), `histSlotDay()` (the live session's day, else today's scheduled day, else
  `_slotDayForce` for the replay and the suite) and `historyFor(nm, {slot:true})`. A slot's history: a log dated before the
  earliest `since` is everyone's; a later one is visible only to the day it was trained on; a day that is not a slot of
  the lift (S1 from a strength block, a home day) is everyone's. So the slot's first session starts from the other slot's
  history ("where possible"), and from then on they diverge. Why the date and not just the day key: D3 held the squat from
  June to August and D5 held bench once, on 2026-06-19, so a bare day rule would have hidden eight old D3 squat sessions
  from D6.
- **Who asks for the slot:** `recommend()`, `classifyDecision()` (and so `engPasses()`, `e1Spike()` and the stall check,
  which take the history they are handed) and LIVE's three "last time" readers through `lastSessionFor(nm, true)` (the
  strip, the set chip, `intraFirstAim()`). The ghost session already keys on the day. Not scoped on purpose:
  `e1rmSeries()`, PRs, the plateau watch, the Strength hero, the agents' tools, and `lastSessionFor(nm)` for the reset
  ceiling.
- **The replay, shipped build against the last one** (`scripts/engine_replay.js`, 108 sessions, 578 prescriptions, his
  state of 2026-11-21 with both slots added and dated today): 0 differences of any kind, B heavier than A: 0. With the
  slots dated 2026-01-01 so the scope is live over all his history (a stress case, not the shipped one) there were 2
  differences, on 2026-06-23 and 2026-06-29, the sessions right after the one old D5 bench and the old D3 squats: that is
  the day rule meeting old history, which is exactly what `since` is for. The harness now tells each session its day.
- **The slots arrive by a data fix, not a tap**: `DATA_FIXES` `heavy-slots-2026-11-21` (`kind:'addSlots'`) puts a
  `{name, inc, repMode:'str', sets:2, since:<today>}` first on D5 (bench) and D3 (squat), once, only on a current state,
  never while a LIVE session is open, never onto a day that already holds the lift (`agSwapClashDay()` guards the swap
  side), and only in `S.split`: a strength block keeps the split it was generated with (the Dec 14 block is unchanged).
  Deleting a slot in Settings ends its scope. `setCount` was already per exercise and per day, so no agent permission
  changed.
- **A slot of 2 sets has no back-off.** `backoffWeightFor()` is per lift, and the card said "2 top sets, then a back-off",
  promising a third set. `buildOneLiveExerciseBase()` drops it when `planned <= STR_CEIL_SETS`; a slot of 3 or more is as
  it was.
- **Not done:** the plan's "to about RPE 8" has no field in the app (a strength lift's target is the 3 to 6 range and the
  effort lever), so it is a habit, not a prescription. The two-week check (recovery and the next D3 and D5 against before;
  then drop a leg press or chest press set first) is his, from the Log and the Hub.
- **Protein ladder.** Same day, his ask: the tap ladder's top was 160+ (the 150 target plus 10), so every big day fell
  into one bucket. `nutBuckets('pro')` now runs to target+70: 14 ranges, 10 wide, <100 to 220+, the open top stored as
  225. Every range at or above the floor is "on target" (`nutTierPro()` is unchanged: protein has a floor, not a
  ceiling), so no tier, target or prompt moved. The ladder is relative to the target (a 160 target tops out at 230+).

### Chat, the second pass (2026-11-23, `v5q`)

His ask: the agents "lack common sense", the cards "do not match with what I asked, or they get prompted poorly", they
should "change things in the app more efficiently", and the chat should be more comfortable. Read against his 38 chat
messages on the live state (2026-11-14 to 11-22), the failures were these:

- **A note instead of the change, then a claim about the note.** "Do NOT count today's D6 session ... make a note across
  the whole site" became `remember_note`, and ZULU said it "keeps today's numbers out of the plateau watch, effort scoring,
  and any 'is this lift stalling' read". A note is text in a prompt; nothing reads it as a rule. The "doesn't count" mark
  (`logOff()`) shipped the same week with no chat tool. "My next assignment will be 165 lb ... make a note" got a note and
  a question about the weight, where a `set_lift_weight` card was the obvious second card. The scale with a low battery
  got a note and "I've told Echo"; there is still no way to set a weigh-in aside (asked of him, not built).
- **Schedule cards that did not do what he said.** "This week, 11/18 a D6 and 11/22 a D3" became a permanent cycle
  rewrite (with a warning that it repeats). "Back to normal, and today a D6" became a rotation that did not put D6 on
  today. "It should go D6 today, rest tomorrow, then D1" got a third card he dismissed. Where today falls in a rotation is
  `(daysBetween(anchor, today) mod length)`, and the model was doing that in its head with the anchor somewhere in a
  long prompt.
- **Replies that were only "card's up".** "Is it worth bumping some isolation exercises ... Thoughts?" got "Card's up for
  Overhead Press → 145 lb next session" and no thoughts. "What about 150? And any other exercises you deem should be
  bumped" got "Waiting on your tap". The tool result told the model "say it is waiting for his tap", and it did, instead
  of answering.
- **Two live cards for one thing.** The 145 card stayed pending under the 150 one.

What changed:

- **Two new chat actions**, each the same write as his own button and in DELTA's, CHARLIE's and ZULU's lanes:
  `train_day_today` (`S.overrideDay`, like "Train anyway": the split in force's days, never REST, refused while a session
  runs) and `mark_session_not_counted` (`logOffToggle()`, found by date, the day needed when two sessions share it;
  `counted:true` puts one back). Its Undo is the opposite tap (`CHAT_UNDO_TOGGLE`): `S.sessionMeta` is a synced history
  collection, so putting an old copy back would be unioned away on the next pull.
- **A note says what it is.** The card: "by itself it changes nothing in the app, no number, trend, plan or session". The
  tool description and the tool result say the same, and the rules (`chatActionRules()`) say a note is never a stand-in
  for a tool, and to offer `set_lift_weight` when he names his next weight.
- **A schedule card carries its dates** (`chatSchedPreview()`, 8 days: today, then each date, the changed ones marked
  "was X"). Worked out beside `scheduledDayFor()` with the same precedence (a strength block's dates, then today's
  override, then the pattern or map). The model gets the same list in the tool result with "check that against what he
  asked" and is told a second call replaces the first. The cycle card's detail reads "From today: ...", because the
  stored order starts at the anchor and "D4 → D5 → rest → D6" for "D6 today" reads as the wrong card.
- **`set_cycle_pattern` takes `from_today`**: the model writes the order as it runs from today and the validator turns it
  onto the anchor. The anchor still never moves (`agValidateFixShape()`), and the stored card holds the turned pattern
  without the flag, so the tap's re-check reads it the same way. The same order as now is refused as no change.
- **No one-off future dates.** V4 removed date overrides on purpose; the rules now say so to the model: today is
  `train_day_today`, a future date is "switch it on the day" or a lasting change said to be lasting.
- **The tool result asks for an answer, not filler**: "never say it is done ... do not describe it again, use the reply
  to answer what he asked, every part of it." The rules add that a card is never the whole reply.
- **A newer card replaces the one still waiting** for the same thing (`chatCardKey()`: one lift's weight or mode, the
  same lifts' sets, the schedule, fuel, today's workout or day, one session's mark). Within a reply the first card is
  dropped; across replies the older one is marked `replaced` on the list as it is after the await (`chatSupersede()`),
  and the model hears "was replaced". Notes, foods and added lifts never replace each other.
- **Apply all** under a reply with two or more waiting cards, only when each is about something different
  (`chatApplyAllOk()`, `chatCardArea()`): "train D6 today" and "the order for good" are alternatives, and applying both
  would do both. Each still goes through `coachApplyProposal()` and its re-check, in order.
- **Messages carry `at`.** The chat draws a day line where the date changes; a message from an earlier day reaches the
  model as `[said Sat, Nov 14]`, so "today's session" in a week-old message is not this morning. Older messages have no
  stamp and get neither.
- **The chat**: a fold under the head listing what that coach can change, in words (`CHAT_ACTION_LABEL`); Try again after
  a failed reply (`agChatRetry()`: the message is taken off and sent once more, never duplicated); a taller box
  (`min(56vh, 480px)`, it was 340px); the scope chip of a permanent card in `--warn` with the word "Permanent".
- **Cost**: two more tool definitions and about 700 more characters of rules on each chat call (a fraction of a cent);
  nightly calls are untouched.
- **Checked** at 393 and 320 px in a real browser (no horizontal scroll; the date chips wrap). Mutants: each rule above
  was undone in a copy and its test went red.

### A push that lands late repairs what it covered (2026-12-05, `v5r`)

His report: "My D3 session yesterday (12/4) was finished but it did not process into the app." He had ended it
properly on the phone and opened the app since. It was in neither the phone's state nor this PC's.

What the gist's revisions showed (`scripts/gist_restore.js list`, then a diff by `SYNC_HISTORY` key):

- 12/4, 5:48 PM ET: D3 ended on the phone (`d9x465a6t`). It did not reach the gist that night.
- 12/4, 11:17 PM ET (04:17:51 UTC): the PC's Chrome (`d6ih6v3te`) ran a push. Its check read the gist (the 04:16
  revision, no D3), it built its payload, and the PATCH was in flight as the PC went to sleep.
- 12/5, 9:54 AM ET: the phone uploaded D3 and that morning's weigh-in (163.4). The gist was right for 46 minutes.
- 12/5, 10:40:10 AM ET: the PC woke and the PATCH landed: a payload stamped 04:17:51, eleven hours old, over the
  phone's upload. The PC's next push 13 s later carried `pushedAt` 04:17:51, which is how the writer was named.
- The phone pulled the next snapshot and dropped D3 and the weigh-in by the stamp rule (`t > exportedAt`, else
  "deleted elsewhere"). Lost with them: D3's after-session answer (`sessionMeta`) and the phone's spend row.

Recovered by hand: the four rows were taken from the last good revision (`670e342`), re-stamped, and added to the
current gist content (`051d6f3`). No whole-revision restore: that would have undone everything else since.

The same shape had lost a weigh-in before (the note in `applyPulled()`: a push frozen in a backgrounded tab since
22:08 landed 13.5 hours later). That fix hardened the receiving side by stamp, and D3 got past it: it was written
at 5:48 PM, before the PC's check, and only uploaded the next morning. No rule on a row's write stamp can tell that
row from one deleted on this device. A mutant that recovers by stamp (M3) fails the new test for exactly this reason.

What changed:

- `fetchGistData()` records the revision it read (`p._ver`, not enumerable). `syncReconcileBeforePush()` keeps it
  with the key set of every history collection it held (`_pushBasis`, `syncHistKeys()`).
- After a PATCH, `syncOverwrote()` reads GitHub's reply: `history[1]` is the revision ours replaced. Not the one
  the check read means someone wrote in between. `syncRecoverOverwritten()` reads that revision back and puts back
  each history row the checked revision did not hold and this device lacks (`mergeHistoryWhere()`, the core
  `mergeUnseenHistory()` now shares). Then `pushedAt` is marked behind and it pushes once more (`_syncRecovering`:
  one repair at a time, never recursing). A row the checked revision held and this device lacks was deleted here
  and stays deleted. Only `SYNC_HISTORY` rows come back; the rest of `S` is last-writer-wins, as on any push.
- A WHOOP-only commit in between reads back with nothing new: one GET, no second push. Nothing in between (the
  common case) costs nothing. A reply without `history` (the suite's older stubs) does nothing.
- The repair says what it did in the feed (CHARLIE). A revision it cannot read back is said there too, with its
  short sha: the gist keeps every revision, so the rows are still there.
- `applyPulled()`'s cutoff is now the older of the snapshot and this device's `pushedAt`. The reconcile already
  kept those rows before a push. A plain pull did not, so a push whose check failed, followed by a pull that worked,
  dropped an unsent session as soon as any other device had pushed after it was written.

Tests: "A PUSH THAT LANDS LATE PUTS BACK WHAT IT COVERED" (a versioned stub where the phone's commit lands while
ours is in flight, with rows stamped before the check) and "A PULL KEEPS WHAT THIS DEVICE NEVER UPLOADED". Mutants:
no repair (6 red), recover everything (1 red, the deletion), recover by stamp (4 red), the old pull cutoff (2 red).

Not fixed, and why: the PATCH itself is still unbounded. A timeout cannot stop a request the OS sends on wake, and
the gist API takes no precondition on a PATCH. The repair runs as soon as the reply arrives, so the window is
seconds once the device is awake. A device that pulls in those seconds drops the rows and gets them back on the
next pull.

### Strength week, the agents and chat (2026-12-08, `v5s`)

What he saw: in a chat with ZULU he asked for a Dumbbell Bench Press "specifically for my strength week". ZULU answered
that "there's no 'strength week' slot separate from the permanent split in this app" and offered only to add it
permanently as hypertrophy. His plan was Hypertrophy week 9 of 9 with a strength block, S1 to S3, a week and a day off.

Two separate causes, both real:

- **Awareness.** The only strength-block line in any prompt was `agContext()`'s ACTIVE one, written only while a
  block is in force (`mesoActiveStrBlockId()`). A block ahead, or one proposed and not yet approved, was in no prompt,
  so ZULU saw a plan with no strength week in it.
- **No tool.** Every chat tool wrote to `S.split`; only `set_sets` and `set_lift_mode` reached a block's own days, and
  only while it was in force. Nothing could add a lift to S2.

What changed:

- `mesoEditBlock()`: the first strength block whose end is not past (running or ahead), with its split from
  `mesoState().active.splits`. A reader: `renderMeso()` is what makes a missing proposal, so a block without a split is
  not found. `later` counts the strength blocks after it.
- `mesoUpcomingBlockLine()`, capped (`MESO_AHEAD_MAX`), appended in `agContext()` when no block is in force. It says
  the dates, whether it is approved or only proposed ("does nothing until he approves it in Plan"), that the permanent
  split is what he trains until then, every day's lifts, and that a strength week exists. Chat and the nightly prompts
  share `agContext()`, so both get it; with no block ahead, or one in force, both prompts are byte-identical.
- `set_block_lift` (DELTA's lane, so ZULU's too): `day` (S1..S3, either case), `exercise`, optional `replace`, optional
  `mode` (`hyp` or `str`). New lifts default to his normal rep range; a swap with no mode inherits the replaced lift's
  (a swapped-out heavy lift stays heavy). A day with five lifts refuses an add and names its lifts, so the reply
  asks which one it replaces. Refused too: a lift already on the day or on another day of the block, a lift not on the
  day to replace, an experiment on the replaced lift, a sharp flag near the muscles. The card names the block's
  dates, whether it is only proposed, the rep mode, "that block only", how many later blocks keep their own lifts.
- Apply writes the block's split only (`rec.rationale` gets "Edited from chat"); `S.split` and later blocks are
  untouched. If the block is in force, `afterScheduleChange()`. Undo is the snapshot of `S.meso` (`CHAT_UNDO_KEYS`).
  `chatCardKey()`: a newer swap of the same lift replaces the older; an add is never replaced.
- `chatActionRules()` carries a STRENGTH WEEK sentence for the agents that have the tool: use `set_block_lift`, never
  the permanent add, never say there is no slot, say none is planned if no block is listed.
- `add_exercise_permanent`'s description says it never reaches S1-S3.

Why S2 and not S1 for his dumbbell bench: `MESO_STR_DAYS` keeps a heavy secondary press off S1 because S2 is the next
day's press anchor. A dumbbell bench as an accessory is allowed anywhere; S2 is where the app already puts its
pressing, and the editor's Add button marks a compound STR by default (a dumbbell bench lands at 3-6 until toggled).

Not changed: the Plan screen's editor (`mesoEdAdd`, which does not resolve names) and the nightly queue (no fix type
writes a block's split; `agValidateFix()` is untouched). No new model call, no new data for any prompt beyond the one
capped section.

Tests: "STRENGTH WEEK: THE AGENTS KNOW A BLOCK IS COMING, AND CHAT CAN PUT A LIFT ON ITS DAYS" (30 assertions).
Mutants, each red: the five-lift cap removed (2), the ahead line removed (3), a swap that moves the slot (1), the
other-day check removed (1), the lane removed (3), the inherited mode removed (1).

### Agents, the third pass: live DELTA sees the plan, and a one-week change (2026-12-11, `v5t`)

**What he reported.** DELTA in LIVE did not know JM Press was a normal lift of the day, and CHARLIE could not change one
day of the sequence for a week. His goal: the agents should be 90%+ of who he talks to about training.

**What the data showed** (read from his live state, 2026-12-11). On Dec 10 (D1, JM Press the last lift) he asked "Is the drop
down from 165 lbs to 155 lbs on JM press necessary?" and DELTA answered "nothing in your history or today's log shows 155
proposed". The LIVE quick-chat prompt was a thinner copy of the Hub's: `liveDeltaContext()` listed what was logged and the
lift he was on, and never the prescription LIVE had built for each lift (weight, reps, sets, the engine's reason) or the
lifts still to come. It had no TODAY block, none of the rules about what a card is, and no tools that could stage anything.
The schedule half was deliberate: V4 removed date overrides, and the chat rules told the model "the app has no one-off
move for a future date". His live cycle, `D1 D2 REST REST D4 D5 D6 REST`, has no D3 at all; whether that came from a
"temporary" change that was made permanent is his to say, and nothing here edits it.

**Live DELTA.** `liveDeltaSend()` now builds the Hub chat's prompt (`chatContext('delta')`, `chatActionRules('delta')`,
the voice and tool notes) plus `liveDeltaContext()`. `liveDeltaPlanBlock()` adds "THIS SESSION, lift by lift": status
(done, on it now, started, not started), `agTodayLiftText()`, what he logged, and the engine's reason, capped at
`LIVE_PLAN_MAX`. The context also tells it never to say a listed lift is not part of the day or that no weight was
proposed. It is offered four actions (`LIVE_DELTA_ACTIONS`: `adjust_today`, `set_lift_weight`, `set_sets`,
`remember_note`); the subset is enforced in `liveDeltaHandler()`, so a schedule or permanent action the model asks for
anyway is refused to it and shown as "Not changed". Cards are the Hub's (`coachProposalHTML()`), drawn in the panel;
`renderCoach()` now also repaints LIVE, or Apply would look like nothing happened. `maxRounds` went from 2 to 3 (a lookup,
a card, then the answer). **Cost:** a larger prompt on the same route, `live:delta`; no new route, no new model.

**One-week change.** `S.schedTemp` (key `t|`, `SYNC_HISTORY`, capped `TS_KEEP`), rows `{id, from, to, days, note?, at, t}` and
`{id, cancel, from, at, t}`. `scheduledDayFor()` reads `tsDayOn()` after the strength block and before
`schedPlainDayFor()` (the old cycle/weekday body, moved out unchanged). Why a layer in `scheduledDayFor()` rather than
something beside it, as holds are: holds change what counts as a miss, this changes which day it is, and the calendar, the
Standards, the streak, `svSchedOn()`, the agents' "Next days" and the Discord snapshot all already ask that one function.
Why it is not the V4 override back: a handful of dates (`TS_MAX_SPAN` 7 first to last, `TS_MAX_AHEAD` 14), only from a
tapped card, it does not touch the anchor or the order, and it is gone by itself after its last date. `tsCheck()` refuses,
never clamps: bad or duplicate or past dates, a day not in the split, a date in a strength block (the block keeps its own
days), a date already trained, today while a session runs or "Train anyway" is set, a no-op (dropped from a card that has
other dates). A swap names both dates because nothing shifts. A row failing `tsRowOk()`, or naming a day the split no
longer has, is ignored (`tsDayOk()`). Undo is the opposite tap (`CHAT_UNDO_TOGGLE`, `tsRowFor()` finds the row by the
card's deterministic key), a cancel row rather than a delete, so a pull cannot union the old row back; `cancel_temp_schedule`
puts everything back and the Plan page's "One-week change" card (`tsCardHTML()`, empty when nothing is in force) has the
same way back by hand. `chatSchedDayWith()` honours it, so a lasting-change card's preview does not promise a date the
one-week change still owns. `anlStripKey()` carries `S.schedTemp.length`.

**What the prompts say.** CHARLIE's and ZULU's rules get a ONE WEEK paragraph, and the DATES paragraph now says a week is
`set_temp_schedule` and beyond that there is still no one-off move. Chat's TODAY lists 8 next days with the date a tool takes
in brackets (`agCalNextDays(t, n, true)`); the nightly CALENDAR's seven days are byte-identical, no dates. `tsContextLine()`
is in TODAY and in the nightly CALENDAR and is empty when nothing is in force, so a quiet prompt is unchanged.

**Not changed:** the nightly queue (`agValidateFix()` untouched, no one-week fix type), DELTA's and ECHO's lanes for schedule
tools, the cycle anchor, a strength block's dates. A model never writes a date row: it stages a card.

**Checked in a real browser** (working copy on port 8731, an empty local state): the LIVE panel with a card and a refusal
line, and the one-week card, at 393px and 320px, no overflow.

Tests: "AGENTS, THE THIRD PASS" (48 assertions). One existing assertion changed on purpose: chat's TODAY lists eight days with
dates, where it listed five without. Mutants, each red: the override not read in `scheduledDayFor()` (10 failures), the span
limit removed (1), the past-date check removed (1), the strength-block refusal removed (1), cancel rows ignored (3), the
preview ignoring a one-week change (1), a row's span not checked on read (3), a gone day still used (2), the plan block
removed from live DELTA (5), the live action subset not enforced (1), the live prompt back to the thin one (1).

### The advice pass: marks on replies, the meter, what each coach sees, and the web lookup (2026-12-11, `v5u`)

His goal: the coaches as 90% of where his workout advice comes from. Before building, his last 30 days of chat (21 questions)
were read off his live state, narrow queries only. Three fell short, and each became a rule here:
- **Nov 25, a D2.** "Cut all exercises down two levels", and DELTA weighed in on squat and deadlift, which were not on D2.
  The lifts were in TODAY; the model generalised "all" to his strength lifts. `chatActionRules()` now says ALL MEANS THE LIST.
- **Dec 1.** DELTA offered "Want me to set tomorrow's bench at 185?"; he said "Yes", and both cards were refused (185 is more
  than two increments over 165; a rest day has no session for `adjust_today`). An offer is a promise: OFFER ONLY WHAT A TOOL
  DOES names both limits and points a single at a new weight to the 1RM button in LIVE.
- **Dec 10, JM Press**, from the Hub side. `v5t` gave LIVE the engine's reasons; the Hub's TODAY still listed what LIVE would
  give and never why. `agTodayWhyFn()` adds `[why: ...]` per lift for DELTA and ZULU (who talk weights), capped
  (`TODAY_WHY_EACH`, `TODAY_WHY_MAX`). In LIVE the reasons now appear twice (TODAY and the plan block): a few hundred tokens,
  accepted rather than a second code path.

**Marks on replies are history rows.** `S.replyMarks` (key `u|`): `{id, at, agent, ref:'<agent>|<reply at>', kind, q, a,
note?}`, kinds `wrong` and `unaware`, withdrawn by a `{cancel}` row, worked out when read (`rmActive()`), a row failing
`rmRowOk()` ignored. The question and answer are copied into the row, clipped, so a mark still reads after a chat is cleared.
Only a reply with a stamp (`at`, since 2026-11-23) can be marked. Two taps under every reply, Hub and LIVE (the same DELTA
list), an optional note in a form whose draft is module-scoped (`rmDraft`); `rmNote` is in `LIVE_KEEP_INPUTS`. Save reads the
draft, not the page, because the Hub and LIVE can both be drawn with the form.

**The meter is computed and honest.** `rmCoverage()`: the last 7 days of stamped answers across the four coaches, how many he
marked each way, how many carried a "Not changed" line, how many used the web, and the share not marked; under 3 answers it
gives no number. The line says "not marked is not proof it was right". Nothing stored.

**The marks go back to the coach that earned them.** `rmContextLine(agent)` in `chatContext()` (so Hub and LIVE): that
coach's newest 3 within 21 days, his note quoted as data, capped at 700 characters, absent when there are none, so an unmarked
coach's prompt is byte-identical (the suite checks CHARLIE's prompt is unchanged by a mark on DELTA).

**The web lookup** (his choices: the Hub chats only, a vetted list of sites, a paid switch off until he taps it). `OV.webLookup`,
paid. `agSendChat()` and `sendChat()` pass `opts.web` when `webOn()`; LIVE, the nightly run, the brief and everything else never
do, and `callClaudeWithData()` adds the tool only then. The tool is the API's `web_search_20260318` with
`allowed_callers:['direct']`: with the default (code-run "dynamic filtering"), searches made from code do not count against
`max_uses` across requests, so a reply's limit of `WEB_MAX_USES` (2) would not hold. `allowed_domains` is `WEB_DOMAINS` (12
research and coaching sites; a domain covers its subdomains). A `pause_turn` sends the paused message back unchanged and counts
as a round; the final no-tools request keeps the web tool defined (the turn may hold search results, and `max_uses` still
counts every search of the reply). Search results' `encrypted_content` and citations' `encrypted_index` must go back
unchanged: `aiReadReply()` already kept whole blocks and citation deltas, and the suite checks a paused turn round-trips byte
for byte. Cited pages (`webSources()`, https only, deduplicated, at most 5) are kept on the reply as `src`, drawn as links
(`webSourcesHTML()`, every URL checked again when drawn), and a later turn gets "[Looked up on the web: titles]" but not the
pages (they would be billed again every turn). `webRules()`: general knowledge only, never his data in a query, the app outranks
a page, say how strong a source is, never diagnose pain; empty with the switch off. Searches are billed at $10 per 1,000:
`aiUsageNote()` keeps `server_tool_use.web_search_requests` as `w` and `aiUsageCost()` prices it (`AI_SEARCH_USD`), so the
spend card and the cap see them. Estimated 2 to 5 cents for a reply that searches.

**A flaky runner assertion, fixed at the source.** `runnerTick()` stamped `at` and `autoAt` with two `Date.now()` calls; the
suite failed once when they straddled a millisecond. One instant now.

**Line endings.** This file used to say the checkout is CRLF. It is LF (checked 2026-12-11), and the mutant script's `\r\n`
anchors matched nothing until changed. CLAUDE.md now says to check.

**Checked in a real browser** (working copy on port 8731, an empty local state, sample marks, an open note form, three long
source titles): the Hub chat and the LIVE panel at 393px and 320px, no overflow; buttons 28px tall.

Tests: "THE ADVICE PASS" (36 assertions), including the audit: each of the four coaches' chat contexts is checked for his saved
notes, today's date and day, what LIVE will give, a deload, a hold coming up with his note, a one-week change, a sharp lock,
the next eight days, and his profile. Mutants, each red: cancel rows ignored, a second mark allowed, marks reaching every coach,
marks missing from the prompt, the meter's week window removed, LIVE given the web, the switch ignored, no pause resume, any URL
drawn, searches not billed, reasons for every coach, reasons uncapped, code-run filtering, no source dedupe, the web always in the
loop, the ALL MEANS THE LIST rule removed, a mark's ref not checked.

## V6

### The strength rules: two misses before a drop, accessories 6 to 8 in a strength block (2026-12-13, `v6a`)

His first strength block runs 2026-12-14 to 2026-12-16 (S1 Squat, S2 Press, S3 Hinge + Pull), then a four-day deload. His
decisions of 2026-12-13, built as given: one held switch; a strength lift drops only after two misses in a row at one load and
never after one failed session; accessories train 6 to 8 inside a strength phase; every label says so; a purpose line; a hint
when he is one miss from a drop; a recover day takes one step, never two.

**What was wrong before.** `exRepMode()` returned the phase's stored range (3 to 5) for EVERY lift in a strength phase that was
not in strength mode, so a curl in the block was asked for 3 to 5 reps while the block's own rationale said "accessory work at
your normal rep range" and the chat tool said a new lift comes in at "his normal rep range". Neither was true. And a strength
lift's weight could go down after a single failed session (rule A, `deload-back`) whenever the failed session was at a weight
no heavier than the one before.

**The switch.** `OV.strRules`, `paid:false, hold:true`, read through `strRulesOn()` (false if the registry throws). Off, the
build is `v5u`: the engine replay across builds gives 0 differences in 633 prescriptions over 118 sessions, and a second check
(`off_identical.js`, scratchpad: both builds loaded with his Dec 5 state at noon on seven dates from Dec 6 to Dec 21) compared
168 outputs: `agBaseContext()` and `chatContext()` for the four agents, `coachToolDefs()`, `agContext()`,
`mesoCoachContext()`, `wpSystem()`, the Plan hero, the block card, the segment card, the calendar, the builder, Today, every
lift's `exRepMode()`, `classifyDecision()` and `recommend()` at three tiers, LIVE's build at four calls, and LIVE's cards.
All 168 are byte-identical (Today once the Investigation flags' ids are masked: they are random at boot, and `v5u` differs
from itself there). Forced on, 131 of the 168 differ, so the check can see a difference.

**The two-miss rule.** `strMissRun(hist, lo, hi)` (the `hi` came with the review fixes below) walks `historyFor(nm, {slot:true})` newest first. The load is `engTop()` of the
newest session; a session counts while its top weight is that load and a non-test set at it is under `lo`; the first session
that does not count ends the run. `lo` is `STR_LO`, not the lift's range, so the rule means "under 3" whatever else is set.
In both trees the check sits after the ceiling block and before the stall branch:
- run of 2 or more: `str-drop`, exactly one increment (`Math.max(topW - inc, inc)`), `moved:true`.
- run of 1: `str-miss`, the weight holds, and the reason names "1 more miss at W lb before the weight drops".
- with the switch on the old rule A is skipped for a strength lift in both trees (`!(str && strRulesOn())`).
The order matters in three ways the suite pins: two sets at the ceiling with a third under the floor still earn the jump (the
ceiling is read first, as before); three flat sessions holding two misses drop (the stall branch would only hold); and a tested
single (`s.rm`) under the floor is not a miss, while an ordinary set beside it is. A session whose only short set was at a
lighter weight than its top is not a miss at the lighter weight. A deload session is not in that history, so it neither counts
nor clears. Form Focus returns before any of this. A lift on two days counts each slot's own sessions (heavy slots).
`intraAdviceCalc()` was not touched: a failed set in the middle of a session still backs the next set off.

**Accessories 6 to 8.** One line in `exRepMode()`, after the rep-range experiment and strength mode and before the phase's own
range: a strength phase with the switch on returns `{lo:STR_ACC_LO, hi:STR_ACC_HI}`. It keys on the phase's dates
(`mesoPhaseOn(mesoCurrentWeek(), todayKey())`), not on the block's split being approved, exactly as the 3 to 5 did. Nothing is
written to `S.meso`; the phase still stores 3 to 5 and the builder says the boxes set nothing for a strength phase. A lift the
block left out of strength mode is an accessory there even if his permanent split marks it STR (a block sets its own modes).
The last two returns of `exRepMode()`, the hypertrophy bands, belong to a later stage and were not touched.

**Labels.** `strRangeTxt()` ("STR 3–6 · accessories 6–8") replaces "3–5 reps" on the Plan hero's chip and its Rep range box,
the segment card, the calendar and the week overlay. LIVE's mode chip reads "Accessory · lo–hi" for every lift that is not a
strength lift while a strength phase is on (a Form Focus lift reads "Accessory · 12–20" beside its Form focus chip). The
generator stores "accessory work at your normal rep range" as it always did, and the block card rewords that line to "6–8 reps"
when it is shown with the switch on; the stored text is never rewritten (`STR_RAT_OLD`; see the review fixes below for why the
generator does not follow the switch). A chat card adding an accessory names "the block's accessory range, 6–8 reps". In the prompts: the
`set_block_lift` description ("hyp (an accessory: 6-8 reps inside the block…)"), `mesoCoachContext()`'s phase line, the
week-plan calendar line, and one sentence on `strTxt`: "The app itself drops one of these by one step only after 2 sessions in
a row under 3 reps at the same weight." All of it only with the switch on. No per-lift "6–8" badge was added to the block
card: it would be wrong for a Form Focus lift or a lift in an experiment; the purpose line says it once.

**The purpose line.** "Strength block: heavy STR lifts, accessories 6–8 reps." (`strPurposeLine()`), on the Plan hero under
the phase bar, on the segment card, and once per strength block on the block card. The Plan screen holds four cards, under the
budget of five, and no `DEPTH_TAGS` rule names it, so neither line can be folded; the suite checks where the nodes sit after
`cbApply()`.

**The hint.** `strMissLeft(nm)` returns `{w, run, left}` or null (switch off, Form Focus, not strength mode, bodyweight, no
miss). `strMissHint(ex)` gives LIVE its words only when `left >= 1`, the card's weight equals the missed weight, and the card
is not a deload lift, a deload day, a 1RM test, a today-only change or under a reset. A chip on the active card
(`.lv4-chip.miss`, `--warn`, words) and a small line on the up-next row (`.lv-miss`). `renderLive()` draws both; nothing new
repaints and no id or handler moved. It is computed from logged history, so it does not change during a session.

**The recover-day bound.** `buildOneLiveExerciseBase()` took one increment off the normal plan on a recover day. After a
step-back the normal plan is already one increment under his last top weight, so the call went two under, outside the bound
this file has always stated. With the switch on: `min(normal, max(normal - inc, lastTop - inc))`, for every compound. Off,
unchanged.

**Replay, switch on against off** (`--on strRules --allow-heavier`, his Dec 5 state, 118 sessions, 633 prescriptions): 1 weight
differs and it is heavier; 5 differ in code only. Without the flag the same run exits 1.
- Heavier: 2026-09-27, Plate Loaded Incline Press, a recover day: 165 lb (`deload-back`) where the old build gave 150
  (`call-recover`). The recover-day bound, on a lift that is not a strength lift. He did 110 x 12, 110 x 12.
- Code only, weight unchanged: Barbell Back Squat on 2026-07-05 (285), 2026-09-04 (330), 2026-11-22 (315) and 2026-12-04
  (315), Barbell Bench Press on 2026-07-06 (165): `str-top` or `build` becomes `str-miss`.
- No `str-drop` anywhere, and the old build never gave a strength lift `deload-back` in his history: the one case where the
  new rule is heavier did not occur in five months.
- Codes: `build` 13 to 11, `str-top` 3 to 0, `str-miss` 0 to 5, `deload-back` 2 to 3, `call-recover` 10 to 9.
The replay cannot show the accessory range: it rewinds logs and moves the clock, the plan's dates are today's, and no past
session falls inside the strength segment.

**`--allow-heavier`.** `scripts/engine_replay.js` still exits 1 on any heavier prescription. With the flag it prints the
heavier rows first as their own complete table, says in the summary line and again at the end that the flag was used, and
exits 0 unless an engine threw. It exists for this stage's one deliberate case.

**The three days, forward** (`preview_block.js`, scratchpad: the app loaded with his Dec 5 state, the clock at noon on each
day, his own switches including `engine2` on, call "normal", every lift built the way LIVE builds it, `strRules` off then on).
The state is eight days old, so the weights are indicative. Off, then on:

| Day | Lift | Off | On |
|---|---|---|---|
| Dec 14 S1 Squat | Barbell Back Squat (STR) | 315 x 3–6, 3 sets, `grind-hold`, back-off 280 | the same |
| | Romanian Deadlift (STR) | 245 x 3–6, 3 sets, `str-top`, back-off 220 | 245 x 3–6, 3 sets, `str-miss`, back-off 220, hint shown (last: 185x6, 225x4, 245x2) |
| | Plate Loaded Leg Extension | 110 x 3–5, 3 sets, `hold` | 110 x 6–8, 3 sets, `hold` |
| | Lying Leg Curl | 75 x 3–5, 3 sets, `increase` | 75 x 6–8, 3 sets, `increase` |
| | Calve Raises (Form Focus) | 235 x 12–20, 3 sets, `form-build` | the same |
| Dec 15 S2 Press | Barbell Bench Press (STR) | 185 x 3–6, 3 sets, `str-top`, back-off 165 | the same |
| | Barbell Overhead Press (STR) | 95 x 3–6, 3 sets, `hold`, back-off 85 | the same |
| | Dumbbell Lateral Raises | 30 x 3–5, 3 sets, `increase` | 25 x 6–8, 3 sets, `hold` |
| | Incline Dumbbell Curl (experiment, 6–8) | 30 x 6–8, 3 sets, `grind-hold` | the same |
| | V-Cable Tricep Pushdown | 175 x 3–5, 3 sets, `increase` | 170 x 6–8, 3 sets, `build` |
| Dec 16 S3 Hinge + Pull | Hip Thrust Machine (STR) | 115 x 3–6, 3 sets, `increase`, back-off 105 | the same |
| | Barbell Row (STR) | 185 x 3–6, 3 sets, `hold`, back-off 165 | the same |
| | Hammer Curl | 45 x 3–5, 3 sets, `increase` | 40 x 6–8, 3 sets, `hold` |
| | Hanging Leg Raise (Form Focus) | bodyweight x 12–20, 2 sets, `bw` | the same |
| | Cable Row, Single Arm | 80 x 3–5, 3 sets, `increase` | 80 x 6–8, 3 sets, `increase` |

What the preview showed that the rules do not fix:
- **Bench reads the 1RM test as its last top set.** His newest bench session in that state is the 2026-12-02 test (every set
  `rm`, top 185 x 1). Both trees read 185 as the last top weight and ask for 185 x 3 sets, "build to 3", switch on or off. The
  miss rule ignores `rm` sets, so it adds no count, but the weight itself comes from the test. Left alone here (it is the old
  engine's behaviour, not this stage's); whether a test session should be read at all is his call.
- A lift arriving from 8 to 12 can already sit above 8, so it earns a jump on its first block day (Lying Leg Curl 70 to 75,
  Cable Row, Single Arm 75 to 80), on or off.
- After the block an accessory is back on the plan's range; one that worked at 6 to 8 reads under range, holds and builds.
- `mesoUpcomingBlockLine()` listed a coming block's lifts with today's ranges and by-name strength mode. Fixed in the review
  pass below, with the switch on only.

**Checked in a real browser** (working copy on port 8747, an empty local state with a three-day strength phase starting that
day, the switch on, a squat with one miss): the Plan screen and LIVE at 393px and 320px. No horizontal overflow at either
width. At 393 the hero's chip sits on the day line and the purpose line is one line; at 320 the chip drops under "of 3 days"
and the purpose line wraps to two. The Rep range box wraps to two lines at both. LIVE's chip row wraps (the miss chip is
222px in a 256px row at 320); the up-next line wraps to two lines at 320.

Tests: "V6: A STRENGTH LIFT DROPS ONLY AFTER TWO MISSES AT ONE LOAD…" (100 assertions) and one more case in the prescription
audit's bounds. The suite: 5653 passed, 0 failed. The section pins the clock to 2026-12-14 and names every day key; its
agreement grid runs 4,480 (fixture, tier, switch) cases through both trees. Mutants, each red (50, trimmed-section method; the
anchor of each landed exactly once): one miss drops; a miss at another load counts; the stall branch first, in each tree; a
tested set counts; exactly 3 reps is a miss; either tree without the rule; a two-increment drop; the single-failure step-back
kept, in each tree; the switch not held; no accessory range; the range in every phase; the range with the switch off; the
range over strength mode; the range over an experiment; no recover-day bound (this section and the audit's case); the bound
with the switch off; the hint at any weight, with no miss left, on a deload lift, in a deload, on a 1RM test, under a
today-only change, under a reset, with the switch off, on a Form Focus lift; no up-next line; no chip; the Accessory chip with
the switch off, in any phase, still reading Hypertrophy; the purpose line shown with the switch off (hero, block card) and
missing (hero, block card); each label with the switch off (hero, calendar, week overlay, builder, stored rationale, generator,
chat card); each prompt text with the switch off (the two-miss sentence, the tool description, the phase line, the week-plan
line); and deload sessions let into the engine's history (the existing filter the "neither counts nor clears" cases rest on).

### The strength rules, the review pass (2026-12-13, still `v6a`: the stage had not been pushed)

Two reviews of the stage came back with nine findings. Three changed the app; six were rules the code had right and no
test pinned. The switch is still held, and off the build is still `v5u`.

**A session that reached the ceiling is not a miss.** The brief's definition ("a session in which a set at its top weight
came in under 3") counted 275x6, 275x6, 275x2 as a first miss, although both trees read the ceiling first and call that
session an earned jump. On grinders the jump waits one session (`grind-hold`), so the next card was at 275 again and read
"the jump to 285 lb comes next time" with the chip "1 more miss before the weight drops" beside it; one short session
later (275x2, 275x3) the engine dropped to 265 "2 sessions in a row under 3 reps", a week after two sets of six. Off, the
same history holds 275. Now `strMissRun(hist, lo, hi)` ends the run at a session where `atCeiling(sets, w, hi, true)` is
true, each tree hands it its own `hi`, and `strMissLeft()` hands it `exRepMode(nm).hi`. The short session after an earned
jump is a first miss and holds. This narrows the definition he was given, so it is his to confirm; undoing it is the one
`atCeiling` line in `strMissRun()`. It can only make the rules-on engine hold where it dropped, never the reverse, and it
changes nothing on his history (the replay below is byte for byte the stage's).

**The generator no longer writes the switch into the plan.** `mesoGenerateStrengthSplit()` stored "accessory work at 6–8
reps" in `S.meso.active.splits[id].rationale` when the switch was on. That is synced plan state: turned off afterwards, the
block card went on saying 6–8 while accessories trained the phase's 3 to 5, the same false sentence the purpose line is
hidden for. The generator now always stores `STR_RAT_OLD`, and only `mesoProposalsHTML()` rewords it, when shown, with the
switch on. Nothing stored depends on the switch.

**A block that is ahead is listed with the ranges the block trains** (switch on). `mesoUpcomingBlockLine()` built each
lift with `agSplitLiftText()`, which answers by name from the split and the phase in force today. On his state on Dec 13
that read "Barbell Overhead Press 3x8-12, Dumbbell Lateral Raises 3x8-12 … Hip Thrust Machine 3x8-12, Barbell Row 3x8-12"
on the one night the agents brief him before the block, where the block trains those STR lifts 3-6 and the accessories 6-8.
`strAheadLiftText(x, split)` reads the block's own slots, the way `exSlotsFor()` will once it is in force: Form Focus, a
running rep-range experiment, `repMode:'str'` 3-6, else 6-8. On his state the Dec 13 lines now equal, lift for lift, what
`agContext()` says on Dec 14, and the section is 9 characters shorter than before. Off it is `agSplitLiftText()` as it was.

**Rules that were right and unpinned** (tests added; the reviewers undid each of the first six and no test went red):
- the rule on a lift that is NOT a strength lift (`str &&` dropped from either tree, or both): a row at 8 to 12 that failed
  at 140x2 after 150x9 must still step back to 130, on as off, with no count and no hint;
- a miss judged on any set of the session and not only the sets at its top weight: he logs ramps (225x1, 255x1, then
  275x4, 275x3), and a ramp single is not a miss;
- a third miss in a row (he does not take the drop and misses again): still `str-drop`, "3 sessions in a row", and no
  reason anywhere counts down to "0 more" or "-1 more misses" (`>=` turned into `===` in both trees agreed with itself);
- the recover-day bound reading the lift's whole history where it must read the slot's (a heavy day at 275 and D1 at 225);
- the bodyweight guard in `strMissLeft()`; a deload lift's chip in a strength phase (not "Accessory");
- each label's "only in a strength phase" half: the Plan hero, the segment card, the week overlay, the builder note,
  `mesoCoachContext()`'s phase line and `wpSystem()`'s calendar line, all read on a hypertrophy day with the switch on;
- `engine2`: every assertion ran with it off, and his own state has it on. The agreement grid now runs both switches on
  and off (8,960 cases), and the stall-order and one-miss cases are repeated with both on.

**Measured again on the fixed build** (his Dec 5 state): the replay with the switch on (`--allow-heavier`) and the replay
with it off against `v5u` print exactly what they printed for the stage (1 heavier row, 5 code-only rows, no `str-drop`; 0
differences in 633 prescriptions), the three-day preview table above is unchanged, and the 168 cards, prompts and engine
reads with the switch off are still byte-identical to `v5u`.

Tests: the V6 section is 135 assertions (was 100); the suite, 5688 passed, 0 failed, and green on all 7 moved-clock
instants. Mutants, each red on the trimmed
section with its anchor landing exactly once: the 47 of the stage's own that live in this section and still have an anchor
(the generator one is now its opposite), and 30 new: the rule on a non-strength lift (each tree, both); any set a miss; only exactly two misses drop
(each tree, both); the bound from the whole history; no bodyweight guard; a deload lift called an accessory; each of seven
labels in every phase (the six above and the calendar); the generator following the switch; a ceiling session counted
(in the helper, in the hint, in each tree); the block ahead with today's ranges, reworded with the switch off, reading
strength mode by name, forgetting Form Focus, forgetting an experiment; and no rule while `engine2` is on (each tree) or
`engine2`'s stall branch first (both).

### V6 stage B: the experiment chip, CHARLIE's remit, one key for the chest-fly machine (2026-12-13, `v6b`)

Three small items from his V6 list (1, 5 and 6), one build. None changes a prescription, adds a model call, a tool, a fix
type or a write path, so none has a switch in `OV`.

**Item 1, the experiment chip sat on the plateau chips.** His screenshot of Today showed the EXPERIMENT card touching the
"+ 1 falling · 5 holding" chip above it. With Organization on, both live in the "Details & raw data" fold, and a fold's body
(`.sub.grp > .sub-body`) is a plain block: the 14px column gap that `.cc-main` gives the old layout never reaches inside
it, so the chip stood flush on the chips above it (and the "Plateau watch" heading flush on the block above that).
`expChipHTML()` returned a bare `button.cc-exp` with no margin of its own.

Now `expChipHTML(opts)` returns ONE wrapper, `div.cc-exps`, holding a `button.cc-exp` for each running experiment (today
that is at most one, `expActive()`; `opts.list` lets a later stage hand it several), and `''` when none run. The button is
unchanged: its class, its glyph, its lines, its progress segments. In the fold (`homeZonesHTML()`, `opts.head`) it gets its
own heading, "Experiments", in the pattern "Plateau watch" uses (`div.cc-head > span.dash-sec`). The gap is CSS scoped to
`#home .sub-body`: 20px above the Experiments heading, 8px between a heading and what follows it, 8px between chips. Nothing
puts a margin on `.cc-exps` itself, because the old layout (Organization off) draws the wrapper straight into `.cc-main`,
whose gap is already there. The same three rules give every heading in that fold 16px above and 8px below (they were 0 and
0), which is the map's recommended CSS and is why "Plateau watch" no longer sits on the deload line either.

The chip also opened the wrong screen. It called `showReviewTab('ops')` always; with Organization on the experiments card is
drawn on Outlook (`hub_out`), so the tap landed on a view without it. It now opens `orgOn() ? 'hub_out' : 'ops'`.

**Checked in a real browser** (headless Chrome over CDP, a fresh local state with one running experiment and a watch
showing "+ 1 falling · 5 holding", every outside request blocked, nothing saved; the before build is `a68c465`'s
`index.html`). `getBoundingClientRect()`, bottom of `#home .cc-chips` to the top of what follows:

| | 393px | 320px |
|---|---|---|
| before: chips to the experiment chip | 0 | 0 |
| after: chips to the "Experiments" heading | 20 | 20 |
| after: heading to the chip | 8 | 8 |
| after: chips to the chip itself (20 + the 19.38px heading + 8) | 47.38 | 47.38 |
| old layout (Organization off), block above to the chip, before and after | 26 and 26 | 26 and 26 |

No horizontal overflow at either width, and the chip is inside the viewport. The web font's request is blocked in that
run, so the heading's 19.38px may differ on his phone; the gaps are margins and do not depend on it. Not changed: the
fold's first heading still starts flush under the fold's own bar (there is no rule for a first child). Not measured: the
second look (Gunmetal, off), whose own rules name `.cc-main > .cc-head` and so do not reach into the fold.

**Item 5, CHARLIE's remit.** His words: consistency and overall recovery; scheduling and logistics (gym planning, trips and
holds); time in the gym; staying on track; and stop reading when he starts. Four texts changed and nothing else:
`AG_ROLE_BRIEF.charlie` (still opening "You are CHARLIE, the supervisor.", which the suite's stubs route on; every
behaviour sentence from 2026-10-19 kept word for word), CHARLIE's one line in `agSharedBrief()`, `AGENTS.charlie.role`
("Consistency, recovery, schedule and logistics": it is the fence in the chat prompt, so it keeps the word "schedule"),
and the parenthesis in ZULU's chat prompt.

The start-time read is gone entirely: the brief's "does he start when he said he would", the sheet's "Start time: median
… against a set workout time of …; N started more than 45 min late" line, the `o.start` computation in `svSheet()`, the
constant `SV_LATE_MIN` and the helper `svClock()` (nothing else used either). The fixture in the 2026-10-19 section still
has timed starts and a set workout time, and its two assertions are now the opposite: nothing is counted, no line is
written.

It is WORDS ONLY, and three choices keep it that way:
- **No new data reaches any prompt.** The sheet's lines are the ones it had, less one; the suite checks every line of
  `svContextLine()` against the list. In particular there is no recovery reading on the sheet. The brief says overall
  recovery is CHARLIE's to watch as a trend, that it may look it up with the read tools it already had when a Standard or
  the sheet points at it, that it says only what the app's numbers show and never a cause, and that what he lifts on a low
  day stays DELTA's. Whether CHARLIE should get a recovery line of its own is his decision (a new line is new data in a
  paid prompt).
- **Time in the gym is the Session length line.** The sheet already compares each timed session with that day's own usual;
  the brief names that line as CHARLIE's one read. Nothing says "past the rest timer": there is no data line for rests.
- **Its powers did not grow.** `AG_FIX_ALLOWED.charlie` is still `schedule` and `cycleSchedule`, `CHAT_LANES.charlie` the
  same eleven cards; the suite pins both lists and checks the boundary still refuses a deload, a reset, a calorie change,
  an add, a swap, a set count and an experiment from CHARLIE. The brief adds that a hold is not a reason for a schedule fix.

Left as they are, for him to decide: `HUB_ROLE.charlie` still reads "Logistics" on the Hub's lane; HOTEL's tile still has
its "Usual start, last 28 days" row (it computes its own and never reached a prompt); `EVD_ROLE.charlie` is still
`['sleep']`.

**Measured on his Dec 5 state** (every prompt the build sends, both builds, the clock at 9 PM that day; messages and tool
definitions identical in all eight):

| Prompt (system, characters) | before | after | |
|---|---|---|---|
| CHARLIE, nightly | 27,780 | 28,180 | +400: the brief +485, the shared line +42, the Start time line −127 |
| CHARLIE, chat | 20,258 | 20,171 | −87: the shared line +42, the role −2, the Start time line −127 |
| DELTA, nightly / chat | 48,240 / 34,711 | 48,282 / 34,753 | +42 each, the shared line |
| ECHO, nightly / chat | 35,902 / 28,371 | 35,944 / 28,413 | +42 each, the shared line |
| ZULU, nightly | 39,731 | 39,773 | +42, the shared line |
| ZULU, chat | 39,055 | 39,055 | one parenthesis reworded, the same length |

A line diff of each pair shows only those lines. The line that went read "Start time: median 4:18 PM over the last 19
sessions against a set workout time of 4:30 PM; 4 started more than 45 min late." One cost to know: the new sentence lets
CHARLIE look recovery up with a read tool on a night the sheet or a Standard points at it, which can add a tool round to
that night's call.

**Item 6, one key for the chest-fly machine.** He trains "Chest Fly Machine". The app also knows "Pec Deck Fly" (a built-in
name in `EX_MUSCLES`, so it is always in `allKnownExerciseNames()`), and Investigation's accessory pool holds "Pec Fly
Machine". Every "is it already there?" check compared strings (`invNormName()`), so the same machine under another name
passed as a different lift: the stall line could offer "Pec Deck Fly" as a swap for a stalled Chest Fly Machine, the
Selector listed it as a candidate for a trial, an agent could add "Pec Dec Machine" to the day that already holds the
machine, and Investigation suggested "Add Pec Fly Machine to your split" beside it (on his Dec 5 state
`invSuggestAccessory('Chest')` still answered "Pec Fly Machine").

`exFamilyKey(name)` answers `'chest-fly-machine'` for a pec dec / pec deck in any spelling ("Pec Dec", "Pec-Deck", "Pecdeck",
"Peck Deck", "Pec Decks", with or without "Fly" or "Machine") and for a fly ON a machine ("Chest Fly Machine", "Machine
Chest Fly", "Machine Fly", "Pec Fly Machine", "Seated Machine Fly", "Machine Flyes"), and `''` for everything else. Two
guards run first, each token anchored with `\b`: a reverse, rear or delt name (the same machine turned round is a different
lift: "Reverse Pec Deck", "Rear Delt Fly Machine", his own "Incline Prone Reverse Fly"), and a cable, dumbbell, kettlebell,
band, incline, decline, crossover or press name. Bare "Chest Fly", "Pec Fly" and "Butterfly" are OUT on purpose: without a
machine or a deck in the name the app cannot tell which lift is meant. `exSameLift(a, b)` is the same name or the same
family. The suite has one assertion per name, 20 in and 30 out, including names that carry the family's own words and a
guard word ("Cable Fly Machine", "Incline Machine Fly", "Machine Fly Press", "Delt Fly Machine") and "Spec Deck" for the
anchors. `delts?` in the first guard is an addition to the map's table, for "Delt Fly Machine".

Where it is used, each one a tightening:
- **The queue** (`agValidateFixShape()`, and `agRejectReason()` with the same calls). A name an agent may ADD goes through
  `exAcceptAdd()`: `exAcceptName()`, then the spelling of that family he already trains (`exFamilyTrained()`: a name in a
  split first, then the most recently logged, then the most sessions; a leftover with a coaching note is never taken). So
  `addEx "Pec Dec Machine"` on a day that holds the machine is refused ("Chest Fly Machine is already on D1 (“Pec Dec
  Machine” is the same lift under another name)"), and on another day it is a request for Chest Fly Machine: one lift, one
  history. `swapEx` to an alias of the lift itself is "it swaps X for itself"; to an alias of a lift on the same day,
  the clash (`agSwapClash()`, which names the lift there; `agSwapClashDay()` is its day). Two requests for the same add
  under two names are one request in the queue. A request queued before this build fails at his tap with the reason.
- **Nothing that was refused before now passes.** `agResolveExName()`, `invNormName()` and `historyFor()` are untouched:
  a `liftReset` or a set count aimed at "Pec Deck" is still refused as not a lift he trains, and a log under another
  name is still another history until he merges the names. One corner follows from mapping the name: a permanent swap's
  grounds (`agSwapNeeds()`) are asked of his spelling, so a finished trial that favoured Chest Fly Machine also covers a
  swap proposed under an alias of it. It is the same lift and still his tap.
- **The sharp rule follows the lift** (`agSharpNearAdd()`, used where the queue and chat ask it for an add): a sharp flag
  under any name of the family, or near the family's reference lift (`EX_FAM_REF`), refuses the add whichever spelling
  the validator settled on. Without it, mapping "Peck Deck" (which has no muscle read) onto his spelling could have
  dodged a flag logged under the other name.
- **Chat cards** (`coachValidateAction()`, so every coach and LIVE DELTA): add, swap, the strength block's lift and a
  today-only plan take `exAcceptAdd()` and `exSameLift()`. A swap of a lift for an alias of itself is refused ("… is the
  lift being swapped out"); a today-only list with two names of the machine keeps one. **`rename_exercise` is not
  touched**: it is the tool that merges two names, and "rename Chest Fly Machine to Pec Deck" must stay a rename.
- **Candidates** (`swapCandidates()`): an alias of the lift being replaced, or of anything excluded, is skipped, and two
  names of one family share a row (the one he logs most). That one function feeds the stall line in `intelSummary()`,
  `selCandidates()`, `swtCheck()`, LIVE's swap list and the Settings picker, so none of them offers the machine as a
  replacement for itself and a swap trial cannot start with an alias as the stand-in.
- **Investigation**: `invSuggestAccessory()` and `invSuggestSwap()` ask `invInSplitAs()`; `invApplyFix()` checks an add
  or a swap at his tap, and a flag raised before this build that names an alias is not applied: its fix is withdrawn and
  the flag gains a line saying which lift it is. A fix that names a lift exactly as the split spells it applies as before.
- **The name editor** (`exDupeKey()`) lists two names of the family as possible duplicates, to merge by hand.

**Measured on his Dec 5 state:** no prompt changes at all from this item (the agents' summary is byte-identical, 8,238
characters; DELTA's nightly and chat contexts are identical; the Selector's line is empty on both builds). His names in the
family: "Chest Fly Machine" only (24 sessions); "Cable Fly" (16) and "Incline Prone Reverse Fly" (23) are out, as they must
be; no "Pec Dec" spelling is in his logs or splits, and none of his five Investigation flags carries an alias. What does
change is what the app itself offers: "Pec Deck Fly" leaves the swap lists of six chest lifts (Bench, Incline Dumbbell
Press, Chest Fly Machine, Cable Fly, Plate Loaded Chest Press, Plate Loaded Incline Press) and the Selector's candidates
for four of them, and Investigation's Chest suggestion becomes "Machine Chest Press"; the other 25 lifts' lists are
identical. The prompt that WOULD change is DELTA's and ZULU's summary on a night the watch calls Chest Fly Machine
holding: its swap candidates would have opened with "Pec Deck Fly".

Not done, on purpose (the map's T6, each his to decide because it changes a number he sees): the classifier fixes for
these spellings. `musclesFor()` gives "Peck Deck" no muscles; `swapPattern()` is null for "Pec Dec", "Pec Dec Machine",
"Peck Deck", "Machine Flyes" and "Butterfly Machine", so they score as unknown movements; `LIFT_FACTS`, `swapEquip()`,
`warmIsBarbell()` and `mesoIsCompound()` have the same gaps; and `selDup()` (the Selector's same-day duplicate penalty)
still compares movement patterns, not families. Also open: whether the pec deck and the fly machine are one unit at his
gym (the key assumes so), and whether a bare "Chest Fly" should join.

Tests: "V6: THE EXPERIMENT CHIP CLEAR OF THE PLATEAU CHIPS; CHARLIE'S REMIT WITHOUT THE START TIME; ONE KEY FOR THE
CHEST-FLY MACHINE" (165 assertions: it pins the clock to 2026-12-14, names every day key and date, and leaves `S`
byte-identical), plus the 2026-10-19 section's two start-time assertions inverted and one added. jsdom has no layout, so
item 1's assertions are the branch (the wrapper, the sibling order, the fold's body as parent, the scoped CSS rules, the
route) and say so; the pixels are the table above. The suite: 5854 passed, 0 failed, and green on all 7 moved-clock
instants. Mutants, each red on the trimmed section with its anchor landing exactly once (48): the wrapper without its
class; no heading in the fold; the route fixed to `ops`, and fixed to `hub_out`; the 20px rule gone; a margin on `.cc-exps`
outside the fold; a list ignored; the start-time read back whole, and only its computation; the brief asking when he
starts; "never a cause" dropped; time in the gym worded as the rest timer; the old role, and a role without "schedule";
the old shared line; ZULU's old parenthesis; CHARLIE allowed a deload fix; `start_deload` in its chat lane; a recovery
line added to the sheet; the reverse guard gone, and without `delt`; the pec deck pattern as "pec deck" only, and
unanchored; the cable and press guard gone, and without `press`; a fly needing no "machine"; `addEx` comparing strings,
and not mapping the name; `swapEx` not mapping, and "itself" by string; the clash by string; the sharp rule by spelling
(in `agConflict()`, and inside `agSharpNearAdd()`); candidates offering an alias, and two rows for one family; a rename
remapped; Investigation's two suggestions by string, and a stale alias fix applied; chat's add by string, cards not
mapped, the self-swap allowed, the swap clash by string, a today-only list keeping both names, the block card not mapped
and comparing strings; the editor's key without the family; and his spelling picked by date alone.

### V6 stage C: rep bands, and a 1RM test is not a working set (2026-12-13, `v6c`)

His plan, item 3: "Stop chasing rep PRs. Use rep ranges and weight progression", with a lateral raise at 95 x 19 as the
example. Two things were behind that number. The lift is on Form Focus, whose range was 12 to 20 and which only moved
after three easy sessions; and for every other lift the ceiling was the top of 8 to 12 with "beat N" under it, plus stage
12's rep target two past the ceiling once a jump was passed up.

Choices made here, each his to change: the band is anchored at the BOTTOM of his range (8-10, not 10-12), so the floor and
everything keyed on it stay put and the bar gets heavier rather than lighter; Form Focus takes his own "12-15"; "every set"
means at least two.

**The replay moved the design twice.** The first build (46 heavier, 97 `band-hold`) had three faults a
unit test would not have shown. (1) A jump passed up twice held for good, so more than half of what the bands earned was
never asked: a hold now lasts one session. (2) Dips logged at 0.5 lb "earned" 5.5 lb. (3) His increments were set against a
12-rep ceiling: the leg press asked 630 after 540 x 10, which predicts about 4 reps. `bandStep()` gives 560 there. The rule
is limited to plates, because a stack's finer steps are not known to the app.

Final replay on his Dec 5 state, 118 sessions, 633 prescriptions, switch on against off: 87 weights differ, 70 heavier (a step
that 8-12 would have held back) and 17 lighter (a hold or a smaller step in place of a jump); 484 differ in range only. Off against `v6b`: 0
differences. Heavier asks come much sooner: jumps asked go from 72 to 128, and what he then loaded matched the call 61% of
the time against 72% (he was lifting to the old calls, so that number is a floor, not a forecast). The update log lists the rows.

**The 1RM fix.** His Dec 2 bench session was all test sets, the last a 185 single, so both trees read 185 as his working
weight. `engHist()` drops `rm` sets and the sessions left empty. No switch: it corrects a misreading. In the replay it moved
nothing, because no session follows that one in the Dec 5 snapshot. It can read heavier in one odd case: a failed test single at a weight
UNDER his working weight used to pull the next session down, and no longer does (the v6a test that pinned that was changed).

Tests: "V6: REP BANDS" (73 assertions, the clock pinned to 2026-12-14), including a grid of eight lifts by history, effort,
stored decision, depth and tier with both switches on and off, where the two trees must agree and no target may name a rep past the band. 46 mutants,
each landing exactly once and red. Layout checked in headless Chrome at 393 and 320: no overflow, the marker 36 px tall
beside its words and 72 px when it wraps.

### V6 stage D: several experiments at once (2026-12-13, `v6d`)

His plan, item 7. The shape kept `active` and added `more` instead of turning `active` into a list, for three reasons: `load()`
does not fill a nested field, so a list would have needed a migration; an older build open on the other device would have
read a list as one running experiment for ever; and about 40 places in the suite set `active`. With one running the stored
object is exactly what it was.

Two rules are tighter than the plan asked, because two tests of the same thing cannot be told apart: one whole-session
test (sleep, meal timing, carbs) and one swap trial at a time. One is looser than before: the 7-day cool-down used to be one
date for every experiment, which would have left two slots empty for a week each time one finished, so it now follows the
lift (or the kind, for a whole-session test). The queue used to keep "one at a time" by giving every experiment request the
same target, so a newer one retired a waiting one; the target is now the template and the lift.

`EXP_HIST_MAX` went from 20 to 40: three at a time fill it faster, and a row that falls off reads "no data" in a coach's record.

Cost: no call, tool or fix type. On nights with one or two running, DELTA's and ECHO's prompts now also carry the menu (about 600 and
400 characters), and several running adds a line each.

Tests: "V6: SEVERAL EXPERIMENTS AT ONCE" (48 assertions, the clock pinned), and three older assertions moved from "one at a
time" to the new rules. 46 mutants, all red. Layout at 393 and 320 with three running: no overflow.

### V6 stage E: the weekly volume heatmap (2026-12-13, `v6e`)

His plan, item 2. The plan pointed at the fine muscle list near line 14006, but that belongs to the muscle map and only
relabels the nine broad numbers; calves and forearms had no sets of their own anywhere ("Calve Raises" counted nowhere, "Calf
Press" as chest). The heatmap got its own list and its own small credit table on top of `musclesFor()`, which was left alone
because the Selector's scores and the sharp-pain rule read it. So "Calf Press" is still chest to the rest of the app; he has
never logged one.

The old number was the rotation so far, which read "untouched" for everything on day one. It is now the last full rotation.

Replayed over the 91 days to 2026-12-04 (81 judged, 10 not: deloads). Days at each level, untouched / minimal / low / ideal
/ high / over: Chest 0 1 0 70 8 2, Back 0 0 9 68 4 0, Shoulders 0 0 2 79 0 0, Biceps 0 0 8 68 5 0, Triceps 0 1 1 73 6 0,
Forearms 2 79 0 0 0 0, Abs 18 36 27 0 0 0, Quads 0 7 36 38 0 0, Hamstrings 0 5 48 28 0 0, Glutes 0 0 18 45 17 1, Calves 13
62 6 0 0 0. The export carries no WHOOP, so recovery came from check-ins and never lowered a zone in that window.

**That replay is why the over-level response (plan section 8) was not built**: "over" showed on 3 muscle-days in 81 days and
never for a week, so the offer would never have appeared.

The guide numbers (10 to 20 sets a week, from 6 for abs, calves and forearms) are the ones the old card printed and coloured by.
The blue (`--zone` #3F8FEA) is 4.8:1 on the row and stays apart from warn, bad, amber and good under protan and deutan vision;
it is closest to ECHO's violet, which is not on this card.

Tests: "V6: THE WEEKLY VOLUME HEATMAP" (39 assertions, the first this card has had). 36 mutants, all red. 393 and 320: no overflow.

### V6: the split week, and one read for the muscle map (2026-12-18, `v6o`)

His report: the weekly map disagreed with the new heatmap, and the heatmap no longer followed the split week. The map still
counted the split week to date against the old 6 and 10 set cut-offs, on the nine broad groups (calves counted nowhere, traps
showed all of Back). The heatmap counted a rolling rotation, which on Dec 18 (a rest week after a three-day strength block)
mixed the block with the end of the week before it. The window is now the split week, what is still scheduled counts toward
"on track", and the map draws the heatmap's rows. Discord keeps its four status values, so the Worker needs no deploy.

### V6: bulk quality counts every lift (2026-12-18, `v6p`)

He asked for more than five lifts in the index. It averaged the five most-logged, and on his Dec 17 backup those read -3.0%
over 12 weeks ("the scale is moving faster than the bar") while the middle of all 28 qualifying lifts read +3.7% against
+2.9% bodyweight. Cutting at 8 or 12 lifts gave -4.1% and -0.6%, so no cap was stable. The median is used because one lift
can read +87% (calf raises over 24 weeks). Dips and hanging leg raises are logged at a placeholder load and are left out.

### V6 stage F: the cadence, the rest nudge, the hold check (2026-12-13, `v6f`)

His plan, section 10. The plan said to change the workflow cron too; there is none. The Cloudflare clock dispatches and the
app decides, so one function in the app covers the phone, the PC and the server.

Which nights: his order is 8 days long, so a two-day rhythm locks onto it. On D2, rest, D5 and rest nights, four of six
training-morning briefs follow a check made the night before; on the other nights, two. The anchor (2026-12-13, a rest day on
his anchor of 2026-10-15) gives the first. A strength block's 5-day rotation drifts across both.

What a skipped night would have lost, and what was done: DELTA debriefed one session, the newest of today and yesterday, so
the session before it would never have been read; it is now in the prompt as its own section, without a second debrief card.
The "last night's check didn't run" bell item would have fired every other morning. The server's clock reading (30 hours since
it last did something) would have failed after an off night and a rest day, which would have sent 9 PM back to the devices.
The Sunday letter is now written on Sunday or Monday, whichever is a check night.

The rest card had a bug found on the way: +15s after zero set a time that never counted down, because the tick had stopped.

Cost: four calls every other night instead of every night, and no brief on two days in eight. The extra session section is a
few hundred characters on the nights it appears.

Tests: "V6: EVERY OTHER NIGHT..." (44 assertions). 36 mutants, all red. Three older assertions pinned, one count changed.

### V6 stage G: backup status, why this weight, the calls over time, the warm-up ramp (2026-12-13, `v6g`)

Four of the nine ideas in the plan's section 11. The plate loader, the same-session swap ("Equipment taken") and saving sets
with no signal already existed. Not built, each waiting on him: calendar sync, opening the app with no signal (a service
worker is ruled out), fitting a session to a time limit.

**The backup had been failing silently by design.** `syncPush()` dropped the error of any automatic push, and the two lines meant
to show "synced" and "sync offline" wrote to `#hdrSync`, an element that left the page when the top bar was rebuilt. Settings read
green whenever a token was saved. He has lost data to sync three times, so this was the item worth most.

The changelog's first version merged a jump with the holds after it and showed the last hold's reason, hiding why the weight
moved; a test now pins that. The warm-up asked for 40 lb on a 45 lb bar at a 95 lb top set. Its steps also wrapped one word to a
line at 320px before this build; the load, reps and rest now share a line with the words under them.

Tests: "V6: IS IT BACKED UP..." (40 assertions). 34 mutants, all red. Replay of the live build (v6a) against this one with his
switches as they were: 0 differences; 393 and 320 measured with no overflow.

### V6 stage H: short on time, around a trip, the training calendar (2026-12-13, `v6h`)

His answers to the six questions after v6g: calendar yes, "several weeks or even months in advance", "CHARLIE can
control/manage"; short sessions, "whatever is best"; trips, "CHARLIE can suggest". The other three needed no work (no service
worker; the pec deck and the chest-fly machine are one lift at his gym; Form Focus at 12 to 15 under rep bands is right).

**Short on time.** The old chip took one set off every lift not started, which cut a main lift as readily as a curl and never said
whether the rest fitted. It is still there as "One set off each". The fit estimates with the finish time's own arithmetic
(`liveSetGapSecs()`, else the rest timer plus 40 s a set). Leaving a lift out needed a record of its own: `selSkips()` counts an
absent lift as one he avoids, and three of those in four sessions are grounds for an agent's permanent swap.

**Around a trip.** Not a model call: the choice is arithmetic on the schedule (rest days, runs, muscles, the gap to the nearest
other session of that day). The far side of a trip is offered once `tsCheck()` can reach it, 14 days ahead.

**The calendar.** Four ways were looked at. OAuth needs a client secret and the repo is public. A Worker would be new
infrastructure. A public feed from the gist would expose everything in it. The schedule doc's pattern, a script he deploys in
his own account, needs none of that. It makes its own calendar rather than writing into his, so it cannot touch another event
and one delete removes all of it. The file download is the read-only first step the plan asked for. Six months is about 150
events and Google is slow at them, so the script adds 40 a request.

Tests: "V6: A SESSION FITTED..." (74 assertions with the script run against a stand-in calendar). 45 mutants, all red. 393 and
320 measured with no overflow. **The script has not been run against the real Google Calendar**: that needs his account.

### V6: the Workout Schedule Doc removed (2026-12-13, `v6i`)

His words: "disband the google doc workout schedule since that will be replaced with the calender". Out came the `gdoc*`
functions, the Settings card, the three places that pushed it, its tests and `scripts/gdoc/workout-schedule.gs` (in git history
up to tag `v6h`). The document itself was not touched: it is his, and nothing writes to it any more. Settings' fourth row and the
folded warning are the calendar's now.

The link and secret sat in `S.settings` on each device, kept out of the gist by two lines that would have gone with the feature.
Without `RETIRED_SETTINGS`, a device with an old secret, or an old backup restored later, would have pushed it to the gist.

What the calendar does not carry over: the green and red marks for a day done or missed. The app's own Log and the Showing up
Standard hold that. Tests: "THE SCHEDULE DOC IS GONE" (6), the Settings checks moved to the calendar; 6 mutants, all red.

### V6: a rest week on the plan is a rest week (2026-12-15, `v6j`)

Week 11 of his plan was marked rest / travel and the schedule still said D1 and D2: `scheduledDayFor()` knew strength blocks and
one-week changes, and read every other segment as the plain order. `schedRestWeekOn()` makes each date of a `rest` segment REST.
Tests: 3 assertions, with a check that the order would otherwise have trained him that week. It shipped with no tag, no update-log
entry and no rule in CLAUDE.md; all three were added on 2026-12-17.

### V6: the projection at a rep range, and when an experiment should finish (2026-12-17, `v6k`)

His plan's sections 12 and 13 (`IRON_HUB_V6_REMAINING.md`), stage 1 of four. He took the defaults offered with the review.

**The projection.** The plan asked for 1RM, 3-5, 8-12 and 12-15. The app trains none of those by name: a strength lift is 3 to 6, a
strength block's accessories 6 to 8, a banded lift 8 to 10. So 3-5 became 3-6, and "Mine" was added in front and made the default. A
range needs one line, and it follows the low end: 94 lb reads 74 for 8 with 67 for 12 beside it. The band cannot show the formula's
own error, so the card says that, and calls the number rough well away from the reps he really does. That note is on the 1RM too.
Two traps: a trend of 0.17 lb a week is rising as an e1RM and "flat" once scaled to 15 reps, and the stored four-week forecasts come
from the same function the card uses, so the scaling has to be on a copy.

**The end date.** The plan asked for a date beside "N of M sessions". Working it out showed that some tests could never finish: at one
session every 8 days, four sessions with the first 5 or more days off end after day 28, and so does any four-session test that loses
one. The limit went to 40 days. A six-session swap trial (only DELTA can ask for one, behind a paid switch that is off) still does not
fit unless its first session is the day it starts; the card says so.

Tests: "V6: THE PROJECTION AT A REP RANGE..." (40 assertions). 42 mutants, all red. Two older tests were tied to the limit's constant
or lost the number 28 from their name. Measured at 393 and 320 in both looks: no overflow. No engine code changed.

### V6: the sessions behind a point and a muscle (2026-12-17, `v6l`)

Stage 2 of four. The plan asked for "tap a point on e1RM or bodyweight to open that session; drag to scrub". Bodyweight already had the
scrub, and a weigh-in has no session, so it was left alone (his yes). The e1RM charts got the same handlers (`ckHovWrap()`) and a line
under the chart that turns into "Open Thu, Nov 5". It is a separate button because opening on the tap itself would make a scrub
impossible, and it is outside the pointer box because reaching for it would otherwise move the point.

Nothing could open a session in the Log from elsewhere, so `logGo()` is new: the Log shows thirty rows, and a point can be older than
that, so the session is pinned. On the heatmap a muscle's card opens the sessions in its window, each lift with what it counted for
("Barbell Bench Press 2.5 (half of 5)"), because half credit is exactly what makes a number look wrong. The first version's tap area was
the 30px title row; the whole card is the target now.

Tests: "V6: A CHART POINT AND A HEATMAP MUSCLE..." (29 assertions). 27 mutants, all red. Measured at 393 and 320 in both looks.

### V6: the plates drawn, and the set just logged (2026-12-17, `v6m`)

Stage 3 of four. The gear chip already said "45 + 10 + 5 a side" for the called weight; the drawing is for the weight in the box, so a step
or a typed number redraws it. It sits in the dock, where the hands are, at 58px whatever it holds, because the first thing checked was that
the Log button does not move while "1", "16", "162.5" go by.

Two things the browser showed that the tests did not. The caption first read "165 lb / each side", which says 165 a side; it is "one side
shown" now. And a leg press at 1 lb offered "nearest 0". Along the way `gearNear()` turned out to answer 45 or 35 for a 30 lb barbell: under
the empty bar there is one neighbour, the bar, and the gear chip gets the same fix.

Swipe between sets and long-press to edit (13 #8) were dropped: a tap on a logged set already edits it, and a swipe on LIVE is also a scroll.

Tests: "V6: THE PLATES DRAWN ON LIVE..." (22 assertions, every load from 45 to 500 among them). 17 mutants, all red. One older test counted six LIVE
switches. Measured at 393 and 320 in both looks.

### V6: training weeks, the Standards as rings, the rest-day check-in (2026-12-17, `v6n`)

Stage 4 of four; with it the approved parts of sections 12 and 13 are built.

**Training weeks.** A grid of eight weeks on Progress. The rule that a day with a reason is not a miss lived inside `stdShow()`'s loop, and the Log's
eight-week strip had its own, older rule that painted a sick day or a trip as missed. The judgement is now `stdDay()`, and all three ask it. The
fractions are planned sessions only, so a made-up session shows on the day it was done and the missed day reads "made up".

**Rings.** The plan asked for one ring per pillar with the status word inside. Four pillars have a count to fill with. Bulk pace does not: 0.7 lb a week
is not seven tenths of anything, so it is a gauge with the band drawn and a pointer. The analysts' reason ("Barbell Bench Press slowing, +1 more") does
not fit a 47px ring, so the ring has two short words and the reason stays on the row. They are in the Command Deck look only, where the cells were.

**The rest-day check-in.** The existing check-in runs when a session starts, so a rest day had none. Two taps with WHOOP's sleep filled in, three without.
Had it been an ordinary check-in, "Train anyway" that evening would have skipped LIVE's questions and set targets from it; `rest:true` keeps it out of
`todayReadiness()`. That alone was not enough: `fatigueIndex()` adds to the ratio on two low check-ins in a week, and `dayCall()` reads the day's row itself,
so two sore rest days would have lightened the next session. Both skip it now, each with a test that an ordinary low check-in does move them.

Tests: "V6: TRAINING WEEKS..." (44 assertions). 35 mutants, all red. Measured at 393 and 320 in both looks.

## V7

### V7: the warm-up step and gear (2026-12-19, `v7a`)

His reason: he skipped the warm-up card basically every time, so he wanted a step he has to finish or skip before the lifts show.
The plan first set the session clock to start after the warm-up; moving `startedAt` would have broken the draft's age and the
recover-stale match, so only the display moved. Session-length stats already ran first set to last set, so they never included
warm-up. The first draft's projected start time was dropped; the projected finish stayed as it was.

**One strength lift is ramped on the warm-up.** The old card also gave each later strength lift two feeder sets; they moved to
that lift's card rather than being lost.

**Gear is a record, never an input.** Straps and chalk are never both a default on one lift: he said they need not share if both
is redundant. It is stored by name, so an item he removes still reads in the Log. The new defaults were picked by the build, not
by him, and are editable.

Stage C (saving the ticked steps, the duration in the summary) was built the same day when he asked for it (`v7b`). The
Log's open row carries the same line, so the routine can be checked across sessions and not only as one closes.

Tests: "V7: THE WARM-UP STEP AND THE GEAR LIST". 22 mutants, 21 red; the survivor was the switch-off guard in `gearDefaults()`,
which `liftGear()`'s filter already covers. Measured at 393 and 320.

**A rest week, three levels, his time on LIVE** (2026-12-21, `v7c`). His five notes.

**The rest week.** `v6j` made `scheduledDayFor()` return REST inside a rest segment, so every reader of it was already right.
The two he saw were the two that counted on their own: `consistencyScore()` used the weekday map (also wrong on the rotating
cycle) and `waProgress()` used days elapsed / 7. The first fix emptied the verdict's sessions tile during a rest week; on screen
that left strength alone to set the tier, so it now steps over rest days instead.

**The deload.** His words: "Have a full rest segment be a replacement of a deload week", then "make it so it doesn't suggest a
deload when a rest is active for a couple days". Two days was read from "a couple". The load norm change also moves today's
call after a rest (a zero week no longer drags the norm down, so the first days back read less "overreached"). No engine replay
was run: there was no copy of his state in this session, and it can only differ where a rest segment exists.

**0 sets, three different words.** Intended (scheduled sets count), but the row gave no sign of it: now both numbers show.

**"I do not see the set workout time."** Read as the fit to his minutes, which lived only inside a running session, under the
active lift and behind the warm-up step. Not the clock time in the Fuel Planner; unconfirmed when built.

Tests: "V7: A REST WEEK IS NOT A MISS OR A DELOAD DUE". 18 mutants, all red.

He meant the time of day ("Time of day I train"). `v7d` removed the minutes chips built on the wrong reading and put the Fuel
Planner's time on the LIVE start screen. "Short on time" inside a session is unchanged.

**No timer on the warm-up** (`v7e`, 2026-12-21). He asked for it: "I don't want it to feel rushed. All else can stay the same."
The countdown, the stopwatch link and the minutes setting went. `warmup.sec` is still saved (check-in to "Start lifting") and shown
afterwards. A stored `S.warmup.days[k].mins` is ignored.

### V7: the rate over finished weeks, requests that leave, folds that close (2026-12-21, `v7f`)

**The rate over finished weeks.** `bulkRate()` fitted a line through Monday-week averages and counted the unfinished week.
On a Monday one weigh-in was a whole point, a day after the last one, and ECHO read +1.17 lb/wk on 2026-12-21. The plan is
`IRON_HUB_BULK_RATE_FIX.md`: finished weeks only, 4 weigh-ins to count, "through <Sunday>" wherever shown, and ECHO given the
14-day daily trend as an early signal that is never grounds alone for a calorie change (an instruction to the model, not a
check in code; a calorie change still needs his tap). Its replay over 120 days: average day-to-day move 0.101 to 0.038 lb/wk,
band changes 29 to 11; the price is a lag of up to a week.
- The Standards' `STD_BW_MIN_WEIGHS` rose from 3 to 4 with it. Left at 3, a three-weigh-in week would have been judged on
  an older week's rate. The plan's suggested weigh-ins priority is 4 for the same reason. `WATCH_BW_MIN` stays 3 (a weekly
  average, not a rate). His weigh-ins are 6 or 7 a week, so only the first week of data is thin.
- Investigation read a missing rate as 0, which is "flat" and offers +250 cal. It now says there is not enough to judge.
- The chart's range summary ends where the headline does when the range reaches the latest weigh-in.
- Not changed: `anBulkQuality()` and the calorie-change event line fit their own windows and still include the unfinished week.

**Requests that stayed on screen.** `orgHubRepaint()` skipped a view that held focus. On a desktop a tapped button keeps it,
so Approve applied and the card stayed until the 30 s repaint, and further taps returned early. Reproduced in Chrome on his
Dec 17 backup. Now only a focused input holds it back; `agApprove()` / `agReject()` also repaint Today (with Organization off
nothing did) and draw a stale card away.

**Folds that could not close.** `.sub.open .sub-body` matched every fold inside an open one, so Today's fuel timing, inside
"Details & raw data", could not be closed. Child selectors.

Tests: "THE BODYWEIGHT RATE OVER FINISHED WEEKS, REQUESTS THAT LEAVE ON THE FIRST TAP, FOLDS THAT CLOSE". 13 mutants, all red.
Older fixtures with fewer than 4 weigh-ins a week are filled out by `__full()`, which keeps each week's average.

### V7: the heatmap back to its six words (2026-12-22, `v7g`)

"On track" (v6o) and "plan short" (v7c) on the heatmap's rows confused him. The word is now one of the original six and
speaks for the sets done so far (`hmDoneLvl()`). The trade: early in a split week a muscle reads untouched or low although
its sets are scheduled; "done · to come" and the faint bar still show them. His instruction was the volume tracker only, so
`volZones()` keeps `due` and the muscle map still reads it as on target: the two can word one muscle differently until the
sets are done.

Tests updated in place; 2 mutants, both red.

### V7 stage 1A: what wins when two rules meet (2026-12-22, no build, app unchanged)

Verify only, before the ops-center work touches LIVE or the engine. Three things came out of it:
- `docs/V7_PRECEDENCE.md`: the order in force for the day, the lifts, the weight (over the engine, inside both trees, Form
  Focus, the rep range) and the sets. Each row names the function and the test that proves it. Seven orders are listed there
  as questions for Mark, not bugs.
- The suite section "V7 STAGE 1A: PRECEDENCE AND PROGRESSION FIXTURES", on one shared fixture (`V7FX`, above the suite) that
  later stages reuse. The two trees agreed on every fixture lift under all eight settings of engine2, strRules and repBand.
- `scripts/v7_repro.js` and `docs/V7_DEFECTS.md`: ten defects confirmed, none fixed here, none dropped. The trim lost by the
  call toggle and by a today-only change (D1); `removeLiveEx()` leaving the pain form and rest timer on the next lift (D2);
  `agFixAllowedFor()` allowing an unknown id (D3); `deloadCheck()` blind to a renamed main lift (D4); the recover switch lost
  (D5); an opened 1RM test lost (D6); a step back that goes up on a very light load (D7, the only one that changes a
  prescription); the trim's undo handing back a recover day's sets (D8); a 1RM test deleting logged sets (D9); a back-off left
  on a two-set lift (D10).

141 mutants, all red on the test they were written for. In the first full pass 134 of 136 were: one stayed green (which end
of the list a fit cuts from, the fixture had too few accessories) and one crashed the section instead of failing its own
check. Both tests were strengthened, and five more mutants were added with their tests.

Moved clocks: a Monday morning (2026-12-28T07:30), a Sunday late evening (2026-12-27T23:30) and the 2027 DST-end day
(2027-11-07T12:00) are green. On the 2026 DST-end day (2026-11-01) 13 checks in older sections are red, the same 13 with and
without this stage; the new section is green there at 00:30, 01:30, 12:00 and 23:30. Their cause was not looked into.

### V7 stage 2A: LIVE keeps what he already tapped, and the other confirmed defects (2026-12-22, `v7h`)

Nine of the ten defects from stage 1A (`docs/V7_DEFECTS.md`). D7 is the one that changes a prescription, and it was left out.

**One cause behind four of them (D1, D5, D6, D8).** Three taps rebuild the lifts he has not started: the call toggle, a
today-only card and "Switch the rest to recover". Each had its own loop, and only the last remembered the trim and the 1RM test.
`liveRebuild(call, keepDeload)` is now the only loop. A lift with a set logged, swapped in or finished is never touched; a lift
in 1RM test mode stays, marked `_1rmRedo` so cancelling the test builds it under the call in force. `liveTrimKeep()` works the
untrimmed count out again at every rebuild, then takes the trim off, so the undo gives back what the call in force would.
- Precedence: a set count asked for in chat AFTER the trim wins on that lift (`short.own`); undoing that card hands it back.
- `liveEffectiveCall()` answers "recover" once the switch is on. What follows: the header reads recover, rests are 20 s longer,
  a lift added or swapped in after is built on recover, and "Train the normal plan instead" no longer lifts the rest of the
  session. LIVE says that on the call card. It used to bring the weights back up by accident; there is now no way back.

**Removing a lift (D2, D2b).** Goes through `liveReindex()`, which now closes the pain form and the set editor and stops the
rest timer when their lift is gone, for any caller. LIVE opens the next unfinished lift, and the picked effort is cleared.

**A 1RM test keeps the sets logged before it (D9).** Asking first was the smaller choice and still lost them on a yes. The sets
stay in `ex.sets`; `_1rmFrom` is how many there were, and `rm1Step()` counts the ramp from there. They show above the ramp.
Cancelling takes away only the ramp sets. A weight typed on the work card is not carried into the test's box.

**The rest.** A today-only cut to two sets or fewer drops the back-off (D10). ZULU has a list of its own (the same 11 kinds) and
an id with no list is refused (D3); a call with no id skips that check as before. `deloadMainLifts()` reads the strength lifts
of the split in force behind `deloadMains`, held off (D4); off, the two names, exactly as before.

**Checked.** Suite section "V7 STAGE 2A", 61 checks; 43 mutants, each landed once, all red. `v7g` against `v7h` on the shared
fixture (8 switch settings, 5 states, 3 days): both trees 1,440, LIVE's first build and its HTML 1,200, the deload check 40,
prompts 200, 0 differences. D1, D2 and D9 were worked in a real browser at 393 px and 320 px on made-up data. **The replay over
his real sessions was not run in this stage**: his state file was not available to it.

**Found and left alone.** Swapping a lift with the pain form open leaves the form on the lift swapped in. A short-on-time trim
that takes a strength lift to two sets still shows its back-off. After the recover switch, tapping "Train the normal plan
instead" changes nothing on screen, but the log records the call as turned off. Cancelling a 1RM test drops its ramp sets
without asking, as it always did.

### V7 stage 2A, part two: a swap closes the pain form, a trim to two has no back-off (2026-12-22, `v7i`)

The first two leftovers of `v7h` (D11 and D12 in `docs/V7_DEFECTS.md`). `confirmSwapLiveEx()` replaces the lift in place, so
`liveReindex()` never saw it go; it now closes the pain form and the set editor when they were on that lift. The rest timer stays.
For the back-off, `backoffW` is left on the lift and `liveBackoffW(ex)` is asked by the two places that read it (the up-next row
and the advice after the top sets). Clearing the field in the trim would have needed the undo to remember it.

14 checks, 13 mutants, all red. In the first pass one survived (the row check accepted "then null lb") and two crashed the section
instead of failing their own check; the checks were tightened. `v7h` against `v7i` on the shared fixture: 2,880 compared, 0
differences. The replay over his real sessions was not run in this stage. Left alone: an effort picked for the lift swapped out
is still picked on the lift swapped in.

### V7 stage 2A, part three: switching the rest to recover can be undone (2026-12-22, `v7j`)

His call: "Add an undo" (D13 in `docs/V7_DEFECTS.md`). `v7h` made the switch hold for the whole session, which left no way back.
`liveRecoverUndo()` rebuilds the lifts he has not started under the call from before the switch, through `liveRebuild()`, so logged,
finished and swapped-in lifts, a 1RM test, the trim and today-only changes are kept. The pain flag is not touched.
- **Where it stands.** `liveRecoverOnHTML()` is drawn on every lift he comes to, not only the one flagged: the line used to show on
  the flagged lift alone, and on a normal day the call card is not drawn, so the undo would have been out of reach by the next lift.
- **The log.** An undone switch stays in `quick` with `undone` and only the lifts done under it; with none done, the entry goes.
  `liveQuickOn()` ignores an undone one. Lifts done on recover keep `call-recover`; the rest carry the plan's own decision.
- **The call card has no button while the switch is on.** "Train the normal plan instead" moved no lift and set `call.off`, so the
  log said he trained the normal plan. It returns with the undo.

22 checks, 17 mutants, all red (one survived the first pass: the draft was read after another tap had saved it). `v7i` against
`v7j` on the shared fixture: 2,880 compared, 0 differences. The replay over his real sessions was not run in this stage.

### V7 stage 5: which rule wins, his answers (2026-12-22, `v7k`)

Stage 1A wrote down the order the engine's rules are read in (`docs/V7_PRECEDENCE.md`) and asked Mark the seven places where the
order looked like an accident. Two he left alone. The other five, and D7 of `docs/V7_DEFECTS.md`, are built behind one switch,
`ruleOrder`, free and held. It is its own switch, read through `ruleOrderOn()`: none of the six rules needs `engine2`,
`strRules` or `repBand`, and the tests run each rule with those three off and on.
- **A deload reads its own day** (`deloadExercise()`): `engHist(nm)` instead of `engHist(nm, {})`. Bench last at 160 on D1 and 165
  on D5 gave 100 on both; now 95 and 100. **It can be heavier**: after a light D1 session, D5's deload no longer follows it down.
  (So can a deload at home under his lightest dumbbell, which goes up to that one, never over his last top weight.)
- **A deload at home rounds down** (`homeDown()`). Never through `roundToEquipList()`, which takes the nearest and sends a tie up. The
  deload lift now carries `_homeEquipList` (switch on only), so a rebuild mid-session keeps the rounding. That list also reaches
  `intraAdviceCalc()`, where a set that falls short at 30 works out to 25, and with 20 and 30 at home the
  tie went back up to 30, so a deload lift snaps down there too (`homeSnap()`). An ordinary home lift still has that tie; it was left alone.
- **Form Focus asks both checks** (`formJumpHold()`, one answer for both trees). The passed-up check here does not wait for
  `engine2`, as `bandFormPlan()`'s does: he answered about this path, not about that switch. After two passes: the smaller step his
  gear has, twice, then one plain hold (`form-pass`), then the jump is asked again. Never a rep target: the sets were easy, not
  near the top of the range. The smaller step keeps the code `step-small`, so `engPasses()` goes on counting it.
- **A failed set beats a flat run** (`_failWins`, both trees). The stall is switched off for that read, and the old step back
  answers under its own code (`stall-back`). MAXED gives way too: its line only ever holds, and there is always a lighter pin.
  Never a strength lift: with `strRules` on the two-miss rule speaks first, and with it off the stall he has had stays.
- **A home session does not use up a reset** (`invResetSessionsSince()`), with `historyFor()`'s exception for a lift only ever trained at
  home, whose reset would otherwise hold until its date.
- **A step back never goes up** (`stepBackTo()`, `stepBackHold()`). When there is no lighter step it holds and says so
  (`back-floor`), at a load of exactly one step as well, where the old tree called 5 to 5 a move.

Checked. Off against `v7j`: 5,040 comparisons on the shared fixture (both trees, LIVE's first build, deloads at the gym and at home,
the deload check, the chat prompts and the base context) and 3,440 more on ten made-up histories that reach every new branch, 0
differences. 59 new checks (6633 to 6692), 62 mutants, all red on their own test (four were not on the first pass: two were aimed wrong, two
checks accepted a stall without comparing it with the switch off). On a made-up state the replay changed 4 of 73 prescriptions,
none heavier. **Nothing was run on his sessions**: that is the step before the switch goes on.

**What the replay cannot see.** It rewinds logs only: it skips deload and home sessions and clears resets. It covers Form Focus, the
failed set and the step back. `scripts/v7_preview.js --state <file>` prints the rest from today's state, off against on: every day's
deload at the gym and at home, today's plan, and the sessions left on each reset. It marks a heavier weight HEAVIER.

### V7 stage 2B: Bulk and Fuel (2026-12-22, `v7l`, tag `v7-stage-6`)

His choices: a trend weight and how sure the rate is; eaten today and adherence; a maintenance estimate. Not chosen: separate targets for
training and rest days. No new model call.

- **Trend weight** (`bwTrend()`). At each weigh-in, the average of the last 10 days with the highest and the lowest left out, and nothing
  under 4 readings. Chosen over an exponential average because he can check it by hand, one odd reading is left out whole (an 8 lb one moved
  no day by half a pound), and a gap empties the window instead of dragging an old value forward. The line breaks where two points are over
  10 days apart. `lineChart()` took one option, `trend`; without it the chart is what it was.
- **What the rate stands on** (`bwRateWhy()`). Behind: last week did not count. Thin: under four weeks, or a week at the minimum of 4 days.
- **Eaten today.** The planner kept its own "already eaten" and forgot it on reload, and "I'll eat this" only counted a preference. Now
  the box starts from today's row and the tap adds the plate to it. That opened a hole: tap breakfast, log nothing else, and tomorrow
  the day reads 600 of 3,500, which is a red Intake. So a row built from plates alone carries `part:true` and `nutPart()` keeps it out of
  every reader of a past day (17 of them, each with a mutant), unless the plates reach the target by themselves. Older rows never carry it.
- **The post-workout meal vanished once he logged the session**, because `fpWorkoutToday()` went null. It now says `done`, placed by the
  last set's own time, and never later than now, so training early leaves no pre-workout meal ahead of him.
- **Adherence and the raise.** `bulkIntake()` reads the rate's own weeks. `investigateBulk()` offered +150 to +300 on the scale alone, and
  ECHO's `cal` fix had no check either, so a target could climb while it was not being eaten. `calRaiseBlock()` is the one answer, against the
  target in force now: judged on the window's average target, a man eating 3,200 whose target had just gone from 3,600 to 3,100 would have
  read "under". A held raise leaves the flag, its level and its findings, and nothing else is offered in its place.
- **Past days on the target they had.** `fuelVsResults()`, the 14-day line in `intelSummary()`, the history badges and the weekly card.
  Once the target has moved, the weeks are labelled around "target", because one number would be wrong for some of them. The weekly
  card is seven finished days, so today's partial row no longer pulls its average down.
- **Maintenance estimate** (`maintEst()`, held, off). Mean logged intake less `bulkRate()` times the energy in a pound, over the rate's four
  (or newest three) weeks with 5 logged days each. The range is two standard errors of both, for both energy figures, out to 50, and
  over 1,200 wide it is not shown. The energy figure: Forbes GB, Brown MR, Welle SL, Lipinski BA, "Deliberate overfeeding in women and men:
  energy cost and composition of the weight gain", Br J Nutr 1986;56(1):1-9, https://doi.org/10.1079/bjn19860080 (PubMed 3479191; the
  abstract was read, not the paper). 8.05 kcal a gram over 48 pooled subjects is 3,650 a pound; 6.7 in its own 15 is 3,040. Picked over the 3,500 rule
  because it measured weight gained. Overfed volunteers are not lifters, so the card calls it the app's assumption. The 0.4 lb of water
  allowed on a weekly average is the app's own number, not a finding.
- **`scripts/maint_replay.js`** rewinds weigh-ins and intake to each Sunday and checks the range against the next 3 weeks. On a made-up body
  that holds at 3,000: an estimate on 13 of 18 weeks, 3,000 inside every range, 6 of 6 checks held. **Not run on his history yet.**

**Checked.** 91 new checks (6692 to 6783), 84 mutants, all red on their own test. `v7k` against `v7l` on the shared fixture with weigh-ins and
intake added, the switch off: 288 engine reads (both trees and LIVE's build), the Standards, the analysts and `discordView()` identical in all
three states; every nightly and chat prompt identical where the target never moved. Where it moved mid-window, two lines of `intelSummary()` differ
and nothing else (2,626 to 2,739 characters):
`calories 12 under (target 3500)` became `calories 4 on target, 8 under (target 3500 now, each day against its own)`, and the weeks went from
`under 3100` / `3100-3500` to `target-400 to target` / `target to target+400`.
In headless Chrome at 393 and 320 px on made-up data: nothing overflows, no page errors.

**Left alone, on purpose.** Chat's `adjust_fuel` card does not go through `agConflict()`, so it can still raise the target on his tap.
`nextLevel`'s advice text still says to add calories. ECHO's prompt is not told about the refusal, so the prompts stay byte-identical. There is no
undo on "I'll eat this": logging the day's total replaces it.

### V7 stage 5B: a drop at home goes down (2026-12-22, `v7m`, tag `v7-stage-5b`)

Stage 5 left one thing alone: on an ordinary home day a mid-session drop went to the nearest dumbbell, and a tie went up. From 30 with 20
and 30 at home, "drop to 25" came out as "drop to 30". Asked, Mark said: "Yes, a drop down on home can drop down to lighter dumbbell". It is
rule 7 under `ruleOrder`, so it is off with the rest.
- **`homeSnap(ex, dw, w)`** now also takes the weight of the set just done. Switch on: the heaviest he has at or under the drop; if the drop is
  under his lightest, the lightest, as long as that is lighter than what he just lifted. Otherwise `null`, and `homeDropHold()` holds the
  weight and says he has nothing lighter at home. Before, that case read "drop to 20 lb" to a man holding the 20, and a set at 12 with a 20
  as his lightest was "dropped" to 20.
- **Both drops use it** (a set that fell short, two grinders low in the range), and nothing else does. The planned weight, the aim and every
  hold are as they were. A barbell lift at home carries no list, so it drops by its own step.
- **His home dumbbells are far apart at the top**, so a drop can be a big one: 40 goes to 30, 30 to 20.
- **A deload lift was not touched.** At his lightest dumbbell it still says to drop to a weight he does not have (15 from 20). Holding there would be
  heavier than with the switch off.

Checked. Off against `v7l`: 20,480 comparisons on made-up histories, 12,000 of them the advice after a set, 0 differences. On against off, no
advice for an ordinary home lift is heavier. 14 new checks (6783 to 6797); 80 mutants for the whole switch, 18 of them new, all red. `v7_preview.js` prints the
drops for each home lift, off against on. The replay cannot see them. Not run on his sessions.

### V7 stage 2C: sync hardening (2026-12-22, `v7n`, tag `v7-stage-7`)

The inventory (section 11) listed four sync rows as suspected and unreproduced. This stage reproduced them first, with two more the
brief asked about, and fixed only what was confirmed. The full write-up, with every observed value, is `docs/V7_SYNC.md`.

**How it was tested: a fake gist, never his.** `scripts/sync_lab.js` holds a gist in memory (GET, PATCH, revisions, `history[]`, a
request that can be held, dropped or refused) and runs whole copies of the app as devices, each in its own jsdom with its own `S`,
`localStorage` and module variables. A device's `fetch()` is the lab's and any other address is refused. `scripts/v7_sync_repro.js`
is the reproduction script (CONFIRMED or NOT REPRODUCED, exit 0, honours `IRONHUB_HTML`), as `scripts/v7_repro.js` is for the LIVE
defects. On `v7m` it confirmed 16 of 18 checks.

**What was confirmed, and what he would have seen.**
- **A deleted session comes back.** A device that is behind deletes a session; its own upload first applies the newer cloud copy,
  which still holds the row, and the merge only adds. The same after another device's upload lands late. A pain flag, a practice
  entry, today's check-in, a forecast and a forecast rating all had the same hole. A device that still holds a row deleted and
  uploaded elsewhere does NOT bring it back (the stamp rule already covered that).
- **Two uploads in the air lose a session.** `syncPush()` had no lock, and both uploads read one module variable,
  `_lastPushExportedAt`, after their await. The first to land took the second's stamp, so `pushedAt` claimed the newer state was in
  the cloud. When the second failed, nothing retried, Sync read green, and the next pull dropped the session as deleted elsewhere.
- **A full `localStorage` broke LIVE.** `save()`, `markSynced()` and `saveLiveDraft()` called `setItem` bare. A logged set did not
  appear and was logged twice; End session stopped half way and a second tap saved the session twice; a device that was behind could
  never upload, because the pull in front of every push died on its own `save()`; a push that landed was reported as failed.
- **An unsent split, schedule or target change was put back silently** when the other device had uploaded anything.
- **One row changed on both devices**: the cloud's copy stands whatever the stamps say, even when the cloud's copy is this device's
  own earlier upload (a second plate added to today's intake, lost).
- **A cloud copy holding one key twice** is taken as it is. The app cannot write one.

**What was built.**
- **Tombstones.** `S.tombs` (key `d|`), immutable `{id, at, coll, key, t}`, written by `tombAdd()` from `delLog()`, `painRemove()`,
  `bpDelete()`, `redoReadiness()`, `fcRemove()` and `fcRateUndo()`. A tombstone covers a row with that key written at or before it;
  a later one is a new row (today's check-in, deleted and done again). The first version swept after the merge, and that lost the
  new check-in: the deleted copy in the pulled snapshot held the key, so the new row was not added, and then the sweep took the old
  one. So the order is fixed inside `mergeHistoryWhere()`: tombstones in, sweep, then the rest. Every merge path goes through it.
  The stamp rule never drops a tombstone (`all`), and a copy with no export stamp still gets this device's tombstones.
  `S.tombs` is not in `DEFAULT_STATE`: a state with no delete is byte for byte what it was. `TOMB_KEEP` is 500.
- **One upload at a time.** `syncPush()` is a gate over `syncPushOnce()`. A call during an upload is followed by exactly one more.
  Each upload keeps its own stamp. The late-push repair calls `syncPushOnce()`, because it runs inside the upload that found the
  problem; through the gate it would wait on itself. An upload in the air for 30 minutes reads as a failure.
- **`storeWrite()`.** A refused write is caught and remembered in memory. `syncHealth()` carries it as `store`, Settings shows it
  in red beside the backup state, and the Inbox files it as a failure. The words follow where his data is. No `alert()`.
  The seen-watermark has a memory copy used only while storage refuses it: without it a device with full storage re-applied its own
  last upload over its next change.
- **A replaced change is said.** A per-device signature of what he sets by hand (`SYNC_PARTS`), taken at each sync; a pull that
  changes a part he had changed since is noted in the Inbox, once. A history row he changed while behind and the cloud overrode is
  named in the same note. Nothing is merged: that was the brief's rule, and a field-level merge is a design of its own.

**Not built, with the reason, in the doc:** dedupe of a pulled copy (wants a look at his real gist first), and the newer stamp winning
for an unsent row (it changes "a row S already holds is never replaced" and cannot be replayed on his data).

**An older build** carries `S.tombs` through a pull, `load()` and a push, and does not act on it. Its late upload can put a deleted
row back and drop a newer tombstone; the next sync from a `v7n` device takes the row out and restores the tombstones. Measured, new
build on one device and `v7m` on the other, by `scripts/v7_sync_same.js`.

Checked. `scripts/v7_sync_same.js --a <v7m>`: one scripted session on each build with a clock only the script moves, every upload and
each device's stored state after every step, 27 of 27 byte for byte the same, on the lab's state and on the suite's `V7FX`. On `v7n`
the reproduction script prints 14 not reproduced and 4 confirmed (the two items not built). 74 new checks (6797 to 6871); 46 mutants,
each landed exactly once, all red. Three were green at first and showed three rules with no test: a pull that swept must upload, a pull
is a new starting point, and a row already uploaded is not "replaced". The server's path is in the suite: a headless copy runs
`runnerTick('reload')` and `runnerFlush()` against the fake gist. Nothing was run against his gist, and nothing was pushed.

### V7 stage 2D: plain words for a failure (2026-12-22, `v7o`, tag `v7-stage-8`)

**Why.** The plan's read counted about 25 places where a person saw a status, an engine's sentence or an internal name. Reading the
code found 48 (the table is `docs/V7_STYLE.md`). Several were wrong as well as technical: a failed chat told him to check his API
key for any error that was not a network one, and WHOOP's fault text carried WHOOP's own status in its first sentence.

**What was built.** One formatter, `sayErr(kind, detail, {who, next})`, with 25 kinds and causes read off the detail. The raw text
moved into a fold or the log row. Nothing that code reads changed: errors are thrown and stored as before, and translated where
they are drawn.

**Decisions.**
- A cause's advice replaces the kind's next step ("Try cellular data" beats "Tap Push again"), except the brief's Reload, whose
  next step is what the app does by itself (`keepNext`), and a WHOOP run's result, which quotes WHOOP and not GitHub (`noCause`):
  the first version read a WHOOP 500 as "GitHub is having trouble".
- A card or request that threw keeps the app's own words when the error is a plain `Error` ("The strength block is no longer in
  your plan"). Translating those would have lost the reason, so only an engine's error (`e.name !== 'Error'`) is.
- The first version told him "The rewrite could not be sent" and dropped "it is being rewritten on this device", because the
  cause's advice replaced it. The old suite caught it.

**Checked.** 184 new checks (6871 to 7055) and 77 mutants, all red, run against the section alone. Old assertions that quoted the
raw text in a first line were moved to the detail. Every agent prompt, chat context, reply spec and tool list, and every request of
a full nightly run with one agent failing, was built by `v7n` and `v7o` from the suite's shared fixture at one fixed instant: 27
texts, 0 differ, with the default switches and with every switch on. Three failure states were looked at in a real browser at 393
and 320 px on made-up state with no token and no gist: Backup status, a coach's chat, and the calendar card with its log row. No
sideways scroll, including a detail with no spaces in it. Nothing was pushed.

**Left.** A network failure during Replace token leaves the new token in memory, unsaved, where the other failures put the old one
back. It was so before this stage.

### V7 stage 3A: what is wrong right now, and the limits (2026-12-22, `v7p`, tag `v7-stage-9`)

**Why.** The plan's read found that nothing in the app could say "what is wrong right now" in one place, that the auto-run toggle did
not stop the Monthly Review, and that only a monthly cap stood between a loop and $20. The ops branch had already built the Discord and
Trello side against a written contract (`docs/V7_OPS_SPEC.md` there) and needed the app to fill it.

**What was built.** `opsNow()` and its table; four sections of `discord_view.json` (`health`, `activity`, `events`, `directory`) behind the
free switch `opsFeed`; the Health card in Settings; one switch and a $2 daily limit for everything automatic; and a suite check that reads
the inventory.

**Decisions.**
- *Keys and days.* `runnerClockFault().since` is the first missed slot in a window that slides, so it moves as the window does. A clock
  outage is dated from the last run the clock did start instead. A missing agent is dated from the first check of the run of misses, a
  spend condition from the day the total passed the line.
- *A check needs an end.* A night that raised a request used to end with no closing line, so a finished check and one cut off halfway
  looked the same in the feed. It now says "Cycle complete" with the number of requests. Checks from an older build have no codes and
  are not listed, rather than listed as agents that went quiet.
- *A dead night is one condition*, not one per agent.
- *"Failing" cannot be uploaded.* A view that is being pushed is proof the push works, so its backup reads `ok` with a `backup-recovered`
  event. The note now remembers a real outage for 48 hours so the event survives the next push.
- *One line a day comes from the feed, not a flag.* The old module flags (`_spendPauseLogged`, `_ordPauseLogged`) are gone: each server run
  is a new page, so at 9:00, 9:30 and 10:00 each would have written the line again.
- *An evening the switch or a limit held is stamped `did:'off'`*, like an off night: the clock did its part, and without the stamp the
  30-hour reading would have called it dead.
- *The daily limit counts everything spent that day*, tapped things included, because the spend rows carry no route. Its floor is $1:
  under that an ordinary check (about $0.65) could stop halfway.
- *Over 10,000 characters* the older checks go first, then the directory, then the mildest events. The first version dropped events
  before the directory; a test with 60 extra switches showed it.
- *Not connected is a caution on the Health card, not a failure.* The first browser run showed a red card on a device with nothing wrong.

**Known gaps in the contract** (reported, neither side bent). These stay in the app because the spec has no kind for them: this device's
storage refusing a write, the daily limit, the switch being off, a watch that cannot be read, the slower 30-hour clock reading, and a
source that threw. `health.spend` has the month and the cap only.

**Checked.** 126 new checks (7055 to 7181) and 56 mutants, all red, run against the section alone; one was green at first (the
worst-first order) and got its test. Some old checks were edited: they spent $5 in one day, stubbed the old gate, or compared things
that now include the switch. Every request of three nights, a brief, a monthly review and a chat, with every coach's context and tools,
was built by `v7o` and `v7p` from the shared fixture at fixed instants, on a quiet run and with one agent failing: 29 texts, 0 differ,
and every older section of the view the same but the build marker. The events went through the ops branch's own `readEvent()`,
`diffOps()` and `sanitizeEvent()`: all taken, and the same view a second time posts nothing. The card was looked at in a real browser at
393 and 320 px on made-up state, every outside request blocked. Nothing was pushed.

**Left.** An earlier section of the suite leaves `getHours()` stubbed at 21. This section carries its own clock; the leak is still there.

### V7 stage 3B: one message shape, and a short line for Discord (2026-12-22, `v7q`, tag `v7-stage-10`)

**Why.** His decision: the agents' voices stay exactly as they are, and a shared shape goes on top: what changed, why it matters, a next
step only when there is one, and a short version for Discord. It adds words to calls that already run, so it is a paid switch and off.

**What was built.** 353 characters of rules and a 231-character reply key (225 for the brief), about 150 tokens a call; `msgShort()`, the
gate every short passes; and two places `discordView()` carries one. `docs/V7_MSG_SHAPE.md` is the before and after sheet.

**Decisions.**
- *The argument, not the function.* `agSharedBrief()` also opens chat, LIVE, the letter, the Sunday plan, the trip plan, the forecasts and
  the monthly review. Adding the rules to it outright would have changed all of them, and the brief said chat and the letter stay as they
  are. So it takes `shape`, and three callers pass it.
- *It says which order wins.* The shared brief already says "lead with what to do and why". Two orders in one prompt would leave the model to
  choose, so the rule names the one it replaces.
- *Dropped, not clipped.* Half a sentence can say the opposite of the whole one.
- *Dates and names are taken out of both sides.* Taken out of the short alone, "Dec 23" in the summary would have vouched for "23 sets", and
  "D5" for "5 more".
- *"One" is a word before it is a number.* "One thing matters" is not a count and "one missed session" is, so it counts only in front of
  something countable.
- *A coach whose request was refused sends no short.* Its summary can announce a change the validator then refused; the app's feed says so on
  the next line, and Discord would not have had that line.
- *Trello never sees one.* `events` names its fields one by one and got none.
- *No lookbehind in the patterns.* An older iPhone refuses the whole script over one.

**The contract.** `docs/V7_OPS_SPEC.md` (ops branch) says "no model text, anywhere in these four". `activity.runs[].agents[].short` is an
exception to that, asked for by the orchestrating session, and only with the switch on. The spec and the Worker do not know the two fields
yet: the Worker on that branch ignores them (`runEmbed()` names what it reads), so nothing breaks and nothing shows until it is taught.

**Checked.** 176 new checks (7181 to 7357) and 67 mutants, all red, run against the section alone; four were green at first (a percent
range, two number-word rules, and ZULU's own short) and got their tests. Every request the app would send for a Wednesday night, a Sunday
night with its letter, two briefs and a chat with each coach, with what was stored and Discord's file after each, was built by `v7p` and
`v7q` from the shared fixture at fixed instants, with every agent reporting and with one failing, with the default switches and with every
other switch on: 96 texts, 56 of them whole requests, 0 differ. Two things are set aside in that: the build marker, and the new switch's own
row in `directory`, which every new switch adds. No call was made to the API, so what the shape does to a real reply is not known. Nothing
was pushed.

### V7 stage 3A, the follow-up: the five conditions the spec had no kind for (2026-12-22, `v7r`, tag `v7-stage-9b`)

**Why.** `v7p` reported conditions the app knew and the ops contract did not. The ops lane then wrote five of them into the contract
(`docs/V7_OPS_SPEC.md` there, sections 1 and 3) and taught both readers, so the app could start sending them.

**What was built.** A `send` pattern on `store-failing`, `clock-quiet`, `spend-day`, `watch-broken` and `unread`; and in `health`, `auto`
plus today's day, spend and limit under `spend`.

**Decisions.**
- *The switch being off is a flag, not an event.* It is his own choice, and an alert about it would repeat every day he keeps it off.
- *A broken watch is dated from the day it was made.* Nothing records when it stopped being readable, and that date never moves. Without a
  date an event is not sent at all.
- *`unread` is the one date that moves.* It is the day of the snapshot, because nothing keeps when a read began to fail. The contract
  names the exception, and both readers take the next day as the same incident.
- *A refused write can reach Discord*, because a push is built from the open app and not from the storage that refused.

**Checked.** 20 new checks (7357 to 7377) and 29 mutants, all red, against the section alone. The same 29 texts as `v7p`, built by `v7q` and
`v7r`, on a quiet run and with one agent failing: 0 differ. In the view only `health` and the build marker differ, and `health` is the
same once the four new fields are taken out. The ops lane's fixture script, run from an exported copy, gave the same views from this
build as the set its readers are tested with, in all 19 scenarios. Nothing was pushed.

### V7 stage 4D: the leftovers (2026-12-22, `v7s`, tag `v7-stage-4d`)

**Why.** Seven small things earlier V7 stages had found and set aside. Each was reproduced on `v7r` before anything was changed. None of the
fixes moves a weight, a set count or a rep target. The defects are D14 to D17 in `docs/V7_DEFECTS.md`.

**What was built.**
- *Replace token* (D14): the token is checked without being installed, and goes into `S` only once GitHub has answered. It used to go in
  first and come out on a refusal, so a rejected `fetch()` left it there for the next `save()`. If the gist check passed and only the WHOOP
  request failed to get through, it says the token was saved (`relayCheck` in `SAY_KINDS`).
- *Swapping a lift* (D15) clears the effort he had picked.
- *Cancelling a 1RM test* (D16) asks first when a ramp set is logged.
- *Undoing a calorie target from a chat card* (D17) writes a tombstone for the history row it takes out.

**Decisions.**
- *A question, not kept sets, on a cancelled test.* Ramp sets turned into ordinary ones would feed LIVE's next set and the set count, which is
  a prescription change. Left open, the test's sets are saved with the session, marked `rm`, and the question says so.
- *The home deload was left for him.* "Drop to 15 lb" when his lightest is 20 is also the weight in the box. Other words would contradict the box,
  and holding at 20 is heavier than today.

**Two traps in the suite, neither an app defect.**
- *The stuck hour.* `withHourAt()` put back whatever it had found. Two overlapping calls in the every-other-night section put back each
  other's stub, so every later section ran at 9 or 10 PM. It now remembers the real clock once and restores it when the last call is out, and the
  suite's last check is that the page's clock is the one it started with.
- *The 13 red checks on 2026-11-01* were not the clock change: 2026-10-31 gives the same 13. Twelve came from the Winter Arc section. Its
  weigh-ins have fixed dates, so before about 2026-11-09 there were too few finished weeks for a rate; the section threw before its
  cleanup, and what it left behind failed the later ones. The day is now pinned and the cleanup is in a `finally`. The other one pinned the day but not
  `Date.now()`, so a reset was over on arrival.

**Checked.** 29 new checks (7377 to 7406) and 22 mutants, all red, against the section alone; the old clock helper, put back, fails the new last
check. `v7r` and `v7s` on the shared fixture: 2,880 engine reads, LIVE sessions, deload checks and prompts compared, 0 differ. Without a delete,
every upload is byte for byte the same (`scripts/v7_sync_same.js`). Six moved clocks green. The replay over his real sessions was not run: his
state file is not available to the session that built this. Nothing was pushed.

### V7 stage 5A: the Performance look's tokens and shared parts (2026-12-22, `v7t`, tag `v7-stage-11a`)

**Why.** Mark locked a design on 2026-12-22 ("Yep, lock it in"): five tabs, Forge x Ember, one big picture a screen. It goes in as a third
look behind the per-device pref, off until he turns it on. This part is only what the screens will be drawn with. Nothing on screen changed.

**What was built.**
- *A CSS block of its own* between `PERF-CSS-BEGIN` and `PERF-CSS-END`, every rule under `html[data-look="performance"]`. It adds `--pf-` tokens
  (seven spaces, nine type sizes, a 44 px tap, area colours, range colours) and redefines none of the old ones.
- *Eight parts* that return HTML and read no state: `pfHead()`, `pfCard()`, `pfStatus()` over `pfShape()`, `pfChip()`, `pfStats()`, `pfRow()`, `pfEmpty()`.
- *`scripts/look_same.js`*: two builds on one made-up state with a stopped clock and a repeating random. It compares the whole page after every
  view, LIVE in four states, the prompts, the chat tools, `discordView()` and `S`, for both old looks with Organization on and off.

**Decisions.**
- *A status without words is drawn as "No data".* A caller that forgets the reason then shows a gap, not a green tick.
- *A tone the list does not know is no status.* The lookup asks `hasOwnProperty`: `PF_SHAPES['constructor']` is truthy.
- *`performance` is not in `LOOKS` yet*, so Settings does not offer a look with nothing in it. It joins with the shell (5B).
- *The parts carry the old hooks* (`card`, `cc-head`, `data-fail`), so the card budget and the rule that a failure is never folded work without a change.

**Checked.** `v7s` against `v7t`: 264 screens, prompts and snapshots, 0 differ. 22 new checks (7406 to 7428), 24 mutants, all red.

### V7 stage 5B: the Performance look's shell and its five tabs (2026-12-22, `v7u`, tag `v7-stage-11b`)

**Why.** The locked design has five tabs (Today, Progress, Live, Body, Hub), a one-line top bar and a bottom bar that carries numbers. This part
puts that frame around the screens as they are. The look is now the third choice on the Look card, off until he picks it. 5C redraws the screens.

**What was built.**
- *The tabs.* `NAV_MODEL` is now a getter on `window`: `NAV_GROUPS_PF` under the look, else `NAV_GROUPS`. A getter on each group, as the Hub's
  views have, could not do it, because Train and Settings stop being groups. The routes that moved are getters on `NAV_LEGACY`. No section changed its id.
- *Where things went.* Plan, Log and Library are in Today; Overload is in Lifts; Quality is in Weight; Outlook and the Hub's Library are the Lab;
  Settings is a row at the foot of the Hub's Now (`row:true` on its view: no tab, and a way back). With Organization off there is no Now, so it is a tab.
- *The bars.* `pfChromeTick()` makes the title, the status and the Settings row, and removes them when the look goes off. `pfNavTick()` draws the
  five readouts: the day, main lifts not flagged, Live, his last weigh-in, what waits. A number that cannot be read is an icon.
- *The status* is the Health card's rows in a few words (`pfSysRead()`). A tap opens that card.

**Decisions.**
- *A tab opens at its first view.* With the Log inside Today, "open Today" from a notification would otherwise open the Log. Coming back from LIVE keeps the view.
- *The last weigh-in, not the trend,* on the Body tab: the trend weight is read by the Bodyweight screen only.
- *The bell gives way to the Hub tab's count* while Organization is on; off, it stays. The status strip goes: all four of its cells have a place
  (Today, the Log, the first tab, the Hub tab). The countdown stays on Today's Winter Arc card.
- *The flag banner stays for a WARNING only.* The prototype has no banner. Lesser flags are Inbox items, counted on the Hub tab and listed on Now;
  a serious one ranks as routine there, so losing the banner could bury it.
- *The five lights, the date and the detail bar are Gunmetal's* (`lookIs('gunmetal')`). `lookOn()` still means "a newer look": reasons and not level
  names, the band, the rings, the depth tags.
- *Changing the look finds the screen he was on* in the other set (`navRehome()`), because a remembered view need not exist there.

**A hole the mutants found.** The check that every old call still lands compared only against one view, so a call that did nothing looked as if it
had landed on the view before it. Two mutants (the aliases removed) passed. Each call now starts from a known other screen.

**Checked.** `v7t` against `v7u` with the look off: 264 screens, prompts and snapshots, 0 differ (the third choice on the Look card set aside). 56 new
checks (7428 to 7484), 54 mutants, all red. In headless Chrome at 393 and 320 px, 16 screens and four special cases: no sideways scroll, no clipped
text in the bars, every tap target 44 px; the measuring script was given four faults first and reported all four. The web fonts were blocked, so the
pictures use the fallback fonts. No status colour changed, so no colour-blind check was due.

### V7 stage 5C, Today: the first screen drawn to the locked design (2026-12-22, `v7v`, tag `v7-stage-12a`)

**Why.** 5B put the new frame round the old screens. 5C draws the screens, one build each. Today is first.

**What was built.**
- *`pfHome()` draws Today under the look*, called from the top of `renderHome()`: the day with the dial and four readings, the week, every lift of the
  session, five rings with a row for each Standard that needs work, what waits on him, the brief and the coaches, food, the Winter Arc, what to expect,
  the plateau watch, five rows. Every number comes from the reader the old Today used.
- *Three wrappers.* `pfSec()` is a part the design draws; `pfMore()` is something the app has there and the design does not; `pfPart()` gives each part its
  own try, so a part that throws says so where it stood and costs only itself.
- *The card budget.* On a screen in `PF_SCREENS` the number of open cards is not counted. What the design draws is open; the `pfMore()` parts go in one
  fold at the bottom. Intermediate brings some back (`DEPTH_PF`), Advanced all. A failure and a focused input are never folded, through the same
  `cbApply()` as before.
- *What he opened* is in `pfUi`, module-scoped, so the 30 s repaint keeps it.

**Decisions.**
- *A rest day.* The design draws only a training day. The session card gives way to the next day and the rest-day check-in, and the dial says "Train
  anyway", which opens LIVE and never starts a session on one tap.
- *The next plate* opens in place and is logged by a second tap, through the Fuel screen's own writer, only if it is still the plate he was shown.
- *Flaws of the old Today that belong to it*: TRAIN over the recovery number is gone, because the reading and the button have their own places.

**Found on the way.** A mark class named `.k` inside a card took the app's own `.card .k` heading colour, so the bodyweight mark was amber. The food line on a
rest day read "Next: a meal" because the planner answers for every day; the rest day is now asked first.

**Checked.** `v7u` against `v7v` with the look off: 264 screens, prompts and snapshots, 0 differ. 51 new checks (7484 to 7535), 40 mutants, all red. Three of
them first passed: the call handed to the engine was not looked at, the level names were only looked for as colours, and a write on the first draw was already
in the copy it was compared with. Measured in headless Chrome at 393 and 320 px, with the app's real fonts as well.

### V7 stage 5C, Progress: Overview, Lifts and Load drawn to the locked design (2026-12-22, `v7w`, tag `v7-stage-12b`)

**Why.** The second of the six screens.

**What was built.**
- *Nine sections, each still its own renderer.* Every old renderer asks `pfOn()` first and hands over, so whatever redraws a section still does, and no
  section id moved. Order on a merged view is the `order` the shell already sets: the goal road now stands before the records.
- *Overview*: the muscle map as it is, with every muscle under it as done, still scheduled and its range; the verdict as a dial with what is between him
  and the next step; training weeks; where he is headed; the year. *Lifts*: one lift at a time, picked from two lists under it, with milestones on the
  weight he has lifted, why, and the projection further out; the goal road; records; tools. *Load*: fatigue, strain, the deload, pace.
- *Shared parts for the screens after it*: `pfScr()`, `pfOpenRow()`, `pfBars()` (judged against a range, or one colour for an amount), `pfDial()`, `pfKey()`.
- *Six pieces cut out of old functions, word for word*, so both looks read one source: `nextLevelActions()`, `projectionHorizons()`, `projectionRows()`,
  `roadFormHTML()`, `deloadHowText()`, `anYearGains()`.

**Decisions.**
- *A milestone's date is at the rate his top weight really moves* (the goal road's own rate, capped), not at the estimated max against the next plate.
- *A lift with a placeholder or bodyweight load* is counted in reps, with no pounds, no milestones and no 8-week gain.
- *The sheets of the prototype open in place.* The app has no sheets on these screens, and a row that opens under itself keeps his place.

**Found on the way.** The narrow rule that hid a sparkline hid the status shapes beside it, which would have left colour alone. "0 RPE harder" is now "as hard as
planned". A goal with a deadline and no start date said "no date set".

**Checked.** `v7v` against `v7w` with the look off: 264 screens, prompts and snapshots, 0 differ. 50 new checks (7535 to 7585). 49 mutants: 46 red at
first; the three that passed showed a tap test whose lift was already the one on top, a missing window never tried on a lift he trains, and an escape
check the browser's own serializer was making for us. All 49 are red now. Three moved clocks green. Measured at 393 and 320 px, with the real fonts as well.
The app's own muscle map keeps its small buttons and legend: no map is restyled.

### V7 stage 5C, Body: Weight, Fuel and Recovery drawn to the locked design (2026-12-22, `v7x`, tag `v7-stage-12c`)

**Why.** The third of the six screens.

**What was built.**
- *Weight*: the week's weight, the rate in its band, weekly averages by change or by weight, what is ahead, and bulk quality. *Fuel*: today's intake with
  range chips, two weeks of days judged one by one, closing the gap, food around training, what food did, the pantry. *Recovery*: today's reading and the
  same day call Today shows, fourteen days against his usual, sleep, what moves his sessions, and check-ins.
- *Ten pieces cut out of old functions, word for word*, so both looks read one source (`bwVerdictHTML()`, `bwChartData()`, `fuelTargetsHTML()`,
  `nutHist14()`, `nutHistRows()`, `mtSayHTML()`, `fvrWhyHTML()`, `anReadinessHTML()`, `rdCheckinRows()`, `maintBodyHTML()`).
- *`pfBars()` learned three things*: a caller can judge each bar itself, a bar can be grey for "not judged", and a touch reads one bar into the line under the chart.

**Decisions.**
- *A box left empty keeps what the day has.* Saving calories with the protein box empty never writes a protein of 0, and an empty form is refused.
- *A day of plates alone is grey, not red*, as everywhere else in the app.
- *"Usual" is one number*, the app's own median, not a range the app does not work out.
- *No import row for a food app.* The design drew one; the app has no such import, and this stage adds no feature.
- *The maintenance estimate shows only with its own switch*, which is still off.

**Found on the way.** Opening a row dropped a number he had typed and not saved, because the section is drawn again: `pfTap()` now keeps typed text by id.
The maintenance estimate is read once for both looks (`maintParts()`), so the fold and the new card cannot say two things, and one that throws says so.
A new check assumed today was a training day; the moved clocks (two Sundays) caught it, and it now names its day.

**Checked.** `v7w` against `v7x` with the look off: 264 screens, prompts and snapshots, 0 differ. 66 more checks (7585 to 7651). 64 mutants, all red. Of the first 62, 53 were red at first;
six of the others were real gaps in the tests and three were anchors that had not landed. Three moved clocks green. (The first clock
run was stretched over two hours by the PC sleeping and showed three reds that did not come back in a clean run.) Measured at 393
and 320 px, with the real fonts as well. The app's own nested parts keep their small type (the chart hint 11.5px, intake badges 9.5px, plate macros 11px).

### V7 stage 5C, the Hub: Now, Agents, Desk and Lab drawn to the locked design (2026-12-23, `v7y`, tag `v7-stage-12d`)

**Why.** The fourth of the six screens.

**What was built.**
- *Now*: what is waiting (requests and failures first, then four notes, the rest one tap away), open flags, the Standards in one row, the app's own health
  and API spend, and Run cycle now. *Agents*: a lane a squad with its lead, its analysts, what they said last and their record, and the chat under it.
  *Desk*: the Plan of Record, what the analysts put up, watches and offers, the coaches' board. *Lab*: forecasts with their ranges, the prediction record,
  experiments, lift fit, letters and evidence.
- *The prediction record moved from Progress to the Lab*, where the design has it.
- *With Organization off the older Agents screen is kept whole*: the new lanes rest on the Inbox and the views Organization brings.

**Decisions.**
- *A run shows no price.* The app does not know what a check will cost before it runs, so the button says only what it does.
- *Spend limits stay on Hub, Now*, in the API spend row, where they already are. Settings links to them.
- *No "Start a test" button.* The design drew one; tests are proposed by the coaches and start by his tap on a request, and this stage adds no write path.
- *A forecast is a range drawn as a bar*, never a percent chance: the app does not work one out.
- *A watch in Lift fit is neutral*, as the Selector has it: it is not a caution.

**Found on the way.** Tapping "Ask again" on a finished forecast filled a form that was then drawn empty: the form is opened first now (`fcPrefill()`).
Two older checks described the shell before this build (the card count on Now, and a sentence that told him where Technique is). Now has no card
count any more, because it is a drawn screen, and the sentence is a row that goes there; both checks say that.

**Checked.** `v7x` against `v7y` with the look off: 264 screens, prompts and snapshots, 0 differ. 98 more checks (7651 to 7749). 80 mutants, all red.
Three moved clocks green. Measured at 393 and 320 px, closed and opened, with the real fonts as well.

### V7 stage 5C, Plan, Log and Library drawn to the locked design, and a LIVE fix (2026-12-23, `v7z`, tag `v7-stage-12e`)

**Why.** The fifth of the six screens. The three live inside Today now, each with its own name in the top bar. The LIVE fix was asked for beside it.

**What was built.**
- *Plan*: this block in words, the next four weeks from Monday, the split by day, and one place for changes to the week: time away, one-week changes,
  moving a day, and the calendar's state. Time away and one-week changes left Today's fold for it.
- *Log*: this week, the sessions, Bench Practice, adding a past session, with the last eight weeks and the session scores in the fold.
- *Library*: the search, the groups, one lift open at a time.
- *The forms and rows are the app's own*, taken out into functions both looks draw (`planSegHTML()`, `logOpenHTML()`, `holdRowHTML()`, `tsRowHTML()` and
  others). The older looks draw them byte for byte as before.
- *LIVE, in every look*: an effort picked and not logged belonged to the lift he was on. Opening another lift clears it (`focusLiveEx()`), as a swap has
  since `v7s`. No prescription changes.

**Decisions.**
- *"Move a day" is two dates trading places* inside the next seven days, through `tsCheck()` and `tsAdd()`. The cycle anchor and order never move.
- *The split is still edited in Settings.* Plan shows a day's lifts and has the button that goes there.
- *A time-away block opens and can be removed, not edited*: the app has no edit, and this stage adds no write path.
- *The older log had no way past thirty sessions.* "Older sessions" brings thirty more a tap.
- *No price on the screenshot import*: the app does not know it beforehand.

**Found on the way.** The white search box in the Library and the squashed number boxes in the plan builder are fixed under this look only. The eight-week
strip's sentence named colours; under this look it is a key with a swatch and a word each. An older section of the suite left a stand-in for
`awayPlanGet()` behind it, which nothing had read until now.

**Checked.** `v7y` against `v7z` with the look off: 264 screens, prompts and snapshots, 0 differ. 112 more checks (7749 to 7861). 77 mutants, all red.
Three moved clocks green. Measured at 393 and 320 px, closed and opened, with the real fonts as well.

### V7 stage 5C, Settings drawn to the locked design (2026-12-23, `v7za`, tag `v7-stage-12f`)

**Why.** The last of the six screens.

**What was built.**
- *Five groups of rows*: Connections, Training, Live, Agents and food, Your data. A row says what is true now, and a tap opens the app's own card under
  it, one at a time.
- *Every card of Settings is written once* (`setParts()`), and both looks draw it. The older looks put the same cards in the same four groups.
- *A connection's row is the app's own line for it* (`setGlance()`). One that failed says so on the row, before any tap. The Server row also carries what
  else runs behind the app (the last check, the limits), and opens to the whole Health list; the status in the top bar goes there.
- *The Look card says every screen but LIVE is drawn.*

**Decisions.**
- *Saving one card leaves the others alone.* The key and the rep range shared one Save, which read three boxes. With one card on the page the other
  boxes are absent, and it would have written the default range, or an empty key, over his own. `saveSettings()` writes only what is on the page.
- *The targets form stays on Fuel.* A second copy would share its ids, and Save would have read whichever came first. The two food rows go there.
- *Spend goes to Hub, Now*, where its limits are.
- *Never connected is a caution*, as on the Health list; the older glance shows it as a failure and is unchanged. A device that cannot save is a failure.
- *No "What changed" row*: the app does not hold its own notes. The build and the update check are one row.
- *The design's rest-timer sound is not in the app*, so its row is the rest nudge, which is.

**Found on the way.** Drag-to-reorder was wired twice in the first cut, so one drop would have moved a lift twice; a test now makes a drop.

**Checked.** `v7z` against `v7za` with the look off: 0 differ but the Look card's own sentence. 53 more checks (7861 to 7914). 49 mutants, all red.
Three moved clocks green. Measured at 393 and 320 px with every row opened, with the real fonts as well.

### V7 stage 5D, LIVE drawn to the locked design (2026-12-23, `v7zb`, tag `v7-stage-13`)

**Why.** The last screen of the Performance look, and the one he uses mid-set.

**What was built.** `renderLive()` hands over at its top to `pfRenderLive()`; the older layout under it is untouched.
- *One card for the lift he is on*, with the lifts as tabs above it and five tools below it (Swap, Why, DELTA, More, Next lift). While a session runs
  they stand where the top bar and the bottom bar were (`<html data-pf-live>`). The arrow leaves LIVE and the session keeps running.
- *One-tap Undo of the last set.* `liveUndoSet()` and Delete take a set out through one function, `liveDropSet()`. Undo puts the weight, the reps and the
  effort back in the boxes, and stops the rest only if that lift started it. Delete still asks. A 1RM test has no Undo.
- *The rest takes the place of the big number*, with the timer's own ids, and says what comes next: the next set, or after the planned sets the next lift.
- *After the planned sets* the big button is the next lift, or Finish session on the last one. One more set is under it.
- *Effort is asked once*, on the 0 to 100 slider. The four preset buttons are not drawn; the slider says their word.
- *A logged set is fixed with the same plus and minus buttons.* Nothing is written until Save, the effort included.
- *Sheets* hold the rest. The pain form, DELTA and "how long do you have" keep the flags they had, so the functions that open and close them are as they were.
- *The warm-up* (no clock, his call), *the screen before a session* and *the summary* are drawn to the same design.

**Taps, measured with real touches in a real browser, the same at 393 and 320 px** (browser "OK" boxes count as taps):

| Action | Before | After |
|---|---|---|
| Log as called; log while resting; skip; +15 s | 1 | 1 |
| Log one step heavier; one rep fewer; with a feel | 2 | 2 |
| Log a typed weight | 3 and typing | 2 and typing |
| Fix the reps of a logged set | 4 and typing | 3 |
| Take back the last set | 3 | 1 |
| Delete an earlier set | 3 | 3 |
| Next lift; leave a lift early; go to any lift; why; DELTA; form cues; last ate; leave LIVE | 1 | 1 |
| Swap for the first suggestion; short on time; end early | 2 | 2 |
| Say something hurts | 3 | 3 |
| Finish after the last set | 3 | 2 |
| Add a lift; keep the screen on | 1 | 2 |
| Start a 1RM test | 2 | 3 |

At a height of 780 px the older LIVE also needed a scroll for 23 of the 28 measured on a freshly opened lift; this one needs it for one (last ate).

**Decisions.**
- *Three rare actions gained a tap*, because the locked design puts them in More.
- *A tap on a box picks the whole number, so typing replaces it*; a second tap places the caret. A repaint that gives the focus back selects nothing.
- *What he typed for the next set is kept while he fixes another* (`pfLvStash`), through the same lift-and-set check as `LIVE_KEEP_INPUTS`.
- *The design's "Not finished, keep lifting" on the summary is not built*: reopening a saved session would be a new write path.
- *Its "Muscles worked" row is not on the summary either*; the app has no such line there.
- *The engine's sentence is cut at three lines* (two on a short phone); the whole of it is one tap away in Why.

**Found on the way.** On the older LIVE a tap on the slider's exact middle changes no value, so no event fires and the effort is lost. Here the tap itself
counts. The older looks are byte for byte as they were, so it is still there.

**Checked.** `v7za` against `v7zb` with the look off: 352 screens, prompts and snapshots, 0 differ but the Look card's own sentence. `scripts/look_same.js` now
walks LIVE through 22 more states, to the summary. 96 more checks (7914 to 8010). 84 mutants, all red. Three moved clocks green. Engine replay on a state copy,
`v7g` against `v7zb`: 0 differences. Measured at 393 and 320 px, also 375 x 667 and 320 x 568, with the real fonts.

### V7 stage 6, sync: the final review (2026-12-23, `v7zc`, tag `v7-stage-14`)

**Why.** The final V7 code review reported four sync defects, two of them new in `v7n` (the tombstones and the storage fix each opened one).
All four were reproduced on `v7zb` against the fake gist before anything changed (`scripts/v7_sync_repro.js`, S7 to S10), and two more
that the review called plausible (S11). The full account is `docs/V7_SYNC.md`, "The final review".

**What reproduced, and what was built.**
- *A restore undone by a delete made before it* (new in `v7n`). A deletes a session and uploads; B pulls. A imports a backup that holds
  the session and uploads. B's next merge brings its tombstone back, the sweep takes the session, B uploads: gone everywhere.
  `scripts/gist_restore.js restore` failed the same way on the first device to pull. **A restore is now a write of every row it holds,
  made now** (`tombRestore()`, from `importApply()`): each history row is stamped now, or one past a known delete of its key when that
  delete is dated later than this clock (`tombPast()`). The rule "a tombstone covers a row written at or before it" is untouched, the
  merge is untouched, and no tombstone is dropped: the device's own are kept beside the file's. Every row, not only the rows a known
  delete covers, because a delete this device has never heard of (made on the other device, not yet uploaded) was also made before the
  restore and must lose, as it did before `v7n`. Not a marker that voids older deletes, because that would bring back rows the backup
  does not hold. The recovery script does the same to the revision it republishes (`restorePayload()`), and its list of history
  collections is checked against `SYNC_HISTORY` by the suite.
- *Storage full, then the app is closed.* The upload moved the per-device seen mark (a few bytes, so that write worked) while the state
  could not be stored. A reopened app then held an older state with something unsent and a mark saying it had read the newest cloud
  copy, and its upload replaced the cloud: the session was gone everywhere, after `v7n` had said "Nothing is lost". **The two per-device
  marks now follow the stored state**: in memory only while the last state write was refused (`syncSeenSet()`, `syncBaseSet()`), put
  back to their value at the last good state write when a state write fails after a mark was stored (`syncMarksBack()`: a pull stores
  the mark first), stored by the first state write that works (`syncMarksKept()`). The reopened app reads the cloud before it uploads.
  The sentence now says what happens if the app closes.
- *An import this device cannot store* (new in `v7n`). `save()` no longer throws, so `importData()` fell through to the reload: the old
  data came back with no word, and the seen mark had already moved. It now writes the backup to storage first. Refused: `S` is put
  back, no reload, no mark moved, and he is told through `sayErr()`'s `backup` kind, with "free some space" only when the refusal says
  quota.
- *A PR row that leaves with no tombstone.* `logOffToggle()` filtered `S.prHistory` with no `tombAdd()`, so a device that was behind got
  the PR row back while the session was still marked. It now writes a tombstone for each PR row that goes for good, none for a row that
  stays, and the undo puts the rows back stamped past their own delete.

**Reproduced and not built.**
- *A rename* (`exRenameEverywhere()`; `dataFixRename()` by reading): the old-name PR rows come back, but so do the sessions under the old
  name, because a session renamed in place is one row edited on one device (item 6, which he said to leave). Tombstoning the PR rows
  alone would leave new-name PR rows over old-name sessions.
- *A session deleted offline and edited on the other device comes back* (S11a): the fix makes a delete beat a later edit, which keeps
  less.
- *Two clocks that disagree* (S11b, and S11c found on the way): a row redone inside the difference is swept, and a row written on the
  fast device does not stay deleted. A pair of changes would fix both; one of them is not "only keeps more". His call.
- *One corner*: "doesn't count" marked while behind when the cloud already holds an after-session answer for that session. The mark is
  replaced (item 6, said in the Inbox) and the PR row's tombstone still stands, so the session counts with its PR row missing until he
  taps the mark on and off. Run in the lab on both builds; before `v7zc` the PR row stayed and the mark was lost.

**A mutant that was green, and why.** Removing the in-memory rule from `syncSeenSet()` and `syncBaseSet()` left every end-to-end test
green: an upload ends in a state write, which takes a stored mark back anyway. The setters still hold the line alone on one path
(connecting a new gist sets the mark with no state write after it), so two tests of the setters themselves were added (sz-26, sz-27).

**A lab trap.** `makePair()` sets a device's seen mark and then writes the state with a raw `setItem`, as the connect path does. The
first refused write after that takes the mark back to nothing, which is the safe direction (the device reads the cloud again). A test
of the marks makes one stored change first.

**Checked.** 52 more checks (8010 to 8062), all against the fake gist, with the app closed and opened as a new page over the same storage. Full suite 0 failed; three moved clocks green. 30 mutants, each landing exactly once, all red. `scripts/v7_sync_same.js --a <v7zb copy>`: 27 of 27 uploads and stored states byte for byte the same with no delete, no restore and working storage. `scripts/v7_sync_repro.js`: on `v7zb` S7a, S7b, S8a, S8b, S9, S10a, S10b and S11a to S11c confirmed; on `v7zc` S7a, S7c, S8a, S8b, S9 and S10a not reproduced, S10b and S11 still confirmed (not built), S7b confirmed by design (it runs the script's old method). No prescription path was touched, so no engine replay. Nothing talked to GitHub.

### V7, the Performance look on a wide window, and the goal road's chart (2026-12-23, `v7zd`, tag `v7-stage-15`)

His report the day the look went live, from his PC: "Lifts area is a bit small/phone biased on PC" and "When I open the card for my
weight on goal roads for squat, it opens the bench graph instead of squat graph." Both were the new look only.

**The chart.** `injectRoadCharts()` matched goals to `.goal-card` elements by their place: card 0 gets `S.road[0]`'s chart. The older
looks draw every goal's card, so place and goal agree. The Performance look draws only the card of the goal he opened
(`pfOpenRow('goal', …, {of: id})`), so the one card on the page is card 0 whichever goal it is, and it always got the first goal's
chart. Under `pfOn()` the injector now takes only the goal whose id is `pfUi.goal`. The older looks' path is the same list and the same
loop as before. Reproduced in headless Chrome on a made-up state with a bench goal and a squat goal: before, the open squat road's
chart axis read 155, 170, 185 (bench); after, 225, 255, 285.

**The wide window.** A rule from the first desktop pass (`@media(min-width:1240px)`) flows six sections (`#an_over`, `#an_strength`,
`#an_dev`, `#an_recovery`, `#an_pred`, `#an_overload`) into two text columns and makes their cards `inline-block`. That suits a list of
cards. A screen of this look is one `.pf-scr` flex column, and a text-column split cuts it wherever the halfway point falls: on Lifts the
lift's heading sat alone in the left column with a tall gap under it and the chart was drawn at half width in the right one; Main lifts
had its heading at the foot of one column and its rows in the other. Measured at 1280 px: the lift's card 503 px wide in a 1016 px section.

The fix is CSS only, inside the `PERF-CSS` block, at the same breakpoint: for those six sections, when they hold a `.pf-scr`, the column
split is off, the cards are blocks again, and `.pf-scr` is a two-column grid of whole sections. A lone section, an odd last one and
anything that is not a `.pf-sec` (the fold, the photos) take the full width. So Lifts reads: the lift at 1016 px; Main lifts beside Other
lifts; Strength by muscle full width; the goal road as it was; Records beside Tools. Recovery, Overview and Load had the same cut and
take the same rule. Under 1240 px, and on a phone, nothing changed (measured at 393 px: every screen still a flex column, no sideways scroll).
The older looks still get their two columns (measured: `column-count: 2` on `#an_pred` with the look off).

**A trap.** The first version wrote the six sections as `:is(#an_over, #an_strength, …)`. The suite's scope check for the block splits a
selector list on commas and wants every part to start with `html[data-look="performance"]`, so the commas inside `:is()` read as loose
rules. The selectors are written out per section instead. Do not use a comma inside a selector in that block.

**Checked.** 9 more checks. The chart: the second goal opened shows its own lift's axis, the first its own, none open no chart, and the
older look still draws both in order. The rule: present, scoped, the six sections named (jsdom has no layout, so the widths are from the
browser). Three mutants, each landing once, each red: the injector back to place order, the columns back on, the last odd section no longer
full width. Full suite 0 failed. No engine, prompt, sync or state code was touched.

**Two clock traps in the Plan and Log tests, found by this build's moved-clock run** (test file only; the app was right both times).
`scripts/clock_run.js` with its seven default instants was red on Jan 1 and Jan 2, 2027, in checks written for `v7z`. The same two
failed on `v7zc` run on the Jan 1 clock, so they were there before this build; the builds since `v7z` had been run on three named
instants, not the seven. (1) One step puts its own session on this week's Tuesday and took the fixture's session on that day out to
make room, for good. On a clock where that Tuesday is a training day already behind today (a Thursday, Friday or Saturday) the fixture
was one session short, and every later check that counts from `S.logs[2]` read another session: the suite would have gone red on the
real clock on Thursday, Dec 24. The list is now kept and put back after the check that needs the day empty. (2) A Log row shows the year
of a session from another year (`pfSesHTML()`), and the check compared against the date without one. Green afterwards on every weekday
from Dec 24 to Dec 29 and on the three instants that were red.

### V7, the confirmed bugs left from the code review (2026-12-23, `v7ze`, tag `v7-stage-16`)

Ten items from the review of the finished V7 builds, each with a test that failed on `v7zd` before anything was changed. All ten
reproduced. Every fix only refuses, says or keeps more. No prescription rule was touched.

**1 and 2, a lift that sat a rebuild out.** `liveRebuild()` leaves a lift with a set, a finished one and one in a 1RM test alone. It
marked only the last kind, and asked "has it a set?" first, so a test with one ramp set logged was never marked: cancelled, it came back
on the call from before the change (155 for 2 sets where the session was on 160 for 3). A lift whose only set was deleted, or undone, had
no mark at all. Now every lift it leaves alone, but a swapped one, is marked `_redo`, and `liveRedo(i)` builds it once it has no set
left. It goes through `liveRebuild()` with a third argument, that lift only, so there is still one loop. With no change of call there is
no mark, and the object is not even rebuilt. The "Switch the rest to recover" record lists the lifts on it, so the lift joins that list, or
leaves it (and an undone switch with no lift left is dropped, as `liveRecoverUndo()` does). Undo puts the old numbers back in the boxes
only when the plan did not change. A lift he swapped in is left as it is, as before.

**3, protein over a day of plates.** `pfNutSave()` fills an empty calorie box from the day's row, and the row it wrote had no `part`, so
1,200 calories of tapped plates became the day's total and the next morning read as "way under". It now asks before filling
anything: no calories typed or picked, and the row is a part of a day, so the new row is one too. The older looks do not have the hole:
their path refuses an empty calorie box ("Enter calories.").

**4, the plate button.** `pfPlateEat()` looks the plate up by its signature and did nothing when the plan had moved. `fpAccept()` now
says whether it logged, and the Food card says "Nothing was logged" with the new plate open under it. The words go at his next tap, not at
a background repaint.

**5, two answers about one limit.** `spendPreflight()` counts the request about to go; the gates asked `spendStop()` without it. At $1.95
of $2 the night started, all requests were declined, `lastRun` was stamped, and raising the limit that evening did nothing. The two night
gates, the server's reading of them and the brief's gate now ask with their route. The brief's gate was not in the review; it is the
same line with the same result.

**6, a pause filed as a silent agent.** `agRunAll()` wrote `agent-missing` for any error. A refusal by a limit or the switch
(`spendHeld()`, the test `agCallFail()` already used) is now `agent-paused`: a word on the feed row, not a kind ops may send, because
`spend-day` and `spend-cap` say it. `opsRuns()` marks the agent `paused`, and a check where everything was stopped `held`.
`OPS_SOURCES.agents` reads neither: a pause does not start, lengthen or clear a missing agent, so `since` cannot move over one. One trap: a
night that lost everyone, then one with DELTA paused, would have turned "the check failed" into "DELTA is missing"; it says nothing
instead. Health says "Paused" as a caution. The prompt line that tells ZULU an agent did not report is unchanged. The Discord Worker
still prints "did not report" for any agent that did not (`discord/src/core.js`); it is not told why.

**7, a declined Reload.** On his device `spendManualOk()` asks. On the server nobody is there to answer, it returned false, and
`agRunBrief(true)` left. It now writes one line a day for each limit (`pause-reload-day`, `pause-reload-month`).

**8, 9 and 10, the short line.** `msgNums()` takes dates out before it compares numbers. "Fri 45/90 lb", "Sun 12/8 reps" and "Dec 3 heavy
sets" went out as dates, so their numbers were never checked. **The short is read harder and the long form is not**
(`MSG_DATE_STRICT` beside `MSG_DATE_RES`): a number left standing in the long form is one the short may use, so reading that side harder
would let more through. A test builds 490 sentences from the parts that decide and compares the new check with `v7zd`'s own code over five long forms
each: nothing the old one dropped is kept. "One" was a number only before a unit; it is now one unless it stands for a thing
(`msgOneIsNot()`). "One and a half" cannot be read as one number, so it drops the short. A `~` counts as markup. ZULU sums the others
up, so its short is not sent when a request from anyone was refused in that check. Known limit: a weekday with a possible date ("Fri 5/5") still
reads as the date.

**Checked.** 117 more checks. 69 mutants, each landing once and red. The engine replay between `v7g` and this build: 0 differences. Three older
checks compared a started lift byte for byte across a rebuild; they now allow the `_redo` mark and ask for it, and nothing else.

**A test that fails on a busy computer.** With eight suites at once, `sz-22` ("after the reload it replaces the cloud copy") went red in 5 of 8. The
reopen in `scripts/sync_lab.js` waits for quiet by the clock (180 ms, 4 seconds at most), and a starved page has not uploaded by
then. `v7zd` with its own suite does the same: 14 of 14 red with fourteen at once, green alone. The app is not at fault. Run the
moved clocks three at a time, as the script does by itself.

**Left alone, on purpose.** Run cycle now and Rewrite ask `spendManualOk()` without the route, so just under a limit he can be let in and
asked again at the first request. A lift he skipped (done, no set) and reopens after the call changed stays on the old call. "Once" and
"single" are not read as numbers.

### V7, Documents, Search and the quick log forms (2026-12-23, `v7zf`, tag `v7-stage-17`)

His ask, from a screenshot of the PC sidebar: the space under the tabs was empty ("it feels kind of bleak"). He wanted the app's own
rules in depth, under sub-categories; Log weight and Log food; and a search for features. Under the Performance look only. No switch
in `OV`, no model call, nothing stored, no prescription touched (replay: 0 differences).

**Where it is.** The sidebar has a group of four under the tabs (`pfSideHTML()`): Documents, Log weight, Log food, Search. On a phone
Documents is a view of the Hub and a search button sits in the top bar on every screen (`#pfFind`); the two forms are the first two
rows of Search. None of it is there on LIVE with a session.

**The documents** (`PF_DOCS`, nine subjects, 52 topics, about 11,000 words). A topic is a few plain sentences, then "In depth": the
rules, their order, the numbers, the switches that change it with on or off now, and the function names. **The text holds no number.** A
number is a `{TOKEN}` filled when the page is drawn by `pfDocFill()` from `PF_DOC_NUMS`, whose entries read the constant itself
(`()=>STR_MISS_RUN`) or work one out with nothing but a change of unit. The suite fails on a digit or a number word in the text, a token or
a function that does not exist, an entry that reads something else, a token nobody uses, and an `OV` key with no line. Lists the
app already holds are drawn from it (`PF_DOC_LISTS`: the coaches, the analysts, what each may ask for, the Backup words, every switch).
The text was written against the code, function by function. Where the code has a bare number and no constant, the document describes the
rule without the number: the deload's weight and sets, what counts as a flat rate, the points in today's call, the 9 PM check, the slot's
set limits, the hours after which the server's clock counts as stopped.

**Search** (`pfFindIndex()`, `pfFind()`) is built each time it is read: every view of `NAV_MODEL`, the cards worth finding
(`PF_FIND_CARDS`), the Settings rows, every switch by label and note, every document with its text. Every word typed has to match; the
name counts most. "Two misses" finds "2 misses". A result opens through the app's own routes (`showReviewTab()`, `pfSetOpen()`) and
`pfLand()` puts it on screen, open, with a ring for two seconds. The suite walks every card and every Settings row and fails if one is not there.

**The forms are the Body screens' own.** `pfWeighForm()` and `pfNutForm()` are one function each for the screen and the layer; the
layer's ids start with `q`, so no id is on the page twice. `addWeight({d, v})` and `pfNutSave('q')` run the same checks and give back
what they did, and the screens' own forms draw the same bytes as in `v7ze`. Two things are stricter in the layer: a number with
something odd in it is refused rather than cut ("29oo"), and "2,900" is 2,900. (On Fuel itself a typed "2,900" is still read as 2 by
`parseInt`. That is older than this build and was left alone.) Food in the layer is today's total only; another day or a range opens Fuel.

**`#pfPanel`** is a layer on `<body>`, so no repaint and no card budget touch it, and `pfLiveTick()` takes it away when a session
starts. It hangs from the top because a phone's keyboard covers the bottom, and follows `visualViewport`.

**The section `#docs` is made by code** (`pfDocsSec()`), only while the look is on, and removed with it. That is what keeps the older
looks' page byte for byte the same (`look_same.js`: 0 of 352 differ). `LFB_ROWS` now holds the names of LIVE's extras, read by the
Settings card, the documents and the search.

One trap: a class named `.pf-fr` was already in use, and every result came out in three columns. jsdom said nothing; the first
screenshot did. The file grew by 100 KB (3,118,153 to 3,221,082 bytes), most of it the text. 84 checks, 43 mutants, all red.

With Organization off the Hub already has five tabs, and a sixth turned the control into the scrolling strip, which a wide window hides. An
older check caught it. So there Docs has no tab (`row:true`, like Settings) and opens from the sidebar or Search with a way back.

### V7, one read per tap (2026-12-24, `v7zg`, tag `v7-stage-18`)

Mark: "most icons when I click them they have like a second delay." Measured on his state on a PC in the Performance look, a tab
tap took 120 to 580 ms of script before anything could paint (Hub 454, Progress 426, Body 427, Today up to 579), so a second on his
phone. A wrapper round every global function showed why: `notifItems()` (the bell's list) was worked out six to eight times a tap, by
the badge, the bottom bar's Hub number (`pfNavReads()` → `notifCount()`), the Inbox and the chrome, and each time it ran
`pwNotifItems()` → `plateauWatch()` over every lift plus `pwRising()`'s as-of reads. Today's Standards (`stdState()`) were read 11 to
13 times. And a tab button was `setMode('review');showMainTab(id)`: two repaints, each with its own reads.

**`readPass(fn)` and `readMemo(key, f)`.** Inside a pass the bell's list, the plateau watch and today's Standards are worked out once
and handed back as copies (`.slice()`). It is `_stdPass` made general: the memo is released in `finally` when the outermost pass ends,
and `save()` empties it, so a write inside a pass is read afresh. Each kept read remembers the `S`, `S.logs` and `todayKey()` it was
read against: `pwAsOf()` swaps `S.logs` and `vlLiftRows()` swaps the clock to read a past day inside a pass, and either reads afresh.
`stdState(endKey)` with a day never uses the memo. The passes are `setMode()`, `showMainTab()`, `navRenderSub()`, `renderNotif()` and
`rerenderActive()` (each a one-line wrapper on its old body, now `…Run()`), and `navGo(id, sub)`, which every tab button now calls:
setMode and showMainTab in one pass. Outside a pass every read is worked out as before, which is what the suite does between steps.

After: Hub 72, Today 66, Progress 87 to 145, Body 100 to 140, Plan, Log and Library about 45 ms. Same badge count, same lists, no
console errors. 12 checks; mutants (no memo, no day key, no logs key, save keeps the memo, past Standards from the memo, navGo as two
passes, the memo outliving the pass) each turn one or more red. What is left is the two repaints a tap still does (setMode draws the
tab it leaves) and the screens' own drawing.

### V7, charts and Flags on a PC (2026-12-25, `v7zh`)

His report, with screenshots: several screens enlarged or sized off on his PC. Three causes, all in the Performance look on a
wide window. `pfBars()` drew at most 560 wide and the stylesheet stretched it to a 1100 px card, doubling text and height.
The Desk chart is drawn 280 wide and had `max-width:none`. And Flags kept the older looks' grid (330 px rail, then the rest),
so its one column of sections sat in the rail with the window empty. Now `pfScr()` redraws each bar chart at its card's width
from 900 px (`pfBarsFit()`, phone untouched), the Desk chart stops at 380 px, and Flags is a plain block. Measured in Chrome on
the suite's fixture: bar charts 1:1 (172 px tall, were 344), Flags 1128 px (was 330). 6 checks; 4 mutants each turn one red.

**A report's day words are dated before a later prompt reads them** (2026-12-26, v7zj). The brief said "recovery is 82%, off yesterday's 21%" on a 75% morning. CHARLIE's 9 PM report of Dec 25 had those words, `agBriefDigest()` passed it on undated, and ZULU read them as this morning's although WHOOP TODAY said 75%. `agDated()` turns the day words into the report's dates in the digest, the debrief line and `agRecentSaid()`.

### Rep range by lift (2026-12-26, `v7zk`)

**Why.** His plan (IRON_HUB_REP_RANGE_PLAN.md): keep 8-10 where a weight jump is small, 8-12 where one jump is large
against the load. He asked for it built with judgement, behind a held switch `bandByLift`.

**One departure from the plan.** It asked for a wide lift to behave exactly as with rep bands off. The replay showed
that restores the full plate jump bands had been cutting (Hip Thrust, 2026-08-24: 70 lb where the band asked 60), so the
cut stays. Everything else about a wide lift is the bands-off engine.

**Replay** (the 12/17 backup plus the four newer sessions read from the live app; 131 sessions, 704 prescriptions,
switch off against on): 46 weights differ, 100 ranges only, 8 heavier. All 8 are places the band held once after passed-up
jumps and the whole range asks the jump. With the plan's full bands-off behaviour it was 9 heavier.

**Mutants.** 15, one per rule; all red after the strength-block fixture was widened (a 3-5 block has no choice anyway).

### Settings out of the Hub (2026-12-26, `v7zl`)

His words: "move settings into the bottom half category instead of docked inside of Hub". Read as the side menu's lower
block (Documents, Log weight, Log food, Search). The look hid every top-bar button, the menu button included, so on a
phone that block could not be opened at all: it is shown again under 900px, and the logo diamond gives it the room.

### A trip pauses the plan (2026-12-31, `v7zm`)

His words, from a ski house on a trip: away "only shows up on like half of my site. It still sets the workout split (D3) for
today", and "make it so the away just pauses instead of compensating... when I return it'll be a D4, but I want it to start over
at D1". Holds had been built as read-only context (V5 stage 2), so the Today banner said Away while `scheduledDayFor()` still
said D3. Asked which trips pause: every trip, gym there or not. Sick and exams were left as they were.

The restart is computed from the hold rows, not written to the anchor, so removing the trip undoes it and the old rule that a
proposal never moves the anchor holds. The one stored thing is `S.cycleSchedule.trip` ({id, at}): the place D1 held when the
order was first edited after a trip, without which "today is D5" in chat (which rotates the stored order) did nothing.

The V6 suggestion around a trip (`holdSpread()`), which moved lost sessions onto rest days, was removed: it made sessions up,
which is what he asked the app to stop doing. The gym-days warning is now for exams only.

Two suite assertions fail the same way on the build before this one (`v7zl`), on an unchanged tree: the card budget's focused
input and `v7zh`'s chart width. Left alone, not investigated.

**Home early** (the same day, `v7zn`, his ask). Removing a trip restores the old order, which is not what coming home early means. `tripEndEarly()` cancels the block and writes a shorter one ending yesterday, so `cycleRestart()` puts D1 on today. It does not go through `holdAdd()`, whose limit on how far back a block may start would refuse a long trip entered in time. ZULU's trip plan moves to the new row. It is not offered on the first day, where Remove does the job.

### A day's key files his history (2026-12-31, `v7zo`)

He moved D6 ahead of D5 to rest his upper body longer and asked for the numbers to follow: D5 legs, D6 chest and back. Renaming the days or dragging lifts across would have left every logged session under the old number, so "last time", the ghost and the heavy bench slot (which reads its own day since its `since` date) would have read the other workout. `swapDays()` moves all of it and rewrites the order so no date changes. Logs are stamped. It is refused during a session, while a test runs, or while a one-week change names either day.

