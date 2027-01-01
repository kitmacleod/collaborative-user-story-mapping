# How Storywall is built, and why

Storywall is one TypeScript web app on Cloudflare: a React page in the browser, a small server program (a Worker), and one tiny live server per story map (a Durable Object). It works with 30 simulated people on a development machine. It has never been put online, and real phones, real sign-in and the real speech models are untested.

Nobody in a workshop installs anything. Once it is hosted, the phones and the shared screen just open a web address.

Claude made the choices below while building it. No decision records were written at the time, so these are written afterwards from the reasons used and checked against the code.

## Architecture

The important idea is that each map has exactly one room, and every edit to that map goes through it.

```mermaid
flowchart LR
  phones["Phones<br/>record speech, check the one-point rule,<br/>keep unsent stickies if the signal drops"]
  wall["Shared screen<br/>draws the whole map, drag and drop,<br/>releases, walking the map, export"]
  subgraph Cloudflare
    worker["Worker: the front door<br/>serves the page, checks who you are<br/>and which maps you may open"]
    room["BoardRoom (Durable Object)<br/>holds one map in its own SQLite,<br/>makes every edit in order, tells every screen"]
    d1[("D1 database<br/>accounts, sessions,<br/>list of maps, join codes")]
    ai["Workers AI<br/>Whisper turns sound into text,<br/>Llama splits it into points"]
  end
  phones <-->|recordings, edits, live updates| worker
  wall <-->|edits, live updates| worker
  worker -->|sign-in and access checks| d1
  worker <-->|open WebSocket| room
  worker -->|only for speech| ai
```

Here is what happens when someone speaks a sticky:

1. The phone records up to 30 seconds and converts it, in the browser, to a plain WAV file.
2. The Worker checks the person is signed in and on this map, then sends the sound to Whisper. Recordings are not saved.
3. If the text is already one clean point, their words are kept. Otherwise Llama splits it into separate stickies, or plain rules do if Llama fails.
4. The person sees the stickies on their phone, fixes or drops any, and taps to stick them up.
5. Each sticky appears on their phone at once and goes to the room over a WebSocket, a connection that stays open in both directions.
6. The room checks the one-point rule and the person’s rights, saves the sticky, then sends it to every connected screen.

The room holds the map in memory for speed and in SQLite for safety. When nobody is doing anything, Cloudflare can put the room to sleep while the connections stay open, and it reloads from SQLite when it wakes.

## Decisions

The first three shape everything else. The rest could be changed without rebuilding the app.

### 1. Host it on Cloudflare

- **Why:** the Cloudflare account was already connected, and one service covers hosting, live connections, storage and speech. It also gives https, which phones require before they allow the microphone.
- **Instead of:** a traditional server or another cloud. These were not compared in depth.
- **Cost:** the room and the speech code are written for Cloudflare. The React page and the shared rules would move elsewhere easily; the server half would need rewriting.

### 2. One Durable Object per map

A Durable Object is a small server with a name, its own database, and a guarantee that only one copy is running. That matches a workshop: one map, one room.

- **Why:** if two people move the same sticky, the room simply handles one and then the other. No separate messaging service is needed to tell the other screens.
- **Instead of:** a shared database plus a publish/subscribe service, which is two things to keep in step.
- **Cost:** a room is a single point, so its speed limits how large one map can get. That is fine for 30 people and untested far beyond it.

### 3. The server decides, and the phone guesses ahead

Your edit shows on your own screen immediately, layered over the last known map. The room then confirms or refuses it, and a refused edit disappears with a reason.

- **Why:** it feels instant but there is still one true version.
- **Instead of:** a CRDT, a data structure that lets devices merge edits without a server. It is powerful for long offline work on shared text, and too much machinery for short stickies.
- **Cost:** the last change wins. If the host and the author reword the same sticky together, the later one replaces the earlier one without warning.

### 4. Two places for data

- **Chosen:** accounts and the list of maps sit in D1, Cloudflare’s ordinary SQL database. The contents of each map sit in its room.
- **Why:** “which maps am I on?” is a question across all maps, while the stickies are only ever needed one map at a time.
- **Cost:** the two cannot be updated in a single transaction. A map’s title is copied to both, so a failure at the wrong moment could leave them different.

### 5. A library for sign-in

- **Chosen:** better-auth, with Google, GitHub and six-digit email codes.
- **Why:** sign-in code is easy to get subtly wrong, so a maintained library is safer than writing it. A code, unlike an emailed link, keeps people on the page they scanned into.
- **Cost:** a dependency to keep up to date, and email needs a domain set up for sending.

### 6. The one-point rule is plain code, and AI only helps

- **Chosen:** the same short set of rules runs on the phone and in the room. It blocks one-word stickies, several points in one, and anything over 15 words or 100 characters.
- **Why:** a rule should be predictable and still work when a model is down or wrong. The language model only suggests how to split what someone said.
- **Cost:** the rules look for English joining words such as “and then”, so they miss some double points and won’t suit other languages.

### 7. Speech on the server first

- **Chosen:** Whisper on Cloudflare, then the browser’s own speech recognition, then typing.
- **Why:** every phone gets the same quality. Browser speech recognition varies by phone, and its maker may process the sound.
- **Cost:** speech needs a signal and uses paid capacity after a free daily amount. Each person is limited to 20 requests a minute.

### 8. React, and little else

- **Chosen:** React, TypeScript and Vite, with hand-written styling and drag and drop.
- **Why:** React is widely known, so others can pick the code up. Sharing TypeScript between browser and server means both agree on what a sticky is.
- **Cost:** the drag code is ours to maintain. It works with a mouse or pen; on touch, you move a sticky from its own dialog.

### 9. Deleting only hides

- **Chosen:** a deleted sticky is marked as gone, not removed. Deleting a step leaves its stickies waiting in a side panel.
- **Why:** undo can put everything back exactly as it was.
- **Cost:** deleted text stays stored until the whole map is deleted.

### 10. The report counts and quotes, and people interpret

- **Chosen:** the [workshop report](workshop-report.md) is made by plain code in the browser. It counts and quotes the map, and leaves the meaning to four boxes the host fills in.
- **Why:** readers want evidence they can check. Every quoted note has a number that leads to the full list in an appendix, and plain code can't make up a finding.
- **Instead of:** asking a language model to write it. That could find themes across notes, but someone would have to check each claim, and the speech models are not yet proven here.
- **Cost:** it can only report themes that people have made. The Word file needs a library, which is only downloaded when someone asks for the file.

### 11. People find the themes

- **Chosen:** anyone can sort stickies into themes and name them, on the shared screen or a phone. Themes have five votes each of their own.
- **Why:** adding points opens a discussion up, and grouping brings it back together. Doing it in the room means the people who said something can correct how it is read. It also keeps AI out of the findings.
- **How:** a theme is another kind of card, so naming, votes, undo and permissions already worked. The one-point rule also refuses one-word themes such as "Safety".
- **Cost:** it takes workshop time, and larger maps take longer to sort.

### 12. Groups are counted, and small ones are not named

- **Chosen:** each person picks the group they speak for. The report counts how many *people* in a group raised a theme, not how many stickies.
- **Why:** one person making a point five times is not the same as five people making it once.
- **Privacy:** a group of one or two would point to a person, so the report adds them to "Others". The spreadsheet leaves groups out, because it has names.
- **Cost:** everyone on the map can see who wrote a sticky, so people in the workshop can sometimes work out someone's group. Phones say so when they ask.

### 13. The agent layer is optional, and made of cards

- **Chosen:** a switch on each map, off at first, adds [four rows](agent-layer.md) for each step an AI agent does: goal, guardrail, hand-off and recovery. Turning it off hides them and deletes nothing.
- **Why:** some groups won't have agents in mind, and plain story mapping should stay simple. More teams are likely to need this as agents spread.
- **How:** each rule is another kind of card, so speaking, undo, permissions and the one-point rule already worked. The room being asked a question is one more thing phones follow, like the step in focus.
- **Instead of:** a separate file for agents. The story map file gains the agent's part, so people and agents work from the same map.
- **Cost:** the four rows are fixed. The file's agent lines are our addition to Jeff Patton's format, and have not been tried in his plugin.

## How it was built and tested

The code is in three layers: rules shared by both sides, the server, and the screens. Jeff Patton’s plugin resources supplied the story mapping ideas and the export format. [Credits](../CREDITS.md) says exactly what was used.

| Check | What it covered | Result |
| --- | --- | --- |
| Automated tests, in Cloudflare’s own runtime | One-point rule, permissions, live updates, resending, undo, votes, export, report, themes, groups, agent layer | 51 of 51 passed |
| Simulated room of 30 on a local server | Everyone adding and voting at once, a third dropping out and rejoining | All 30 ended with the same 241 cards |
| Speed in that same run | Phone to shared screen, with no internet in between | Half within 193 ms, 99% within 681 ms |
| Walk-through in Chromium, desktop and imitation phone | Joining, posting, dragging, voting, undo, going offline, making a report, the agent layer on and off | Worked, with a pretend answer from the speech model |

Testing changed the design in a few places that are useful lessons:

- **Sign-in limits.** The library’s default allowed 3 codes a minute per internet address. A whole workshop shares one Wi-Fi address, so it would have locked people out.
- **Privacy.** The settings page showed everyone’s email, which is a problem on a shared screen. They are now hidden until the host asks.
- **Attention.** New stickies could land out of view, so the screen now scrolls to them and keeps the steps pinned.

## What is robust and what is MVP

The live map is the strongest part. “Robust” here means designed carefully and tested locally; nothing has been proven in a real workshop.

### Robust

- **Keeping screens in step.** One room orders all edits, and a screen that reconnects gets a fresh copy of the map.
- **New stickies survive a lost signal.** They are kept on the phone, even if the page closes, and are saved once however often they are resent.
- **Permissions.** The server checks every edit, so changing the page in a browser does not get around them.
- **The one-point rule** is also enforced by the server.
- **Undo** for deleted stickies, steps and releases.

### Not proven yet

- Google, GitHub and email sign-in with real accounts
- Whisper and Llama with real voices, accents and a noisy room
- Physical iPhones and Androids, Safari and Firefox
- Any run over the internet, or with more than 30 people

### MVP, likely to need work

| Area | Today | When it would matter |
| --- | --- | --- |
| Splitting rules | English only, based on joining words | Other languages, or stickies refused unfairly |
| Hosts | One per map, with no handover | The host is ill or their laptop dies |
| Groups | One group per person for the whole map; stickies typed on the shared screen count for whoever is signed in there | People who speak for two groups, or a scribe who types for others |
| Themes | One theme per sticky | Points that belong in two themes |
| Report | Quotes and counts; no picture of the map; note numbers change if the map does | Large maps, or a report cited after the map has moved on |
| Agent layer | Four fixed rows; checks that a rule exists, not that it is clear | Agents doing riskier work |
| History and backup | Undo for deletes, plus export; no import | Someone wants yesterday’s map back |
| Two people editing one sticky | The later edit wins silently | Busy rewording sessions |
| Weak signal | Only new stickies survive closing the page; moves, votes and rewording do not | Poor venue Wi-Fi |
| Resent deletes | May wrongly say “Someone just deleted that sticky” | Signal drops just after a delete |
| Ordering | Dropping about 50 stickies one after another into the same gap could scramble their order | Heavy rearranging |
| Large maps | Up to 3,000 cards allowed, 241 tested; every change redraws the layout | Several hundred stickies |
| Privacy | No way to delete an account; deleted text is kept with the map | Use inside an organisation |
| Accessibility | Partly checked | Before relying on it for a mixed group |
| Running it | No automatic tests on each change, and no alerts beyond Cloudflare’s logs | Once others depend on it |

The best next test is one real session with three to five people and their own phones. It would settle most of the “not proven” list at once.

## Running it without installing anything

Hosting removes the install, and WASM is not needed for that. Only the person who sets it up has any work to do, and that can be done in a browser.

### Where WASM fits

WebAssembly (WASM) lets a browser run code compiled from languages such as C++ or Rust. It still runs inside one browser on one device, and this app’s main job is connecting many devices.

| Part | Could it run in the browser? |
| --- | --- |
| The page, map layout, one-point rule, export | It already does, as ordinary JavaScript |
| Speech to text | Yes. This is the good use of WASM |
| Splitting speech into points | The plain rules could with a small change; a language model would be a heavy download |
| Storage | Only on that one device, so nobody else could see it |
| Connecting phones to the shared screen | Not by itself. Browsers can connect directly (WebRTC), but still need a server to find each other, and often one to relay traffic |
| Google or GitHub sign-in | No. As built, it relies on a secret that must stay on a server |

**Speech in the browser** would keep recordings on the phone and avoid speech charges. The price is a download on every phone: about 31 MB for the smallest compressed Whisper model and 57 MB for the next ([Fora Soft](https://www.forasoft.com/learn/ai-for-video-engineering/articles-ai/client-side-asr-faster-whisper-wasm-browser)). Smaller models are also less accurate, and speed on older phones is unknown. It would need changes to the site’s security settings and somewhere to host the model, because Cloudflare limits each site file to [25 MiB](https://developers.cloudflare.com/workers/platform/limits/).

Server speech is the better starting point. In-browser speech is worth trying if keeping recordings on the phone becomes a requirement.

A **solo demo** that runs entirely in one browser is also possible, with no sign-in, phones or sharing. It needs ordinary JavaScript rather than WASM, and has not been built.

### Putting it online from a browser

Cloudflare can build the app straight from GitHub on its own machines, so no code runs on your computer. [Put Storywall online](put-it-online.md) goes through it one step at a time.

GitHub Codespaces, a development computer in a browser tab, is another way to look around. Personal accounts get [some free use each month](https://docs.github.com/en/billing/concepts/product-billing/github-codespaces). It suits reading and changing code more than running a workshop, and Storywall’s local test sign-in may not work there.

## Reading the code

The whole app is about 4,000 lines, and it can all be read on GitHub. This order builds up the picture:

1. [model.ts](../src/shared/model.ts): what a sticky is, and every kind of edit and message. Start here.
2. [points.ts](../src/shared/points.ts): the one-point rule.
3. [board.ts](../src/worker/board.ts): the live room. The `apply` function is the heart of the app.
4. [live.ts](../src/web/live.ts): the browser’s side of the connection, including reconnecting and guessing ahead.
5. [index.ts](../src/worker/index.ts): the front door, with every address the server answers.
6. [report.ts](../src/shared/report.ts): how the report is worked out from the map.
7. [voice.ts](../src/web/voice.ts) and [speech.ts](../src/worker/speech.ts): the phone and server halves of speech.
8. [room.test.ts](../test/room.test.ts): the promises the app makes, written as tests.
