# Storywall

Collaborative user story mapping for 3 to 30 people in a room. The map is on a shared screen; everyone adds to it by talking into their phone.

- **One point per sticky.** What someone says is written down and split into separate points, each on its own sticky. They check it, then stick it up. The server refuses anything that is more than one point, a single word, or over 15 words.
- **The whole map:** people, activities, steps, details, a beginning and an end, release lines with outcomes, five sticky colours whose meanings you can rename, five votes each, done marks, drag and drop, undo for deletes.
- **Walk the map.** The host steps through the story and every phone follows, so new stickies land under the step being discussed. Stickies with no step wait in a side panel.
- **Sign in** with Google, GitHub or a code sent by email. Joining is a QR code or an 8-character code.
- **Nothing gets lost.** Maps are saved as you go. If a phone loses signal its stickies wait on the phone and go up when it's back.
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

It runs on [Cloudflare](https://dash.cloudflare.com). Use the Workers Paid plan for real workshops: the free plan can't email sign-in codes to people outside your account, and its limit of 10 ms of processing per request may be too low for speech.

1. Sign in and create the database, then paste the `database_id` it prints into `wrangler.jsonc`:
   ```sh
   npx wrangler login
   npx wrangler d1 create storywall
   ```
2. Set the key that protects sign-ins:
   ```sh
   openssl rand -base64 32 | npx wrangler secret put BETTER_AUTH_SECRET
   ```
3. Publish. It prints your address, such as `https://storywall.<you>.workers.dev`:
   ```sh
   npm run deploy
   ```
4. Turn on at least one way to sign in. Each appears on the sign-in page once its settings exist.

| Way | Set up | Then run |
|---|---|---|
| GitHub | [New OAuth app](https://github.com/settings/applications/new), callback `https://<address>/api/auth/callback/github` | `npx wrangler secret put GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` |
| Google | [New OAuth client](https://console.cloud.google.com/apis/credentials) (web application), redirect `https://<address>/api/auth/callback/google` | `npx wrangler secret put GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` |
| Email | [Set up a domain for Email Sending](https://developers.cloudflare.com/email-service/get-started/send-emails/) | Set `EMAIL_FROM` in `wrangler.jsonc`, such as `hello@yourdomain.com`, and deploy again |

If you change the address later, change the callback addresses too.

## Who can do what

Anyone signed in with the join link can join. Everyone can add, move, vote and tick off. Only a sticky's author or the host can change its words or delete it. Only the host can change releases, settings, colours and the step in focus, or remove people. Removing someone also changes the join link.

Recordings are sent to Cloudflare's speech model, turned into text and not stored. With the browser's own speech recognition, the browser's maker handles the sound instead.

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

Story mapping, and the terms used here, come from Jeff Patton's *User Story Mapping*. No text or pictures from his plugin are included; that material is CC BY-NC 4.0.
