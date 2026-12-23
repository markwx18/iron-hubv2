# Defects confirmed before the V7 work

V7 stage 1A, 2026-12-22, build `2026-12-22-v7g`.

**Fixed in `2026-12-22-v7h` (stage 2A): all but D7, which was built in `v7k` and is off.** D4 is fixed behind a switch that is off. Each item below keeps its old
description and ends with a line on the fix. On `v7h` the script prints NOT REPRODUCED for the rest and CONFIRMED for D7 only,
and so it does on `v7k` while the `ruleOrder` switch is off.

Each one was reproduced by `node scripts/v7_repro.js`, which works the same functions the buttons call and prints what it saw.
**Confirmed on `v7g`: 12 checks across 10 defects. Dropped: none.** No test in the suite holds any of these in place, so a fix will not
turn the suite red. The stage that fixes one adds its own test.

**Which to fix first.** D9 loses logged sets. D2 can file pain under the wrong lift. D1, D5, D6 and D8 share one cause: LIVE
rebuilds the lifts he has not started and forgets something he already tapped. One shared rebuild step would close all four.

**Only D7 changes what the engine prescribes**, so it alone needs a replay over his sessions and his yes. Fixing D1, D5, D6 or
D8 changes what LIVE shows for the rest of that session, back to what he had tapped. The replay cannot see those.

| | What | Came from | Changes a prescription? |
|---|---|---|---|
| D1 | The short-on-time trim is lost | the brief | No (sets on LIVE go back to his trim) |
| D2 | Removing a lift moves the pain form to the next one | the brief | No |
| D3 | An unknown agent id is allowed every kind of change | the brief | No |
| D4 | The deload check misses a renamed main lift | the brief | No (it can suggest a deload it now misses) |
| D5 | "Switch the rest to recover" is undone | found here | No (LIVE goes back to the lighter weights) |
| D6 | An opened 1RM test turns back into an ordinary lift | found here | No |
| D7 | A step back on a very light load goes up | found here | **Yes: replay and his yes** |
| D8 | Undoing "Short on time" hands back too many sets | found here | No (sets on LIVE stay at the recover count) |
| D9 | Opening a 1RM test deletes the sets logged on that lift | found here | No |
| D10 | A cut to two sets still shows a back-off set | found here | No (it removes a set that is not coming) |

---

## From the brief

### D1. The short-on-time trim is lost

**At the rack.** He says he is short on time and the app takes sets off. A later tap puts some back, while the chip still says
"Short on time · undo" and the line under it still says "Fitted to 45 min".

**Steps, two ways.**
1. On a recover day, start LIVE, tap Short on time, then "One set off each". Curl goes from 3 sets to 2. Tap "Train the normal
   plan instead", then "Use today's call again". Curl is back at 3.
2. On a normal day, start LIVE and fit the session to 45 minutes. Curl goes from 4 sets to 3. Ask DELTA for a lighter incline
   press today and apply the card. Curl is back at 4, and the line now reads "Fitted to 45 min. Cable Curl to 4 sets."

**Smallest fix.** `liveCallToggle()` and `liveTodayAdjRebuild()` re-apply the trim the way `liveRecoverRest()` already does.

**Prescription.** The engine is untouched. LIVE keeps the sets he asked for.

**Fixed in v7h.** `liveRebuild()` is the one step behind all three taps, and it takes the trim off again after building
(`liveTrimKeep()`). A set count he asks DELTA for after the trim wins on that lift.

### D2. Removing a lift moves the pain form to the next lift

**At the rack.** He opens the pain form on the incline press, picks "sharp", then decides to drop the lift instead. The form is
now open on the next lift with "sharp" still picked, and Save files the pain under that lift. A sharp flag affects what the
coaches may suggest, so a wrong one matters. A running rest timer is handed to the next lift in the same way.

Second part (D2b): after a removal LIVE opens the first unfinished lift, not the next one. On lift 4 of 5 with nothing finished,
removing it opens lift 1.

**Steps.** Finish lift 1. On lift 2 tap "Something feels off" and pick a level. Tap the pencil, then "Remove for today".

**Smallest fix.** `removeLiveEx()` closes the pain form, the set editor and the rest timer when they belong to the lift going
away, does the removal inside `liveReindex()`, and opens the next unfinished lift after it. `liveReindex()` alone is not
enough: it leaves a pointer where it was when its lift is gone.

**Prescription.** No.

**Fixed in v7h.** As above, and inside `liveReindex()`, so a lift taken out any other way closes them too. LIVE opens the next
unfinished lift. Swapping a lift with the form open was D11.

### D3. An unknown agent id is allowed every kind of change

**At the rack.** Nothing today. The queue and the chat only pass the four real coaches. This is a gap in the safety check that
a new caller could fall into: `agFixAllowedFor('someone', …)` says yes to all 11 kinds, and a protein target from "someone"
passes the validator. ZULU has no list either, and reaches everything that way.

**Steps.** None in the app; the script calls the check directly.

**Smallest fix.** Give ZULU an explicit list with the 11 kinds it is allowed today, and refuse any id with no list. That
tightens `agValidateFix()`. A call that passes no id at all skips the check today and would still do so.

**Prescription.** No.

**Fixed in v7h.** As above. A call with no id still skips this one check, as before.

### D4. The deload check misses a renamed main lift

**At the rack.** `deloadCheck()` looks for "Barbell Bench Press" and "Barbell Back Squat" by exact name. If he renames one, a
falling bench stops counting toward a deload suggestion, and nothing says so.

**Steps.** Five bench sessions falling from 170 to 150. Under the usual name the check scores 2 and says bench has slipped.
Under "Bench Press (Barbell)" it scores 0 with no reason. His lifts have the expected names today.

**Smallest fix.** Read the main lifts from the split in force (the lifts in strength mode) and keep the two names as the
fallback. If another lift is in strength mode it would start to count, so compare the result on his history first.

**Prescription.** No. It can change when a deload is suggested, and starting one is still his tap.

**Fixed in v7h, behind a switch that is off** (`deloadMains`, "Deload check reads your strength lifts"). Off, the check is as
it was, so a renamed lift is still missed until he turns it on. More strength lifts can add to the score, so compare first.

## Found while writing the fixtures

### D5. "Switch the rest to recover" is undone by a change to another lift

**At the rack.** Something hurts, so he switches the rest of the session to recover and the incline press drops from 60 to 55.
He then changes only the curl's sets through DELTA. The incline press goes back to 60, while LIVE still says the rest of the
session is on a recover call. On an easy day, "Train the normal plan instead" and back does the same (read from the code).

**Steps.** Flag pain, "Switch the rest to recover", then apply a today-only card for any other lift.

**Smallest fix.** Once the recover switch is on, both rebuilds use the recover call. `liveEffectiveCall()` is the one place both
of them ask.

**Prescription.** The engine is untouched. LIVE stays on the lighter weights he chose.

**Fixed in v7h.** `liveEffectiveCall()` answers "recover" once the switch is on, and LIVE says so on the call card. It also
means "Train the normal plan instead" no longer brings the rest of the session back up.

### D6. An opened 1RM test turns back into an ordinary lift

**At the rack.** He opens the 1RM test on bench and types his target. Before the first ramp set he taps "Train the normal plan
instead", or applies a today-only card for another lift. The test is gone and bench is an ordinary lift again.

**Smallest fix.** Both rebuilds skip a lift in test mode, as `liveRecoverRest()` already does.

**Prescription.** No.

**Fixed in v7h.** `liveRebuild()` leaves a lift in test mode alone. If the call changed meanwhile, cancelling the test builds
the lift under the call in force.

### D7. A step back on a very light load goes up

**At the rack.** Stepping back never goes under one increment, and a deload never goes under 5 lb. When the load is already
smaller than that, "step back" means heavier.
- Weighted dip logged at the 0.5 lb bodyweight placeholder, with a failed set under the range: the app says step back to 5 lb.
  In a deload it also says 5 lb.
- Leg press at 50 lb with a 90 lb step, after a failed set: the app says step back to 90 lb.

His dips are logged at 0.5, so the first one can happen to him.

**Smallest fix.** A step back or a deload is never heavier than the last top weight, in both trees (`deload-back`, `form-back`,
`str-drop`) and in `deloadExercise()`.

**Prescription.** Yes. It only ever goes lighter. It needs a replay over his sessions and his yes.

**Built in v7k, off.** Behind the `ruleOrder` switch, with his answers in `V7_PRECEDENCE.md`. A step back that would not be lighter
holds the weight (`back-floor`), and a deload is capped at the last top weight. It waits for the replay over his sessions and his yes.

### D8. Undoing "Short on time" hands back too many sets

**At the rack.** Curl is 4 sets. Short on time makes it 3, and switching to recover makes it 2. Undoing short on time gives 4.
A recover day alone would be 3.

**Steps.** Short on time, "One set off each". Flag pain and switch the rest to recover. Tap "Short on time · undo".

**Smallest fix.** On undo, work the count out again under the call in force instead of restoring the number saved earlier.

**Prescription.** The engine is untouched. LIVE keeps the recover day's count.

**Fixed in v7h.** The count the undo gives back is worked out again at every rebuild, so it is always the call in force.

### D9. Opening a 1RM test deletes the sets logged on that lift

**At the rack.** Two bench sets are logged. He taps the 1RM button by the lift's name and accepts the target. Both sets are
gone, and cancelling the test does not bring them back. The only question asked is the target weight.

**Smallest fix.** Two options:
- With sets logged, ask first and say how many will go. This is the smaller one.
- Keep the sets and put them back when the test is cancelled. Safer, a little more work.

**Prescription.** No.

**Fixed in v7h, the second way.** The sets stay on the lift and on the screen, the ramp counts from the first set after them,
and cancelling takes away only the ramp. Asking first would still have lost them on a yes.

### D10. A cut to two sets still shows a back-off set

**At the rack.** Bench is cut from 3 sets to 2 for today. The card still carries a 155 lb back-off weight for a third set that
is not coming. A slot planned at two sets correctly has none.

**Smallest fix.** `todayAdjApply()` drops the back-off when it leaves two sets or fewer.

**Prescription.** No.

**Fixed in v7h.** As above. A short-on-time trim to two sets was D12.

## Found while fixing the others

Neither changes a prescription. Their tests are in the suite; `v7_repro.js` does not cover them.

### D11. Swapping a lift hands its open pain form to the new lift

He opens the pain form on the incline press, picks "sharp", then swaps the lift. The form was still open on the lift swapped in,
with "sharp" picked, and Save filed the pain there. An open set editor carried over in the same way.

**Fixed in v7i.** `confirmSwapLiveEx()` closes both when they belong to the lift going out. The rest timer runs on: same slot.

### D12. Short on time leaves the back-off on a lift taken to two sets

Bench goes from 3 sets to 2, and its row still says "2 top sets, then 145 lb back-off".

**Fixed in v7i.** LIVE asks `liveBackoffW()`, which gives none at two sets or fewer. The weight itself stays on the lift, so undoing
the trim brings the back-off back with the set.

### D13. No way back from "Switch the rest to recover"

After the switch, the rest of the session stayed on recover. "Train the normal plan instead" changed no lift he had not started,
but the log then said he had trained the normal plan.

**Fixed in v7j** (his call: "Add an undo"). "Undo: back to today's plan" stands wherever LIVE says the rest is on a recover call.
It puts the lifts not started back on the call from before the switch. While the switch is on, the call card has no button.
Not covered: a lift swapped in or added while on recover keeps the recover weight, because no rebuild touches those.

---

## The leftovers (`v7s`)

Reported by earlier stages, each reproduced on `v7r` before it was touched. None changes a prescription. Their tests are in the suite's
"V7 STAGE 4D" section.

### D14. Replace token keeps a token nobody checked

He pastes a new token with no signal. Settings says it was not saved, but the app is already using it, and the next save stores it. If it is a
bad one, sync stops working. The other half: if the signal goes after GitHub accepted the token, Settings said "not saved" about a token that was.

**Fixed in v7s.** The new token is checked without being installed and goes in only once GitHub has answered. When only the WHOOP check
failed to get through, it says the token was saved and to tap Test relay.

### D15. The effort he picked goes to the lift he swaps in

He taps "grind" on the incline press, then swaps the press for a row. "Grind" was still picked, and the row's first set was logged with it.

**Fixed in v7s.** A swap starts the new lift with no effort picked.

### D16. Cancelling a 1RM test drops the ramp without asking

Three ramp sets are logged. One tap on the small "cancel" by the lift's name and they are gone. (Sets from before the test have been safe since `v7h`.)

**Fixed in v7s.** With a ramp set logged it asks first, and says how many go, how many stay, and how to keep them: leave the test open and go on, and
they are saved with the session. They are not turned into ordinary sets, because LIVE works out the next set from the last one logged.

### D17. A target change he undid comes back in the history

He undoes a calorie change from ECHO's card. The target goes back, but if the other device had uploaded meanwhile, the row saying it changed came
back on both devices.

**Fixed in v7s.** The undo writes the delete down (a tombstone), like every other delete.

## Reproduced and left for him

- **A deload lift at his lightest home dumbbell is told to drop to one he does not own** (20 lb, a set falls short: "drop to 15 lb"), with
  `ruleOrder` on or off. The 15 is also the weight put in the box, so changing only the words would leave the two disagreeing, and
  holding at 20 is heavier than what it asks now. **His answer, 2026-12-22: leave it for now.** Nothing was changed.
- **An effort picked on one lift is still picked after he taps another lift** without logging the set. Same cause as D15, by another way in.
- **A lift swapped in or added while on recover keeps its recover weight after the undo** (D13). Any fix moves a weight.
- **A calorie raise can be judged on older weeks** (the final review, 2026-12-23). `calRaiseBlock()` reads the rate's own finished weeks
  (`bulkIntake()`), and when the newest weeks have too few weigh-ins those are older ones. The review asked whether a raise should be
  refused then. **His answer, 2026-12-23: no, a raise should not be blocked when only older weeks have enough weigh-ins.** Nothing was
  changed, and nothing should be: do not add a "recent weeks" refusal there.

---

Sync defects (`delLog()`, `syncPush()`, `save()`, `applyPulled()`) are in `V7_SYNC.md`.
