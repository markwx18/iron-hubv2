# Iron Hub V7 inventory (Stage 0)

Written 2026-12-22 on build `2026-12-22-v7g` (commit `0610a88`). This is the registry V7 builds on: every engine, rule, switch and agent the V7 plan touches, where it lives, and what state it is in. The plan is `Claude outputs/IRON_HUB_V7_OPS_PLAN.md`.

## How to read this

- A number after a name is the line of its definition in `iron_hub.html` at `v7g` (`recommend()` 4455). They were generated mechanically, so they are right for `v7g` and drift afterwards. Grep the name, do not trust the number, once the file has changed.
- **VERIFIED EXISTING**: the code was located and read. **DISABLED**: built, and off by default. **PROPOSED**: not built, planned for V7. **UNKNOWN**: could not be told from the repo.
- "Verified" here means **read, not run**. The descriptions come from eight read-only readers working on `v7e`, three commits earlier; `v7f` and `v7g` changed the bodyweight rate, the Approve repaint, fold CSS and heatmap words, and those are noted where they matter. Anything marked *suspected* has not been reproduced.
- Do not read this file instead of the code. Use it to find the code.
- **The names are checked by the suite** (section "V7 STAGE 9", since `v7p`): a function written here with its brackets that the app no longer has, or a switch missing from section 3 or left there after it is gone, fails it. The line numbers are not checked.

## 1. Baseline

| Check | Result on `v7g` |
|---|---|
| Syntax (acorn, both script blocks) | OK |
| `node test_agents.js` | 6377 passed, 0 failed |
| `node discord/test_worker.js` | 126 passed, 0 failed |
| `node clock/test_worker.js` | 22 passed, 0 failed |
| `node pantry/test_worker.js` | 35 passed, 0 failed |
| App file | 37,865 lines, 2.6 MB; `index.html` byte-identical (sha256 `30445c33...fc14d3`) |
| Backup of the app file and the suite | `C:\Users\markd\iron-hub-backups\2026-12-22\`, outside the repo, same sha256 |
| His state backup, engine replay baseline, screenshots, real spend | waiting until he says his session is done (the hold) |

## 2. The blueprint's status lines, checked

| Blueprint item | The plan said | Found | Label |
|---|---|---|---|
| Progression testing | Partly built, 6,354 assertions | About 196 suite sections. Dedicated sections for tree agreement, strength rules, rep bands, failures, swap trials, gear, deload. Form Focus has no section of its own | VERIFIED EXISTING, gap confirmed |
| Recommendation reconciliation | No single precedence map | Correct. The order lives in scattered comments. HISTORY's architecture map is names per area, no ordering | PROPOSED (stage 1A) |
| Explainable decisions | Largely built | `whyRows()` 17948 lays out what the builder already decided; `rxLog()` 17973 is worked out when read. The code (from `classifyDecision()`) and the words (from `recommend()`) are already separate | VERIFIED EXISTING |
| Volume and recovery | Built | `volZones()` 5356 | VERIFIED EXISTING |
| Deload and sync quality | Built | Built, with suspected gaps: see section 11 | VERIFIED EXISTING, gaps suspected |
| Background runtime | Built | Clock Worker, `agents.yml`, `runnerTick()` 37328, `agForegroundCheck()` 37650 | VERIFIED EXISTING |
| Agent coordination | "Agents do not chat" | Mostly right. They do read each other's clipped, parsed text (roundtable, Desk), as keys on existing calls. No free messaging, no raw replies passed | VERIFIED EXISTING |
| Shared event ledger | Does not exist | Correct. No event, finding or correlation id anywhere; only a run tag on log rows and proposals. **Since `v7p`** the conditions true now have stable keys, worked out when read (`opsNow()`) | VERIFIED EXISTING, reduced to stable keys (stage 3A) |
| Intelligence memory | Partly built | Notes, track records, marks, orders, questions, experiments. No store of hypotheses with evidence and outcome | Left out of V7, his to ask for |
| Daily and weekly cycles | Built, "nightly" out of date | Correct: every other night, brief on training mornings, weekly letter, monthly review (paid, off). The debrief has no call of its own | VERIFIED EXISTING |
| Natural speech | No single renderer | Correct. Speech exists only in the video letter. There is no shared error formatter and no toast helper | PROPOSED (stages 2D, 3B) |
| Permission boundaries | Kill switch and rate limits to confirm | At `v7g` the auto-run toggle did not stop the Monthly Review and there was only the monthly cap. **Since `v7p`** the one toggle stops every automatic route (`autoOff()`), and a daily limit stands beside the cap (`spendDayCap()`, $2). No hourly limit | VERIFIED EXISTING (stage 3A) |
| System registry | Partly built | HISTORY's map: 2 columns, 62 rows, no status, trigger or tests | This file, checked by the suite since `v7p` |
| Discord command center | Read-only, "CLAUDE.md keeps Discord read-only" | **The Worker already posts** to four webhooks on a 5-minute cron, and a workflow posts release notes. Read-only is true of Iron Hub's data, not of Discord | VERIFIED EXISTING; deployed state UNKNOWN |
| Trello queue | Not built | Correct. No mention of Trello anywhere in the repo | PROPOSED (stage 1D) |
| Security | Confirm no secrets in HTML | No literal secret found. `ghp_`, `github_pat_`, `sk-ant` appear only as input placeholders; no webhook or Trello URL | VERIFIED EXISTING |
| Visual audit, three prototypes | Not built | Correct. `Claude outputs/mockups/v5_looks.html` and four stage 10 screenshots exist | PROPOSED (stage 1C) |
| Navigation | Four groups plus Live | Correct. Five primaries plus LIVE would be six slots in a five-slot bar | Decided with the design |
| LIVE refresh | Count taps first | Counted: section 8 | PROPOSED (stages 1C, 5D) |

## 3. Switches

Read a switch with `ovOn()` 3087, never `S.overhaul`. `ovDefault()` 3086 is `!paid && !hold`. `ovSet()` 3111 is his tap. Card: `ovCardHTML()` 3145. The registry constant `OV` is at 3081; each stage adds its rows beside its own code.

| Key | Cost | Default | Row at | Label |
|---|---|---|---|---|
| `engineRecord` | free | ON | 4151 | Engine record |
| `engine2` | free, held | OFF | 4152 | Engine: learns from the jumps you pass up |
| `engPrompts` | paid | OFF | 4153 | Engine record in DELTA's nightly prompt |
| `strRules` | free, held | OFF | 4188 | Strength block: two misses before a strength lift drops; accessories 6 to 8 |
| `repBand` | free, held | OFF | 4259 | Rep bands: add weight at the top, stop chasing reps |
| `bandByLift` | free, held | OFF | added `v7zk` | Rep range by lift: 8–10 or 8–12 |
| `evidence` | free, held | OFF | 4949 | Evidence Library |
| `evidencePrompts` | paid | OFF | 4950 | Evidence in the agents' prompts |
| `organize` | free | ON | 12692 | Organization: one Inbox, lighter screens |
| `warmupStep` | free | ON | 16332 | Warm-up screen and gear |
| `webLookup` | paid | OFF | 20602 | Web lookup in the Hub chats |
| `standards` | free | ON | 29562 | Standards |
| `holds` | free | ON | 29664 | Holds (away, sick, exams) |
| `awayPlan` | paid | OFF | 29665 | Plan my trip |
| `deskPlus` | free | ON | 31246 | Desk: analyst cards and watches |
| `watchKey` | paid | OFF | 31247 | Watch proposals and wider charts from the coaches |
| `planRecord` | free | ON | 31248 | Plan of Record |
| `weeklyReview` | paid | OFF | 31590 | Weekly Review: ZULU writes the Plan of Record |
| `monthlyReview` | paid | OFF | 31591 | Monthly Review: standing orders |
| `videoLetter` | free | ON | 32820 | Video letter |
| `videoScript` | paid | OFF | 32821 | Video letter in ZULU's words |
| `analysts` | free | ON | 35610 | Analysts and squads |
| `squadPrompts` | paid | OFF | 35611 | Squad readings in the nightly prompts |
| `dossiers` | paid | OFF | 35612 | Lift dossiers from DELTA |
| `selector` | free | ON | 35740 | Selector and swap trials |
| `swapKey` | paid | OFF | 35741 | Swap trials from DELTA |
| `ruleOrder` | free, held | OFF | added `v7k` | Engine: your answers on which rule wins |
| `deloadMains` | free, held | OFF | added `v7h` | Deload check reads your strength lifts |
| `maintEst` | free, held | OFF | added `v7l` | Maintenance estimate |
| `opsFeed` | free | ON | added `v7p` | Health report for Discord and Trello |
| `msgShape` | paid | OFF | added `v7q` | One message shape for the agents |

30 rows. These are the code's defaults. **Which ones he has changed is UNKNOWN** until his state is read (CLAUDE.md says `engine2` is on in his state).

Per-device switches, never in `S`: `uiPref()` 15798 and `lfbOn()` 13896. `lfbOn` keys, all default on: `ghost`, `pace` (needs ghost), `e1rm`, `plan`, `score`, `rest`, `plates`. `uiPref` keys read: `look` (off), `depth` (basic), `nav.collapsed`, `live.wake`, `fuel.quick`, `fuel.liked`, `cal.days` (90), `app.lastExport`.

`msgShape` (`v7q`): `msgShapeOn()`. Its words are `msgShapeRules()` and `msgShortSpec()`, the gate on what comes back is `msgShort()`, and the sheet is `docs/V7_MSG_SHAPE.md`.

## 4. The engine and what can override it

All VERIFIED EXISTING by reading.

**The two trees.** `recommend()` 4455 writes the weight and the words. `classifyDecision()` 17452 gives the code. The readers found no behavioural difference between them. Branch order, both trees: first session; bodyweight; Form Focus block (step back, maxed, defer on a low day, increase, top of the band, build, hold); at the ceiling (maxed, low-day hold or defer, e1RM spike hold, grinders hold, passed-up plan as smaller step, band hold or rep target, double or single increase); then two-miss drop, one-miss hold, stall, in range, heavy strength attempt, failed-set step back, build. Only `recommend()` adds the "good day to push" note; a high tier never changes a weight.

**The build for one lift**, `buildOneLiveExercise()` 13080 over `buildOneLiveExerciseBase()` 13168, in the order the code applies it:
1. The day's call sets the tier (`dayCall()` 22185, `callTier()` 22273). Skipped in a deload.
2. A deload returns early with `deloadExercise()` 17735 (`deloadActive()` 17618). It beats everything below.
3. `recommend()` then `classifyDecision()`.
4. A reset hold replaces the weight for `RESET_HOLD_SESSIONS` 18658 sessions.
5. The slot's set count.
6. The call's bounds (recover: compounds one increment under the plan, never under last top less one increment with `strRules` on; accessories one set fewer). The pre-workout strain floor sits inside `dayCall()`.
7. Experiment note, back-off, home rounding, Form Focus against strength mode.
8. In the wrapper, after all of that: a today-only chat change (`todayAdjApply()` 13090), then the coach note. **A today-only change therefore overrides a deload**, which the prompt text describes as intended.

**Rep range**, `exRepMode()` 3457: a rep-range experiment, then per-lift strength mode, then the strength-phase accessory range (`strRules`), then the phase's range, then the Settings range, the last two banded (`bandOf()` 4264). Form Focus then overrides the range in both trees.

**Which day and which lifts**: today's override, then a strength block's rotation (`mesoRotationDayFor()` 20913), then a one-week change (`tsDayOn()` 3685), then a rest segment, then the cycle or weekday map, all inside `scheduledDayFor()` 3615. The split in force is `activeSplitObj()` 20843 (a swap trial's view is `swtView()` 20860); a writer asks `baseSplitObj()` 20834.

**Engine helpers**: `engOn()` 4163, `engHist()` 4170, `engPasses()` 4372, `engPassPlan()` 4425, `strRulesOn()` 4189, `strMissRun()` 4214, `bandStep()` 4283, `bandFormPlan()` 4293, `intraAdvice()` 13358, `intraFirstAim()` 13376, `intraAdviceCalc()` 13394, `historyFor()` 4056, `sessionMods()` 6717, `liftLoad()` 4689.

**Recovery and fatigue**: `todayReadiness()` 5983, `recoveryBaseline()` 22092, `fatigueIndex()` 21966, `deloadWindow()` 17610, `deloadCheck()` 16047. `deloadCheck()` names `'Barbell Bench Press'` and `'Barbell Back Squat'` as literals (no deadlift), with thresholds written inline.

**Surfaces outside the builder**: `exBlockHTML()` 6073 (the old Today, noted as hidden) applies only `recommend()` and a reset hold. A 1RM warm-up path calls `recommend()` raw.

**Every path from an agent to his plan** (each needs his tap, each is re-validated):
- The queue: `agValidateFix()` 28221 = `agValidateFixShape()` 28226 then `agConflict()` 28185; `agApprove()` 28576; `agApplyFix()` 28531. Fix types by agent in `AG_FIX_ALLOWED` 28076: CHARLIE `schedule`, `cycleSchedule`; DELTA `liftReset`, `deload`, `addEx`, `swapEx`, `setCount`, `experiment`; ECHO `cal` (up to 500 a change), `pro`, `fuelFood`, `experiment`.
- Chat cards: `coachToolDefs()` 19049, `coachValidateAction()` 19339, `coachExecuteAction()` 19721, lanes in `CHAT_LANES` 19021, at most `CHAT_CARDS_MAX` 19045. LIVE's DELTA is limited to `LIVE_DELTA_ACTIONS` 14323.
- Investigation's button: `invApplyFix()` 18588.
- The validation lives in the validators, not in `agApplyFix()`. **Any new caller of `agApplyFix()` would skip it.**

## 5. The agents

All VERIFIED EXISTING by reading unless marked.

**Who**: `AGENTS` 27820. ZULU leads; CHARLIE, DELTA, ECHO. Model `AI_MODEL` 7881 (`claude-sonnet-5`). Voices `AG_VOICE` 30658, roles `AG_ROLE_BRIEF` 30620, shared brief `agSharedBrief()` 30567, how sure to sound `agEvidenceRules()` 30589. Context: `agContext()` 29018, `agBaseContext()` 30757, `intelSummary()` 23661.

**Every trigger that can start a model call**

| Trigger | When | Auto or tap | Route | Where |
|---|---|---|---|---|
| Check: three specialists in parallel, then ZULU | from 9 PM every other night (`agNightDue()` 27861), with catch-up | auto | `night:<agent>` | server; device after a grace period |
| Run cycle now | button | tap | same | device |
| Weekly letter (`agWriteLetter()` 32748) | inside the check on Sunday, or Monday catch-up | auto or tap | `letter` | wherever the check runs |
| Morning brief (`agRunBrief()` 37061, `agMaybeMorningBrief()` 37170) | training days, waits for WHOOP | auto | `brief` | server or device |
| Write it now, Reload | button | tap | `brief` | server dispatch, else device |
| Monthly review (`monthlyMaybe()` 31971) | once a month, server only, paid switch | auto | `monthly` | server |
| Hub chats, LIVE's DELTA (`liveDeltaSend()` 14343) | send | tap | `chat:<id>`, `live:delta` | device |
| Forecast, week plan, trip plan, screenshot import | button | tap | `forecast:<agent>`, `weekplan`, `awayplan`, `import` | device |

Runner: `agRunAll()` 32441, ingest `agIngest()` 32344, gate `agConfirmGateThenRun()` 37585, schedulers `agMaybeAutoRun()` 37553 and `agForegroundCheck()` 37650, brief days `agBriefDayOn()` 27882.

**What flows between agents**: the specialists run in parallel and cannot see each other that night. ZULU gets each one's parsed summary, or "DID NOT REPORT". The roundtable (`agRoundtable()` 30920) carries last night's summaries clipped to 300 characters and one peer line of 200. The Desk (`agDeskItems()` 30992) carries up to 2 posts an agent a night. All of it rides existing calls.

**What is recorded about a run**: `agLog()` 27967 rows (capped at 120, synced in `S.agents`), a run tag on rows and proposals, `S.agents` fields, the usage log (`ironhub:usage`, per device, no run id), the synced spend rows (`S.spend`, 70 days), the brief trail (`briefNote()` 37141, per device). **No event ledger and no correlation id.** Since `v7p` the rows a condition is read from carry a `code` and a `key`; `opsRuns()` reads the finished checks back out of them.

**Dedup**: in code, an identical waiting fix is dropped, a same-target fix supersedes, a fix rejected within `AG_REJECT_QUIET_DAYS` 32343 (14) is not re-queued, diagnoses and dossiers have quiet periods. Free-text findings have only a prompt instruction, no code dedup.

**Spend**: one transport `aiSend()` 8162, body `aiBody()` 7901, gate `spendPreflight()` 8036 and `spendManualOk()` 8045, pricing `aiUsageCost()` 8060. Cap $20 a month by default across devices, warning at 80 percent. At the cap the automatic routes throw and tapped ones ask. Tool loops are bounded by `AI_TOOL_ROUNDS` 19910. `max_tokens` by route: check and letter and brief 16000, monthly and forecast 8000, chats 4000. **Since `v7p`:** a daily limit for the automatic routes (`spendDayCap()`, $2 by default, all devices), and `S.agents.autoRun` is the one switch for every automatic route, the Monthly Review included, declined inside `spendPreflight()`. No hourly limit. A current measured cost per night is UNKNOWN from the repo.

**Memory**: coach notes (40, by his tap), proposals (expire in 7 days), track records worked out when read (`agOutcome()` 28630), standing orders (35 days), questions, the Desk (14 days shown), and synced rows for predictions, forecasts, marks, watches, the plan record and letters. Experiments are the only stored hypotheses.

**Server**: `scripts/agents/run.js` loads `index.html` in jsdom, calls `runnerTick()` 37328 then `runnerFlush()` 37376. `agents.yml` is `workflow_dispatch` only. Secrets by name: `ANTHROPIC_API_KEY`, `IRONHUB_GIST_ID`, `IRONHUB_GIST_TOKEN`, `IRONHUB_STATE_GIST_ID`, plus the WHOOP three.

## 6. Sync

VERIFIED EXISTING by reading. State: `DEFAULT_STATE` 2969, `load()` 3028, `save()` 3341, `REMOVED_STATE_KEYS` 3069, `RETIRED_SETTINGS` 3068, `DATA_FIXES` 3174.

**Push**: `save()` stamps `changedAt`, arms `schedulePush()` 9928, writes `localStorage`. `syncPush()` 9080 first runs `syncReconcileBeforePush()` 9051 (one GET, a merge, no push if the gist cannot be read; "not applied" is asked of `syncSeenAt()` 8589), then PATCHes `syncPayload()` 8603 through `syncFiles()` 8749, then checks `syncOverwrote()` 9150 and repairs with `syncRecoverOverwritten()` 9155 and `mergeHistoryWhere()` 3395.

**Pull**: `autoPullOnLoad()` 9977 at boot and `bgSyncTick()` 37743 every minute while visible. `applyPulled()` 9775 replaces `S` whole, keeps `DEVICE_SECRETS` 12597, merges some agent state and WHOOP, then re-adds local history rows newer than the older of the snapshot and this device's last push.

**History collections** (`SYNC_HISTORY` 3354) and their key prefixes: weights `w`, nutrition `n`, readiness `r`, logs `l`, prHistory `p`, pain `x`, practice `b`, sessionMeta `m`, predictions `q`, forecasts `f`, forecastRatings `v`, liftNotes `k`, dayReasons `y`, holds `h`, schedTemp `t`, replyMarks `u`, swapTrials `s`, watches `a`, planRecord `o`, letters `j`, spend `$`, targetHist `g`. Photos and WHOOP are left out on purpose. **`d` is unused** and is planned for tombstones. `e|` appears as an id inside another collection (line 24794), so it is not used as a prefix by V7.

**Backup status**: `syncHealth()` 8910, `syncNote()` 8902, `syncNoteSet()` 8903, message line `setSyncMsg()` 8888. States off, ok, pending, manual, waiting, failing. The wording is already plain ("Not backed up since... Everything is safe on this device").

**Logging never waits on the network**: `logLiveSet()` 14787 writes only the local draft, and `endLiveSession()` 14902 is not async. A session never ended is saved at a later boot (`liveRecoverStale()` 13060).

**Secrets**: the API key, GitHub token, gist id and calendar credentials sit in `S.settings` in `localStorage`, stripped from the push and the export. `syncPayload()` and `DEVICE_SECRETS` are two separate lists: a new device secret must be added to both.

## 7. Bulk and Fuel

VERIFIED EXISTING by reading, `v7g` behaviour noted.

- **Weigh-ins**: `addWeight()` 10277. One row a date, refused outside 80 to 400 lb, a confirm on a 10 lb jump. Manual entry only; no import path.
- **The rate** (`v7g`): `bulkRate()` 7187 over `bwRateWeeks()` 7151. Only finished Monday-to-Sunday weeks with 4 or more weigh-in days, at least 3 such weeks, a regression over the weekly means from `bodyweightSeriesSmoothed()` 7133. The result carries `through`, shown by `bwThrough()` 7162. ECHO alone also gets a 14-day daily line (`bwEarlyLine()` 7166), labelled as never enough on its own for a calorie change.
- **The bands**: `bulkBand()` 7205. Losing under 0, flat under 0.15, under under 0.5, the pocket up to 1.0, hot above.
- **Smoothing**: the weekly mean is the only smoothing. The chart draws raw daily points. No trend line, no outlier handling past the entry check.
- **Intake**: `addNutrition()` 10288 is the only writer of `S.nutrition`. One row a day (calories, protein, `est` for a bucket midpoint). Week card `nutWeekCard()` 10105.
- **Targets**: `calTarget()` 10021 and `proTarget()` 10022 are stored settings, not a formula. They change by his form, an approved fix or a chat card, each recorded (`fuelTargetHistory()` 10041). The target in force on a past day is `calTargetOn()` 23023. Tiers: `nutTierCal()` 10048, `nutTierPro()` 10055.
- **The planner**: on the device, no calls. `FOOD_DB` 10583, `S.fuel`, workout time (`setFuelWorkoutTime()` 10478), training day through `fpWorkoutToday()` 10964. It reads the targets and the day type. **It reads neither the rate nor the intake log.** "Already eaten" is a typed number held in memory.
- **Bulk into fuel**: `investigateBulk()` 18319 offers +300, +250, +150 or -200 by band, and does not check whether he is eating the target.
- **Intake into the bulk read**: `fuelVsResults()` 23484 groups weeks by calorie tier against the next week's weight and e1RM. Bulk quality (`anBqLifts()` 24185, `anBqMedian()` 24168) reads weight and lifts, not intake. `renderBulk()` 10241 shows no intake.
- **Not built**: a maintenance estimate (nothing computes energy balance), a trend weight, a confidence read on the rate.
- **Suspected inconsistencies**: `fuelVsResults()`, `intelSummary()` and the 14-day badges judge past days against today's target, while the Standards and plan checks use `calTargetOn()`. `nutWeekCard()` includes today's partial row; the Standards, watches and `intelSummary()` leave today out. `fpWorkoutToday()` returns null once a session is logged, so the post-workout slot disappears.

## 8. Screens and LIVE

**Navigation** (VERIFIED EXISTING): `NAV_MODEL` 12706, `NAV_BOTTOM` 12738, `NAV_LEGACY` 12742, `showMainTab()` 12802, `navRenderSub()` 12786. Groups and views: Today; Train (Plan, Log, Library); Progress (Overview, Strength, Overload, Fatigue); Body (Weight, Fuel, Quality, Ready); Hub, in the top bar (Now, Agents, Desk, Outlook, Library); Settings, in the top bar. Bottom bar: home, train, LIVE, progress, body. A rail from 900 px, a drawer below. Schedule editing lives in Settings; there is no Schedule or Analytics group.

**Screens**: `renderHome()` 34385 and `homeZonesHTML()` 34540; `renderOps()` 36832, `renderHubNow()` 34946, `renderHubOut()` 34972, `renderHubLib()` 34990, `renderDesk()` 36972; `renderSettings()` 12204. Inbox `inboxItems()` 34855 over `notifItems()` 34604. Card budget `cbApply()` 35101 (`CB_BUDGET` 34783), depth `uiDepth()` 35039 and `DEPTH_TAGS` 35419. Folds `subSection()` 15811 and `rawFold()` 15825.

**The second look** (DISABLED by default): `LOOKS` 35200, `uiLook()` 35207, `lookOn()` 35212, `lookApply()` 35213. Gunmetal changes shape, the top bar, the alert band, Today's layout and the Hub's lanes, not only colour. LIVE is only reskinned.

**The third look** (DISABLED by default; offered on the Look card since `v7u`, its screens drawn one build at a time since `v7v`): the design he locked, `performance`, read through `pfOn()`. Five tabs: `NAV_MODEL` is a getter that gives `NAV_GROUPS_PF` under it and `NAV_GROUPS` otherwise. Today (Today, Plan, Log, Library), Progress (Overview, Lifts, Load), LIVE, Body (Weight, Fuel, Recovery), Hub (Now, Agents, Desk, Lab, and Settings as a row on Now). Its bars are `pfChromeTick()`, `pfNavTick()`, `pfSysRead()`; `navRehome()` keeps his screen when the look changes. Its parts (since `v7t`) are in their own CSS block between the `PERF-CSS` markers. Spacing and type tokens (`--pf-`) and the shared parts `pfHead()`, `pfCard()`, `pfStatus()`, `pfShape()`, `pfChip()`, `pfStats()`, `pfRow()`, `pfEmpty()`. A screen drawn to the design is listed in `PF_SCREENS` and built from `pfSec()` (a part the design draws, never folded), `pfMore()` (a part it does not, folded by the card budget) and `pfPart()` (one try for each part). Today is `pfHome()` (`v7v`). Progress (`v7w`) is `pfProgress()`, `pfOverview()` and `pfProgressMore()` on Overview, `pfAnPred()`, `pfAnOverload()`, `pfRoad()` and `pfAnPRs()` on Lifts, `pfLoad()` on Load; each section writes itself through `pfScr()`, a row that opens in place is `pfOpenRow()`, and bars over time are `pfBars()`. Body (`v7x`) is `pfBulk()` and `pfBulkQuality()` on Weight, `pfFuel()` on Fuel, `pfRecovery()` on Recovery; a choice between views is `pfModes()`, and a chart read by touch is `pfBarRead()`. The Hub (`v7y`) is `pfHubNowDraw()` and `pfInvest()` on Now, `pfAgents()`, `pfDesk()`, and `pfForecasts()`, `pfHubOut()`, `pfHubLib()` on the Lab. Plan (`v7z`) is `pfPlan()`, the Log `pfLog()`, the Library `pfLibrary()`; `pfSetGo()` and `pfPlanGo()` open a card on Settings and on Plan. Settings (`v7za`) is `pfSettings()`; `setParts()` holds each of its cards once for every look, `pfSetOpen()` opens one row of it, and `pfRowGo()` opens a row on another screen. LIVE (`v7zb`) is `pfRenderLive()`: `renderLive()` hands over at its top. The frame is `pfLvHead()`, `pfLvTabs()`, `pfLvTools()` on `<html data-pf-live>` (`pfLiveTick()`); the lift is `pfLvCard()` with `pfLvLabel()`, `pfLvLev()`, `pfLvSave()`, `pfLvFacts()`, `pfLvChips()` and `pfLvNotes()`; the rest is `pfLvRestHTML()`; sheets are `pfLvWhich()` and `pfLvSheetHTML()`; the warm-up, the screen before a session and the summary are `pfLvWarm()`, `pfLvIdle()`, `pfSumHero()` and `pfSumGrid()`.

**Documents, Search, the quick forms** (since `v7zf`, under the third look only): `PF_DOCS` (text) and `PF_DOC_NUMS` (its numbers, read from the code), `pfDocs()`, `pfDocsSec()`; `pfFindIndex()`, `pfFind()`, `pfFindGo()`; the layer `pfPanelOpen()` with `pfQuickWeight()` and `pfQuickFood()` over `addWeight()` and `pfNutSave()`; the sidebar's group `pfSideHTML()`.

**Design debt**: no spacing or type-scale tokens in the old looks; about 1,000 inline `style=` attributes; cards, buttons and chips are hand-written per screen; folds were the only shared helper before `v7t`; no toast helper, messages go through `alert()` and inline lines. 25 technical error strings were collected for stage 2D (for example "API <status>: ...", "Push failed (<status>)", "HTTP <status>", "Read failed", "ZULU unavailable: ...").

**LIVE** (VERIFIED EXISTING): `renderLive()` 13725, the active card `liveExHTML()` 14446, the 1RM card `liveExHTML_1rm()` 17309 (a separate card with no steppers or plates), warm-up `warmOpen()` 16411 and `warmScreenHTML()` 16455, rest `mountRestTimer()` 15187, `startRest()` 15162, `stopRest()` 15167, `skipRest()` 15185.

The active card can stack about 20 blocks: eyebrow, name, tool row, the big number, up to 5 chips, the band mark (`bandMark()` 4334), gear chips, build-up sets, the call box, the PR watch, the set rows, the last-session strip, two steppers, the plates (`livePlatesHTML()` 13487), four effort presets, the effort slider (`effLeverHTML()` 13650), pain, Log and Done, the rest note, the rest card with the e1RM chip (`lfbChipHTML()` 14044), three quick chips (`liveQuickHTML()` 14565), the fit chooser (`liveFitHTML()` 14634). Effort is asked twice, by presets and by slider.

Taps as built:

| Action | Taps | Handler chain |
|---|---|---|
| Log a set as prescribed | 1 | `logLiveSet()` then `startRest()` then `renderLive()` then `liveSetPop()` 13507 |
| Log with a changed weight | steppers plus 1 | `liveLogLabel()` 13513 patches the button; no select-on-focus |
| Correct a logged set | 3 plus typing | `editLiveSet()` 14763, `saveLiveSetEdit()` 14775 |
| Delete a set | 3 | `deleteLiveSet()` 14782, through `liveDropSet()`. Under the third look the last set also has a one-tap Undo, `liveUndoSet()` (`v7zb`) |
| Rest | starts itself; skip is 1 | `skipRest()` |
| Swap | 2 | `liveSwapPick()` 18234 |
| Next lift | 1 | `finishExercise()` 14816. Nothing advances on its own after the last planned set |
| Finish | 3 | `endLiveSessionConfirm()` 13347, `endLiveSession()`, close the summary |

What any LIVE change must keep: `LIVE_KEEP_INPUTS` 13691 (dockW, dockR, esW, esR, painNote, liveDeltaIn, rmNote); no repaint while an input has focus; every id and handler (HISTORY "V4 stage 4": dockW, dockR, dockEff, liveLogBtn, restSlot, sbClock, sbProg, sbFin, liveex-N, and the newer lvStage, lvGhost, lvPlan, livePlates, rtArc, rtTime, lfbChip); `liveSetToLog()` 14888 copies every set field; `liveReindex()` 14608 whenever lifts are added or removed by position; the 0 to 100 effort slider stays (his note).

**Since `v7zb`** the taps above are the two older looks'. Under the third look, measured in a real browser at 393 and 320 px: fix a logged set 3 without typing, take back the last set 1, finish 2. Add a lift, a 1RM test and the screen lock are one tap further away, in More. The whole table is in HISTORY, "V7 stage 5D".

## 9. Outside the app

| Piece | State | Label |
|---|---|---|
| Discord Worker (`discord/`) | Slash commands read the gist's `ironhub_data.json` and `discord_view.json`. A `*/5` cron (`runAlerts()`, `diffAlerts()`) posts new PRs, flags and requests, the brief and the letter to `WEBHOOK_PRS`, `WEBHOOK_ALERTS`, `WEBHOOK_BRIEF`, `WEBHOOK_LETTER`, deduped in KV. It never writes to GitHub or app state. A Standard turning red and a watch firing were left unbuilt | VERIFIED EXISTING. **Deployed** (his check, 2026-12-22): `/ironhub status` answers and posts arrive in `alerts`, `prs`, `daily-brief`, `weekly-letter`. The stage 11 commands (`standards`, `desk`, `plan`, `away`) do **not** exist for him: the commands were never re-registered, and the deployed Worker may be older than the repo |
| `discord-release.yml` | On a push to `main` that changes the build marker, posts one embed to `DISCORD_RELEASES_WEBHOOK_URL` if that secret is set | VERIFIED EXISTING; a `releases` channel and webhook exist in his server |
| `discordView()` 8682 | Builds the view from the app's readers (`dvStandards()` 8632, `dvDesk()` 8639, `dvPlan()` 8668, `dvAway()` 8676), capped by `DISCORD_VIEW_MAX` 8625. **Since `v7p`** also `dvHealth()`, `dvActivity()`, `dvEvents()` and `dvDirectory()`, to the contract in the ops branch's `docs/V7_OPS_SPEC.md`, behind `opsFeed`. **Since `v7r`** every condition in `OPS_KINDS` is sent but `auto-off`, which is the flag `health.auto`; `health.spend` also has the day, its spend and the daily limit. **Since `v7q`**, only with `msgShape` on: `dvRunShort()` adds `short` to an agent in `activity`, and `dvBrief()` a `brief` key | VERIFIED EXISTING |
| Clock Worker (`clock/`) | One cron every 30 minutes. Dispatches `agents.yml` at 21:00, 21:30, 22:00 and every half hour 06:00 to 10:30 Eastern. One secret, `GH_TOKEN`. Tested as making one request | VERIFIED EXISTING; running state UNKNOWN |
| `agents.yml`, `scripts/agents/run.js` | Section 5. Commits nothing. The public log gets clipped warnings and a mode line | VERIFIED EXISTING |
| `whoop-sync.yml` | Best-effort cron, writes `whoop_data.json` to the gist | VERIFIED EXISTING |
| Pantry (`pantry/`) | A Pages Function on `pages.dev`, because his home network blocks `workers.dev` | VERIFIED EXISTING |
| Training calendar | `calDays()` 8774, a script in his own Google account | VERIFIED EXISTING |
| Trello | Nothing | PROPOSED |

The repo is public, and so is every Actions log. The sync gist is unlisted, not private. Any endpoint the app or a phone must reach goes on `pages.dev`; server-to-server Workers are not affected.

## 10. Tests and tooling

- `test_agents.js`: one file, one jsdom loading the real app, about 196 sections marked `=== TITLE ===`, run in order over shared state. No shared fixture library: each section builds its own. Switches are stubbed by setting `S.overhaul` or replacing a reader (`orgOn`, `warmStepOn`, `agBriefDayOn`). **Two sessions cannot edit it at once.**
- `scripts/engine_replay.js`: `--state` then `--on <switch>` or `--a`/`--b`; `--allow-heavier`; exits 1 if B is ever heavier. It rewinds logs only.
- `scripts/clock_run.js`: the suite on moved clocks. **Its default dates are V5's**; V7 passes its own instants.
- `scripts/look_same.js --a old.html` (since `v7t`): every view, prompt and `discordView()` of two builds, byte for byte, in both old looks with Organization on and off, on made-up state. About two minutes. Since `v7zb` it also walks LIVE through 22 more states of a session, to the summary.
- `scripts/gist_restore.js`: `list`, `show`, `restore`. It can overwrite his live data and has no test.
- Not covered by any test found: a local unsent delete while another device has pushed; two devices editing the same row; unsent non-history edits through a reconcile; duplicates inside a pulled snapshot; two pushes in flight; a storage failure in `save()`; a duplicated session log.

## 11. Suspected defects (none reproduced yet)

**Update, stage 1A (2026-12-22):** the engine and LIVE rows below were reproduced, with six more found, in `docs/V7_DEFECTS.md` (D1 to D10, `node scripts/v7_repro.js`). **Stage 2A (`v7h`) fixed all but D7**, D4 behind a switch that is off. The order of every rule in section 4 is now `docs/V7_PRECEDENCE.md`. The sync rows are still unreproduced and wait for stage 2C.

**Update, stage 2C (2026-12-22):** the four sync rows below were reproduced against a fake gist, with two more (one row changed on both devices, one row twice in a cloud copy), in `docs/V7_SYNC.md` (`node scripts/v7_sync_repro.js`). **`v7n` fixed the first three and makes the fourth visible** (an Inbox note; nothing is merged). The two extra ones are proposals there, not built.

**Update, the final review (2026-12-23, `v7zc`):** four more were reproduced against the fake gist and fixed (S7 to S10 in `docs/V7_SYNC.md`): a restore undone by an old delete (`tombRestore()`, `tombPast()`, and the recovery script `scripts/gist_restore.js`, which now stamps the rows it brings back), a full storage then a reopen replacing the cloud copy (`syncMarksKept()`, `syncMarksBack()`), an import this device could not store (`importData()`), and a PR row that left with no tombstone (`logOffToggle()`). A rename and the two clock cases (S10b, S11) were reproduced and left: they need the item 6 rule.

**Update, the review fixes (2026-12-23, `v7ze`):** ten more, each reproduced first: a lift emptied or a 1RM test cancelled after the call changed (`liveRedo()`), protein typed over a day of plates (`addNutrition()`), a plate button that said nothing (`pfPlateEat()`), the night gate and the request disagreeing at a limit (`spendStop('night')`), a pause filed as a missing agent (`spendHeld()`, `agMissing()`), a declined Reload with no line (`agRunBrief()`), and four ways a short could carry a wrong number or a refused change (`msgNums()`, `MSG_DATE_STRICT`, `msgOneIsNot()`, `dvRunShort()`). The story is in `docs/HISTORY.md`.

Each needs a failing test before it is called a bug. Stage 1A tries the engine and LIVE ones, stage 2C the sync ones. The lines quoted for `delLog()`, `save()`, `removeLiveEx()`, `agFixAllowedFor()` and `deloadCheck()` were re-read on `v7g` on 2026-12-22 and are as described; whether each one causes a wrong result is still unproven.

| Suspected | Where | Why it is suspected |
|---|---|---|
| A deleted session can come back | `delLog()` 6432 | It filters `S.logs` and saves, with no tombstone. If another device pushed first, the reconcile applies a copy that still holds the row, and the merge only adds |
| Two pushes can overlap | `syncPush()` 9080 | No in-flight lock was seen |
| A storage failure is not caught | `save()` 3341 | `localStorage.setItem` is not in a `try` |
| Unsent edits to the split, schedule or targets can be reverted | `applyPulled()` 9775 | Everything outside the history collections is last-writer-wins |
| A short-on-time trim can be lost | `liveCallToggle()` 23846, `liveTodayAdjRebuild()` 13112 | `liveRecoverRest()` 14687 preserves the trim; these two rebuild paths were not seen to |
| A removed lift leaves stale positions | `removeLiveEx()` 18260 | It splices without `liveReindex()` 14608 |
| A new agent id gets every fix type | `agFixAllowedFor()` 28077 | `return !list || ...`: an id with no list is allowed everything (this is how ZULU is allowed) |
| Deload signals ignore a renamed lift | `deloadCheck()` 16047 | Two lift names as literals |

## 12. Still unknown

- Which held and paid switches are on in his state, and what a check night really costs (his state, after his session).
- ~~Whether the Discord Worker is deployed~~ Answered 2026-12-22, see section 9. His server's channels: `update-log`, `commands`, `alerts`, `prs`, `daily-brief`, `weekly-letter`, `releases`; webhooks on the last five. V7 adds two at go-live (health, activity), and go-live starts with `npx wrangler deploy` then `node register-commands.js`.
- Whether the clock Worker is running today.
- How many days a week he weighs in and logs intake, which decides whether a maintenance estimate is worth trusting.
- Whether Trello's free plan covers the REST calls needed (stage 1D confirms from Trello's own documentation).
