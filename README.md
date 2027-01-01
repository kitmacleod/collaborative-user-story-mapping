# Storywall

Collaborative user story mapping for 3 to 30 people in a room. The map is on a shared screen; everyone adds to it by talking into their phone.

![A story map on the shared screen, with a code for joining on a phone](docs/shared-screen.png)

- **One point per sticky.** What someone says is written down and split into separate points, each on its own sticky. They check it, then stick it up. The server refuses anything that is more than one point, a single word, or over 15 words.
- **The whole map:** people, activities, steps, details, a beginning and an end, release lines with outcomes, five sticky colours whose meanings you can rename, five votes each, done marks, drag and drop, undo for deletes.
- **Walk the map.** The host steps through the story and every phone follows, so new stickies land under the step being discussed. Stickies with no step wait in a side panel.
- **Sign in** with Google, GitHub or a code sent by email. Joining is a QR code or an 8-character code.
- **Nothing gets lost.** Maps are saved as you go. If a phone loses signal its stickies wait on the phone and go up when it's back.
- **Find the themes.** Once the map is full, the room groups stickies that say the same thing, names each group and votes on them. People do the grouping, not AI.
- **Hear each perspective.** People can say which group they speak for, such as landowners or scientists. The report shows when a point came from several people in one group.
- **Draft the report.** Storywall turns the map into a short report for Word or PDF: the themes, who raised them, the releases and the limits, with every note in an appendix. No AI writes it. You add what it means and what happens next. [How the report works](docs/workshop-report.md).
- **Plan for AI agents, if you want to.** The host can turn on a layer that shows which steps an agent does, with a goal, guardrail, hand-off and recovery for each. It is off by default. [How the agent layer works](docs/agent-layer.md).
- **Export** a spreadsheet, or a `.storymap.md` file in the format used by [Jeff Patton's Story Mapping plugin for Claude](https://github.com/mrjeffpatton/Story-Mapping-Plugin-Resources).

## Try it on your computer

Needs Node 22.19 or later.

```sh
npm install
npm run dev        # http://localhost:8787
```

Enter any email address; the code is always `123456`. No email is sent. To act as a phone, open a private window and make it narrow.

Speech-to-text runs on Cloudflare, so locally the phone view uses the browser's own speech recognition (Chrome and Safari). Phones only allow the microphone over https, so test real phones once it's online.

## Put it online

It runs on [Cloudflare](https://dash.cloudflare.com). **[Put Storywall online](docs/put-it-online.md)** is a step-by-step guide that needs only a web browser, and explains what each step is for.

If you'd rather use a terminal:

```sh
npx wrangler login
npx wrangler d1 create storywall     # answer no if it offers to change the config
npm run deploy                       # prints your address
```

Then open the address. Storywall lists what is still missing, with the exact values to use. Add each secret with `npx wrangler secret put <NAME>`.

## Who can do what

Anyone signed in with the join link can join. Everyone can add, move, vote, tick off and sort stickies into themes. Only the author or the host can change the words of a sticky or theme, or delete it. Only the host can set up the groups people speak for, and change releases, settings, colours, the step in focus, the agent layer and who does each step, and their part of the report, or remove people. Removing someone also changes the join link.

Recordings are sent to Cloudflare's speech model, turned into text and not stored. With the browser's own speech recognition, the browser's maker handles the sound instead.

## Before you run a workshop

Follow your organisation's research ethics and data protection procedures. If you aren't part of an organisation, follow recognised good practice, such as GOV.UK's guidance on [informed consent](https://www.gov.uk/service-manual/user-research/getting-users-consent-for-research) and [participants' data and privacy](https://www.gov.uk/service-manual/user-research/managing-user-research-data-participant-privacy), and Nielsen Norman Group's [guide to user research ethics](https://www.nngroup.com/articles/user-research-ethics/).

Tell people beforehand that their name appears on the stickies they add, and that speech is sent to a service to be turned into text.

## How it works

| Part | Where |
|---|---|
| The map, what can be done to it, the one-point rule, exports | `src/shared` |
| Sign-in, membership, speech | `src/worker` |
| The live room: one Durable Object per map, which holds the map in SQLite and sends each change to every screen | `src/worker/board.ts` |
| Shared screen and phone | `src/web` (`Wall.tsx`, `Phone.tsx`) |

Accounts, sessions and the list of maps are in a D1 database (`migrations`). `wrangler.dev.jsonc` is for local use only and must never be deployed.

```sh
npm test             # rules, permissions, live room
npm run typecheck
npm run test:room    # 30 people at once, with npm run dev running
```

[How Storywall is built, and why](docs/how-storywall-is-built.md) covers the architecture, the decisions behind it, and which parts are solid or still basic.

## Licence and credits

Storywall's code is under the [MIT licence](LICENSE).

Story mapping comes from Jeff Patton, and his Story Mapping plugin for Claude guided this app. His material is free to share and adapt with credit for non-commercial use only. [Credits](CREDITS.md) says what was used and what his licence allows.
