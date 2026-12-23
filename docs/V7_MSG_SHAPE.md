# One message shape for the agents: before and after

Build `2026-12-22-v7q`. The switch is **Settings › V5 switches › One message shape for the agents**. It is a paid part, so it is off
until you turn it on, and turning it on asks first. Read this sheet before you do.

## What changes when it is on

| | Before | After |
|---|---|---|
| Nightly summaries (CHARLIE, DELTA, ECHO, ZULU) | Each opens its own way: what to do, then why | What changed, then why it matters to you, then a next step only if there is one |
| Morning brief | 2 to 4 sentences | The same length, in that order |
| Discord's file | Counts for each check; the brief's full text, as today | The same, plus a one or two sentence version of each summary and of the brief, when it passes the check below |
| Voices | Each coach's own | The same. No voice text was edited |
| Chat, LIVE, the weekly letter, the video, the reviews, forecasts, requests | | Not touched |

**One thing to know before you say yes.** Discord's file has held only codes and counts for each check. With this on, it also holds
one or two sentences of the coaches' own words, and those can include your weights, your bodyweight or your recovery. The
part Trello reads never carries them.

**Discord does not show the short lines yet.** The Worker has to be taught to read them first. Until then you would only see the
new order in the app.

## The exact words added

To each nightly call and to the brief, just before "HOW SURE TO SOUND":

```
MESSAGE SHAPE (your summary, or the brief; this order replaces "lead with what to do" above): open with what changed, then why it matters to him, then a next step only if there is a useful one. If nothing changed, say so in one sentence. No filler, and do not read his data back to him. Keep your own voice, and say how sure you are by the rules below.
```

To the reply format of the four nightly calls:

```
ALSO a top-level "short" key, for Discord: the same point as summary in one or two sentences, at most 200 characters, plain text, no links. Copy any number exactly as summary has it; a number summary does not have gets it dropped.
```

To the brief's reply format:

```
ALSO a top-level "short" key, for Discord: the same point as brief in one or two sentences, at most 200 characters, plain text, no links. Copy any number exactly as brief has it; a number brief does not have gets it dropped.
```

## What it costs

No extra call. About 150 more tokens go in and up to about 55 more come out, each call. Tokens are estimated at 4 characters each.

| | Characters | Tokens (est.) |
|---|---|---|
| Added to a nightly call | 584 | 146 |
| Added to the brief | 578 | 145 |
| The short that comes back, at most | 200 | 55 |

| A month | Tokens in | Tokens out | Cost |
|---|---|---|---|
| 15 check nights × 4 calls, plus 22 briefs, no lookups | 12,000 | 4,500 | about 7 cents |
| The same, every nightly call using all its lookups (the words are sent again each time) | 65,000 | 4,500 | about 18 cents |

Prices are the ones the app's usage card uses ($2 a million in, $10 a million out). Not measured: whether the new order makes a coach
think longer or write less. The usage card in Hub › API spend will show it after a week.

## What the app checks

A short is kept whole or dropped. It is never trimmed or repaired. It is dropped when:

- it is missing, empty, not text, or over 200 characters;
- it holds a number its long version does not have. "Two", "twice" and "2" count as the same number, 50% and 50 lb do not, and a date, a
  lift's own name ("45 Degree Row") or a day key ("D5") is not a number. What only looks like a date is one: "Fri 45/90 lb", "Dec 3 heavy
  sets". So is "one", unless it plainly stands for a thing ("one thing", "this one");
- it holds a link, a mention, markup (a `~` too), hidden characters, or anything shaped like a key.

A coach whose request the app refused that night sends no short, because its words might announce a change that was never made. ZULU
sums the others up, so ZULU sends none when a request from any coach was refused in that check. A
dropped short costs that line only: the summary, the requests and the brief are kept as they always were.

**What the check cannot see.** A right number put next to the wrong lift passes. A weekday with a possible date
("Fri 5/5") is read as the date, whatever was meant. A sentence with no number in it that is simply
wrong passes too. The full text is always in the app.

## Three examples

> **Illustrations, written by hand.** No model wrote these, and the numbers are made up. They show the order in each voice, and what a
> short would look like. The real thing will vary.

### DELTA, after a bench day

**Before.** Keep bench at 160 next time. You hit 160 for 5, 5 and 4, and the last set was a grind, so another jump now would be early. Leg curl is still at 120.

**Long.** Bench moved: 160 for 5, 5 and 4, up from 155. The last set was a grind, so the weight is not yours yet. Stay at 160 until all three sets hit 5.

**Short.** Bench moved to 160 for 5, 5 and 4. Stay there until all three sets hit 5.

### CHARLIE, on a quiet week

**Before.** Nothing to fix this week. You trained every day on the plan, and your weigh-ins and food are logged.

**Long.** Nothing changed since the last check: every planned day trained, books kept. One gap, and it is a small one: no weigh-in since Dec 14. Step on the scale tomorrow.

**Short.** Nothing changed, every planned day trained. No weigh-in since Dec 14, so step on the scale tomorrow.

### ECHO, on food

**Before.** Add a shake on training days. You averaged 3,150 calories against a 3,400 target, and three of the last seven days were under it.

**Long.** Intake slipped: 3,150 calories a day on average against your 3,400 target, with three low days. Your weight is still inside the band, so this is an early pattern and not a problem yet. A shake with the milk you have in would close it.

**Short.** Intake slipped to 3,150 a day against 3,400. Weight is still in the band; a shake would close the gap.

## If you turn it on

It counts as a paid piece, so your one-a-week rule applies. Off again puts every prompt and Discord's file back to what they were,
including shorts already stored.
