# How the app talks about a failure (V7 stage 2D, build `2026-12-22-v7o`)

Free, no model call, and no agent prompt changed.

## The rules

1. **Say what happened, what is safe, and what to do next**, in that order.
2. **The first line has no status code, no engine wording and no internal name.** "Push failed (502)", "Failed to fetch",
   "API 529", "gist", "dispatch" and `x is not a function` do not go there.
3. **The technical detail is never thrown away.** It sits in a fold ("Technical detail") under the message, on the log
   row, or, in an `alert()`, after the words.
4. **A failure is never hidden and never softened into success.** A failure card keeps `data-fail`; a gate that declines
   still leaves evidence.
5. **A cause is claimed only when the detail shows it.** Otherwise the message says what happened and nothing about why.
   An unknown kind says "Something went wrong" and keeps the detail; it claims nothing is safe.
6. **A network failure reads as the network's.** School Wi-Fi's instant "Failed to fetch" never reads as an app fault or
   a bad API key.
7. **The app's own refusals are already words and stay as they are** ("That lift is not in your split").
8. Wording already his: waiting proposals are **requests**, nothing is a **Mission**, and a status is a reason, not a
   level's name.
9. Nothing new uses `alert()`. The two alerts that showed raw text are still alerts, with better words.

## How it is built

`sayErr(kind, detail, {who, next})` returns `{first, safe, next, detail, why}`. `sayText()` is the three in one line,
`sayHTML()` adds the fold, `sayFold()` is the fold alone. Kinds are `SAY_KINDS`; causes are read off the detail by
`sayCause()`. **Only what is shown is translated**: errors are still thrown and stored as they were, because code reads
them (`agIsNetworkErr()`, `syncNote().msg`, `gcalNote().msg`, `p.error` in a chat's history, `S.weekPlan.err`, ZULU's
"DID NOT REPORT" line). A new failure message goes through this, with a row in the suite's "V7 STAGE 8" section.

## Before and after

`…` is the raw text that used to follow. "why" is the cause line, present only when the detail shows one. Every "after"
keeps the old raw text in the fold.

| # | Where | Before | After (first line) |
|---|---|---|---|
| 1 | Sync, Push button | `Push failed (502)` | Your changes were not uploaded. why |
| 2 | Sync, Push when the cloud copy cannot be read | `Nothing was pushed — … (Failed to fetch) …` | Your changes were not uploaded. why |
| 3 | Sync, Pull | `Pull failed (401)` / `Sync file missing from gist.` | The cloud copy could not be read. why |
| 4 | Connect | `GitHub error 401 — token invalid…` / `Could not create gist (…)` | Cloud sync did not connect. why |
| 5 | Replace token, unreadable | `That token cannot read your sync gist (404)…` | The new token was not saved. why The old token was kept. |
| 6 | Replace token, other failure | the raw error | The new token was not saved. why The old token was kept. |
| 6b | Replace token, saved, then no signal for the WHOOP check (`v7s`) | "not saved", which was wrong | The token was saved and sync works, but the WHOOP check did not go through. why |
| 7 | Replace token, WHOOP refused | `…cannot trigger the WHOOP relay (403: …)` | The token was saved and sync works, but it cannot ask for a fresh WHOOP reading. why |
| 8 | Test relay, run failed | `The relay was triggered but the run FAILED (failure)…` | The WHOOP update ran and failed. |
| 9 | Test relay, refused | `The relay refused this device's token (403: …)` | GitHub refused to start the WHOOP update. why |
| 10 | Test relay, no reply | the raw error | The WHOOP update could not be requested. why |
| 11 | WHOOP fault text (Settings, log) | `WHOOP refused the relay's sign-in (token refresh failed (400)…)` | WHOOP refused the relay's sign-in. |
| 12 | Settings relay line | `…cannot trigger a run (403 — …)` | …cannot trigger a run. |
| 13 | Log, relay kick refused | `Could not ask the WHOOP relay to run (403: …)` | Could not ask the WHOOP relay to run. |
| 14 | Log, relay failing | `…(last run …: failure)…` | …(last run …)… |
| 15 | Backup status in Settings | `…The last error: Push failed (502)` | …why |
| 16 | Inbox, Backup is failing | `…The last error: …` | …why The technical detail is in Settings. |
| 17 | Calendar card | `✖ Not updating: HTTP 500` | ✖ Not updating. why |
| 18 | Calendar status row | `Not updating: …` (cut at 60) | Not updating. why |
| 19 | Calendar log line | `Could not update the training calendar: HTTP 500…` | Could not update the training calendar. why |
| 20 | Photos, loading | `photo gist read failed (500)` | Your photos could not be loaded. why |
| 21 | Photos, adding | `Could not save the photo (422)` / `Could not create the photo gist (…)` | The photo was not added. why |
| 22 | Photos, deleting | the raw error | The photo was not deleted. why |
| 23 | Screenshot import | `Could not read it: …` (`Read failed`, `API 529…`) | That screenshot was not read. why |
| 24 | Backup import (alert) | `Import failed: …` | That backup was not imported. why |
| 25 | ZULU chat | `ZULU unavailable: … — check your API key in Settings.` | ZULU did not answer. why |
| 26 | A coach's chat | `DELTA unavailable: …` | DELTA did not answer. why |
| 27 | DELTA on LIVE | `DELTA unavailable: …` | DELTA did not answer. why Your logged sets are safe. |
| 28 | Log, chat failures (three routes) | `Chat failed: …` / `Mid-workout chat failed: …` | Chat failed: NAME did not answer. why |
| 29 | Update check | `Check failed: HTTP 503` | Could not check for an update. why |
| 30 | Forecast form | the raw error | NAME could not make that forecast. why |
| 31 | Log, forecast | `I couldn't make that forecast (…).` | I couldn't make that forecast. why |
| 32 | Week plan card | `API 500: …` | ZULU could not plan your week. why |
| 33 | Log, week plan | `I couldn't plan your week (…).` | I couldn't plan your week. why |
| 34 | Trip plan | `▲ API 429: …` | ▲ ZULU could not plan your trip. why |
| 35 | Trip plan, closed | `…did not come back readable (…)…` | …did not come back readable. It was one call, so it is closed. |
| 36 | Log, trip plan | `I couldn't plan your trip (…).` | I couldn't plan your trip. why |
| 37 | Log, monthly review | `I could not write the monthly review (…).` | I could not write the monthly review. why |
| 38 | Log, an agent's night | `I could not complete tonight's check (API 429: …).` | I could not complete tonight's check. why |
| 39 | Log, overload read | `…failed to parse (…)` | …could not be read, so the previous one was kept. |
| 40 | Log, ZULU's synthesis | `I could not write tonight's synthesis (…)` | I could not write tonight's synthesis… why |
| 41 | Log, weekly letter | `I couldn't write this week's letter (…)` | I couldn't write this week's letter… why |
| 42 | Log, whole cycle | `Cycle failed: … — no retry today…` | Cycle failed. why No retry today… |
| 43 | Log, morning brief | `I couldn't write this morning's brief (…)` | I couldn't write this morning's brief. why |
| 44 | Brief card and log, Reload refused | `GitHub refused the reload (403: …), so…` | The rewrite could not be sent to the server. why |
| 45 | A chat card that threw | the raw engine message | That change was not applied. |
| 46 | A request that did not land | `…it did not land (…)` for an engine error | …it did not land. Nothing changed. |
| 47 | Around-a-trip tap (alert) | the raw engine message | That change was not applied. |
| 48 | Log, a late upload's repair | `…could not be read back (a1b2c3d)` | …could not be read back. |

**48 places**, counted as the rows above (an earlier read had about 25).

**Looked at and left**: the sync-hardening strings (`syncStoreText()`, `sync:store:`, `sync:repl:`), Backup status'
state lines, the pantry link and share messages, the spend confirmations, the brief trail's reasons, the volume-zone and
training-week failure cards, the photo and file validators' own sentences, and every `alert()` that was already words.
Text that goes only to a model ("That lookup failed: …", "Not proposed: …", "DID NOT REPORT — …") is unchanged: it is a
prompt.
