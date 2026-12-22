# Iron Hub V7: the ops side

Stage 1D. Discord shows what is happening. Trello tracks what must be fixed. Both are one-way: nothing in Discord or
Trello can change Iron Hub, and the ops side never writes `ironhub_data.json`. No model call anywhere here.

```
app (device or runner) --push--> sync gist: ironhub_data.json + discord_view.json
                                              |                     |
                        Discord Worker, 5-min cron        `ops` job in agents.yml
                        reads the view, diffs, posts      reads view.events, files or updates
                        to webhooks (KV dedup)            Trello cards (map in the state gist)
```

**Status.** The Worker, the Trello job and the workflow job are built and tested with a fake network. None of this
stage is pushed, deployed or connected. An earlier Worker is live (section 4). The app does not write the four new
sections yet (stage 3A builds them from the contract below). Until it does, the only new alert after a deploy is the
36-hour check, and the only new Trello card is a failed server run.

---

## 1. Event kinds

The list is fixed. It lives once, in [`discord/src/kinds.js`](../discord/src/kinds.js), read by both the Worker and the
Trello job. Every sentence a person reads is written there from codes and counts, so the app never sends prose.

**Key** is `kind:subject`, stable for as long as the thing it names is the same thing.

| Kind | Key | Severity | Discord channel | Trello | Who reports it |
|---|---|---|---|---|---|
| `backup-failing` | `backup-failing:<device>` | high | #system-health | yes | app (see note 1) |
| `backup-recovered` | `backup-recovered:<device>` | info | #system-health | yes, on the `backup-failing` card | app |
| `stale` | `stale:push` | warn | #system-health | no | **the Worker only** |
| `clock-missed` | `clock-missed:server` | high | #system-health | yes | app (a device's clock check) |
| `runner-error` | `runner-error:agents` | high | #system-health | yes | app, and the `ops` job from the job result |
| `spend-80` | `spend-80:<YYYY-MM>` | warn | #system-health | no | app |
| `spend-cap` | `spend-cap:<YYYY-MM>` | high | #system-health | no | app |
| `fix-refused` | `fix-refused:night` | warn | #system-health | yes | app, at 2 or more refusals in one run |
| `agent-missing` | `agent-missing:<agent>` | warn | #system-health | yes | app |
| `model-call` | `model-call:<route>` | warn | #system-health | yes | app, automatic routes only |
| `standard-red` | `standard-red:<pillar>` | warn | #alerts | no | app |
| `watch-fired` | `watch-fired:<watch id>` | info | #alerts | no | app |
| check finished (digest) | the run's id | info | #agent-activity | no | `activity` section |
| build or switch change | build marker + switches on | info | none for now (section 4) | no | `directory` section |

Subjects: `<device>` is `phone`, `computer` or `server`. `<agent>` is `zulu`, `charlie`, `delta` or `echo`. `<route>`
is `night`, `brief`, `letter` or `monthly`. `<pillar>` is `bulk`, `show`, `lifts`, `intake` or `recovery`.
`<watch id>` is the watch's own id, 4 to 32 letters and digits. Anything else is ignored by the Worker and refused by
the Trello job.

### What each one says

| Kind | What happened | Why it matters | Next step |
|---|---|---|---|
| `backup-failing` | The *device* could not back up its data (*n* tries since *day*). | Changes made there exist only on that device until a push gets through. | Settings › Sync on that device; read the error. |
| `backup-recovered` | The *device* is backing up again after *n* failed tries since *day*. | Anything logged in between has now uploaded. | none |
| `stale` | Nothing has reached the sync gist since *time*. (When the server wrote the snapshot: No device has backed up since *time*.) | A session logged since then exists only on the device it was logged on. | Open Iron Hub on the phone, check Settings › Sync. |
| `clock-missed` | No server run has started on its own since *day*. | The nightly check and the morning brief wait for a device. | Check the clock Worker's GitHub token (`clock/README.md`). |
| `runner-error` | The server's agents run on *day* failed. | That night's check or brief may not have been written. | GitHub › Actions › Agents. |
| `spend-80` | API spend for *month* has passed 80% of the monthly cap. | At the cap, automatic runs pause. | Hub › API spend. |
| `spend-cap` | API spend for *month* reached the monthly cap. | Automatic runs are paused until next month or a higher cap. | Raise the cap, or leave them paused. |
| `fix-refused` | The app refused *n* proposed changes in one run on *day*. Nothing was applied. | An agent keeps proposing something the app will not accept. | Read the reasons in the agents' feed. |
| `agent-missing` | *AGENT* did not finish its check on *day*. | Its area was not checked, which is not an all-clear. | Run the cycle from the Hub if you want it checked. |
| `model-call` | The *route* call failed on *day* (HTTP *status*). | That run's output is missing. | If it repeats, check the API key. |
| `standard-red` | The *pillar* standard is off. | It stays flagged until its exit condition is met. | Open the Standards card. |
| `watch-fired` | A watch you set crossed its line. | You asked to be told. | Open the Desk. |

The two alerts in #alerts also carry the app's own words from the sections the view already has: a Standard's reason
and what clears it (`standards`), and the fired watch's text (`desk.watches`). Those can hold numbers, as
`/ironhub standards` already does. They never reach Trello.

### Notes

1. **A failing backup cannot announce itself.** The view travels in the same push as the data, so a device whose
   pushes fail sends nothing. In practice Discord hears of a long outage from `stale`, and then from
   `backup-recovered`, which says how long it lasted. `backup-failing` stays in the list for the app's own Health card,
   and both consumers handle it if it ever arrives.
2. **The server's pushes can hide a quiet phone.** `stale` reads the view's `generatedAt`, and the server runner pushes
   too (most days). When `health.writer` is present (stage 3A), the Worker judges from the newest view a **device**
   wrote instead, remembered to the nearest hour. Until then the 36 hours means "nothing at all has pushed".

---

## 2. What the Worker does with them

- **Dedup.** A condition is new when its key has not been posted, or its `since` day is later than the one posted.
  A condition that stays, or that two devices date differently, is posted once. So the same key is posted at most
  once a day.
- **First run.** Each new kind is adopted silently the first time its section appears: nothing already true is
  posted. An empty list counts as appearing, so the first real event after it does post.
- **A deploy over an older Worker** posts no old items. Each kind its record has never held is adopted silently on
  first sight, however long ago that record was started. The older keys (`prs`, `flags`, `proposals`, `brief`,
  `letter`) have kept their format, so they carry on from where they were.
- **Switched off.** A section that is `null` or absent leaves the record as it is.
- **Unset webhook.** Its items are marked seen, so adding the webhook later posts no backlog.
- **A failed post** retries that channel only.
- **36 hours** (`STALE_HOURS`): posted once per quiet stretch.
- **Digest:** each run id in `activity.runs` not posted before. Up to 10 ids are remembered.
- **Directory:** posted when the build marker is newer than the last posted one, or the same build has a different
  set of switches on. An older build's view (a device that has not updated) is ignored.

---

## 3. The contract: four new sections of `discord_view.json`

Built by `discordView()` in stage 3A. Rules for all four:

- A new top-level key each: `health`, `activity`, `events`, `directory`. **`null` while its switch is off.** A build
  that does not know a section leaves it absent, which reads the same.
- Each is built in its own `try`; a failure is `null`, never a thrown sync.
- Codes, counts and the app's own words only. **No model text, anywhere in these four.**
- Days are `YYYY-MM-DD` on his clock. Times are epoch milliseconds.
- Together at most **10,000 characters**. The view's 60,000 cap and its chart shedding run last, as today.

### `health`

```json
{
  "writer": "device",
  "backup": { "state": "ok", "okAt": 1766400000000 },
  "clock":  { "state": "ok", "autoAt": 1766400000000 },
  "spend":  { "month": "2026-12", "usd": 4.12, "cap": 20 }
}
```

- `writer`: `"device"`, or `"server"` when the runner built the view (`runnerHeadless()`).
- `backup.state`: `ok`, `pending`, `manual` or `off`. A view that is being pushed is proof that the push works, so a
  note that still reads failing when the view is built is reported as `ok` plus a `backup-recovered` event.
- `clock.state`: `ok`, `missed`, `failed` or `off` (the server check, or `off` where it has not been asked).
- `spend`: this month across devices, and the cap.

### `activity`

```json
{
  "runs": [
    {
      "id": "nlx2k9ab",
      "day": "2026-12-22",
      "at": 1766455200000,
      "by": "server",
      "agents": [
        { "id": "charlie", "reported": true,  "requests": 1, "refused": 0, "notes": 0 },
        { "id": "delta",   "reported": true,  "requests": 0, "refused": 2, "notes": 1 },
        { "id": "echo",    "reported": false, "requests": 0, "refused": 0, "notes": 0 },
        { "id": "zulu",    "reported": true,  "requests": 0, "refused": 0, "notes": 1 }
      ],
      "waiting": 2
    }
  ]
}
```

- A finished check only, newest first, at most **3**. `[]` when the section is on and no check has finished.
- `id`: the cycle's run id (`_agLogRun.id`), 1 to 24 letters and digits.
- `requests` raised, `refused` by the validator, `notes` posted to the Desk, `waiting` requests open afterwards.

### `events`

```json
[
  { "kind": "agent-missing", "subject": "echo", "key": "agent-missing:echo",
    "since": "2026-12-22", "at": 1766455200000, "count": 1, "build": "2026-12-22-v7h", "device": "server" }
]
```

The conditions that are true now, or happened in the last 48 hours, at most **20**. `[]` when there are none.

| Field | Required | Allowed |
|---|---|---|
| `kind` | yes | a kind from section 1, never `stale` |
| `subject` | yes | that kind's subjects |
| `key` | yes | exactly `kind:subject` |
| `since` | yes | the day **this incident** began. It must not change while the incident lasts |
| `at` | no | when it last happened. Never the time the view was built |
| `count` | no | whole number 1 to 999 (tries, refusals, occurrences in this incident) |
| `status` | no | an HTTP status, 100 to 599 |
| `build` | no | the build marker |
| `device` | no | `phone`, `computer`, `server` |

**No other field, ever.** `events` must never carry a training, weight, intake or health value, a lift name, or any
text. The Trello job refuses a whole event that has a field outside this table (`run` and `commit` exist only for the
events the job makes itself).

### `directory`

```json
{
  "build": "2026-12-22-v7h",
  "agents":   [ { "id": "zulu", "name": "ZULU", "role": "Lead: oversight, coaching and cross-domain synthesis" } ],
  "analysts": [ { "name": "HOTEL", "lead": "charlie", "job": "Consistency" } ],
  "switches": [ { "key": "standards", "label": "Standards", "paid": false, "on": true } ]
}
```

At most 4 agents, 8 analysts (`[]` with analysts off) and 80 switches. Strings at most 120 characters. `on` is
`ovOn(key)`.

---

## 4. Channels

### What is live today (2026-12-22)

- **The Worker is deployed** and `/ironhub status` answers: Recovery, Streak, Today, Next up, Daily brief and a build
  footer. The snapshot it read was 7 hours old, built by `2026-12-21-v7f`, and the reply shows the snapshot's own age
  and build. Keep that. The health post shows the same two facts: the snapshot's age under its last message, and the
  build after the backup, clock and spend line.
- **Posts arrive**, so the Worker's four webhook secrets (`WEBHOOK_PRS`, `WEBHOOK_ALERTS`, `WEBHOOK_BRIEF`,
  `WEBHOOK_LETTER`) are set.
- **`/ironhub standards`, `desk`, `plan` and `away` do not exist.** The slash commands were not registered again after
  V5 stage 11, and the deployed Worker may be older than the code in `discord/`.
- **Channels in the server "Iron Hub":** `#update-log`, `#commands`, `#alerts`, `#prs`, `#daily-brief`,
  `#weekly-letter`, `#releases`. Webhooks exist for `#alerts`, `#daily-brief`, `#prs`, `#releases` and
  `#weekly-letter`, one each. `#update-log` and `#commands` have none.

### The map

The existing channels stay as they are: none is renamed or given a new job. Two are added at go-live.

| Channel | What lands there | Webhook secret | Where the secret goes |
|---|---|---|---|
| `#commands` | replies to `/ironhub …` | none | |
| `#update-log` | nothing from the ops side | none | |
| `#prs` | new PRs | `WEBHOOK_PRS` | Worker |
| `#alerts` | flags, requests, **a Standard turning red, a watch firing** | `WEBHOOK_ALERTS` | Worker |
| `#daily-brief` | the morning brief | `WEBHOOK_BRIEF` | Worker |
| `#weekly-letter` | the Sunday letter | `WEBHOOK_LETTER` | Worker |
| `#releases` | build notes | `DISCORD_RELEASES_WEBHOOK_URL` | GitHub |
| `#system-health` **(new)** | every health kind, and the 36-hour check | `WEBHOOK_HEALTH` | Worker |
| `#agent-activity` **(new)** | a digest after each check | `WEBHOOK_ACTIVITY` | Worker |

**The system directory has no channel for now.** The kind is built and reads `WEBHOOK_DIRECTORY`. Left unset, a build
or switch change is marked seen and never posted. A channel and that secret, added later, turn it on with no backlog.

---

## 5. Trello

**Lists**, in order: Intake, Investigate, Planned, In Progress, Testing, Verified, Deferred. The job only ever creates
a card in Intake, and only ever moves one back to Intake. Every other move is yours.

**Card name:** `[IH-007] high · Server run failed`.

**Card description:**

```
Issue: IH-007
Key: runner-error:agents
Severity: high
First seen: 2026-12-22
Last seen: 2026-12-24
Count: 2
Version: commit 0610a88
Incident: 2026-12-24 x1 run 1234567

What happened
...
Why it matters
...
Evidence
- kind: runner-error
- ...
Repro
1. ...
Acceptance test
- ...

--- ops: anything below this line is kept ---
(your notes)
```

- The job rewrites only what is above the last line. Write your notes below it. If you delete the line, the job stops
  rewriting that card's description and only comments.
- **A repeat** is a later `since` day, a higher `count` for the same day, or (server runs) a new run. It updates the
  count and adds a comment. A condition that just stays true adds nothing.
- **A card in Verified that recurs goes back to Intake**, with a comment saying so. So does an archived card, except
  one archived in Deferred. A card in any other list stays where you put it. A deleted card is filed again.
- **Card map:** `ops_cards.json` in the **state** gist, never in `ironhub_data.json`. If it is lost or unreadable, the
  job finds cards again by their `Key:` line, so it does not duplicate them.
- A failed or cancelled agents job files `runner-error:agents` by itself, even when the gist cannot be read.

**The `ops` job** (`agents.yml`): `needs: agents`, `if: always()`, read-only permissions, 5-minute timeout, and
`continue-on-error: true`. That last one matters: the app reads a failed `agents.yml` run as "the server run failed",
so a Trello error must not fail the run. With the Trello secrets unset the job says so and exits 0.

### Free plan: not confirmed by Trello's own documentation

Checked 2026-12-22. None of the official pages read says which plans may use the REST API, and none restricts it by
plan: [API introduction](https://developer.atlassian.com/cloud/trello/guides/rest-api/api-introduction/),
[authorization](https://developer.atlassian.com/cloud/trello/guides/rest-api/authorization/),
[rate limits](https://developer.atlassian.com/cloud/trello/guides/rest-api/rate-limits/),
[pricing](https://trello.com/pricing). Third-party guides say the free plan includes it. The first run of
`trello-setup.js` on your free board is the real test.

Documented and relied on: 300 requests per 10 seconds per key and 100 per token (this job uses a few per run); the
key and token may be sent in an `Authorization` header, which is what the code does, so they are never part of a URL.
The API introduction names `POST /1/cards`, `PUT /1/cards/{id}` and `POST /1/cards/{id}/actions/comments`. The other
calls used (`GET /1/boards/{id}`, `GET /1/boards/{id}/lists`, `GET /1/boards/{id}/cards/all`, `GET /1/cards/{id}`,
`POST /1/lists`) are standard REST reference calls that were not checked page by page.

---

## 6. Privacy rules

1. **`events` carries no value of yours.** Kinds, subjects, days, counts, a status code, a build marker, a device
   label. The Trello job refuses anything else, the whole event, and says only how many it refused.
2. **The repo and its Actions logs are public.** The `ops` job prints counts and HTTP status numbers: no card text, no
   key, no id, no URL, nothing from the gist response.
3. **Trello gets `events` and the job result.** It reads nothing else from the view and never reads the data file.
4. **Trello cards hold nothing about training, weight, food or recovery.** Standards, watches and spend do not go there.
5. **The board and the Discord server are private.** Discord already shows training data to anyone in the server.
6. **Secrets** live only in Cloudflare Worker secrets, GitHub Actions secrets and your own terminal. Never in a file
   in the repo.
7. **Read-only.** The Worker's only non-GET requests go to discord.com. The Trello job writes to Trello and to its one
   file in the state gist, and refuses to run if the two gist ids are the same.

---

## 7. Your checklist (later, when you say ship)

None of these steps has been done. Do them in this order.

**First, bring the live Worker up to date** (before any new webhook is set)
1. Say "ship" for the ops branch, so the code is on `main`.
2. From `discord/`:

   ```powershell
   npm install
   ```
   ```powershell
   npx wrangler deploy
   ```

3. Register the slash commands, from `discord/`:

   ```powershell
   $env:DISCORD_APP_ID="..."; $env:DISCORD_BOT_TOKEN="..."; $env:DISCORD_GUILD_ID="..."; node register-commands.js
   ```

   The application ID is on the app's *General Information* page at <https://discord.com/developers/applications>. The
   server ID: turn on Developer Mode, right-click the server › **Copy Server ID**. If you did not keep the bot token,
   *Bot* › **Reset Token** gives a new one; the Worker never holds it.
4. In Discord, run `/ironhub standards` and check that it answers. Stop here if it does not.

**Then the two new channels**
5. Create `#system-health` and `#agent-activity`. Leave the other channels as they are.
6. In each, *Edit Channel* › *Integrations* › *Webhooks* › **New Webhook**, name it after the channel, copy its URL.
7. From `discord/`, one at a time, pasting the matching URL at each prompt:

   ```powershell
   npx wrangler secret put WEBHOOK_HEALTH
   ```
   ```powershell
   npx wrangler secret put WEBHOOK_ACTIVITY
   ```

   Anything that happened before this is marked seen, not saved up.

**Trello**
8. Make a board, for example "Iron Hub ops", with visibility **Private**.
9. Get an API key: <https://trello.com/apps/admin> › create a Power-Up (name it anything, no code needed) › its *Trello
   Auth* tab › **Generate a new API Key**.
10. Get a token: open this address with your key in place of `YOUR_KEY`, and allow it. It asks for read and write
    only. `expiration=never` because an expired token would stop filing without a sound; you can revoke it any time in
    your Trello account settings.

    `https://trello.com/1/authorize?expiration=never&scope=read,write&response_type=token&name=IronHubOps&key=YOUR_KEY`

11. The board id is the short code in the board's address: `trello.com/b/<board id>/…`.
12. Create the lists, from the repo folder (this is also the free-plan test):

    ```powershell
    $env:TRELLO_KEY="..."; $env:TRELLO_TOKEN="..."; $env:TRELLO_BOARD_ID="..."; node scripts/ops/trello-setup.js
    ```

13. GitHub › the repo › *Settings* › *Secrets and variables* › *Actions*: add `TRELLO_KEY`, `TRELLO_TOKEN`,
    `TRELLO_BOARD_ID`. The gist secrets the job also uses are already there.

**After**
14. Watch `#system-health` for a day before adding more (stage 4's order: health, then alerts, then the digest).
