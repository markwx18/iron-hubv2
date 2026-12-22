# What wins when two rules meet

V7 stage 1A, 2026-12-22. Read from the code at build `2026-12-22-v7g`; line numbers are that build's. Nothing in the app was
changed to write this.

**How to read the tables.** Each table runs from the strongest rule to the weakest: a row beats every row under it. The last
column names the test that proves the row. An id such as `day-2` is the start of the test's name in the suite section
"V7 STAGE 1A: PRECEDENCE AND PROGRESSION FIXTURES" of `test_agents.js`. Every id there has at least one mutant: the rule was
undone in a copy of the app and that test went red. "untested" means no test proves the order.

**The switches.** `engine2`, `strRules` and `repBand` are the three held switches (`engOn()`, `strRulesOn()`, `bandOn()`). A
row that needs one says so. The fixture runs all eight combinations through both trees.

"As built" marks an order that may not be what Mark wants. Those are the questions at the end, not bugs.

---

## 1. Which day it is

`currentDayKey()` (3795) answers for today, `scheduledDayFor()` (3615) for any date.

| # | The rule | Enforced by | Proved by |
|---|---|---|---|
| 1 | A session that is running keeps the day it was started on, whatever the calendar says next | `live.day`; `histSlotDay()` 4028 | `lifts-7` |
| 2 | "Train anyway" (or the chat card for it) sets today, and only today | `currentDayKey()` | `day-1` |
| 3 | An approved strength block runs its own rotation on its own dates. A block he has not approved changes no date | `mesoRotationDayFor()` 20913, `mesoRotationFor()` | `day-2` |
| 4 | A one-week change he tapped. It is ignored if he withdrew it or if the day it names is gone from the split | `tsDayOn()` 3685, `tsActive()`, `tsDayOk()` | `day-3`, `day-7` |
| 5 | A rest or travel week on the plan is REST on every date | `schedRestWeekOn()` 3635 | `day-4` |
| 6 | The order itself: the cycle counted from its anchor, or the weekday map. It carries on by date after anything above | `schedPlainDayFor()` 3640 | `day-5` |

Two things that do **not** change the day: a deload week, and a hold (trip, sick, exams). Both proved by `day-6`.

## 2. Which lifts

`liveSessionNames()` (13127) lists the day; `activeSplitObj()` (20843) says which split it is read from.

| # | The rule | Enforced by | Proved by |
|---|---|---|---|
| 1 | A session that is running keeps its own list. Swap, add, remove and the short-on-time fit change only that list | `live.exercises` | `lifts-7` |
| 2 | A coach's plan he accepted for today replaces the day's list, for that day and today only | `coachDayPlanFor()` 19001 | `lifts-1` |
| 3 | An approved strength block's split is the split in force on its dates. A swap trial never lies over it | `baseSplitObj()` 20834, `activeSplitObj()` | `lifts-3` |
| 4 | A swap trial puts the new lift in the old lift's place, in a view. The saved split is not edited. The new lift keeps the slot's set count and nothing else | `swtView()` 20860 | `lifts-4` |
| 5 | A day that already holds the new lift is left alone | `swtView()` | `lifts-5` |
| 6 | The saved split | `S.split` | `lifts-3`, `lifts-4` |

On top of whichever list that gives:

| Then | Enforced by | Proved by |
|---|---|---|
| A home day swaps or skips lifts, on a coach's plan too | `homeSubFor()`, `homeSkipFor()` in `liveSessionNames()` | `lifts-2` |
| An all-out strain day leaves out the last accessory, never a compound | `strainDropIdx()` 13328 | `sets-9` |

A lift's own flags (MAXED, Form Focus, strength mode, step size) come from the split in force if the lift is in it, else from
the saved split: `exSlotsFor()` 3479, proved by `lifts-6`. Anything that **writes** a split asks `baseSplitObj()`, never the
trial's view: `lifts-4`, and the suite's "SELECTOR" section.

## 3. What weight

### 3a. Over the engine

`buildOneLiveExercise()` (13080) wraps `buildOneLiveExerciseBase()` (13168).

| # | The rule | Enforced by | Proved by |
|---|---|---|---|
| 0 | A 1RM test he has opened runs its own ramp to the number he typed | `liveExHTML()`, `activate1RM()` 17283 | `load-0` (D6 and D9 in `V7_DEFECTS.md` were fixed in `v7h`) |
| 1 | A change he made for today only (a chat card). It beats a deload (**as built, question 1**), a reset, the day's call and home rounding | `todayAdjApply()` 13090 | `load-1`, `load-9` |
| 2 | A deload: 60% of the last top weight. It beats a reset, the day's call and the engine. It reads the newest session on any day (**as built, question 2**) and is not rounded to home gear (**question 3**) | `deloadExercise()` 17735 | `load-2`; the home part is untested |
| 3 | On a home day, the nearest weight he has at home. Applied after everything below it | `roundToEquipList()` in the base | `load-9` |
| 4 | A reset he approved. It holds for two sessions, and a deload or a session marked not counted does not use one up (a home session does, **question 7**) | `invOverrideFor()` 18672, `RESET_HOLD_SESSIONS` | `load-3`, `load-4`; the home part is untested |
| 5 | A recover day takes one step off a compound, measured from the normal plan. If a jump was earned, holding it is the step. It never touches a reset or an accessory's weight | the recover branch of the base | `load-6`, `load-4` |
| 6 | With `strRules` on, a recover day never goes under his last top weight less one step | same branch | `load-7` |
| 7 | An easy or recover day makes an earned jump wait. A push day never makes one bigger | `callTier()` 22273 | `load-5`, `load-8` |
| 8 | The engine | `recommend()` 4455, `classifyDecision()` 17452 | section 3b |

Strain read before he trains sets a floor under the day's call, inside `dayCall()`: the suite's "PRE-WORKOUT STRAIN" section.
An experiment's line and a coach's note change words only, never a number (untested). Once a set is logged the next one comes
from `intraAdvice()` (13358): "V4 STAGE 4: THE CALL FOR EACH SET".

**What the engine reads.** Never a deload session (`read-1`), a session marked not counted (`read-2`), a home session once
there is gym history (`read-3`) or a 1RM test set (`read-4`). A lift on two days reads its own day (`read-5`). A session inside
a hold counts like any other, and the hold changes no prescription (`read-6`). `historyFor()` 4056, `engHist()` 4170,
`slotScope()` 4037.

**His gear.** A prescription is never rounded. A weight his plates or dumbbells cannot make is named with both neighbours, and
the app claims nothing about a stack (`gear-1`). When a jump keeps being passed up, the smaller step is a plate pair, the next
dumbbell, or on a stack a step he has taken twice himself (`gear-2`). With `repBand` on, a plate jump that would land far
under the floor is cut to one that does not (`gear-3`).

### 3b. Inside the engine

Both trees, first match wins. The suite checks they agree on the weight for twelve fixture lifts, eight switch settings and
three kinds of day.

| # | The rule | Code | Proved by |
|---|---|---|---|
| 1 | No history: find a weight | `first` | `tree-1` |
| 2 | A bodyweight lift is judged on reps | `bw` | `tree-2` |
| 3 | Form Focus: its own order, below | `form-*` | `form-1` |
| | **At the ceiling** (every top set; two sets on a strength lift) | | `tree-3`, `tree-10` |
| 4 | MAXED: no heavier setting | `maxed-ceiling` | `tree-4` |
| 5 | A low day: the jump waits. With `engine2`, one he keeps passing up is not promised, just repeated | `defer`, `hold` | `tree-5` |
| 6 | A session far above his recent level is repeated first | `spike-hold` | `tree-6` |
| 7 | A ceiling reached on grinders is repeated once | `grind-hold` | `tree-7` |
| 8 | `engine2`: a jump passed up twice becomes a smaller step, or a rep target (one plain hold with `repBand`) | `step-small`, `rep-target`, `band-hold` | `tree-8` |
| 9 | All sets easy: a double jump. Not when two steps are over a tenth of the weight, with `engine2` or `repBand` | `double` | `tree-9` |
| 10 | The jump | `increase` | `tree-3` |
| | **Not at the ceiling** | | |
| 11 | `strRules`: two misses in a row on a strength lift drop one step | `str-drop` | `tree-11` |
| 12 | `strRules`: one miss holds | `str-miss` | `tree-12` |
| 13 | Three flat sessions on a MAXED machine: that is its ceiling | `maxed-hold` | `tree-13` |
| 14 | Three flat sessions: hold (with `engine2`, called a stall only when the plateau watch agrees). It comes before row 17 (**as built, question 5**) | `stall`, `hold` | `tree-14` |
| 15 | In range: hold and add a rep, even after a failed set | `hold` | `tree-15` |
| 16 | A strength lift's heavy attempt under the range is the work, not a miss | `str-top` | `tree-16` |
| 17 | A failed set under the range steps back one step. Never on a strength lift with `strRules` on | `deload-back` | `tree-17` |
| 18 | Under the range with nothing failed: hold and build | `build` | `tree-18` |

With `engine2` or `repBand` on, one set at the top weight is neither a ceiling nor a stall (`engThinTop()` 4392, `tree-19`).

### 3c. Inside Form Focus

| # | The rule | Code | Proved by |
|---|---|---|---|
| 1 | Form Focus comes before strength mode on the same lift | | `form-1` |
| 2 | A set that broke down steps back, on a low day too | `form-back` | `form-2` |
| 3 | Three easy sessions in a row earn the jump, but MAXED holds it first | `form-maxed` | `form-3`, `form-5` |
| 4 | then a low day makes it wait | `form-defer` | `form-4` |
| 5 | then it moves. The spike guard and the passed-up rule are not asked here (**as built, question 4**) | `form-increase` | `form-3` |
| 6 | `repBand`: every set at 15, two sets or more, no grind, moves it too. Here MAXED, a low day, the spike guard and a passed-up jump all hold it first. The 0.5 lb placeholder never counts as a load | `form-increase`, or the hold that won | `form-6`, `form-7`, `form-10` |
| 7 | A set under 12 holds and builds back | `form-build` | `form-8` |
| 8 | Otherwise hold. Reps alone, even twenty, do not move it | `form-hold` | `form-9` |

### 3d. The rep range

| # | The rule | Enforced by | Proved by |
|---|---|---|---|
| 1 | Form Focus: 12 to 20, or 12 to 15 with `repBand` | `formRange()` 4265 | `range-1`, `form-1` |
| 2 | A reset uses the lift's own range, not a rep target's | the base | `range-7` |
| 3 | A rep target carries its own range to LIVE | `rec.lo`, `rec.hi` | `range-7` |
| 4 | A rep-range experiment, on its own lift only | `exRepMode()` 3457 | `range-2` |
| 5 | Strength mode: 3 to 6 | `exRepMode()` | `range-3` |
| 6 | `strRules`: any other lift in a strength phase, 6 to 8 | `exRepMode()` | `range-4` |
| 7 | The phase's own range. A deload he ended early sets none | `mesoPhaseOn()` 20796 | `range-5` |
| 8 | The range in Settings | `S.settings` | `range-5` |

`repBand` narrows only rows 7 and 8, to three reps from the bottom: `bandOf()` 4264, `range-6`.

## 4. How many sets

| # | The rule | Enforced by | Proved by |
|---|---|---|---|
| 1 | On LIVE, a short-on-time fit cuts from whatever the rows below gave: accessory sets, then whole accessories from the end of the list down to three lifts, then sets off compounds. Switching the rest to recover does not hand them back. Nor do the call toggle or a today-only change to another lift, since `v7h` (D1 in `V7_DEFECTS.md`) | `fitPlan()` 14581, `liveFit()` 14618, `liveRecoverRest()` 14687 | `sets-7`, `sets-8` |
| 2 | A change he made for today only: 1 to 5 sets, over a deload too | `todayAdjApply()` | `sets-5` |
| 3 | A deload is two sets, whatever the slot says (**question 3**) | `deloadExercise()` | `sets-4` |
| 4 | An easy or recover day takes one set off an accessory; a recover day takes one off a compound. Never under two. An accessory loses it under a reset as well (**question 6**) | the call branch of the base | `sets-2`, `sets-3`; the reset part is untested |
| 5 | The slot's own count, 2 to 5 | `liveSlotSets()` | `sets-1` |
| 6 | Three | `recommend()` | `sets-1` |

A strength lift planned at two sets or fewer has no back-off set (`sets-6`). A today-only cut to two drops it as well, since
`v7h` (D10).

---

## Untested rows

- A deload on a home day is not rounded to home gear. Seen by hand: 35 lb prescribed with 20, 30 and 50 at home.
- A home session uses up one of a reset's two sessions. Seen by hand.
- An accessory loses its set under a reset. Seen by hand: 3 of 4 on a recover day, while a compound keeps 4 of 4.
- An experiment's line and a coach's note change words only.

The first three are questions below, so no test holds them in place. A test would make today's order look decided.

## Questions for Mark

None of these is a bug. Each is an order the code has today that he may not have chosen.

1. **A change for today only beats a deload.** Ask DELTA for 55 lb in a deload week and you get 55 lb, not the 40 the deload
   says. The coach's instructions describe this as intended. Is it?
2. **A deload weight comes from the newest session on any day.** Bench on D1 last ran at 160 and on D5 at 165, so D1's
   deload is worked out from 165 (100 lb, not 95). Every other weight on a two-day lift reads its own day. Should a deload?
3. **A deload ignores home gear and the slot's set count.** It can ask for a dumbbell he does not have at home. Round it?
4. **Three easy sessions move a Form Focus lift with fewer checks than any other jump.** The spike guard's own comment says
   "every lift", but this path does not ask it: 40 lb for two sessions and then 60 lb, all easy, gave 65. It also keeps
   asking for a jump he has passed up three times. The path at the top of the band asks both. Should this one?
5. **A stall is read before a failed set.** Two flat sessions, then a third at the same weight with a failed set under the
   range: the app holds the weight. Without the two before it, the same session steps the weight back. Which should win?
6. **Under a reset, an easy or recover day still takes a set off an accessory** but not off a compound. Same rule for both?
7. **A home session uses up one of a reset's two sessions**, although the engine ignores home sessions everywhere else.
   Should it?
