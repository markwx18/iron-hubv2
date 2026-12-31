# Iron Hub

Personal fitness tracking PWA. Single-file HTML app, deployed via GitHub Pages,
installed to home screen on iPhone and desktop.

Owner: Mark (18, training ~7 months, lean bulk, 5–6 days/week).
This app is used daily and mid-workout. Breaking it has a real cost — he loses a
session's data or gets bad prescriptions at the rack. Bias toward caution.

## How to read this file

**This file is the rules. The stories behind them are in `docs/HISTORY.md`.** That file is the
full text this one was cut from on 2026-11-11: every incident, every measured number, the whole
function map (2,469 lines). It was moved out because it cost about 68,000 tokens on every turn.

- A **bold lead phrase** here is the same phrase that opens its entry in HISTORY.md. Before you
  change an area, grep for it and read the entry: `grep -n "The split in force" docs/HISTORY.md`.
- A rule here with no story is still a rule. A story there never loosens a rule here.
- When a stage ships, add its rules here (short) and its story to HISTORY.md (as long as it needs).
  Do not let this file grow back: if a paragraph explains *why*, it belongs in HISTORY.md.

---

## The single-file constraint

**`iron_hub.html` is the entire application.** All HTML, CSS and JavaScript live in that one file,
on purpose: it deploys as a static file with zero build step, can be opened from disk or emailed,
and has no bundler, transpiler or `node_modules` at runtime.

**Do not** split it into modules, add a build step, introduce a framework, or create `src/`
directories. If a change seems to require any of that, stop and ask.

Everything else is dev-time or separate, and the app never loads any of it:
- `test_agents.js`: the test harness. `scripts/clock_run.js`: the suite on a moved clock.
- `scripts/sync_lab.js`: a fake gist and whole copies of the app as devices, for every sync test. No test talks to GitHub.
- `discord/`: a read-only Cloudflare Worker (`node discord/test_worker.js`, 0 failed). It goes live
  only after `npx wrangler deploy` from `discord/`.
- `pantry/`: the family pantry drop box, a Cloudflare Pages project (`node pantry/test_worker.js`).
  The app only fetches `FAM_DROP_URL`.
- `clock/`: the server runner's alarm clock, a Cloudflare Worker (`node clock/test_worker.js`). It
  only dispatches `.github/workflows/agents.yml`.
- `scripts/agents/run.js`: that workflow's runner. It loads `index.html` headless, so it is the
  app, not a copy of it. `scripts/whoop/`: the WHOOP relay. `scripts/gcal/`: the calendar script he deploys in his own Google account. `scripts/gist_restore.js`: recovery.

## Deploy workflow

1. Edit `iron_hub.html`
2. **Bump the build marker**, line ~10: `<meta name="ironhub-build" content="YYYY-MM-DD-vX">`.
   The in-app update checker compares it. V5 builds use a `v5` suffix (`2026-11-11-v5a`), V6 builds a `v6` suffix
   (`2026-12-13-v6a`).
3. Run the syntax check (below). Must pass.
4. Run the test suite (below). Must be fully green.
5. **Copy `iron_hub.html` over `index.html`.** They are byte-identical and both are committed.
   `index.html` is what GitHub Pages serves, so skipping this ships nothing.
6. Commit and push. GitHub Pages redeploys automatically.

There is **no service worker**, deliberately: every launch fetches the live file, so updates land
on the next open. Do not add one "for offline support"; it would break auto-updating.

## Checks before every commit

**Syntax check** (both blocks must print OK; trust acorn's line and column, not a bracket counter):

```bash
node -e "
const acorn=require('acorn'), fs=require('fs');
const html=fs.readFileSync('iron_hub.html','utf8');
const scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
scripts.forEach((s,i)=>{ try{ acorn.parse(s,{ecmaVersion:2022}); console.log('block '+i+': OK'); }
catch(e){ console.log('block '+i+' ERROR:', e.message, JSON.stringify(e.loc)); } });
"
```

**The engine replay:** `node scripts/engine_replay.js --state <his state>.json --on engine2` (one build, a switch off
against on) or `--a old.html --b iron_hub.html` (two builds). It replays every logged session with only the history
before it, lists each prescription that differs, and exits 1 if B is ever heavier than A. The state file is his
data: never committed. `--allow-heavier` lists every heavier prescription as its own table and exits 0 (an engine that
threw is still 1). Use it only for a rule he has chosen that is heavier on purpose (the V6 strength rules), and put the
whole list in front of him before the switch goes on. It is never the way to get a red replay to pass.

**Test suite:** `node test_agents.js`. Currently 8331 assertions, about 3 minutes. Must be
`0 failed`. A red suite is never shipped.

**The suite on a moved clock:** `node scripts/clock_run.js` (the V5 dates, three at a time, about
5 minutes), or name instants: `node scripts/clock_run.js 2026-12-28T07:30`. It honours
`IRONHUB_HTML`, so a mutant can be run on a moved clock too.

Tests must not depend on the day the suite is run. Name a day key (`"D1"`), never assume today is
a training day. The clock traps found so far: a stubbed `todayKey()` beside the real clock; a time
of day (a fixture "today at 6:16 AM" is newer than now before 6:16); the 25-hour day DST ends; an
end date (an arc that is over says nothing); a step that takes a fixture session out by its weekday and never puts it
back; a date from last year, which is shown with its year in January.

Setup (once): `npm install acorn jsdom@29.1.1` (the version `agents.yml` pins; a newer one behaves differently around focus and
computed styles). The committed files are LF (checked 2026-12-11; this line used to say CRLF, and
a mutant's `\r\n` anchors then matched nothing). Check what the file holds before anchoring a patch on a line break.

## Testing bar

The standard is higher than "the tests pass."

- **A test must fail without the fix.** Use a *mutant*: copy the app, undo one rule in the copy,
  run `IRONHUB_HTML=/tmp/mutant.html node test_agents.js`, and see the test go red. Two traps
  produce a mutant that wrongly passes: an anchor string that matched an earlier, unrelated
  occurrence (check the mutation landed exactly once), and a fixture too clean to tell the
  branches apart (a perfectly linear series has no variance). Fixtures need real messiness, from
  fixed offsets, never randomness.
- **Assert behavior, not absence of exceptions.** A composer that renders and a Send button that
  works are different claims.
- **jsdom cannot see layout** (`scrollHeight`, `offsetWidth` are 0). Assert which branch was taken
  and say so in a comment. Layout is checked in a real browser: serve the working copy on port
  8731, seed `localStorage['ironhub:v1']`, and measure narrow widths in an offscreen div of fixed
  width with `column-count:1`. Check 393px and 320px.
- His live data is at `https://markwx18.github.io/iron-hubv2/`. Reading `localStorage['ironhub:v1']`
  there is the fastest way to check a bug report against his state before changing anything.
- **Clean up synthetic data.** Tests that push into `S.logs` or `S.split` filter it back out.
- **A change to what the engine prescribes needs a replay** over his real sessions first, old build
  against new, with only the history before each session.

---

## The bug class that keeps recurring: stale references across `await`

`applyPulled()` replaces the global `S` **wholesale** when a sync lands. A reference captured
before an `await` is orphaned afterward, and writes through it are silently discarded.

```js
// WRONG                                  // RIGHT: re-resolve after every await
const a = agState();                      await callClaudeWithTools(...);
await callClaudeWithTools(...);           agState().lastRun = todayKey();
a.lastRun = todayKey();
```

Some writes surviving and others not is the fingerprint. Anything an agent call needs afterwards
(which lifts were asked about, whether a key was offered) is taken *before* the await, and the
result is written into the state that exists *after* it. The suite swaps `S` mid-reply to prove it.

## The other sync trap: `save(false)` and the `changedAt` watermark

- **A user action must `save()`** (touch and push). Anything saved with `save(false)` can be
  reverted by the next background pull. Boot-time work stays on `save(false)`: bumping `changedAt`
  at boot makes `autoPullOnLoad()` skip its pull and push stale state over newer data.
- **A new `meta` field is a migration, because `load()` does not migrate `meta`.** `load()` merges
  one level deep, so a stored nested object is taken whole and a field added later is *absent*,
  not at its default. Do not add fields to `meta`. Gate on a field being genuinely present.
  The same holds for any nested object: see `ovOn()`.
- **A push must not overwrite what this device has not read.** `syncPush()` runs
  `syncReconcileBeforePush()` first: one GET, a second merge with `pushedAt` as the cutoff, and no
  push at all if the gist cannot be read. "Not applied" is asked of `syncSeenAt()`, never of
  `changedAt`.
- **A push that lands late repairs what it covered** (2026-12-05). The check and the PATCH are two requests, and a
  PATCH in flight as a PC sleeps lands hours later. After the PATCH, `syncOverwrote()` compares the revision GitHub
  says it replaced (`history[1]`) with the one the check read (`_pushBasis`); if they differ,
  `syncRecoverOverwritten()` reads that revision back, puts back every history row the checked revision did not hold
  (`mergeHistoryWhere()`), and pushes once more. **Judged by which revision held a row, never by its stamp**: a
  stamp says when a row was written, not when it reached the gist.
- **A pull keeps what this device never uploaded**: `applyPulled()`'s cutoff is the older of the snapshot and this
  device's `pushedAt`, the same rule the reconcile uses. A row older than both was deleted elsewhere and stays deleted.
- History collections are `SYNC_HISTORY` (unioned by key, per collection). Everything else in `S`
  is replaced whole on a pull; `S.agents` has its own merge in `applyPulled()`. A record that must
  not be lost to a pull is a history row, immutable, with its verdict computed when read.
- Recovery is `scripts/gist_restore.js` (`list` / `show` / `restore`). A gist keeps every revision.

---

## Where things are

The full map, one row per feature with every function, is HISTORY.md's "Architecture map".

| Area | Start from |
|---|---|
| State and sync | `S`, `load()`, `save()`, `DEFAULT_STATE`, `SYNC_HISTORY`, `applyPulled()`, `syncPush()`, `REMOVED_STATE_KEYS` |
| Plain words for a failure (V7) | `sayErr()` (the one formatter), `SAY_KINDS`, `sayCause()`, `sayText()`, `sayHTML()`, `sayFold()`, `saySync()`, `sayStored()`; `docs/V7_STYLE.md` |
| Sync hardening (V7) | deletes `tombAdd()`, `tombRowOk()`, `tombIndex()`, `tombHit()`, `tombSweep()`, `TOMB_KEEP`; a restore `tombRestore()`, `tombPast()`; one upload `syncPush()` (the gate), `syncPushOnce()`, `_pushFlight`; storage `storeWrite()`, `storeFailing()`, `syncStoreText()`; the marks `syncSeenSet()`, `syncBaseSet()`, `syncMarksKept()`, `syncMarksBack()`; replaced changes `SYNC_PARTS`, `SYNC_EDIT_ROWS`, `syncBaseNow()`, `syncBaseSeed()`, `syncReplFind()`, `syncReplNotes()`; `scripts/sync_lab.js` |
| V5 switches | `OV`, `ovOn()`, `ovDefault()`, `ovSet()`, `ovPaidWait()`, `ovCardHTML()` |
| Evidence | `EVIDENCE`, `evEntryOk()`, `evBuild()`, `evidenceFor()`, `evTagsFor()`, `agEvidenceBlock()`, `evCiteClean()`, `evCiteHTML()`, `evCheckHTML()` |
| Schedule | `currentDayKey()`, `scheduledDayFor()`, `schedPlainDayFor()`, `scheduleMode()`, `activeSplitObj()`, `mesoRotationDayFor()`; one-week changes `tsDayOn()`, `tsCheck()`, `tsAdd()`, `tsCancel()`, `tsUpcoming()` |
| Progression | `recommend()` and `classifyDecision()` (two trees, kept in step), `buildOneLiveExercise()`, `intraAdvice()` |
| Heavy slots | `slotScope()`, `histSlotDay()`, `_slotDayForce`, `historyFor(…, {slot:true})`, `dataFixAddSlots()` |
| The strength rules (V6) | `strRulesOn()`, `strMissRun()`, `strMissLeft()`, `strMissHint()`, `strAccOn()`, `strRangeTxt()`, `strPurposeLine()`, `strAheadLiftText()`, `STR_RAT_OLD`, `STR_MISS_RUN`, `STR_ACC_LO` / `STR_ACC_HI` |
| The projection at a rep range (V6) | `anEnsembleCardHTML()`, `AN_REPS`, `anRepsFor()`, `anEnsembleAtReps()` (a copy), `epleyW()`, `anRepsFarNote()` |
| Experiments | `EXP_TEMPLATES`, `expRunning()` (the one reader), `expFinish()` / `expFinishHTML()`, `expClash()`, `expCooling()`, `expValidate()`, `expStart()`, `expEnd()`, `expTick()`, `expOverlapNote()` |
| Volume heatmap (V6) | `volZones()` (the one read), `hmMusclesFor()`, `HM_FINE`, `hmWindow()`, `hmRecovery()`, `VZ_*`, `heatmapHTML()`; the sessions behind a muscle `hmDrivers()`, `hmTap()` |
| The cadence (V6) | `agRunNightOn()`, `agNightDue()`, `agNextCheck()`, `agNightOffNote()`, `agBriefDayOn()` |
| Rest nudge, hold check (V6) | `restOver()`, `restNudgeOn()`, `REST_OVER_*`; `holdGymDays()`, `holdNotifItems()`, `holdGo()` |
| Backup status (V6) | `syncHealth()` (the one reader), `syncNote()`, `syncNoteSet()`, `SYNC_FAIL_N` / `SYNC_FAIL_MS`, `syncNotifItems()` |
| Ops: health, limits (V7) | `opsNow()` (the one read of what is wrong), `OPS_KINDS`, `OPS_SOURCES`, `opsRuns()`; `healthCardHTML()`, `healthRows()`; `dvHealth()`, `dvActivity()`, `dvEvents()`, `dvDirectory()`, `dvOpsFit()`; the switch `autoOff()`, `autoNote()`, `_spendTap`; limits `spendStop()`, `spendDayCap()`, `spendDay()`, `spendDaySet()` |
| Why this weight, the calls over time (V6) | `whyRows()`, `whyOpen()`, `whyOpenLive()`, `rxLog()`, `rxLogHTML()` |
| Short on time, the fit (V6) | `fitPlan()` (pure), `liveFit()`, `liveFitHTML()`, `liveReindex()`, `FIT_MINS`, `FIT_MIN_LIFTS` |
| A trip (V7) | `tripOn()`, `cycleRestart()`, `cyclePin()`, `tripEndable()`, `tripEndEarly()`, `tripBackHTML()` |
| Training calendar (V6) | `calDays()` (the one list), `calICS()`, `gcalCfg()`, `gcalPush()`, `gcalNote()`, `gcalCardHTML()`; `scripts/gcal/training-calendar.gs` |
| Rep bands (V6) | `bandOn()`, `bandOf()`, `formRange()`, `bandLift()` / `bandEx()`, `bandFormPlan()`, `bandStep()`, `bandMark()`, `bandPrOk()`, `phaseRepTxt()`; `engHist()` |
| The engine's second pass | `engOn()`, `engPasses()`, `engPassPlan()`, `engSmallerStep()`, `engEarnReps()`, `engThinTop()`, `engDoubleCapped()`, `engStuck()`, `engRecord()`, `engUseStep()`, `engRecordRowsHTML()`, `engContextLine()`; `scripts/engine_replay.js` |
| Today's call | `dayCall()`, `callTier()`, `recoveryBaseline()`, `whoopResponse()`, `fatigueIndex()` |
| Live session | `renderLive()`, `liveRebuild()` (the one rebuild), `liveReindex()`, `liveSetToLog()`, `endLiveSession()`, `sessionMods()`, `liftLoad()` |
| LIVE under the Performance look (V7) | `pfRenderLive()`, `pfLvCard()`, `pfLvLabel()`, `pfLvTools()`, `pfLvSheetHTML()`, `pfLvRestHTML()`, `liveUndoSet()`, `liveDropSet()`, `pfLvWarm()`, `pfLvIdle()`, `pfSumHero()` |
| Documents, Search, quick forms (V7) | `PF_DOCS`, `PF_DOC_NUMS`, `pfDocFill()`, `PF_DOC_LISTS`, `pfDocs()`, `pfDocsSec()`; `pfFindIndex()`, `pfFind()`, `pfFindGo()`, `PF_FIND_CARDS`, `PF_FIND_SET`; `pfPanelOpen()`, `pfWeighForm()`, `pfNutForm()`, `pfQuickWeight()`, `pfQuickFood()`; `pfSideHTML()` |
| LIVE feedback | `lfbOn()`, `lfbGhostRef()`, `lfbGhostHTML()`, `lfbChipHTML()`, `lfbPrMerge()`, `lfbPlanToday()`, `lfbPlanAfter()`, `sessionScore()`, `lfbSummaryApply()`, `lfbStripHTML()`, `lfbCardHTML()`; the plates `livePlatesHTML()`, `plateSVG()`; the set just logged `liveSetPop()` |
| Bodyweight and intake | `bulkRate()`, `bulkBand()`, `calTarget()`, `calTargetOn()`, `nutTierCal()`, `nutTierPro()`; beside the rate (V7) `bwTrend()`, `bwRateWhy()`, `bulkIntake()`, `calRaiseBlock()`, `nutPart()`, `maintEst()`, `scripts/maint_replay.js` |
| Plateau watch | `plateauRisk()` (one row per lift), `pwIssue()`, `plateauCauses()`, `pwAsOf()`, `pwMainRows()` |
| Holds | `holdBlocks()`, `holdOn()`, `holdAdd()` / `holdCancel()`, `stdHeldBy()`, `holdContextLine()`, `holdCardHTML()`, `awayRun()`, `awayClean()` |
| Standards | `stdState()` (one row per pillar), `stdWalk()`, `stdHeldBy()`, `dayExcuse()`, `svJudgeable()`, `stdMotion()`, `stdCardHTML()`, `stdContextLine()` |
| Forecasts and records | `anFanProject()` / `anFanAt()`, `predTick()` / `predResolve()`, `fcRun()` / `fcResolve()` |
| Agents, nightly | `agRunAll()`, `agBaseContext()`, `intelSummary()`, `svSheet()`, `agIngest()`, `agLog()`; the message shape and its short (V7) `msgShapeRules()`, `msgShortSpec()`, `msgShort()`, `msgNums()`, `dvRunShort()`, `dvBrief()` |
| Agents, the queue | `agValidateFix()` = `agValidateFixShape()` then `agConflict()`, `agApprove()`, `agApplyFix()` |
| Agents, chat | `chatContext()`, `coachToolDefs()`, `coachValidateAction()`, `coachApplyProposal()`, `chatActionRules()`, `chatActionHandler()`, `chatSchedPreview()`, `chatCardKey()`, `chatSupersede()`, `chatApplyAllOk()`, `chatHistoryMsgs()`, `agChatHTML()`; marks and the meter `rmAdd()`, `rmActive()`, `rmCoverage()`, `rmContextLine()`; the web `webOn()`, `webToolDef()`, `webSources()` |
| Selector and swap trials | `selState()` (one row per lift), `selScore()`, `selCandidates()`, `swapTrialOn()`, `swtView()`, `baseSplitObj()`, `swtCheck()`, `swtStartMine()`, `swtTrials()`, `swtDecide()`, `agSwapNeeds()`, `selContextLine()` |
| Analysts and squads | `ANALYSTS`, `anlPass()` (the one read), `anlLeadStatus()`, `anlNums()`, `anlStrips()`, `anlSquadLine()`, `dosTargets()`, `hubSquadsHTML()` |
| Desk, watches, Plan of Record | `hubDeskHTML()`, `deskPlusTopHTML()`, `deskAnalystCards()`, `WATCH_SERIES`, `watchSpecOk()`, `watchList()`, `watchEval()`, `watchAdd()`, `watchOffers()`, `watchFiredLine()`, `PLAN_CHECKS`, `planRowOk()`, `planFor()`, `planCardHTML()` |
| Accountability | `planVerdict()`, `planScore()`, `planSuggest()`, `planSetMine()`, `planValidate()`, `wrOn()`, `wrPromptPart()`, `wrIngest()`, `planMemoryLine()`, `monthlyMaybe()`, `ordValidate()`, `ordNow()`, `ordContextLine()`, `MONTHLY_MODEL` |
| Agents, extras | roundtable `agRoundtable()`, Desk `agValidateDesk()`, questions `qaDue()`, diagnosis `pdTargets()`, letter `agWriteLetter()`, brief `agRunBrief()` |
| API | `aiSend()` (the one transport), `aiBody()`, `callClaudeWithData()`, `spendPreflight()`, `aiUsageNote()` |
| Server and schedulers | `agForegroundCheck()`, `runnerTick()`, `agMaybeAutoRun()`, `agMaybeMorningBrief()` |
| One read per tap (V7) | `readPass()`, `readMemo()`, `navGo()`; the readers `notifItemsRead()`, `plateauWatchRead()`, `stdStateRead()` |
| Screens | `renderHome()`, `renderOps()` (the Hub), `renderDesk()`, `renderSettings()`, `NAV_MODEL`, `NAV_LEGACY`, `showMainTab()` |
| Video letter | `VL_SCENES`, `vlNums()`, `vlLineOk()`, `vlSayClean()`, `vlScript()`, `vlPromptPart()`, `vlIngest()`, `vlLetters()`, `vlOpen()` / `vlPlayTap()` / `vlSpeak()`, `vlInboxItem()`, `vlLibHTML()` |
| Organization | `orgOn()`, `inboxItems()` / `inboxRaw()`, `inboxRowHTML()`, `inboxDo()`, `homeZonesHTML()`, `renderHubNow()` / `renderHubOut()` / `renderHubLib()`, `orgHubRepaint()`, `cbApply()`, `cbWatch()`, `uiDepth()` |
| One lift, several names (V6) | `exFamilyKey()`, `exSameLift()`, `exFamilyTrained()`, `exAcceptAdd()`, `exAliasNote()`, `agSharpNearAdd()`, `agSwapClash()`, `invInSplitAs()`, `EX_FAM_CHEST_FLY`, `EX_FAM_REF`; the editor's `exDupeKey()` |
| Folds and prefs | `subSection()`, `rawFold()`, `uiPref()`, `notifItems()` |
| The look and depth | `uiLook()`, `lookOn()`, `lookApply()`, `lookSet()`, `stdWordFor()`, `stdLightsTick()`, `stdCellsHTML()`, `alertRowsFor()`, `alertBandTick()`, `lookChromeTick()`, `sqLaneOrder()`, `lookGaugesHTML()`, `DEPTH_TAGS`, `depthTagApply()`, `techEvidenceHTML()` |
| Training weeks, rings, rest-day check-in (V6) | `stdDay()` (the one judge of a past day), `twWeeks()`, `twHTML()`; `stdRingFrac()`, `stdRingSVG()`, `stdRingWord()`; `restCheckinHTML()`, `rcPick()`, `rcToday()` |
| Opening a session (V6) | `logGo()` (from anywhere), `ckSession()`, `ckOpenHTML()` / `ckOpenGo()` |
| Charts | the chart kit: `ckText()`, `ckPath()`, `ckMarks()`, `ckW()`; `anFanChartSVG()`, `lineChart()` |

**Agent system:** four agents: ZULU (lead), CHARLIE (the supervisor: consistency and overall
recovery, the schedule and logistics, time in the gym, staying on track), DELTA (training), ECHO
(nutrition and bodyweight). Model `claude-sonnet-5`,
declared once as `AI_MODEL`. At 9 PM every other night (V6, `agNightDue()`) the three specialists run **in parallel**, each with
its own prompt and fix shapes, then ZULU runs on their output and writes the Daily Brief. Do not
add `cache_control` there: nothing could read the cache.

---

## Hard rules for the agent layer

**Agents never mutate state silently.** Every change a model suggests needs Mark to tap something.
The tap-to-apply paths are: the nightly queue (`agApprove()` re-runs `agValidateFix()`, then
`agApplyFix()`), every agent's chat cards (`coachValidateAction()` → `coachExecuteAction()`, each
agent only in its own lane), Investigation's Apply fix, the fatigue banner's Start deload, meso
split approval, and the Selector's two (starting a swap trial from its card, and Keep on a finished one). Do not add
another side path. If one is unavoidable, it gets the same checks.

**`agValidateFix()` is a security boundary.** It whitelists fix types, clamps ranges and rejects
anything malformed. Never loosen it to make a model's output "work": invalid output is discarded,
not coerced. New fix shapes extend `agValidateFixShape()` and `agConflict()`. What it enforces:
each agent raises only its own fix types (`AG_FIX_ALLOWED`); a `liftReset` has a ceiling
(`agResetCeiling()`); names are resolved (`exAcceptName()`); a rejected fix is not re-queued for
14 days; a well-formed fix can still collide (`agConflict()`: deloads, resets, flags, experiments,
sharp pain, **volume last** on a stalled grinding lift); a refusal names its reason.

- **Advisory-only proposals are not allowed in the queue.** No concrete `fix`, no request.
- **Prompt instructions are not enforcement.** Anything that must be true is validated in code.
- **Model-supplied exercise names must be resolved, never trusted** (`agResolveExName()`), and
  **a coaching note is not part of a name** (`exSplitNote()`).
- **One machine under two names is one lift** (V6, `exFamilyKey()`, `exSameLift()`): a name an agent may ADD goes
  through `exAcceptAdd()`, which takes his spelling of a family he trains. It only ever refuses more; see V6 below.
- **Read-only agent output still needs a validator** (`olValidateReport()`, `agValidateDesk()`,
  `agValidateDiagnosis()`, `fcValidate()`, `planValidate()`, `ordValidate()`): a bad night costs commentary, never content.
- **There is no write tool and there must never be one.** Data tools only read. A chat call only
  stages a card (at most `CHAT_CARDS_MAX`), and his tap checks it again.
- **A chat card says what it does, in the app's words** (2026-11-23, "Chat, the second pass"):
  - **A note is not a change.** `remember_note`'s card says it changes nothing in the app. A request the app can carry
    out is a card for that action, and each is the same writer as his own button: `train_day_today` is "Train anyway"
    (`S.overrideDay`, today only), `mark_session_not_counted` is the Log's tap (`logOffToggle()`).
  - **A schedule card carries the dates it produces** (`chatSchedPreview()`), on the card and in the tool result the
    model reads before it replies. `set_cycle_pattern` with `from_today` is turned onto the anchor in the validator; the
    anchor never moves. A change to named dates for up to a week is `set_temp_schedule` (below); beyond that there is still
    no one-off move for a future date.
  - **A newer card for the same thing replaces the older one still waiting** (`chatCardKey()`; `chatSupersede()` on the
    list as it is after the await). **Apply all only when every waiting card is about something different**
    (`chatApplyAllOk()`: alternatives are never applied together), each through `coachApplyProposal()`.
  - **An Undo of a synced history row is the opposite tap** (`CHAT_UNDO_TOGGLE`), never an old copy put back.
  - A chat message carries `at`; one from an earlier day reaches the model as `[said <date>]` (`chatSaidOn()`).
  - **A strength block ahead is in the prompt, and chat can put a lift on its days** (2026-12-08, "Strength week, the
    agents and chat"). `mesoEditBlock()` is the one reader (the first strength block not over, with the split Plan holds
    for it; it never makes a proposal); `mesoUpcomingBlockLine()` is the prompt section, absent when there is none and
    when the block is in force (agContext's ACTIVE line covers that). `set_block_lift` (DELTA and ZULU) is a card, his tap
    and `coachValidateAction()` again: a day of that block, a day keeps `MESO_STR_PER_DAY` lifts so a full day needs the
    lift it replaces, a lift sits on one day, the sharp-flag and experiment refusals of the permanent add. It writes
    that block's split only (never `S.split`, never a later block), undone through `meso`. A permanent tool never
    reaches S1-S3; a block-day write never goes through `activeSplitObj()`.
  - **A one-week change is a history row, not a date override** (2026-12-11, "Agents, the third pass"). `S.schedTemp` (key
    `t|`): immutable rows `{id, from, to, days:{date:day}}`, withdrawn by a `{cancel}` row, worked out when read
    (`tsActive()`); a row failing `tsRowOk()` is ignored, never repaired. It lies over the cycle or weekday map and under a
    strength block, inside `scheduledDayFor()`, so every reader agrees. `tsCheck()` is the one check (card and tap): at
    most `TS_MAX_SPAN` days first to last, `TS_MAX_AHEAD` days ahead, never past, trained, in a block, or today when
    "Train anyway" is set; refused, never clamped. **The cycle anchor and order never move**, so the order carries on after
    the last date and a swap names both dates. `set_temp_schedule` / `cancel_temp_schedule` are CHARLIE's and ZULU's; Undo
    is the opposite tap (`CHAT_UNDO_TOGGLE`). A lasting change keeps the one-week dates (`chatSchedDayWith()`).
  - **Live DELTA is the Hub's DELTA at the rack** (2026-12-11). `liveDeltaSend()` builds the same prompt as `agSendChat()`
    (`chatContext('delta')`, `chatActionRules()`) plus `liveDeltaContext()`, whose `liveDeltaPlanBlock()` lists every lift of
    the session with its prescription and the engine's reason (capped, `LIVE_PLAN_MAX`). It may stage only
    `LIVE_DELTA_ACTIONS`, enforced in `liveDeltaHandler()` and not only in what the model is shown; cards are the same cards,
    drawn in the panel, and `renderCoach()` repaints LIVE. It still never writes: his tap does.
  - **A mark on a reply is a history row, and the meter is worked out when read** (2026-12-11, "The advice pass").
    `S.replyMarks` (key `u|`): immutable `{id, at, agent, ref, kind, q, a, note?}`, kinds `wrong` and `unaware`, withdrawn by a
    `{cancel}` row; a row failing `rmRowOk()` is ignored. Only a stamped reply can be marked. `rmCoverage()` never stores a
    number and gives none under `RM_THIN` answers; "not marked" is never called right. `rmContextLine()` hands a coach only its
    own marks (newest `RM_PROMPT_N`, `RM_RECENT_DAYS`, capped), absent when none.
  - **The web lookup is the Hub chats only, behind a paid switch** (`OV.webLookup`, his choice 2026-12-11). Only
    `agSendChat()` and `sendChat()` pass `opts.web`; LIVE, the nightly run and the brief never do. It is the API's
    `web_search` server tool, read-only, `allowed_callers:['direct']` so `max_uses` (`WEB_MAX_USES`) holds across the whole
    reply, `allowed_domains` = `WEB_DOMAINS` (widening the list is a scope change: ask). A `pause_turn` goes back unchanged;
    search blocks are echoed byte for byte. Cited links are kept on the reply (`src`) and checked again when drawn. Searches
    are priced in `aiUsageCost()` (`AI_SEARCH_USD`). `webRules()`: never his data in a query, the app outranks a page.
  - **Today's lifts carry the engine's reason for DELTA and ZULU** (`agTodayWhyFn()`, capped): "why this weight" has an answer
    in the Hub as well as at the rack.
- **A chart or a check from a model is a spec, never numbers.** The app draws and measures from
  his data. A model never defines a measure outside the fixed set.
- **Schedule fixes are mode-gated in both directions**, and the cycle anchor date is never changed
  by a proposal.
- **The agents coach, and say how sure they are** (`agEvidenceRules()`, "HOW SURE TO SOUND"): no
  effect size or timeline the app has not computed; an observation is not a cause.
- **Each agent has its own voice** (`AG_VOICE`). No voice text says "You are <another agent>": the
  suite's stubs route on that phrase.
- **A section with nothing to say is absent**, so a quiet night's prompt is byte-identical. That is
  the cost guard, and the suite checks it. Every section is capped in characters.

**Sonnet 5 thinks adaptively, and thinking bills as output and counts against `max_tokens`.**
Never set `max_tokens` under 4000. Control spend with `output_config.effort`. `temperature`,
`top_p`, `top_k`, `budget_tokens` and assistant prefills return a 400; none are used.

**One transport, and it retries only what it can prove was never billed.** `aiSend()` is the only
place the app talks to the API. It has a timeout, streams (`stream:true` with
`thinking:{type:'adaptive', display:'summarized'}`: both are required, WebKit drops a silent
connection at 60 s), and retries only a `fetch()` that rejects before any response. Never widen
`agIsNetworkErr()`. Tool loops are bounded (`AI_TOOL_ROUNDS`).

- **Every reply's token usage is kept.** Pass a `route` in `opts` on any new call, or it lands
  under "Other".
- **There is a monthly cap and a daily limit, and both see every device** (`spendStop()`, asked by `spendPreflight()`).
  Automatic routes pause at either; anything he started asks first (`spendManualOk()`).
- **Paid pieces go on one at a time, a week apart on the spend ledger** (his rule, 2026-10-04).
  Check the usage card before the next.
- **A paid call's pre-pull pushes first** (`agConfirmGateThenRun()`), and anything both a device
  and the server could start goes through that gate.
- **A repaint must never be able to strand an in-flight flag.** Flags are released in `finally`,
  and every repaint inside a runner is inside the `try`.
- **A gate that declines must leave evidence** (`briefNote()`, a log line). A silent `return` was a
  three-day bug.
- **A `setInterval` is not a scheduler on iOS.** `agForegroundCheck()` is the single entry point
  (boot, `visibilitychange`, `online`), after the pull. New "when he next looks" work goes there.
- **The agents run on a server now, and the server is the app.** The boot does not run there, so a
  new server duty goes in `runnerTick()`. The pull must succeed first. The Actions log is public:
  print what was done, nothing of his data.

---

## Invariants: things that will silently break if undone

Each has an entry in HISTORY.md under the same bold phrase.

**Schedule, splits, deloads**
- **The split in force is not always `S.split`.** Resolve through `activeSplitObj()` (a strength block's split, or a
  swap trial's view); a writer asks `baseSplitObj()`; per-lift
  flags through `exSlotsFor()` (the split in force, else the permanent split).
- **A day's key files his history** (`swapDays()`, 2026-12-31, `v7zo`). Trading two days moves the lifts, the logged sessions' `day`, the
  weekday map, the cycle order and the warm-up steps together. A new store keyed by day goes in `swapDays()` too.
- **Generating a split is not scheduling it.** Blocks reach the calendar only through
  `mesoRotationDayFor()`. There are no date overrides (removed in V4); the one bounded exception is a one-week change (below).
- **A rest week on the plan schedules nothing** (`schedRestWeekOn()`, inside `scheduledDayFor()`): every date in a `rest` segment is
  REST, over the cycle or weekday map and under a one-week change. The anchor never moves, so the order carries on by date after it.
- **The deload in force is not always `S.deload`.** Ask `deloadWindow()` / `deloadActive()`.
- **A deload he ended early is over everywhere**: ask by date (`mesoDeloadOn()`, `mesoPhaseOn()`).
- **The fatigue norm is his usual training week**, so a deload week is not part of it.
- **Deload alerts can be off until a date** (`S.deloadQuiet`); `agDeloadBlock()` enforces it.
- A removed feature's keys go in `REMOVED_STATE_KEYS`. Check what else leaned on what you pull.

**The engine**
- `recommend()` and `classifyDecision()` are two trees kept in step. A caution only ever holds a
  weight: **a jump earned on grinders repeats once**, the spike guard, the two-set rule.
- **Today's call sets the plan automatically, inside hard bounds**: never heavier than the normal
  plan, never lighter than his last top weight minus one increment, never more than one set fewer.
  **Pre-workout strain sets a floor under the call.** After a step-back the middle bound is kept only with the V6
  strength rules on (a recover day then takes no second step); off, it steps twice, as it always did.
- **A reset holds `RESET_HOLD_SESSIONS` (2) sessions**, then hands back to the engine.
- **Strength mode off is stored as `'hyp'`,** never `null`.
- **A lift on two days reads its own slot** (heavy slots, 2026-11-21). A slot carries `since`; the ENGINE asks
  `historyFor(nm, {slot:true})` (`recommend()`, `classifyDecision()`, `lastSessionFor(nm, true)`). A log before `since`
  is everyone's, a later one belongs to the day trained, and a day that is not a slot of the lift (S1, home) is
  everyone's. Nothing else is scoped: the trend, PRs, `e1rmSeries()`, the plateau watch and the agents keep one name, and
  a lift with no dated slot reads as it always did. The slots arrive by `DATA_FIXES` `heavy-slots-2026-11-21`
  (`addSlots`); deleting one ends its scope. A slot of `STR_CEIL_SETS` sets or fewer has no back-off. The replay passes
  each session's day (`_slotDayForce`).
- A prescription is never rounded to the gear: an unloadable weight is named with both neighbours.

**What a record is**
- **A session records what it was**, and **`sessionMods(log)` is the one reader of all of it**.
- **Effort reads go through `effBucket()`**; a writer writes both `ef` and `e`; `liveSetToLog()` is
  the one set copy. Sets use `ts`; on a record `t` is the sync stamp.
- **A session he never ended is saved, not dropped** (`liveRecoverStale()`).
- **Bench Practice is load, never strength**: its own collection `S.practice`, never `S.logs`.
- **A sleep log is not a check-in** (`rdComplete()`).
- **A weigh-in is checked before it is believed** (`addWeight()`).
- **A correction to logged history runs once, and only on a current state** (`DATA_FIXES`; a new
  entry with a new id, never an edited one).
- After-session answers live in `S.sessionMeta`, never on the log (it may already be pushed).
- **A session he marks "doesn't count" is load, never strength** (`logOff()`, `{off:{at}}` in `S.sessionMeta`, the Log
  row's tap `logOffToggle()`). It still counts as a day trained, for volume and fatigue, the streak and the Standards. No
  target, trend, chart, PR, plateau read, prediction, experiment, forecast or engine record reads it: `historyFor()`,
  `e1rmSeries()`, `sessionMods()` (`m.off`), `pwExcludeWhy()` and the PR readers skip it. A new strength reader that
  walks `S.logs` must skip `logOff(l)` too. The agents see it labelled NOT COUNTED.
- **Photos never go in `S`.** State holds an index; the blobs are in their own gist.

**One source for each number**
- **One bodyweight rate, and one set of bands**: `bulkRate()` / `bulkBand()`. Do not add a fifth.
- **The rate is fitted over finished Monday-Sunday weeks with `BW_MIN_WEIGHS` (4) weigh-ins** (`bwRateWeeks()`, 2026-12-21),
  and is shown with the Sunday it runs to (`bwThrough()`). `cur` is still the newest weekly average. **No rate is never a
  rate of 0.** `bwEarlyLine()` (the last 14 daily weigh-ins) goes to ECHO only, labelled, never to a card or a verdict.
- **One intake target, and nothing hardcodes it**: `calTarget()` / `proTarget()`, judged only by
  `nutTierCal()` / `nutTierPro()`.
- **The plateau watch is on the device, free, never stored, and ONE result**: `plateauRisk()`.
  Colour follows confidence; a stall reads "holding", never "stalled".
- One grind-share measure (`liftHardShare()`), one "how hard did it feel" path (`feltVsPlan()`),
  one projection core (`anFanProject()`), one muscle-map source (`bmViewerData()`).

**Computed when read, never stored**
- Track records (`agOutcome()`), the prediction record (`predResolve()`), forecasts
  (`fcResolve()`), experiments' results, the recap, notifications, the plateau watch. A stored
  verdict would lose to an older snapshot.
- **The agents get a computed summary, not raw arithmetic to redo** (`intelSummary()`), and
  **the summary states facts, never a pick**.
- **Experiments are proposed by the agents and measured by the app**: fixed templates only.
- **Forecasts and insights are descriptive, and they say so.** Never "proven".
- **The Sunday check-in is notes only.** Nothing in it changes a future date.

**The outside world**
- **WHOOP comes in, never out.** Data not dated today is absent. **The WHOOP history is history,
  never today.** **Dated today is not the same as final** (`whoopProvisional()`).
- **The WHOOP relay's cron is not a schedule, it is a lottery**; the app dispatches. A classic
  token needs the full `repo` scope. Whether a token can dispatch is a per-device fact, kept in
  its own `localStorage` key, never in `S`.
- **The relay merges, it does not clobber.** A relay that cannot read its token store fails loudly.
- **Discord is a window, not a door.** The Worker only reads; `discordView()` builds its file from
  the app's own functions, and it must never cost a sync.
- **The Workout Schedule Doc is gone** (his call, 2026-12-13, `v6i`): the training calendar replaced it. `RETIRED_SETTINGS`
  clears its link and secret at boot and keeps them out of every push and backup; keep that list.
- **The Fuel Planner is on-device, and its food list is not state.** `FOOD_DB` ids are never
  renamed or reused. `S.fuel` holds preferences, not history.
- **The family pantry check**: everything in a link is untrusted (`famValid()`), the boot never
  runs on their page, and the drop box is on `pages.dev` because his home network blocks
  `workers.dev`.
- Per-device facts (usage log, relay verdict, UI prefs, chat undo, the brief trail) live in their
  own `localStorage` keys, never in `S`.

---

## UI conventions

Design language: **"Forge × Ember"**. Saira Condensed caps, industrial amber, big tabular numbers,
a warm brown-black ground, rounded cards separated by shade. Layout is the A × C "Ember HUD".

| Token | Value | Use |
|---|---|---|
| `--base` / `--panel` / `--panel2` | `#16110E` / `#201915` / `#2A211B` | ground, card, raised element |
| `--amber` | `#F28A3A` | the one accent, DELTA |
| `--cyan` | `#54C2A4` | CHARLIE, positive trend (same value as `--good`) |
| `--good` / `--warn` / `--bad` | `#54C2A4` / `#E9B44C` / `#D2476B` | status, always with a word or icon |
| `--violet` | `#B79BFF` | ECHO, strength mode |
| ZULU | `#dfae36` | lead agent |
| `--text` / `--muted` / `--dim` | `#F4EADF` / `#BCAB9B` / `#978779` | ink, three levels |

Type: `--disp` Saira Condensed, `--body` Figtree, `--mono` IBM Plex Mono only for tabular data.
`--r-card` 18px, `--r-ctl` 12px.

That table is the old look. A second look, **Command Deck in Gunmetal**, ships behind a per-device pref (V5 stage 10,
below): the same token names with other values, scoped under `html[data-look="gunmetal"]`.

- Use CSS variables, never hardcoded hex, in new UI. Colour always comes with a word or icon.
- **`--bad` is deliberately not the old red.** Re-run the colour-blindness check before moving it
  or the accent. **The day colours were deliberately left alone.** The 3D muscle model keeps its
  colours (`BM_C`), and the 2D map matches it.
- **Never repaint under the user's hands.** No re-render while an input has focus or a LIVE session
  is active. A new LIVE text input goes in `LIVE_KEEP_INPUTS`.
- **Card open-state must not live on the DOM node.** The active tab is regenerated every 30 s.
  Open state, drafts and filters are module-scoped; a remembered fold is `subSection(…, {pref})`.
- **A fold must never hide a failure.** A failure state shows in the folded summary too.
- **Folds nest, so fold CSS uses child selectors** (`.sub.open > .sub-body`). A descendant selector holds inner folds open.
- **A tap reads the bell's list, the plateau watch and today's Standards once** (`readPass()`, `readMemo()`, `v7zg`). The passes are
  `setMode()`, `showMainTab()`, `navRenderSub()`, `renderNotif()`, `rerenderActive()` and `navGo()`; a tab button calls `navGo(id)`, never
  `setMode('review');showMainTab(id)`. A kept read is a copy, keyed on `S`, `S.logs` and the day (an as-of read swaps one), emptied by
  `save()`, gone when the outer pass ends. A new heavy read that a repaint asks many times goes through `readMemo()` the same way.
- **Only a focused input holds back a repaint**, never a focused button: an answered request must leave on the first tap
  (`agDecidedRepaint()`, `orgHubRepaint()`).
- **Mobile is the primary target.** iPhone, one-handed, mid-set. Check 393px and 320px.
- **Charts go through the chart kit**, drawn at the width they are shown at (`ckW()`). Marks come
  only from real events (`ckEventMarks()`), never from a model.
- **Navigation is four groups plus Live.** Sections keep their ids. `NAV_LEGACY` maps every
  section to its group and view, a view can merge sections through `show[]`, and every repaint
  goes through `navRenderSub()`. The suite checks each section is reachable from exactly one group. Under the Performance look it is five tabs (V7, below), and the same checks run on both sets.
- Motion happens on navigation only, and respects `prefers-reduced-motion`.
- **Today only reads.** Rendering it leaves `S` byte-identical (`todayKeyLifts()`).
- Raw data goes last, in a fold (`rawFold()`).
- Wording: waiting proposals are **requests**, never ideas. Nothing is called a "Mission".
- **Muscle map: 2D on LIVE, 3D on Progress.** LIVE's front door never waits on a CDN or a GPU.
- A restyle keeps every element id and handler. LIVE's are listed in HISTORY.md ("V4 stage 4").

## Style notes

- Comments explain *why*, especially for non-obvious guards. Keep the ones that name a bug.
- **Anchor short keyword tokens in name-matching regexes** with `\b` (`/lat/` matched "P**lat**e").
- Match the surrounding code style. Prefer editing existing functions over adding parallel ones.
- `esc()` all user or model text going into HTML.
- A string inside an `onclick="f('...')"` goes through `jsq()`, never `esc()`. Better: pass it in a
  `data-` attribute.
- The file mixes `\u` escapes and raw UTF-8. Grep the exact line before matching on it.

---

## When to stop and ask

- The change seems to need a build step, framework, or extra runtime file
- The change would let an agent write state outside the tap-to-apply paths above
- The change would loosen `agValidateFix()`
- A test can't be made to fail without the fix (the test is wrong, or the fix isn't doing what you
  think)
- Anything touching health, injury, or nutrition guidance where being wrong could affect his
  actual training or wellbeing

## Cost and safety guardrails for autonomous decisions

Most unspecified details (component structure, styling, minor UX choices) don't need approval.
Use good judgment and proceed.

But never silently pick the more expensive or more permissive option for these. Stop and flag the
tradeoff in plain terms before writing code:
- Any change to which model powers the in-app agents, or whether they run as one combined call vs.
  separate calls (real, differing ongoing API cost)
- Any change to what tools/data the agents can access (e.g. web search, scope beyond
  fitness/training)
- Any change letting an agent write state outside the existing tap-to-apply paths
- Any new backend infrastructure where none existed before

---

## V5 (in progress, started 2026-11-11)

The spec is `Claude outputs/IRON_HUB_V5_PLAN.md`. The existing "V4" entries describe the previous
generation and stay as they are. His choices on 2026-11-11: build as fast as is safe; mockups
early; a red Standard is free (the card is computed, and ZULU leads the next brief with it; there
is no paid same-day call and no midday clock slot); strict mode has sick and exam holds, "plan in
motion", and a fast-gain amber.

**Every V5 stage sits behind a switch** (`OV`, `S.overhaul`).
- Ask `ovOn(key)`. Never read `S.overhaul`: it holds only what he changed, and the defaults live in
  code, because `load()` would hand back a stored object without any switch added later.
- A free part defaults on (unless its row has `hold:true`), a paid part off. An unknown key is off, so a typo cannot start a paid
  route. `ovSet()` is his tap and a `save()`; the server reads the same switches from the gist.
- Turning a paid part on asks first and names his week-apart rule when it is early
  (`ovPaidWait()`); turning anything off never asks. A stage registers its row in `OV` when it
  ships.

**Rules every stage follows**
- New history is a `SYNC_HISTORY` collection with immutable rows and its own key prefix. Taken:
  `w n r l p x b m q f v k $ g y h s a o j t u d`.
- Anything an analyst shows is worked out when read, never stored and never posted to the Desk.
- A stage ends with: acorn, the suite at 0 failed, a mutant per new rule, `scripts/clock_run.js`,
  the build marker, the copy to `index.html`, this file and `UPDATE_LOG.md`, a commit and a
  `v5-stage-N` tag.

**Stage 1, Standards** (`ovOn('standards')`, free)
- **The Standards are computed when read, on the device, free, and ONE result**: `stdState()`. The card, the top-bar
  mark, the bell, the agents' line and the brief's lead all read it. Never stored, never model-written; a consequence
  line is arithmetic on his numbers.
- **A level is carried, not windowed** (`stdWalk()`): exit clears, an entry raises, anything else holds. Only its exit
  condition clears a red, and there is no dismiss.
- **No data is never red, and never a clean bill.** Thin data, or a pillar that throws, reads `nodata`.
- **Bulk pace is expressed through `bulkRate(2, sunday)` and `bulkBand()`, with no new band.** Completed weeks only.
- **A reason is his tap and an immutable row** (`S.dayReasons`, `stdReasonSet()`, a `save()`). For Showing up the day
  was not a miss; on any other pillar it is a note and never changes a level.
- `dayExcuse()` is the one answer to "was that a miss" for the Standards, `svSheet()` and the streak. **A day before
  the cycle's anchor cannot be a miss** (`svJudgeable()`). **A day trained on a rest day within two days was made up.**
- **Lifts reads the watch's main rows** (`pwMainRows()`, the chips' own list). **Plan in motion stops the escalation,
  not the red** (`stdMotion()`, `stdStrictRows()`).
- A quiet Standard adds nothing to any prompt (`stdContextLine()`, `stdStrictLine()`, `stdBriefLine()` are empty).
- **The brief records what was red when it was written** (`brief.std`, read before the await). Gate on the field.
- **Today reads the Standards once a repaint**; `_stdPass` never outlives `renderNotif()`.
- The thresholds are named constants (`STD_*`); `stdHeldBy()` is the hook holds fill.

**Stage 2, Holds** (`ovOn('holds')`, free; the trip plan is `ovOn('awayPlan')`, paid, off)
- **A hold block is read-only context.** `S.holds` (key `h|`): immutable rows, and removing one is a cancel row. What is
  in force is `holdBlocks()`, worked out when read; a row that fails `holdRowOk()` is ignored, never repaired.
  Sick and exam blocks move no day, and nothing here brings date overrides back.
- **A trip pauses the plan** (his call, 2026-12-31, `v7zm`; `tripOn()`, `cycleRestart()`). Every date in a trip is REST, gym there
  or not, over a strength block, a rest week and the order; only a one-week change he tapped wins. The day after it the cycle starts
  again at D1. Worked out when read: removing the trip restores the old order and the anchor never moves. A start date set after
  the trip wins. **Every writer of the cycle order calls `cyclePin()` before it writes** (a start date: `cyclePin(true)`), or an edit
  after a trip shifts which day today is. Ask `cyclePosition(date, len)` for a place in the pattern, never `daysBetween(anchor, …)`.
  "I’m back" (`tripEndEarly()`, `v7zn`, offered from a trip's second day) cancels the block and writes one ending yesterday. A screen that says "Rest day" asks `restName()`. Weekday mode has no order to restart. The app suggests no make-up sessions.
- **A day in a block is not a miss**, through `dayExcuse()` (so `svSheet()`, the streak and Showing up agree), and it
  holds whatever the Standards switch says. A session trained inside a block still counts.
- **A hold freezes a Standard, it never clears one** (`stdHeldBy()`): the block's days plus `HOLD_AFTER_DAYS`. A trip
  holds Showing up and Bulk pace; sick and exams also Intake; Lifts and Recovery are never held. A miss in the days
  after a block is still a miss and shows when the hold lifts.
- A block far off adds nothing to any prompt (`holdContextLine()`, within `HOLD_SOON_DAYS`). His note is quoted as data.
- **The trip plan is one call per block, only by his tap** (`awayPlanSubmit()` → `awayRun()`, route `awayplan`, modelled
  on `wpRun()`): asked through `spendManualOk()`, input saved before the call, re-resolved after the await, closed by
  any reply that came back. Its changes are ordinary requests through `wpFilterProposals()` and `agValidateFix()`.
- **Nothing states what a break costs.** The prompt names the app's defaults as defaults, not research, and
  `awayClean()` drops any line that claims a loss or puts a percentage on it. Do not loosen `AWAY_CLAIM_RE` to keep a line.
- The limits are named constants (`HOLD_*`). The form's draft is module-scoped (`holdDraft`), read before any repaint.

**Stage 3, Evidence** (`ovOn('evidence')`, free but held off; in prompts `ovOn('evidencePrompts')`, paid, off)
- **`hold:true` on a free `OV` row means off until he turns it on** (`ovDefault()`), and turning it on asks. Use it
  for anything free that he must look at first. The Evidence Library is training and nutrition guidance: it stays off
  his screen and out of every prompt until he has spot-checked ten entries (`EVD_CHECK_FIRST`, listed in Settings).
- **`EVIDENCE` is a checked constant.** `evBuild()` keeps only rows that pass `evEntryOk()`; a failing row is dropped,
  never repaired. An entry is what ONE source reports (`finding`), its `strength`, and `means`, the app's inference.
- **The inference is always labelled as the app's, never the paper's claim**, in a prompt (`evLine()`) and on a card
  (`evEntryHTML()`). Every `means` opens with `EVD_MEANS_LEAD`, and the schema checks it.
- **A cite is a list of ids and nothing else.** `evCiteClean()` keeps exact ids that exist, at most `EVD_CITE_MAX`, and
  only with the library on; it is absent from a record otherwise. The chip, link and text are drawn from the constant
  (`evCiteHTML()`), never from a model. No cite reads "coach's judgement". A cite never helps a fix pass.
- **Evidence in the nightly prompts needs both switches** (`evPromptsOn()`, `agEvidenceBlock()`); with either off every
  prompt is byte-identical. Chat gets none. The trip plan gets the `break` shelf whenever the library is on.
- `evidenceFor(tags, max, day)` is pure: situation tags first (`evTagsFor()`), one entry per tag in turn, capped at
  `EVD_MAX_CHARS`, rotated by the day. The names are `EVD_*` because `EV_*` belongs to the events.
- A refresh of the library is a Code session that opens each source; never add an entry from memory.

**Stage 4, Analysts** (`ovOn('analysts')`, free; `ovOn('squadPrompts')` and `ovOn('dossiers')`, paid, off)
- **An analyst is a pure function, not an agent** (`ANALYSTS`, eight; the callsigns are placeholders and nothing keys
  on `name`). No call, no prompt, no chat, no fix types: `agFixAllowedFor()` refuses an analyst's id. Only leads propose.
- **The readings are worked out when read, and ONE result**: `anlPass()` / `anlState()`. Never stored, never posted to
  the Desk.
- **A pillar analyst takes its level from `stdState()` and nowhere else** (`anlFromPillar()`), so a tile cannot
  disagree with the Standards card. FOXTROT has no pillar (amber at most, and only with `FOX_FLAGS`); INDIA reads the
  Selector (`anlIndia()`, stage 5; off, it lists and judges nothing); KILO only reports.
- **A broken analyst reads `nodata`**, and so does a level that does not exist. No data is never clear:
  `anlLeadStatus()` says clear only when an analyst could actually read.
- **A lead's status is the worst in its squad** (ZULU: across every squad, `ANL_ZULU_ROLLUP`).
- **A status is a colour, an icon and a short reason. It never names its level** (his pick, 2026-11-12:
  "Everywhere"). A new status word has to pass the suite's level-name check.
- **FOXTROT lists the moves and judges nothing** (`FOX_FLAGS` is false). On his history a volume flag read amber on
  46 to 67 of 88 days, so it has no level, no strip, and never reaches a prompt. Replay before turning it on.
- **FOXTROT reads one full rotation before the day** (`anlFoxDays()`; never today, whose session may not have happened
  yet) against his ordinary weeks: a deload week and held days are neither read nor part of his usual (`FOX_*`).
- **The 14-day strips are as-of and memoised** (`anlStrips()`, `anlStripKey()`). Anything new that can move a level
  goes in the key. Today's cell is the live reading and is never kept.
- **Squad readings in a prompt are a paid switch** (`anlSquadLine()`): the lead's own squad, flagged readings only,
  capped at `ANL_PROMPT_MAX`, nightly only. Off, or with nothing flagged, every prompt is byte-identical.
- **Lift dossiers are a paid key inside DELTA's existing call** (`dosTargets()`, `agValidateDossiers()`): main lifts
  only, at most `DOS_MAX` a night, one lift once in `DOS_QUIET_DAYS`, never a lift being diagnosed that night, asked
  before the await. `S.agents.dossiers` is merged per lift in `applyPulled()`. The diagnosis stays last in the prompt.
- **The Hub's Agents view is four lanes while the switch is on** (`hubSquadsHTML()`). Off, or if the lanes throw, the
  map is drawn (`hubMapHTML()`). Lane and tile open-state is module-scoped (`sqLaneOpen`, `sqTileOpen`), and a tile
  tap keeps a half-typed chat message (`sqRepaint()`). **A lane is a `<div>`, never a `<section>`**: the app hides
  every section that is not the active tab.
- Not built yet: the List and Week views, the Wire, tension markers, lit lines, the Plan of Record bar.

**Stage 5, Selector** (`ovOn('selector')`, free; DELTA's swap key is `ovOn('swapKey')`, paid, off)
- **The fit score is worked out when read, on the device, free, and ONE result**: `selState()`, a row per lift in the
  split in force. Fit is 100 less a penalty row for each thing the app can see (`SEL_W`: a stall on the watch, noise,
  hard sets, pain, sets left out, a same-day duplicate), and every penalty is a row on screen. Never stored, never
  model-written. A score that throws reads "too few sessions": never a mark, never a clean bill.
- **The Hub reads the Selector once a repaint** (`_selPass` never outlives `renderOps()`), and **a past day is never
  read from the pass** (`selCompute()`, through `pwAsOf()`).
- **The cut-offs came from a replay** (`SEL_KEEP`, `SEL_TRIAL`, `SEL_NOISE_*`). Replay before moving one. INDIA is
  amber at most, only for a marked lift, and takes its level from `selState().lvl` and nowhere else.
- **Bench and squat are never swapped by an agent and never put on trial** (`selProtected()`): watch only, in the score,
  in `swtCheck()` and in `agSwapNeeds()`.
- **A marked lift can be held at watch**, and the row says why: a reset in progress, something already being tried
  (`stdMotion()`), its muscle group flat too, a bodyweight lift, a strength block, no candidate. **A lift flagged sore
  or worse is never a clean keep**; a sharp flag reads swap allowed, and is offered no trial.
- **A swap trial is a third split in force.** While `swapTrialOn()`, `activeSplitObj()` returns a view (`swtView()`):
  the stand-in takes the slot on every day that holds the lift and keeps only the slot's set count. **`S.split` is never
  edited by a trial**; ending one is the view no longer being built. A strength block's own split is never overlaid.
- **A writer, and "is a block running?", ask `baseSplitObj()`**, never `activeSplitObj()`: the view is a copy, and a
  write into a copy is lost.
- **A trial is the experiment template `swapTrial`**, so every experiment rule holds. `sel:true` keeps it out of the
  chat tool's enum and the ordinary menu line. The first session is the starting point (counted, never scored); the
  rest are progress against the old lift's line (`swtScore()`), never pounds against pounds.
- **A trial starts only by his tap**: the Selector card (`swtStartMine()`), or approving DELTA's request. `swtCheck()`
  is the one check for both; from an agent it also needs the paid switch, a lift INDIA marks, and one of the app's own
  candidates (`selCandidates()`). Never offer a button `swtCheck()` would refuse: the row says why instead.
- **`S.swapTrials` (key `s|`) holds a finished trial and his answer as immutable rows**; the result is worked out
  from the logs when read (`swtTrials()`), and a row that fails `swtRowOk()` is ignored. The card asks keep or go
  back for `SWT_DECIDE_DAYS`; the old lift is back on its day meanwhile. Keep goes through `agValidateFixShape()`.
- **A permanent swap from an agent needs grounds** (`agConflict()` → `agSwapNeeds()`): a finished trial that favoured
  that lift and that he did not turn down, a pain flag (sore or worse), or the lift left out of 3 of its last 4
  sessions. Off with the Selector switch. Chat's own swap card and his edits to the split are untouched.
- **DELTA's block and template line are a paid switch** (`selContextLine()`, `selMenuLine()`): DELTA only, only when a
  trial could start tonight and INDIA marks a lift that has candidates, capped at `SEL_PROMPT_MAX`. Otherwise every
  prompt is byte-identical.
- **A trial result leans toward the new lift, and says so** (`SWT_LEAN`). Never "proven".

**Stage 6, Desk** (`ovOn('deskPlus')` and `ovOn('planRecord')`, free; the coaches' watch key is `ovOn('watchKey')`, paid, off)
- **An analyst's card on the Desk is derived when the Desk is drawn** (`deskAnalystCards()`, from `anlPass()` and the
  strips): a flagged reading, or a level that changed inside the strip. Never stored, never posted to `S.agents.desk`.
- **A watch is a spec the app measures, and whether it fired is worked out when read** (`watchEval()`, `watchList()`).
  `S.watches` (key `a|`) holds immutable rows: a watch, `{cancel}` removing one, `{no}` turning an offer down. A row that
  fails `watchRowOk()` is ignored, never repaired. Nothing about a firing is stored.
- **`watchSpecOk()` is the one shape check**, for a stored row, his form and a coach's offer: a series from
  `WATCH_SERIES`, `below` or `above`, a threshold inside the series' range, a whole `within` from 1 to
  `WATCH_WITHIN_MAX`. Out of range is refused, never clamped. A model's lift is resolved first (`watchSpecFrom()`).
- **A watch never fires on history**: only readings dated on or after the day it was made count. A week is a completed
  Monday-to-Sunday week, today's intake log is not a reading, a deload session is not a reading, WHOOP is its history.
- **A watch exists only by his tap**: his form, or Accept on a coach's offer. An offer is a Desk post carrying a
  validated spec, and the tap checks it again (`watchAdd()`). At most `WATCH_MAX_OPEN` open. A fired watch is one-shot.
- **A watch changes nothing in his plan.** It is not a fix and never reaches `agValidateFix()`.
- **A watch that cannot be read says so** (`broken`: a mark on the Desk and a bell item). Never quiet, never "fired".
- **The coaches' side is one paid switch** (`watchKeyOn()`): the watch part of the Desk spec line, two more chart series
  (`DESK_SERIES_MORE`), and the owner's line on the nights after a firing (`watchFiredLine()`, capped). Off, or with
  nothing fired, every prompt and reply spec is byte-identical. Chat gets none of it.
- **The Plan of Record is stored and shown; a verdict is never stored.** `S.planRecord` (key `o|`): immutable rows, the
  newest valid row for a week stands, `{cancel}` withdraws one, and a row that fails `planRowOk()` is ignored. A
  priority is `{standard, check, byDate}` with `check` from the fixed `PLAN_CHECKS`, filed under that check's own pillar.
- **The Desk with the switch off is the coaches' board as it was** (`deskBoardHTML()`). On, if the top part throws, the
  failure is said on screen and the board is still drawn. Filters and the watch form's draft are module-scoped.
- Interventions are not a call (his choice): the brief already leads with a new red.

**Stage 7, Accountability** (plan scoring is under `ovOn('planRecord')`, free; `ovOn('weeklyReview')` and `ovOn('monthlyReview')`, paid, off)
- **A verdict on a priority is worked out when read and never stored** (`planVerdict()`, `planScore()`): met, partly,
  missed, open, held, or not judged. Too little data, a lift that was not on the schedule that week, sets that carried
  no call, or a measure that throws reads "not judged": never a miss and never a pass.
- **Bodyweight on the week is `bulkRate(2, sunday)`**, the Standards' own expression, judged only once the week is over
  and only with `STD_BW_MIN_WEIGHS` weigh-ins in both weeks. Today's intake log does not count until the day is over. A
  day with a reason is not a missed scheduled day (`dayExcuse()`). A hold on the pillar that week reads held.
- **`planValidate()` is the gate for a plan a model wrote**: each priority through `planPriOk()` with its lift
  resolved; a check outside `PLAN_CHECKS`, filed under the wrong pillar, out of range or dated outside the week drops
  that priority and keeps the rest. Nothing is coerced.
- **A plan is set two ways**: his tap on the app's own suggestion (`planSuggest()` → `planSetMine()`, a `save()`), or
  ZULU inside the weekly letter call behind the paid switch. Withdrawing one is a cancel row. A plan changes nothing in
  his program, and a missed priority never moves a Standard's level (`PLAN_FEEDS_STANDARDS`).
- **The Weekly Review rides the letter call** (`wrOn()`, `wrPromptPart()`): one call, one reply with `letter` and
  `plan`, each kept or dropped on its own. The plan's week is taken before the await (`wrPlanWeek()`) and `wrIngest()`
  writes into the `S` that exists after it. Off, the letter prompt is byte-identical and a reply is only ever a letter.
  ZULU's own record (`planMemoryLine()`, capped) is in that call and nowhere else.
- **The Monthly Review is server-only, once a month, behind its own paid switch** (`monthlyMaybe()`, from
  `runnerTick()`'s evening branch; route `monthly`, an automatic route, no tools). Any reply that came back closes the
  month; a call that never got through does not. A decline at the cap leaves a line in the feed, once a day.
- **`MONTHLY_MODEL` is `AI_MODEL`.** Changing it is his decision (the cost guardrail). `aiBody()` honours a model only
  when it is that constant.
- **Standing orders are data** (`ordValidate()`, `S.agents.orders`, newer wins in `applyPulled()`): at most
  `ORD_MAX_LINES` lines per coach, in force for `ORD_DAYS`, in a coach's nightly prompt only with the switch on
  (`ordContextLine()`, capped), never in chat. They change nothing. With the switch off, or with none in force, every
  prompt is byte-identical.

**Stage 8, Organization** (`ovOn('organize')`, free; read it through `orgOn()`)
- **The Inbox is worked out when read, and has no store** (`inboxItems()`): the bell's items (`notifItems()`) plus the
  few things that only had a card (held requests, a finished trial, an experiment answer, the stock check, the plan
  suggestion), each source in its own `try`. Clearing is the bell's own `S.notifCleared`; `inboxItems()` reads it and
  never initialises it, because Today only reads. A new "waiting on you" thing is a source here, never a new card.
- **Priority and the type chip come from the item's id prefix** (`INBOX_TYPES`, `INBOX_PRI`): a red Standard first,
  then requests and failures, then routine. **A request cannot be cleared** (`INBOX_ASK`); it leaves when answered.
- **An Inbox action is the source's own** (`agApprove()`, `agReject()`, the source's `go`, `notifDismiss()`). The Inbox
  adds no write path. A source's `go` is inserted as the bell inserts it: it is already escaped.
- **The bell is the Inbox's badge**: one count (`notifCount()`), one list, most urgent first.
- **Today is five zones** (`homeZonesHTML()`): orders, the session with Start, the Inbox's top three (skipping what has
  its own zone, `INBOX_ON_TODAY`), the agents and the brief, one fold. A card with an input (the question) is drawn in
  one place only, on Now. **A new feature names its zone and its fold before it ships.**
- **The Hub is five views** (`NAV_HUB_V5`, a getter on `NAV_MODEL`; the moved routes are getters on `NAV_LEGACY`).
  Off, the three new sections (`hub_now`, `hub_out`, `hub_lib`) are the only unrouted ones. A Hub action ends in
  `orgHubRepaint()`, which repaints Now or Outlook only when on screen and never with focus inside.
- **The card budget is applied to the DOM after a section is drawn, never by a renderer** (`cbApply()`, from
  `navRenderSub()` and a `MutationObserver` on each section). At most `CB_BUDGET` open cards (Today
  `CB_BUDGET_HOME`); the rest move into one fold. Moving keeps every node, so ids and handlers survive. A fold is never
  counted or moved (raw data stays last). **A failure is never folded**: a failure card carries `data-fail`. **A focused
  input is never moved.** `cbApply()` is idempotent (`cbUnwrap()` first).
- **Depth is a per-device pref** (`uiDepth()`, `uiPref('depth')`, never in `S`): Basic is the budget, Intermediate
  `CB_BUDGET_MID`, Advanced none. A card tagged `data-depth` folds below its depth; stage 10 does the tagging.
- **A merged view's later part gets a divider, and the divider is a `::before`.** In a section laid out as a grid it is
  a grid item, so it needs `grid-column:1 / -1` (Flags on Now, `#invest.on.stacked::before`). A section that is a
  grid and moves into a merged view gets the same rule.
- A test of the layout with the switch off calls `orgOff()` / `orgBack()` (a stub on `orgOn()`, which survives `S`
  being replaced).

**Stage 9, Video letter** (`ovOn('videoLetter')`, free; ZULU's lines are `ovOn('videoScript')`, paid, off)
- **The video is six fixed scenes, each a picture the app draws from his data** (`VL_SCENES`, `VL_VISUAL`; the model
  never picks a picture). What a scene shows or says is worked out when it is played, as of that week (`vlNums()`),
  never stored. With no lines from ZULU every scene speaks the app's own line (`VL_TPL`), so the free switch needs no call.
- **Numbers never come from the model.** A line may carry a number only as a token in `VL_TOKENS`, filled by the app
  (`vlFill()`). `vlLineOk()` refuses a digit, a percent, a number word (`VL_NUM_RE`; "one" is allowed), an unknown
  token, a stray brace, or more than `VL_SAY_WORDS` words, and a refused line is replaced by the app's line, never
  repaired. A token the week cannot fill also falls back. A stored line is checked again when read (`vlScript()`).
- **The strength scene is the plateau watch as of that Sunday** (`vlLiftRows()`: `pwAsOf()` plus the watch's clock on
  that day, put back in `finally`). Never a measure of its own. A lift the watch could not read is listed, not counted.
- **ZULU's lines ride the letter call** (`vlPromptPart()`): one call, a `scenes` key beside `letter` (and `plan` with
  the Weekly Review on). With `videoScript` off the letter prompt is byte-identical, whatever the Weekly Review says.
  The lines are checked before the await's result is used (`vlSayClean()`), handed over in `_vlLast` (never a reference
  into `S`), and written after it.
- **`S.letters` (key `j|`) holds one immutable row per letter week**: `{id:<Sunday>, week, at, text, say?}`, text only,
  never media, capped at `VL_KEEP`. `vlIngest()` runs after `wrIngest()` in `agRunAll()`, into the `S` after the await;
  a week that has a row keeps it. A row that fails `vlRowOk()` is ignored. A letter older than the build (only in
  `S.agents.letter`) is still listed and playable (`vlLetters()`).
- **The player is a layer on `<body>`, outside every section** (`#vlPlayer`), so no repaint and no card budget touch
  it. Its state is module-scoped (`vlP`). **Speech starts only from his tap**: the first line is spoken inside the tap
  (iOS). Each scene moves on when its line ends and it has been up `VL_SCENE_MIN_MS`, with a backstop timer, and a stale
  callback (an older `gen`) does nothing. No voice means captions and a timer. Captions are always on.
- Where it lives: a Play row in the Inbox (`vl:`, routine) from the letter's Sunday to `VL_INBOX_DAYS` after, the
  Library's letters with past ones in a fold, and a Play button on the old Agents view's letter. Today gets no card.

**Stage 11, Discord** (no switch of its own: each section follows its stage's switch)
- **Discord is still a window, not a door.** `/ironhub standards`, `desk`, `plan` and `away` read only `discord_view.json`;
  the Worker works none of it out, and `core.js` never reads the raw data file for them. No webhook, no alert, no write.
- **`discordView()` builds each section from the app's own reader** (`dvStandards()` from `stdState()`, `dvDesk()` from
  `deskAnalystCards()`, `watchList()` and `agDeskItems()`, `dvPlan()` from `planScore()` and `planSuggest()`, `dvAway()`
  from `holdBlocks()`), flattened to words: a status travels as the app's word and icon, never a colour's name.
- **A section whose switch is off is `null`**, and the Worker says it is off rather than drawing an empty card. Each is in
  its own `try`, each line is capped (`dvClip()`), and **the size cap runs last**, over the whole file, so it sheds
  charts, never a section, and never the whole file (`DISCORD_VIEW_MAX`).
- The Worker goes live only after `npx wrangler deploy` and `node register-commands.js` from `discord/` (Mark's step).

**Stage 10, The look and the depth layers** (`uiPref('look')`, per device, default off; it has no `OV` row because it is not in `S`)
- **The look is one per-device pref, and an unknown value is the old look** (`uiLook()`, `lookOn()`, `LOOKS`).
  `lookApply()` puts it on `<html>` as `data-look`, and the first script block does the same before paint. Nothing about
  it is in `S`, on the server or in a prompt: on or off, the Standards' lines for the agents and the Discord snapshot are
  byte-identical.
- **The skin is one block of CSS, every rule scoped under `html[data-look="gunmetal"]`** (between the `LOOK-CSS`
  markers; four unscoped rules only hide the look's own elements; the suite parses the block). The old look's rules are
  not deleted or edited until he says so (the plan names Jan 8).
- **The token names are kept: under the look `--amber` is still "the accent", and the accent is ice blue.** DELTA stays
  amber because the agents' colours are hex in `AGENTS`. A caution that borrowed the accent gets its own token
  (`--grind`, written `var(--grind, var(--amber))`). Never point an agent's colour or a status at `--amber`.
- **`--bad` under the look is `#E0527A`**, checked with the dataviz validator against the accent, `--warn`, `--good`
  and the agents' colours on the gunmetal card. The accent sits close to `--good` and to ECHO's violet, so neither
  pair may ever be the only thing telling two things apart. Re-run the check before moving any of them.
- **The 3D model and both muscle maps are not restyled** (no rule in the block names them; `BM_C` is unchanged), and
  LIVE keeps the 0 to 100 effort slider (his notes on the pick).
- **Under the look a status never names its level** (`stdWordFor()`, which is the analysts' own `anlPillarWord()`): the
  Standards card (five cells, `stdCellsHTML()`), the bell's titles, the Hub's summary, the lights and the band. Ids keep
  the level, so what he cleared stays cleared. The old look keeps its words. A new status surface asks `stdWordFor()`.
- **The top-bar mark gives way to five lights** (`stdLightsTick()`): a letter and a shape each, never colour alone.
- **Alert mode is worked out when drawn, has no dismiss, and is never on LIVE** (`alertRowsFor()`, `ALERT_SCREENS`,
  `alertBandTick()`, `ALERT_ON_LIVE`). Only a red raises the band (not an amber, a hold or no data), only on the screens
  that pillar is about, and a plan in motion is said on it. `#alertBand` sits outside every section. In the Hub a
  coach whose own squad holds a red leads the lanes (`sqLaneOrder()`).
- **The look's chrome follows the screen through one tick** (`lookChromeTick()`: from `showMainTab()`, `setMode()`, and
  the bell's repaint through `stdMarkTick()`). A new piece of chrome goes there, and hides itself with the look off.
- **Today under the look seats the day's name in the session zone** (`.lk-sess`), lists `LOOK_TODAY_LIFTS` lifts, each
  a button to its technique card, and draws the coaches as gauges from the Hub's own read (`lookGaugesHTML()`,
  `anlPass(null, rows)`). The wheel is still drawn and hidden by CSS, so every id and handler is kept. It only reads.
- **The depth layers are one table applied to the DOM** (`DEPTH_TAGS`, `depthTagApply()`, called by `cbApply()`): a
  heading rule, a selector rule or a words rule tags a card `data-depth`, only while the look and Organization are on.
  Its own tags carry `data-dp` and are taken off first. A failure is never tagged, a renderer's own tag is never
  overwritten, and nothing on Today, Settings or LIVE is tagged (`DEPTH_ON_LIVE`). A rule that matches nothing tags
  nothing, so a renamed card is simply shown: check the table when a card's heading changes.
- **A folded card remembers the card it stood before** (`_cbNext`): `cbUnwrap()` puts each back in its own place. When
  a tagged card is lifted out from among the open ones, the fold stands under what stays open, above the raw data.
- **The Evidence Library's technique entries show on a lift's technique card only with the library on**
  (`techEvidenceHTML()`, `TECH_TAGS`, each lift name anchored), drawn by the library's own `evEntryHTML()`.
- Not built: the Wire, the Play card on Today, a new LIVE layout (LIVE is reskinned, not rearranged).

**Stage 12, The engine's second pass** (`ovOn('engine2')`, free and held; the record is `ovOn('engineRecord')`, free; DELTA's line is `ovOn('engPrompts')`, paid, off)
- **Every rule sits behind `engine2`, and it is held** (`engOn()`): it changes what he lifts, so it is off until he has
  read the replay. Off, `recommend()`, `classifyDecision()`, `intraFirstAim()` and LIVE are byte-identical to `v5l`
  (replayed: 0 differences in 539 prescriptions).
- **A rule here only ever holds a weight or takes a smaller step.** `scripts/engine_replay.js` exits 1 if the switch on
  is ever heavier than off. Run it before moving any `ENG_*` constant.
- **A passed-up jump is read from what was asked, not from the top weight** (`engPasses()`: the decision each session
  stored against the weight he then loaded, back to the last jump he took). He pyramids (450, 540, 450), so "a run at
  one weight" breaks every session. A session that held, or stored no decision, says nothing either way.
- **After `ENG_PASS_JUMPS` passes the same jump is not asked again** (`engPassPlan()`, inside the ceiling branch after
  every other hold): a smaller step if his gear has one (`engSmallerStep()`: plates and dumbbells from his gear, a
  stack only from a step he has taken twice), for `ENG_SMALL_TRIES` tries; then a rep target at the same weight. The
  codes are `step-small` and `rep-target`.
- **A rep target carries its own range on the recommendation** (`rec.lo`, `rec.hi`: the old ceiling up to
  `engEarnReps()`), and `buildOneLiveExerciseBase()` hands it to the dock. A reset uses the lift's own range. The
  range starts at the old ceiling so a set there is never "short".
- **A low day never carries a rep target, and promises no jump to a lift that keeps passing one up.** Its tier is
  `'low'`, which holds before the rep target is reached; with `ENG_PASS_JUMPS` passes it reads "repeat the weight"
  (`hold`), not "bump deferred".
- **Reaching the target while working to it earns the ordinary jump once.** At the target any other way it holds and
  says the jump is his to take; it never goes back to asking every session.
- **One set at the top weight is not a ceiling on a hypertrophy lift** (`engThinTop()`, `ENG_HYP_CEIL_SETS`): it holds
  and says what earns the jump, and it is not a stall. Strength lifts keep their own two-set rule.
- **No double jump when two steps exceed `ENG_DOUBLE_MAX_PCT` of the weight** (`engDoubleCapped()`, both trees).
- **Three flat sessions are a "stall" only when the plateau watch flags the lift too** (`engStuck()`). Quiet: an
  ordinary hold with a rep to go for. Flagged: the watch's word and its top likely factor (a factor, never a cause),
  and where the fix lives. No reset button was added (his choice). If the watch cannot be read the old line stands,
  and `_engStuckBusy` keeps the watch from ever re-entering the engine.
- **The first set after a jump aims at what his last session predicts** (`intraFirstAim()`, less `ENG_AIM_MARGIN`,
  inside the range). The aim still never adds load.
- **What he did with the engine's jumps is part of the Prediction record, worked out when read** (`engRecord()`,
  `engRecordRowsHTML()`): rows of that card, never a card of their own, never stored. A reshaped session is set aside.
- **"Use +10 for this lift" is his tap** (`engUseStep()`): the step his last two increases both used, checked again at
  the tap, written by `applyExFlag()` (the Settings writer) and a `save()`. It is not an agent path.
- **DELTA's line is a paid switch** (`engContextLine()`): DELTA only, lifts whose jumps keep being passed up, capped at
  `ENG_PROMPT_MAX`, absent when there is nothing to say. Off, every prompt is byte-identical.
- The replay rewinds logs only: the split, flags and settings are today's in both configurations.

**LIVE feedback** (2026-11-16, his plan "LIVE Feedback"; per-device `uiPref` switches `live.ghost`, `live.ghostPace`,
`live.e1rm`, `live.plan`, `live.score`, on by default, read through `lfbOn()`; no `OV` row because none of it is in `S`)
- **Read-only and free.** Nothing here changes a prescription, a weight, a set count or a Standard. No call, no new
  collection, no field on a log. With every switch off LIVE, the rest card, the summary overlay and the Log are
  byte-identical to `v5n` (checked across builds on his state).
- **No repaint of its own.** The ghost strip and the plan line are drawn by `renderLive()`; the chip is drawn into the
  rest card by `mountRestTimer()`. Nothing new reacts to typing; it changes only when a set is logged.
- **The ghost compares set for set, never by the clock** (`lfbGhost()`). Its reference (`lfbGhostRef()`) is the newest
  session of the day key before today that `pwExcludeWhy(l, '')` passes and that was not `recovered`. The pace is a
  second line, needs `ts` on both sessions, is never a status colour and never says "behind".
- **The e1RM chip is the PR watch while it is up** (`lfbChipHTML()`, `lfbPrMerge()`): the card's `.lv-prw` line is
  hidden in place and shown again by `stopRest()`. It reads `bestE1RM()` and `e1rmSeries(…, {excludeMod:true})` as they
  are, less recovered sessions. A 1RM test, a deloaded lift or a deload week shows nothing; a bodyweight lift shows reps.
- **The plan line names only checks a session can move** (`LFB_PLAN_MOVES`: sessions, planned, topSet), from
  `planFor()` and `planVerdict()`, and writes nothing. No plan for the week, nothing.
- **The session score is computed when read and feeds nothing** (`sessionScore(log)`, pure). It is judged against
  `log.plan`; each lift is capped at its planned sets; a set is at the call by `s.p` (else the plan) with an
  unloadable call allowing either gear neighbour (`lfbAtCall()`); a bodyweight lift is judged on reps. **Heavier than
  called is off the call, and effort counts only when it ran harder than the target** (read from the planned sets
  only), so going heavier, harder or longer can never raise it. A not-counted session or one with no plan has no
  score. The weights `LFB_SCORE_W` (50/30/20) were checked on his 28 planned sessions: median 91, a skipped lift 73 to
  84. Replay before moving them.

| Stage | Status |
|---|---|
| 0 Safety rails: switches, moved-clock script, this file trimmed | built 2026-11-11 (`v5a`) |
| 1 Standards: five computed pillars, reasons, plan in motion | built 2026-11-12 (`v5b`) |
| 2 Holds: one block type for trips, sickness and exams, and the trip plan | built 2026-11-12 (`v5c`) |
| 3 Evidence: the cited library, source chips, held off until he checks ten | built 2026-11-12 (`v5d`) |
| 4 Analysts: eight computed analysts, squads, the Hub in four lanes | built 2026-11-12 (`v5e`) |
| 5 Selector: a computed fit score for every lift, swap trials as a third split in force, grounds for a permanent swap | built 2026-11-12 (`v5f`) |
| 6 Desk: analyst cards derived at render, watches measured when read, the Plan of Record stored and shown | built 2026-11-13 (`v5g`) |
| 7 Accountability: a plan scored by the app, the Weekly Review inside the letter call, the Monthly Review behind its own switch | built 2026-11-13 (`v5h`) |
| 8 Organization: one Inbox worked out when read, a card budget per section, Today in five zones, the Hub in five views, a per-device depth | built 2026-11-13 (`v5i`) |
| 9 Video letter: six scenes drawn from his data, numbers only through tokens, played in the app with the phone's voice | built 2026-11-13 (`v5j`) |
| 11 Discord: /ironhub standards, desk, plan and away, read-only from the app's own snapshot | built 2026-11-13 (`v5k`) |
| 10 The look and the depth layers: Command Deck in Gunmetal behind a per-device pref, statuses as reasons, the red band, depth tags | built 2026-11-13 (`v5l`), off until he approves the screenshots |
| 12 The engine's second pass: a passed-up jump becomes a smaller step or a rep target, a stall needs the plateau watch, the engine's record | built 2026-11-13 (`v5m`), the rules off until he has read the replay |

---

## V7 (started 2026-12-19)

V7 builds carry a `v7` suffix. The stage rules above apply.

**The warm-up step and gear** (`ovOn('warmupStep')`, free, on; read it through `warmStepOn()`; built 2026-12-19, `v7a`)
- **It stands in front of the lift cards**: until he starts or skips it (`warmOpen()`), `renderLive()` draws no lift card and no End button.
  It replaces the old warm-up card on LIVE and Today. Off, both are as in `v6p` and nothing new is logged.
- **`live.startedAt` never moves** (the draft's age and the unended-session recovery read it). Only the on-screen clock starts at
  `live.warm.end`. Session length is still first set to last set, and the finish estimate is unchanged.
- **No timer on the warm-up screen** (his call, `v7e`: a clock made it feel rushed). No countdown, stopwatch or length setting,
  and do not bring one back. Its length is still recorded (`warmup.sec`) and shown in the summary and the Log, and it still never
  moves him on.
- **Home and deload sessions have none** (`warmApplies()`), and no old card either. A strength block's days keep their own steps
  (`warmKeyFor()`); every other day is its day key.
- **What was ticked is saved as its words** (`warmup.done`, `warmup.of`, `v7b`), so editing the list later changes no past session.
  `warmLineHTML()` is the one line for the session summary and the Log, empty for a session with no warm-up step.
- **One strength lift is ramped on the warm-up**; a later one lists its build-up sets on its card (`warmLaterHTML()`). 1RM mode is untouched.
- **Gear is a record, never an input** (`liftGear()`, `gearSessionIds()`): stored per entry by NAME (`entries[i].gear`), shown in the Log.
  Nothing in the engine reads it. Straps and chalk are never both a default on one lift (his call). Making gear change a
  prescription needs its own switch, his yes and a replay.
- **A test of LIVE's lift cards runs with the step stubbed off** (`warmStepOff()` in the suite; the V7 section calls `warmStepReal()`).

**A rest week, three levels, his time on LIVE** (built 2026-12-21, `v7c`; no switch)
- **A rest segment of `REST_AS_DELOAD_DAYS` (2) or more stands in for a deload** (`restBreakNear()`, `lastBreakEndKey()`). On or
  within `REST_NEAR_DAYS` (7): no banner, fatigue suggestion, forecast or Investigation deload; an agent is refused one
  within `AG_DELOAD_NEAR_DAYS` (`agDeloadBlock()`). Afterwards the deload signals count from its end, and a week with rest in
  it is no part of the load norm. His own Start deload button and a planned deload still run.
- **A count of sessions expected must ask `schedRestWeekOn()`**, never the weekday map or days elapsed. The verdict reads the
  last 7 days outside rest segments through `stdDay()`; the Winter Arc's pace leaves out rest, held and excused days; a
  sessions watch or plan check over a rest week is not judged.
- **The muscle map shows three levels** (`BM_LVL`, `BM_LVL_WORD`): under, on target, above; grey is not judged. The heatmap
  rows keep the six, for the sets done.
- **"Workout time" on LIVE is the time of day he trains** (`liveWhenHTML()`, `v7d`), not minutes: the Fuel Planner's own
  setting and writer (`setFuelWorkoutTime()`), on the start screen's welcome card. Its change never repaints LIVE.

**LIVE keeps what he already tapped** (built 2026-12-22, `v7h` to `v7j`; no switch: no prescription changes; the defects are in `docs/V7_DEFECTS.md`)
- **`liveRebuild()` is the one way to rebuild the lifts he has not started** (the call toggle, a today-only card, the recover
  switch). Never write a second loop. It never touches a lift with a set logged, keeps a 1RM test open, and keeps the
  short-on-time trim. A set count he asks for after the trim wins on that lift. **A lift it leaves alone is marked `_redo`**, and when its
  last set is deleted or its test cancelled, `liveRedo()` builds that one lift again under the call in force (`v7ze`). No change of call, no
  mark, no rebuild. A lift he swapped in is never marked. Undo puts the old numbers back in the boxes only when nothing was rebuilt.
- **While "Switch the rest to recover" is on, `liveEffectiveCall()` is recover**, and LIVE says so on every lift he opens.
  `liveRecoverUndo()` is the way back (his call, `v7j`): the lifts he has not started return to the call from before the
  switch, the pain flag stays, and the offer returns. The call card has no button meanwhile. A lift done under recover keeps
  its `call-recover` mark; a lift swapped in or added while on recover keeps its recover weight after the undo.
- **Swapping a lift closes its pain form and set editor** (`confirmSwapLiveEx()`, `v7i`); the rest timer stays.
- **Whether a back-off is still coming is asked through `liveBackoffW()`**, never read from `backoffW`: a trim or a today-only
  cut to two sets or fewer has none.
- **The trim's undo is worked out under the call in force** (`liveTrimKeep()`), never an old count put back.
- **A lift leaves the list only through `liveReindex()`**: it closes the pain form and set editor, stops the rest timer when
  their lift is gone, and opens the next unfinished lift.
- **A 1RM test never loses logged sets**: they stay in `ex.sets`, and the ramp counts from `_1rmFrom` (`rm1Step()`).
- **An agent id with no list in `AG_FIX_ALLOWED` is refused**, ZULU included. A call with no id skips only that check.
- **A swap clears the effort he had picked, and cancelling a 1RM test asks first when a ramp set is logged** (`v7s`). Ramp sets are
  never kept as ordinary sets.
- **An effort picked and not logged is cleared when he opens another lift** (`focusLiveEx()`, `v7z`), as a swap does. Tapping the lift he is already on keeps it.
- **The deload check reads the strength lifts of the split in force only with `ovOn('deloadMains')`** (free and held, off);
  off, it reads the two names. Compare it on his history before it goes on.

**A report's day words are dated before a later prompt reads them** (`agDated()`, `v7zj`): "today", "yesterday", "tonight" in an older
report become that report's dates. A new place that hands an earlier day's agent text to a model goes through it.

**Which rule wins** (`ovOn('ruleOrder')`, free and held; read it through `ruleOrderOn()`; built 2026-12-22, `v7k`; the order of every rule is `docs/V7_PRECEDENCE.md`)
- **Every rule here sits behind `ruleOrder`, and it is held**: it changes what he lifts. Off, every weight, code, card and
  prompt is as in `v7j`. It is its own switch: each rule stands whatever `engine2`, `strRules` and `repBand` say.
- **Three of the seven can be heavier** (a deload on the heavier of a lift's two days; a home deload under his lightest dumbbell;
  a reset that holds longer). Before it goes on: `node scripts/engine_replay.js --state <file> --on ruleOrder` and
  `node scripts/v7_preview.js --state <file>`, and both lists in front of him.
- **The replay cannot see deloads, home days, drops mid-session or resets.** `scripts/v7_preview.js` prints those, off against on, and marks a
  heavier weight HEAVIER.
- **A deload on a lift with a dated second day reads that day's own last weight** (`deloadExercise()`).
- **A deload on a home day rounds DOWN to a weight he has at home** (`homeDown()`, never `roundToEquipList()`, which sends a
  tie up), two sets, and a mid-session drop on that lift snaps down too (`homeSnap()`).
- **A mid-session drop on an ordinary home day goes DOWN to a weight he has** (`homeSnap(ex, dw, w)`, `v7m`): the heaviest at or under the
  drop; under his lightest, the lightest while that is still a drop; with nothing lighter it holds and says so (`homeDropHold()`). Only
  ever less. The planned weight on a home day still goes to the nearest, and a barbell lift there carries no list.
- **Form Focus's three-easy-sessions jump asks the spike guard and the passed-up-jump check first** (`formJumpHold()`, one
  answer for both trees; codes `form-spike`, `form-pass`, `step-small`). The passed-up check here does not wait for `engine2`.
- **A failed set under the range beats a stall and steps back** (`stall-back`, both trees). Never a strength lift: that keeps
  the two-miss rule, or with `strRules` off the stall it always had.
- **A home session does not use up a reset's sessions** (`invResetSessionsSince()`), except for a lift only ever trained at home.
- **A step back or a deload is never heavier than his last top weight** (`stepBackTo()`, `stepBackHold()`, code `back-floor`).
- His two "leave as it is" answers are rules too: **a today-only change beats a deload**, and **an accessory still loses a set
  under a reset on an easy or recover day**.

**Bulk and Fuel** (built 2026-12-22, `v7l`; no switch but the maintenance estimate's; no model call)
- **The trend weight is a picture** (`bwTrend()`: the last `BWT_DAYS` (10) days, highest and lowest left out). The Bodyweight screen
  draws it and nothing else reads it: no verdict, Standard, prompt or agent. Never call it a rate; the rate is `bulkRate()`.
- **What the rate stands on is words from its own inputs** (`bwRateWhy()`: Solid, Thin or Behind). No percentage. No rate says what is missing.
- **The planner reads what he ate from today's log** (`fpEatenToday()`). Typing over it never writes the log. "I'll eat this" does,
  through `addNutrition(plate)`: it adds, marked `est`, once a slot. Logging the day's total replaces the row.
- **A day of plates alone is not a day's total** (`part:true`, asked through `nutPart()`). Every reader that judges a past day skips
  it; a new one must too, or one tapped breakfast reads as a day "way under".
  A save that changes only the protein keeps `part` (`addNutrition(null, true)`, from `pfNutSave()`).
- **No calorie raise while the target he has is not being eaten** (`calRaiseBlock()`): asked by `agConflict()`, `investigateBulk()`, its
  tap and the Bodyweight verdict. It needs a rate, `BI_MIN_DAYS` (14) logged days over the rate's own weeks, and an average at the target in
  force NOW. It only refuses: a lowering never goes through it, and it never suggests less food.
- **A past day is judged on the calorie target it had** (`calTargetOn()`). Protein has no such reader and is judged on today's.
- **A logged session leaves today's workout done, not gone** (`fpWorkoutToday()` gives `done:true`), so the post-workout meal stays.
- **The maintenance estimate sizes nothing** (`ovOn('maintEst')`, free and held, off; `maintEst()`). It is a range with its assumptions on
  screen, or "not enough logging"; no suggestion, fix, Standard or prompt may read it. Its energy figure is sourced (Forbes 1986, in the
  comment): never change it from memory. Before it goes on: `node scripts/maint_replay.js --state <file>`, in front of him.

**Sync hardening** (built 2026-12-22, `v7n`; the final review 2026-12-23, `v7zc`; no switch; what was reproduced, and what is not fixed, is `docs/V7_SYNC.md`)
- **A delete of a history row writes a tombstone first** (`tombAdd(coll, row)`, then the filter, then `save()`): `S.tombs`, key `d|`,
  immutable `{id, at, coll, key, t}`. A new delete of a `SYNC_HISTORY` row that skips it comes back from the other device. A row that
  fails `tombRowOk()` is ignored, never repaired.
- **A tombstone covers a row written at or before it** (`tombHit()`); a later row with that key is a new row. It is honoured in ONE
  place, `mergeHistoryWhere()`: tombstones in first, then `tombSweep()`, then the rest. Do not add a second.
- **A tombstone is never dropped by the stamp rule** (`all` in `SYNC_HISTORY`). **`S.tombs` is not in `DEFAULT_STATE`**: it does not
  exist until the first delete, so a state with none uploads byte for byte as before. Capped at `TOMB_KEEP`.
- **One upload at a time.** `syncPush()` is the gate (`_pushFlight`, released in `finally`; a call during an upload is followed by one
  more). `syncPushOnce()` is one upload and uses its OWN payload's stamp (`mine`), never `_lastPushExportedAt` after an await. Code that
  runs inside an upload (the late-push repair) calls `syncPushOnce()`: `syncPush()` there waits on itself.
- **A write of the state or the LIVE draft goes through `storeWrite()`**, which never throws. A refused write is said by
  `syncHealth().store`, Settings and the Inbox (`sync:store:`), never by an `alert()`. What failed is kept in memory only.
- **An unsent change that a pull replaced is said, never merged** (`syncReplFind()`; Inbox `sync:repl:`). What he sets by hand outside
  history is `SYNC_PARTS`; a new such thing goes there. The signature and the notes are per device (`ironhub:syncbase`,
  `ironhub:syncrepl`), never in `S`. A part with no signature claims nothing.
- **An Undo that puts an old copy of a history collection back writes a tombstone for each row it takes out** (`coachUndoProposal()`, `v7s`).
- **A restore is a write of every row it holds, made now** (`tombRestore()`, called by `importApply()`, `v7zc`): each history row it brings
  back is stamped now, so a delete made before the restore covers nothing in it and a delete made after still does. The merge and the
  tombstone rule are untouched, and no tombstone is dropped: the device's own are kept beside the file's. A new way to restore state calls
  it. `scripts/gist_restore.js` does the same (`restorePayload()`), and its `HISTORY` list is `SYNC_HISTORY` less `tombs` (the suite checks).
- **A row put back after a delete of its key is stamped past that delete** (`tombPast()`, which only ever raises a stamp): the restore's
  rows, and the PR rows `logOffToggle()` re-adds.
- **The two per-device marks follow the stored state** (`ironhub:syncseen`, `ironhub:syncbase`): while the last state write was refused
  `syncSeenSet()` and `syncBaseSet()` keep the value in memory only; a state write that fails takes back a mark stored since the last good
  one (`syncMarksBack()`), and the next that works stores both (`syncMarksKept()`). Never store a mark ahead of the state it describes: a
  reopened app would upload an older copy over the cloud without reading it.
- **An import writes the backup to storage before anything else moves** (`importData()`): refused, `S` is put back, nothing reloads, no
  mark moves, and he is told (`sayErr()`, kind `backup`). `importApply(p, true)` holds the seen mark; the mark moves only after the write.
- **`logOffToggle()` writes a tombstone for each PR row that goes for good**, none for a row that stays. A rename's PR rows
  (`exRenameEverywhere()`, `dataFixRename()`) still have none: that waits on the rule for one row changed on two devices, which he said to leave.
- A test of the marks makes one stored change first: `makePair()` sets the seen mark with a raw write after it, as connecting a gist does.
- The checks: `node scripts/v7_sync_repro.js` (the defects, on any build; S7 to S11 are the final review's, and S7b, S10b and S11 still
  confirm on purpose) and `node scripts/v7_sync_same.js --a <older build>` (byte for byte with no delete, no restore and working storage,
  and what an older build does with `S.tombs`).

**Plain words for a failure** (built 2026-12-22, `v7o`; no switch, no call, no prompt changed; the rules and the table are `docs/V7_STYLE.md`)
- **A failure he reads goes through `sayErr()`**: what happened, what is safe, what to do. **The first line has no status code, engine
  wording or internal name.** A new one gets a kind in `SAY_KINDS` and a row in the suite's "V7 STAGE 8" section.
- **The detail is never dropped**: a fold under the message (`sayFold()`, open state module-scoped), `detail` on the log row
  (`agLog(…, {detail})`), or after the words in an `alert()`.
- **Only what is SHOWN is translated.** Errors are thrown and stored raw, because code reads them: `agIsNetworkErr()` (never widen
  it), `syncNote().msg`, `gcalNote().msg`, `p.error` in the chat history, `S.weekPlan.err`, ZULU's "DID NOT REPORT" line.
- **A cause is claimed only when the detail shows it.** An unknown kind says so and claims nothing is safe.
- **The app's own refusals stay as they are**: a thrown plain `Error` on a card or request is already words; only an engine's
  error is translated (`p.thrown`). A forecast's "Not stored: …" is shown as written.
- **A new GitHub token goes into `S` only after GitHub has answered for it** (`replaceToken()`, `v7s`).
- The sync-hardening strings (`syncStoreText()`, `sync:store:`, `sync:repl:`) are not routed: they were already words.

**Ops: what is wrong right now, and the limits** (built 2026-12-22, `v7p`; no model call, no prompt changed; the contract with Discord and Trello is `docs/V7_OPS_SPEC.md` on the ops branch)
- **`opsNow()` is the one read of what is wrong**: pure, worked out when read, never stored, each source in its own `try`; a source that throws
  is an `unread` row. The Health card and the events in `discord_view.json` both read it. A new condition is a row in `OPS_KINDS` and a source.
- **A key is `kind:subject` and `since` is the day THIS incident began.** Neither may move while it lasts: Discord and Trello decide "already
  said" from them. Never put a time, a count or a wording in a key. `text` holds no weight, bodyweight, intake or health value.
- **`agLog()` rows a condition is read from carry `code` and `key`** (`{code, key, facts}`), and every finished check has exactly one
  `check-done` row. A new way for a check to end needs one, or `opsRuns()` does not see it. A row without a code is never judged.
- **The four ops sections name every field one by one** (behind the free switch `opsFeed`). **`detail` on a log row never reaches
  `discordView()`.** The Trello job refuses a whole event for one field or kind the spec does not list: change the spec first. Every kind has a
  `send` but `auto-off`: his own switch is the flag `health.auto`, never an event. An event with no `since` is not sent;
  `watch-broken` is dated the day the watch was made, and `unread` is the one date that moves (today's: nothing keeps when a read began to fail).
- **`S.agents.autoRun` is the one switch for everything automatic**, the Monthly Review included: `spendPreflight()` declines every route in
  `SPEND_AUTO`, before the "send anyway" window. A new automatic route goes in that list. A run he tapped is marked in `_spendTap`
  for as long as it runs, released in `finally`.
- **A gate that holds a run writes one line a day per reason** (`autoNote()`), judged from the feed and never from a module flag: each
  server run is a new page. The server `save()`s it, a device does not. What `runnerTick()` returns is printed in public: no amounts.
- **A gate asks `spendStop()` with its route** (`'night'`, `'brief'`), as `spendPreflight()` does, or a night just under a limit starts, is
  held at its first request, and is stamped as run. A Reload the server declines leaves `pause-reload-day` or `pause-reload-month`.
- **A pause is not a silent agent** (`spendHeld()`, `agMissing()`): the row is `agent-paused`, a word for the feed and Health, never an ops
  kind. A paused agent neither starts, lengthens nor clears `agent-missing`, and a check that was held whole is not a `model-call`.
- **The daily limit is `spendDayCap()`** ($2, `S.settings.spendDay`, his tap in Hub › API spend, $1 to $50). It is for the automatic routes;
  a run he tapped is asked once at the start and not cut off halfway by it (the monthly cap still stops it).
- **The Health card** is in Settings under Connections at a glance (`healthCardHTML()`): one fold while nothing failed, an open card with
  `data-fail` while something has. It only reads. Nothing of it is on Today.
- **The suite reads `docs/V7_INVENTORY.md`**: a function named there with its brackets must exist, and section 3 must list every `OV` key.

**One message shape, and a short line for Discord** (`ovOn('msgShape')`, paid, off; read it through `msgShapeOn()`; built 2026-12-22, `v7q`; the sheet he reads first is `docs/V7_MSG_SHAPE.md`)
- **The shape is words laid under the voices** (`msgShapeRules()`, inside `agSharedBrief(shape)`), and only the three specialists, ZULU's
  synthesis and the brief pass the argument. `AG_VOICE`, chat, LIVE, the letter, the reviews and forecasts are untouched. Off, every prompt,
  reply spec and `discord_view.json` are as in `v7p`. The suite holds the sheet to the exact words: change both together.
- **`short` is a model's words on their way out of the app, so `msgShort(raw, long)` is its one gate**: kept whole or dropped, never clipped
  or repaired. Over `MSG_SHORT_MAX`, a link, markup, a key's shape, or a number its long form does not have drops it. A dropped short costs
  that line only. It is kept only when the call asked for it (`_shape`, read before the await).
- **`msgNums()` reads digits and number words as one number.** Dates, the app's own lift names and the split's day keys are taken out of BOTH
  sides first, or a date in the long form would vouch for a count. **The short is read harder than the long form** (`MSG_DATE_STRICT` against
  `MSG_DATE_RES`, and `msgOneIsNot()`): reading the long form harder would leave more numbers standing for the short to use, so never do
  that. A numeral it cannot read drops the short. Loosen nothing here to keep a
  line; it cannot see a right number beside the wrong lift, and the sheet says so.
- **It lives on the report's own feed row and on the brief** (`short`), nowhere else, and is checked again when read (`dvRunShort()`,
  `dvBrief()`). It reaches `activity.runs[].agents[].short` and a top-level `brief:{date, short}`, never `events`: Trello reads those. An
  agent with a request refused in that check sends none, and ZULU sends none when anyone's was. Over `DV_OPS_MAX` the shorts go first.

**The Performance look: parts, five tabs, the shell** (`uiPref('look')` = `performance`, per device, off; read it through `pfOn()`; the shell built 2026-12-22, `v7t` and `v7u`; the six screens 2026-12-22 and 23, `v7v` to `v7za`; LIVE 2026-12-23, `v7zb`)
- **Every rule is scoped under `html[data-look="performance"]`, between the `PERF-CSS` markers.** It adds `--pf-` tokens and redefines none of the old ones. No colour is written as a number outside the token rule. A screen is built from the `pf*()` parts; `pfStatus()` with no words reads "No data", never a tick.
- **`lookOn()` means a newer look (reasons, rings, the band, depth tags); a layout of one look asks `lookIs()` or `pfOn()`.** Gunmetal's Today, lights, date and detail bar are `lookIs('gunmetal')`.
- **`NAV_MODEL` is a getter**: `NAV_GROUPS_PF` under the look, `NAV_GROUPS` otherwise. A section that moves gets a getter on `NAV_LEGACY`. Every section stays in exactly one tab in both sets, with Organization on and off. Section ids never change. `row:true` is a view with no tab, and it opens with a way back.
- **Under the five tabs a tab opens at its first view**, and `showReviewTab()` lands on the part it names. Coming back from LIVE keeps the view. A change of look goes through `navRehome()`.
- **The look's own elements are made and removed by `pfChromeTick()`** (`#pfTitle`, `#pfSys`, `#pfSetRow`); with another look they do not exist. It only reads. A number on the bottom bar that cannot be read is an icon, never a 0. Body shows the last weigh-in, never `bwTrend()`.
- **The status in the top bar is `healthRows()` in a few words**, never a judgement of its own; a read that throws says so.
- **The bell is hidden only while Organization is on** (`data-pf-inbox`), because the Hub tab carries its count. The flag banner shows for a WARNING only.
- **The proof for every part: `node scripts/look_same.js --a <older build>`** (`--allow lookCard` only when the Look card changed). 0 may differ with the look off.
- **A screen of the look is `pfScr(id, parts)`, each part in its own `pfPart()`**: one that throws says so in its own card and the rest stands. The list of drawn sections is
  `PF_SCREENS`, asked through `pfDrawn(id)`. A renderer hands over at its first line and the older looks' code under it is untouched.
- **What a drawn screen shows open is what the locked design shows open.** Everything else the app has there goes in one fold at the bottom (`pfMore()`, `DEPTH_PF`),
  above the raw data, folded by `cbApply()` and the depth pref, never by a renderer. A drawn screen has no card count. A failure or a focused input is never folded.
- **A form or a card both looks draw is one function**, taken out of the older renderer, whose output stays byte for byte the same (`setParts()`, `planSegHTML()`,
  `holdFormHTML()`, `logOpenHTML()` and others). Never write a second copy: two copies on the page share their ids, and Save reads the wrong one.
- **Open state is `pfUi`**, module-scoped, changed by `pfTap()`, which keeps a number he has typed. A row that opens somewhere else goes through `pfRowGo()`, `pfSetOpen()`,
  `pfPlanGo()` or `pfSetGo()`, so he lands on it open.
  A button whose plan moved under it says so (`pfUi.plateNo`, on Today's Food card), and the words go at his next tap.
- **Settings shows one card at a time, so a writer there must not read a box that is not on the page** (`saveSettings()`): an absent box is not an empty one.
- **`enableSplitDrag()` is called once a draw**, by `REVIEW_RENDER.settings`. A second call moves a lift twice on one drop.
- Moved under this look only: time away and one-week changes are on Plan (Today no longer has them), the prediction record is in the Hub's Lab, sleep is on Recovery.
- Every sentence that names a colour ("green trained") is a key under this look (`pfKey()`): a swatch and a word each.
- **LIVE under the look is `pfRenderLive()`**, handed to by the top of `renderLive()`; it draws, and works no weight, set count or call out. The older layout under it is
  untouched. It puts `intraAdvice()`'s answer on the lift (`advW`, `advLo`, `advHi`) as `liveExHTML()` does, because `logLiveSet()` reads it there.
- **`<html data-pf-live>` is on only while LIVE is on screen with a session** (`pfLiveTick()`): it hides the two bars. A WARNING flag's banner is drawn in the notes instead.
- **A set leaves a session only through `liveDropSet()`**: Delete, which asks, and `liveUndoSet()`, which does not. Undo is never offered on a 1RM test.
- **A set being fixed is written only by Save** (`pfLvSave()`): its effort waits in `pfLvEf`. What he typed for the next set waits in `pfLvStash`.
- **Nothing on the slider or the boxes repaints LIVE**: `pfLvLabel()` patches the button, the plates and the three facts.
- **One sheet at a time** (`pfLvOpen()`): the pain form, DELTA and the fit chooser keep their own flags, the rest are `pfLvSheet`. A new sheet goes in `pfLvSheetHTML()`.
- The pace is "ahead", "on pace" or "longer", never "behind". The warm-up has no clock.
- A LIVE action must not gain a tap: the counts are in HISTORY.md, "V7 stage 5D".
- **A screen of the look on a wide window is a grid of whole sections, never text columns** (`v7zd`): at 1240 px the older looks split six
  sections into two columns, and the look turns that off for a section holding a `.pf-scr`. A new drawn section in that list needs nothing;
  a new rule there never uses a comma inside a selector (`:is(a, b)`): the suite's scope check splits on commas.
- **A chart is shown at the width it was drawn for** (`v7zh`): a wide window stretches an SVG's text with it. `pfScr()` redraws
  every bar chart at its card's width from 900 px (`pfBarsFit()`); a new drawn chart goes through `pfBars()`, `ckW()` or a
  `max-width`. Flags is one column in this look, not the older looks' 330 px rail.
- **Under the look only the open goal's card is on the page**, so anything that finds a goal's card by its place is wrong there
  (`injectRoadCharts()` asks `pfUi.goal`).

**Settings is not shown inside the Hub** (his call, 2026-12-26, `v7zl`). It is still routed in the Hub's group (every section is in
exactly one) as a `row` view, but its entry is in the side menu's lower block (`pfSideHTML()`), the Hub is not lit on it
(`pfInSettings()`), and there is no row on Now. **The menu button stays on a phone** under this look: without it Settings
cannot be reached. Do not hide it with the other top-bar buttons.

**Documents, Search and the quick log forms** (under the Performance look only; built 2026-12-23, `v7zf`; no switch, no call, nothing stored)
- **A document never holds a number.** The text of `PF_DOCS` has `{TOKENS}`; `PF_DOC_NUMS` reads the code's own constant (`()=>NAME`) or
  changes its unit, when the page is drawn. No digit and no number word in the text; "on" and "off" are `ovOn()` / `lfbOn()` at that moment. The suite checks both.
- **A rule that changes changes its document in the same build.** The suite catches a number, a function name and a missing switch. It
  cannot catch a sentence that is no longer true: grep `PF_DOCS` for the function you changed (each topic lists its own under `code`).
- A document says what the app does: no training or food advice, no research claim, nothing of his data, no key, no link. What the code
  does not show is left out.
- **A new `OV` switch needs nothing here** (the list is drawn from `OV`), but it goes in the `sw` of the topics it changes.
- **Search only reads**, is built each time (`pfFindIndex()`), and opens things through the app's own routes. A card that moves or is
  renamed (its `data-pf`) is changed in `PF_FIND_CARDS` too; the suite walks every row.
- **The quick forms add no writer**: `addWeight({d, v})` and `pfNutSave('q')` are the Body screens' own with the same checks, and give back
  `{ok, say, row}`. The markup is one function for both places; the layer's ids start with `q`.
- **`#pfPanel` is outside every section and never up on LIVE** (`pfLiveTick()`, `pfLiveOn()`). What he typed on the screen under it is kept by `pfKeepTyped()`.
- **`#docs` is made by code while the look is on, and removed with it** (`pfDocsSec()`), so `look_same.js` still says 0. A new section that belongs to one look does the same.
- With Organization off Docs has no tab (`row:true` in `NAV_HUB_PF4`): more than five tabs is a strip that a wide window hides.
- A new class in this look: grep it first. `.pf-fr` was taken, and only a screenshot showed it.

## V6 (started 2026-12-13)

V6 builds carry a `v6` suffix. A V6 stage follows the V5 stage rules above (a switch in `OV`, a mutant per rule, the
moved-clock run, the story in HISTORY.md under "V6"). The Settings card is still headed "V5 switches".

**The strength rules** (`ovOn('strRules')`, free and held; read it through `strRulesOn()`; built 2026-12-13, `v6a`)
- **Every rule here sits behind `strRules`, and it is held**: it changes what he lifts. Off, `recommend()`,
  `classifyDecision()`, `exRepMode()`, every card, prompt and tool description are byte-identical to `v5u` (replayed: 0
  differences in 633 prescriptions; 168 cards, prompts and engine reads compared across builds on his state).
- **A strength lift drops only after `STR_MISS_RUN` (2) misses in a row at one load** (`strMissRun()`, both trees,
  between the ceiling block and the stall branch). A miss is a SESSION in which a set at that session's top weight
  came in under `STR_LO`; a 1RM-test set (`s.rm`) is never a miss, and neither is a ramp set under the top weight. The
  run is counted newest first over `historyFor(nm, {slot:true})`: a session in range at that weight, or a different top
  weight, ends it; a deload session neither counts nor clears (it is not in that history). One miss holds
  (`str-miss`); two or more drop exactly one increment (`str-drop`). Only a strength lift is ever counted (`str` in
  both trees): any other lift under 3 reps keeps the old tree.
- **A session that reached the ceiling is never a miss** (`atCeiling()` inside `strMissRun()`, handed each tree's own
  `hi`): two sets at 6 with a third under 3 earned the jump, so it ends the run and shows no hint.
- **A strength lift never takes the single-failure step-back with the switch on** (`deload-back`, both trees). That
  is the one place this stage is heavier than the old engine, by his choice, so its replay runs with `--allow-heavier`.
- **The rule runs before the stall branch.** Two misses at one weight are usually also three flat sessions, and the
  stall branch only holds. Keep the order in both trees.
- **Form Focus still wins**, and `intraAdviceCalc()`'s in-session back-off after a failed set is untouched.
- **In a strength phase every lift that is not a strength lift trains `STR_ACC_LO` to `STR_ACC_HI` (6 to 8)**
  (`exRepMode()`, after a rep-range experiment and strength mode, before the phase's own range). Worked out when read
  from the phase's dates; nothing is written into `S.meso`, which still stores 3 to 5. Form Focus keeps its own range.
  The last two returns of `exRepMode()` (the hypertrophy bands) are not this stage's.
- **With the switch on every label says what the block trains** (`strRangeTxt()`: the Plan hero, the segment card, the
  calendar, the week overlay, the builder, LIVE's chip "Accessory · 6–8", a chat card, `set_block_lift`'s description,
  the phase line and the week-plan line in the prompts). Each is the strength phase's only: any other phase reads its
  own range, switch on or off. A new label for a strength phase asks `strRulesOn()` and uses `strRangeTxt()`.
- **The switch is never written into the plan.** The generator always stores "accessory work at your normal rep
  range" (`STR_RAT_OLD`); the block card rewords that line when it is shown with the switch on, and never rewrites it.
- **A block that is ahead is listed with the ranges the block trains, only with the switch on**
  (`mesoUpcomingBlockLine()` → `strAheadLiftText()`): the block's own slots decide (Form Focus, a rep-range experiment,
  STR 3-6, else 6-8), line for line what `agContext()` says once the block is in force. Off, it is `agSplitLiftText()`
  by name, byte for byte as before.
- **The purpose line is one sentence, only with the switch on** (`strPurposeLine()`): on the Plan hero and once per
  strength block on the block card, outside every fold. Off it would be false, so it is absent.
- **The miss hint is worked out when read and shown only when it is true for the weight on the card**
  (`strMissLeft()`, `strMissHint()`): at least one miss left, the card's weight is the missed weight, no deload, no 1RM
  test, no reset in force, no today-only change. Drawn by `renderLive()` only (a chip with words on the active card, a
  line on the up-next row). Never stored, and it does not change during a session.
- **A recover day never goes under his last top weight less one increment** (`buildOneLiveExerciseBase()`, switch on,
  every compound): after a step-back the normal plan is already there, so a recover day takes no second step. "Last top
  weight" is the slot's own (`historyFor(nm, {slot:true})`), never the other day's.
- **The agents get one sentence on the two-miss rule, only with the switch on** (`strTxt` in `agContext()`). With no
  strength lift, no strength phase and no strength block ahead a prompt is byte-identical on and off; the block tool's
  description is the one text that follows the switch alone.
- The suite runs the rule with `engine2` off and on (his own state has it on): the agreement grid and the stall order.
- The replay cannot see a strength block (it rewinds logs, and the plan's dates are today's), so a change to the
  accessory range is checked with a forward preview of the block's days, switch off against on.
- Known and left alone: with the switch off `mesoUpcomingBlockLine()` still lists a coming block's lifts with
  today's ranges (off must stay byte-identical).

**The experiment chip, CHARLIE's remit, one key for the chest-fly machine** (built 2026-12-13, `v6b`; **no `OV` switch**:
none of the three changes a prescription or adds a call, a tool, a fix type or a write path)
- **Today's experiment chip is one wrapper** (`expChipHTML()`: `div.cc-exps` holding a `button.cc-exp` per running
  experiment, `''` when none; `opts.list` for a caller with several, `opts.head` for the fold's "Experiments" heading).
  **A fold body is a plain block, so a card in it brings its own gap**: the margins are scoped to `#home .sub-body`
  (20px above the heading, 8px under a heading), never on `.cc-exps` itself, because the old layout's `.cc-main` already
  has a column gap. The chip opens the screen the card is on (`orgOn() ? 'hub_out' : 'ops'`). It only reads.
- **CHARLIE's remit is consistency and overall recovery, the schedule and logistics (gym days, trips and holds), time
  in the gym, and staying on track.** That is WORDS: `AG_ROLE_BRIEF.charlie`, the one line in `agSharedBrief()`,
  `AGENTS.charlie.role` (which keeps the word "schedule": it is the chat prompt's fence) and ZULU's chat line. Its
  powers did not grow: `AG_FIX_ALLOWED.charlie` and `CHAT_LANES.charlie` are pinned by the suite.
- **CHARLIE does not read when he starts** (his call). `svSheet()` has no `start`, `svContextLine()` no "Start time"
  line, and `SV_LATE_MIN` and `svClock()` are gone. Do not bring it back as a "consistency" read.
- **Time in the gym is the sheet's Session length line and nothing else.** There is no rest-timer data line, so no
  prompt says "past the rest timer". **No recovery reading is on the sheet**: recovery is CHARLIE's to look up with
  the read tools it already had. A new line on the sheet is new data in a prompt: ask first.
- **One machine under two names is one lift** (`exFamilyKey()`: a pec dec / pec deck in any spelling, or a fly ON a
  machine; never a reverse, rear-delt, cable, dumbbell, incline or press name, and never a bare "Chest Fly", "Pec Fly"
  or "Butterfly"). Every token is anchored with `\b`. A new family is a new key and a new row in `EX_FAM_REF`, with
  its own in and out lists in the suite.
- **`exSameLift()` is "the same lift"; `exAcceptAdd()` is "a name an agent may add"** (`exAcceptName()`, then his
  spelling of the family if he trains one: in a split first, then last logged). Used by the queue's `addEx` and
  `swapEx`, by chat's add, swap, block-lift and today-only cards, and by `agRejectReason()` (the same calls, so the
  reason names the rule). **It only refuses more or maps onto a lift he already trains; nothing refused before passes.**
- **Never for `rename_exercise`** (the merge tool: "rename Chest Fly Machine to Pec Deck" stays a rename), and
  **never inside `invNormName()`, `agResolveExName()` or `historyFor()`**: an alias is still not "a lift he trains"
  for a reset or a set count, and two names stay two histories until he merges them.
- **The sharp rule follows the lift, not the spelling** (`agSharpNearAdd()`): mapping a name must never dodge a flag.
- **An alias is never a candidate** (`swapCandidates()`: skipped when its family is the lift replaced or anything
  excluded, one row per family otherwise), so the stall line, `selCandidates()`, `swtCheck()` and both pickers agree;
  Investigation asks `invInSplitAs()`, and `invApplyFix()` withdraws a stale alias fix at his tap and says why.
- Not done, his to decide: the muscle-map and classifier corrections for these spellings (`musclesFor()`,
  `LIFT_FACTS`, `swapPattern()`, `swapEquip()`), `selDup()`, `HUB_ROLE.charlie` ("Logistics"), HOTEL's "Usual start"
  row, `EVD_ROLE.charlie`.

**Rep bands** (`ovOn('repBand')`, free and held; read it through `bandOn()`; built 2026-12-13, `v6c`)
- **Every rule here sits behind `repBand`, and it is held**: it changes what he lifts, mostly upward (70 of 633
  prescriptions heavier in the replay). Off, both trees, `exRepMode()`, LIVE, the cards and the prompts are as in `v6b`
  (replayed: 0 differences). A change here is replayed with `--allow-heavier` and the whole list goes in front of him.
- **A hypertrophy lift trains three rep values from the bottom of its range** (`bandOf()`, 8-12 becomes 8-10), applied
  only in the last two returns of `exRepMode()` and worked out when read. Strength mode (3-6), accessories in a strength
  block (6-8) and a rep-range experiment are never banded. Form Focus trains 12 to `FORM_BAND_HI` (`formRange()`; ask it,
  never `FORM_HI`).
- **Every top set at the top of the band moves the weight**, with at least two top sets (`engThinTop()`). Form Focus
  moves on that too when none was a grind or a failure (`bandFormPlan()`, one answer for both trees), beside its
  three-easy-sessions rule. The 0.5 lb bodyweight placeholder is never a load to add to.
- **No target asks for a rep past the band**, in either tree, mid-session or as a PR to chase. A jump passed up
  `ENG_PASS_JUMPS` times becomes a smaller step, or one plain hold (`band-hold`) and is then asked again.
- **A plate lift's step is one the band can carry** (`bandStep()`): when his own increment would land more than
  `BAND_LAND_UNDER` reps under the floor, the largest 10 lb multiple that still predicts the floor. Only ever smaller.
- **A rep best at a weight he already owns is recorded and never a headline** (`bandPrOk()`: the celebration, the e1RM
  chip, LIVE's PR watch, the bell). PR History itself is unchanged (e1RM).
- **The marker and the next weight are worked out when drawn, by `renderLive()` only** (`bandMark()`): the weakest set at
  his last top weight, always with words, unmarked when the weight changed, absent on a strength lift, a deload and a
  1RM test. "Next" is the step the engine would really ask (`bandNextW()`). The set's reps still pre-fill as one number.
- A label for a phase's reps goes through `phaseRepTxt()`; nothing is written into `S.meso` or his Settings range.

**Rep range by lift** (`ovOn('bandByLift')`, free and held, needs `repBand`; built 2026-12-26, `v7zk`; his plan)
- **`bandChoice()` is the one place that decides 8-10 or 8-12**, read through `bandWide()` by `exRepMode()`, `bandLift()`, `bandEx()` and
  both trees. No second copy of the rule. One step over `BAND_WIDE_PCT` (8) of his last top weight keeps the whole range.
- **A wide lift behaves as with rep bands off, except that `bandStep()`'s cut of a plate jump still applies**: going wide
  must never ask for a bigger jump than the band did (bands off would, on a light plate lift).
- Never asked of Form Focus, strength mode, a rep-range experiment, a strength block's accessories, MAXED, bodyweight.
- His pick is `S.bandRange[name]` (absent is Auto), in `SYNC_PARTS`, moved by a rename. The card says why, and says when a lift changes.
- A change to the rule is replayed with `--on bandByLift --allow-heavier` on a state with `repBand` on.

**A 1RM test is not a working set** (`engHist()`, `v6c`, a bug fix with no switch): the engine's own reads
(`recommend()`, `classifyDecision()`, `strMissLeft()`, the recover-day floor, `intraFirstAim()`, `deloadExercise()`) skip sets
marked `rm`, and a session that was only the test. A lift with nothing but tests keeps them. A new engine read asks
`engHist()`, never `historyFor()`. Records, charts and "Last time" still show the test.

**Several experiments at once** (built 2026-12-13, `v6d`; no switch: with one running everything is as it was)
- **`expRunning()` is the one reader of what is running**, and it is pure (Today only reads). `S.experiments.active` holds the
  first and `more` the others; `more` exists only while two or more run, so no migration is needed and an older build still
  reads a valid state. Never read `.active` directly.
- **`expClash()` is the one check on running side by side**, asked by every way a test can start: at most
  `EXP_MAX_RUNNING` (3), never two on one lift (`exSameLift()`; a swap trial holds both its lifts), one whole-session test,
  one swap trial.
- **The cool-down is per subject** (`expCooling()`, from the history): the same lift, or any whole-session test after one.
  `lastEnded` is still written for an older build and no longer read.
- **Each keeps its own baseline, count and end** (`expEnd()`); `expTick()` measures all that are due before it closes any, with one `save()`.
- **A whole-session score leaves out a lift another running test is changing** (`expScore()`).
- **An overlap (same muscle, or a whole-session test beside another) is a warning, never a refusal** (`expOverlapNote()`).
- With one running the agents read the same line as before; the menu is now offered while a slot is free.

**The weekly volume heatmap** (built 2026-12-13, `v6e`; no switch: read-only, free, and no prompt reads it)
- **`volZones()` is the one result**: worked out when read, never stored. Six levels (`VZ_LEVELS`), each a word; the ideal
  zone is drawn in `--zone` blue and never without the word. A read that throws says so and judges nothing.
- **`HM_GROUPS` is the heatmap's own list. Never extend `MUSCLE_GROUPS`** (a nightly prompt, a data tool, the split
  generator), and never change `musclesFor()` for it (the pain rules read it). `HM_FINE` adds calves, forearms, traps,
  lower back and adductors from the app's own `LIFT_FACTS`, every token anchored; his split spells it "Calve".
- **An input only lowers a zone or leaves it**, never above the guide: his usual (`VZ_BACK` ordinary rotations, a deload or
  held one left out), recovery (`stdRecovery()`, so a provisional WHOOP reading never counts; check-ins when there is no
  WHOOP), a gap of `VZ_GAP_DAYS` to `VZ_GAP_MAX` days.
- **The window is his split week** (`hmPassAt()`, `v6o`, 2026-12-18; it was a rolling rotation): one pass from its first day. A
  strength block runs its own pass, a block, rest week or deload cuts off the ordinary one, and a rest week shows the last split
  week before it. Sets still scheduled count (`hmPlanned()`): under the zone but covered is `due`, which the muscle map reads as on target.
  **The heatmap's word is one of six, for the sets done** (`hmDoneLvl()`, his call 2026-12-22): never "on track" or "plan short".
  Usual is the earlier whole split weeks of the same kind. A deload or held days in it: the sets are shown, nothing is judged.
- **Traps, lower back and adductors are counted, not judged** (`HM_COUNTED`). Replay the levels before moving a `VZ_*`.
- **The weekly muscle map is the same read** (`bmWeek()`, `v6o`): same week, sets, credit and level; its legend follows the mode.
  Never give the map its own thresholds again. The other three modes are unchanged, and so are the model's four old colours.

**Every other night, and training mornings only** (his call, built 2026-12-13, `v6f`; no switch: it lowers spend)
- **`agNightDue()` is the one answer to "is tonight a check night"**, asked by both gates (`agMaybeAutoRun()`, and again
  after the pull in `agConfirmGateThenRun()`). Counted from `AG_NIGHT_ANCHOR`, a constant, never the day of the month. A run
  night that never ran is caught up the next night. "Run cycle now" ignores it.
- **The clock Worker still starts the job every night. Do not skip slots there**: the app decides, the Monthly Review rides
  the slot, and the missed-slot check needs them. An off night stamps `runner.autoAt` once (`did:'off'`), or the 30-hour
  clock reading would call a healthy clock dead.
- **No automatic brief on a rest day** (`agBriefDayOn()`, through `currentDayKey()`), the rescore rewrite included. The
  reason it leaves is printed in the public Actions log, so it never says "rest day" there.
- **A skipped night loses nothing**: the next check reads the session from the night between (`agTodaySessionNote()`), and a
  red Standard leads the next brief (`stdBriefRows()` compares with the last brief, whatever its date).
- The suite stubs `agBriefDayOn()` open for the older brief sections (`briefDaysAll()`); a new brief test calls `briefDaysReal()`.

**The rest nudge** (`lfbOn('rest')`, per device, on): one line on the rest card at `REST_OVER_MULT` times the target. A clock
only: no claim about what a long rest costs, no status colour, nothing written, never on a 1RM test.

**A hold over planned gym days** (`holdNotifItems()`): an Inbox note for exams up to `HOLD_WARN_DAYS` ahead, and a line
on the hold's card. It moves nothing, is not a request, and no prompt carries it.

**Backup status, why this weight, the calls over time, the warm-up ramp** (built 2026-12-13, `v6g`; no switch: all read-only)
- **`syncHealth()` is the one answer to "is it backed up"**, from what this device's own pushes did (`ironhub:syncnote`, per
  device, never in `S`; `S.meta.lastSync` can be the other device's). It reports only: it never pushes, retries or saves, and
  an automatic push that fails is always noted. Failing means `SYNC_FAIL_N` tries over `SYNC_FAIL_MS` while online, with
  something still to upload; then Settings is red and the Inbox says so (`sync:`, a failure). Less than that is "waiting".
- **`whyRows()` is not a third tree**: it lays out what `buildOneLiveExercise()` already put on the lift, the rule in the
  engine's own words, and never works a rule out again. Off LIVE it builds as `todayKeyLifts()` does, never through
  `buildLiveExercises()`.
- **The changelog is worked out when read** (`rxLog()`): the decision and the plan are already on each log, so no copy is
  stored. A row where something changed keeps its own reason; a deload or an uncounted session is labelled, never a change.
- **A warm-up step is a load his gear can make** (`warmupPlanFor()`): never under the bar, no repeats, plates a side shown.
  Rounding is right there only because a warm-up is a guide; a working weight is still never rounded.

**Short on time, around a trip, the training calendar** (his yes 2026-12-13, built the same day, `v6h`; no switch)
- **`fitPlan()` only works it out; `liveFit()` is his tap, and one tap undoes all of it.** The order is fixed: accessory sets to
  2 from the end of the list, then whole accessories from the end (never under `FIT_MIN_LIFTS`), then sets off the other
  compounds. A strength lift, a lift the plateau watch flags, one with a set logged, a 1RM test and a deloaded lift are never
  touched; a compound is never left out. Still too long is said, never forced. No weight moves.
- **A lift left out for time is `quick[].dropped` on the log, never `removed`**: `selSkips()` does not count it (a permanent swap
  can be argued from that count), and the score is against the fitted plan. Anything that adds or takes a lift mid-session goes
  through `liveReindex()` (four things point at a lift by its place).
- **The calendar is a window, not a door.** `calDays()` is the one list, from `scheduledDayFor()`. An event is a day's name, a date
  and a time: never a weight, a reading or a note. Nothing reads his calendar. CHARLIE manages it by managing the schedule: there
  is no calendar tool, and adding one is a change to agent access (ask).
- **`gcalPush()` is computed, with no model call** (per-device URL and secret in `DEVICE_SECRETS`, out of `syncPayload()`, kept in
  `applyPulled()`; a 200 is not a success), plus two: only a `script.google.com` address, and **nothing is sent until his first
  "Write now" has landed** (`gcalNote().first`; a new address starts again).
- **The script writes only to the calendar it made, found by its saved id, and only to events it tagged.** A malformed list is
  refused whole (half a list would delete the other half). It adds `BATCH` events a request and reports `left`.

**The projection at a rep range, and when an experiment should finish** (built 2026-12-17, `v6k`; no switch: read-only, free, no prompt)
- **There is one formula, and `epleyW()` is it backwards.** The rep view is the e1RM fan times a constant, worked out when drawn on a
  COPY (`anEnsembleAtReps()`). `anEnsembleFor()` always returns e1RM: `predTick()` stores it and the prediction record is scored on it.
- **The line follows the low end of the range**, the high end is printed beside it, milestones are 5 lb steps of the weight shown, and
  "holding flat" is judged on the e1RM whatever the unit. With 1RM chosen the chart is the old one, byte for byte.
- **It is one top set, never a prescription, and it says so**, with the band's limit (his noise, not the formula's error). It is called
  rough when the range is `AN_REPS_FAR` reps or more from his recent top sets, 1RM included. A placeholder load gets no choice.
- "Mine" is the engine's own range (`formRange()` or `exRepMode()`), asked each time. Never a second copy of a range.
- **`expFinish()` is worked out when read and never stored**: the schedule ahead, less rest, held and deload days, with a strength block's
  own split. It says "won't finish in time" when the sessions run out first, and nothing at all when it cannot be read. No prompt has it.
- **`EXP_MAX_DAYS` is 40** (his yes, 2026-12-17; it was 28). He trains most lifts once in 8 days: check any limit against that.

**The sessions behind a point and a muscle** (built 2026-12-17, `v6l`; no switch: read-only, free, no prompt)
- **`logGo(id)` is the one way to open a session from another screen.** It clears the filter, pins the row past `LOG_ROWS`, opens and
  scrolls to it. It writes nothing. Choosing a filter drops the pin.
- **An e1RM chart can be read point by point (`opts.hover`), his own sessions only, never the forecast.** Without the option
  `anFanChartSVG()` draws byte for byte as before. The "Open" line sits outside the pointer box, and what was read is in `_ckSel`.
- `ckSession()` picks a point's session by `e1rmSeries()`'s own rules: never a deload or an uncounted one. Keep the two in step.
- The bodyweight chart has no session behind a point and offers none.
- **`hmDrivers()` uses `hmMusclesFor()`'s credit, so the sessions listed add up to the muscle's number.** The suite checks it per muscle.

**Bulk quality counts every lift** (`anBqLifts()`, `v6p`, 2026-12-18; no switch: read-only, no prompt)
- **Every lift with enough data is in the index, and the strength number is the MEDIAN** (`anBqMedian()`), the headline and the chart
  line both. Never cap the list by session count again: the top five turned his verdict round. RAPID reads this verdict.
- A lift with any placeholder or bodyweight load in the window (`anBqNoLoad()`) is left out and named on screen.

**The plates drawn, and the set just logged** (`lfbOn('plates')`, per device, on; built 2026-12-17, `v6m`)
- **The drawing follows the weight in the box, not the call**, from `plateCalc()`: one side, heaviest at the collar, a number on every
  plate. `livePlatesTick()` patches its own slot from `liveLogLabel()`; nothing is repainted and the slot's height is held.
- **A weight his plates cannot make is never drawn as a nearby one**: it names the neighbours (`gearNear()`; under the bar, only the bar).
- It says "one side shown", never "165 lb each side". Over `PLATE_DRAW_MAX` plates a side, and off a plate lift, nothing is drawn.
- **The set just logged lights once** (`liveSetPop()`, a class put on after the repaint, so a repaint cannot replay it). Nothing under
  reduced motion, and nothing is added to the set.

**Training weeks, the Standards as rings, the rest-day check-in** (built 2026-12-17, `v6n`; no switch)
- **`stdDay()` is the one judge of a past scheduled day**: done, extra, rest, miss, excused, blank. `stdShow()`, the training weeks on
  Progress and the Log's strip all ask it, so a hold or a day with a reason is a miss nowhere, and a day before the anchor is blank.
- A training week's count is planned sessions trained over planned sessions. A session on a rest day is drawn and never counted.
- **The rings replace the look's five cells** (`stdCellsHTML()`); the old look has none. A ring fills with its pillar's own count from
  `stdState()`. Bulk pace is a rate, so it is a gauge with the band marked. Held or no data is dashed and empty, never full.
- The word in a ring is short (`stdRingWord()`) and never names a level; the full reason is on the row and in the label.
- **A rest-day check-in is a record only** (`rest:true` on the row). `todayReadiness()`, `dayCall()` and `fatigueIndex()` skip it, so it
  moves no target and no later day's call, and LIVE still asks its own questions, which replace it. It is still a check-in for the history, the agents' list and the heatmap (two low ones lower a
  zone when WHOOP is thin). A new reader
  that can change training skips `r.rest`.
- The second answer saves it. Sleep is WHOOP's when it is dated today, else what he logged, else a third question.

| Stage | Status |
|---|---|
| V6 item 4 The strength rules: two misses before a strength lift drops, accessories 6 to 8 in a strength block, the purpose line, the miss hint | built 2026-12-13 (`v6a`), off until he turns it on |
| V6 items 1, 5, 6 The experiment chip clear of the plateau chips; CHARLIE's remit without the start-time read; one key for the chest-fly machine | built 2026-12-13 (`v6b`), no switch |
| V6 item 3 Rep bands, the band marker and the next weight on LIVE; a 1RM test no longer read as a working set | built 2026-12-13 (`v6c`), the bands off until he turns them on; the test fix has no switch |
| V6 item 7 Several experiments at once: three at most, never two on one lift, a warning when two touch the same muscle | built 2026-12-13 (`v6d`), no switch |
| V6 item 2 The volume heatmap: six levels, an ideal zone per muscle that moves with his training, calves and forearms | built 2026-12-13 (`v6e`), no switch |
| V6 section 10 Checks every other night, no brief on a rest day, the rest nudge, a hold over gym days | built 2026-12-13 (`v6f`), no switch |
| V6 section 11 Backup status, why this weight, the calls over time, a warm-up his gear can make | built 2026-12-13 (`v6g`), no switch |
| V6 his answers: a session fitted to his minutes, CHARLIE's suggestion around a trip (removed `v7zm`), the training calendar months ahead | built 2026-12-13 (`v6h`), no switch; the live calendar is off until he connects it |
| V6 The Workout Schedule Doc removed, replaced by the training calendar | built 2026-12-13 (`v6i`), no switch |
| V6 A rest or travel week on the plan is REST on every date | built 2026-12-15 (`v6j`), no switch |
| V6 section 12 #6, section 13 priority: the projection at a rep range, when an experiment should finish, a 40-day limit | built 2026-12-17 (`v6k`), no switch |
| V6 section 12 #5, section 13 #1: a heatmap muscle and a chart point open the sessions behind them | built 2026-12-17 (`v6l`), no switch |
| V6 section 13 #6 and #7: the plates drawn on LIVE, the set just logged lights once | built 2026-12-17 (`v6m`), a per-device switch for the plates |
| V6 section 12 #2, section 13 #3 and #4: training weeks on Progress, the Standards as rings, a rest-day check-in | built 2026-12-17 (`v6n`), no switch; the rings show under the look |
- **Which muscle a set counts for is `HM_FINE` over `musclesFor()`** (`v7zi`, his calls): a reverse curl is Forearms with Biceps half;
  a hammer or rope curl (he holds the rope palms in) Biceps with Forearms half. Rows, the squat and dips were left as they are.
