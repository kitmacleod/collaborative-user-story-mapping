# Put Storywall online, using only a web browser

By the end, Storywall will have its own web address and you will have signed in to it. You won't install or run anything on your computer. Allow about an hour if this is your first time.

These steps come from Cloudflare's, GitHub's and Google's own instructions, checked on 22 December 2026. **Nobody has followed this exact route with Storywall yet**, so a button may have a slightly different name, and [If something goes wrong](#if-something-goes-wrong) may come in useful.

## What you are building

| Piece | What it is | Its job |
|---|---|---|
| GitHub repository | Where the code lives | The master copy |
| Workers Builds | Cloudflare's build machine | Turns the code into a running app each time the code changes |
| Worker | A small program that runs on Cloudflare's network | Serves the page and answers its requests |
| D1 | A database | Remembers who has signed in and which maps exist |
| Durable Object | A tiny server for each map | Holds the stickies and keeps every screen in step |
| Workers AI | Speech and language models | Turns speech into stickies |

You set up the first four in your browser. The code takes care of the last two.

**Why not GitHub Pages?** It can host an interactive React page perfectly well, because React runs in the visitor's browser. What it can't do is run code on the server, and Storywall needs that to sign people in, save maps and pass stickies between phones. A Worker does both jobs from one address. Cloudflare has a similar product called Pages, but [recommends Workers for new sites](https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/).

**What it costs.** Start on the free plan, and nothing here asks you to pay. Before a real workshop, move to the paid plan, [$5 a month plus any use above what's included](https://developers.cloudflare.com/workers/platform/pricing/). Step 7 explains why.

## 1. Create the database

*Why: the app needs somewhere to keep accounts and the list of maps. It has to exist first, because the app looks for it by name.*

1. Sign in to [Cloudflare](https://dash.cloudflare.com), then open [D1 SQL database](https://dash.cloudflare.com/?to=/:account/workers/d1).
2. Select **Create Database**.
3. Name it exactly `storywall`, in lower case. Leave the location alone, and Cloudflare will choose one near you.
4. Select **Create**.

**You should see** the page for an empty database called storywall.

## 2. Create its tables

*Why: a new database is an empty building. This adds the rooms: one table for people, one for maps, and so on.*

1. Open [0001_init.sql](../migrations/0001_init.sql) and use the **Copy raw file** button at the top right of the code.
2. Back in Cloudflare, on the storywall database, select **Console**.
3. Paste, then select **Execute**.
4. Select **Tables**.

**You should see** eight tables: `user`, `session`, `account`, `verification`, `rateLimit`, `otp_send`, `board` and `board_member`. There may also be one or two of Cloudflare's own. It is safe to run the same text again if you aren't sure it worked.

## 3. Connect GitHub and publish

*Why: this links your repository to Cloudflare's build machine. From now on, every change to the `main` branch is built and published for you. That is what people mean by continuous deployment.*

1. Open [Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages) and select **Create application**.
2. Choose **GitHub**. The first time, GitHub asks you to approve Cloudflare. Pick **Only select repositories** and choose `collaborative-user-story-mapping`, so Cloudflare can't see your others.
3. Select that repository from the list.
4. Fill in the settings:

   | Setting | Value |
   |---|---|
   | Name | `storywall` (it must match, or the build fails) |
   | Production branch | `main` |
   | Build command | `npm run build` |
   | Deploy command | `npx wrangler deploy` |

5. Select **Save and Deploy**, then watch the log. It downloads the libraries, builds the page and publishes it.

**You should see** the build succeed, and an address like `https://storywall.your-name.workers.dev`. The middle part belongs to your account. If you want a different one, use **Change** next to **Your subdomain** on the Workers & Pages page now, before step 5 uses the address.

## 4. Open it

Open the address. If it shows an error, give it a minute or two, because a new address takes a moment to start working.

**You should see** "Storywall is online. Now finish setting it up", with **Database tables: done**. Two things are left, and the page gives you the values for both. Keep it open.

If the tables aren't marked as done, go back to step 2.

## 5. Create a way to sign in

*Why: Storywall never handles passwords. It sends people to GitHub, and GitHub sends them back with proof of who they are. For that, GitHub needs to know your app and its address. GitHub is the quickest to set up, so start there.*

1. On GitHub, open [New OAuth app](https://github.com/settings/applications/new).
2. **Application name:** `Storywall`.
3. **Homepage URL** and **Authorization callback URL:** copy both from the Storywall setup page. They must match exactly.
4. Leave the other settings as they are and select **Register application**.
5. Copy the **Client ID**. This is public, like a username.
6. Select **Generate a new client secret** and copy it straight away, because GitHub shows it only once. This one is like a password. Don't put it in the repository, an email or a chat.

## 6. Give Storywall its secrets

*Why: the code is public, so passwords can't live in it. Cloudflare stores them separately, encrypted, and hands them to the app when it runs.*

1. In Cloudflare, open **Workers & Pages**, then **storywall**, then **Settings**.
2. Under **Variables and Secrets**, select **Add**. For each row below, choose the type **Secret**, and type the name exactly:

   | Name | Value |
   |---|---|
   | `BETTER_AUTH_SECRET` | The long random value on the Storywall setup page |
   | `GITHUB_CLIENT_ID` | From step 5 |
   | `GITHUB_CLIENT_SECRET` | From step 5 |

3. Select **Deploy**.
4. Return to the Storywall page and select **Check again**.

**You should see** the sign-in page with **Continue with GitHub**. Sign in, name a map, and add your first step. Storywall is live.

Set `BETTER_AUTH_SECRET` once and leave it. Changing it signs everyone out.

## 7. Get ready for a real workshop

**Try it with one other person first.** Scan the code on the shared screen with your phone, sign in, and speak a sticky. Speech, real phones and real sign-in haven't been tested yet, so do this well before the day. Try the workshop's Wi-Fi and laptop too, as some work networks block new addresses or live connections.

**Move to the paid plan.** On the free plan, each request gets [10 milliseconds of processing](https://developers.cloudflare.com/workers/platform/limits/#cpu-time), which may be too little for sign-in or speech, and speech has a daily limit. The paid plan is on the [Workers plans](https://dash.cloudflare.com/?to=/:account/workers/plans) page. While you're there, set up a [spending limit and alerts](https://developers.cloudflare.com/billing/manage/spend-management/). It's in **Billing**, and covers Workers and Durable Objects separately. It doesn't cover speech, and it isn't an exact cap on your bill.

**Add Google sign-in,** because not everyone has a GitHub account.

1. Open [Google Auth Platform](https://console.cloud.google.com/auth/overview), create a project if asked, and select **Get started**. Name the app Storywall, choose **External**, and add your contact address.
2. Under **Clients**, create a client of type **Web application**. Under **Authorized redirect URIs**, add your address followed by `/api/auth/callback/google`.
3. Copy the client ID and secret, and add them in Cloudflare as in step 6, named `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
4. Under **Audience**, publish the app so its status is **In production**. Storywall only asks for a name, email address and picture. Google may show your web address instead of the name Storywall until it has verified the app.

**Add email codes,** if some people have neither. This needs the paid plan and a domain name that you own and manage in Cloudflare.

1. In [Email Sending](https://dash.cloudflare.com/?to=/:account/email-service/sending), select **Onboard Domain** and follow the steps.
2. On GitHub, open [wrangler.jsonc](../wrangler.jsonc), select the pencil, and change `"EMAIL_FROM": ""` to an address on that domain, such as `"EMAIL_FROM": "hello@yourdomain.com"`.
3. Select **Commit changes**. Cloudflare publishes the change by itself, which makes this a good first look at continuous deployment.

**Use your own domain,** if you like. Open the Worker's **Domains** tab to buy or connect one. Cloudflare recommends this for anything important, and describes `workers.dev` addresses as being for personal and hobby projects. Afterwards, update the GitHub and Google callback addresses, or sign-in will stop working.

## If something goes wrong

| What you see | What to do |
|---|---|
| Build fails and mentions the Worker's name | The name in step 3 must be `storywall`. |
| Build fails and mentions D1, authentication or permissions | The access Cloudflare gives its build machine [doesn't list D1](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/#api-token). Copy the ID from the database's page. On GitHub, edit `wrangler.jsonc` and add `"database_id": "your-id",` just after `"database_name": "storywall",`. The ID isn't a password. If it still fails, open **My Profile**, then **API Tokens**, edit the token used by the build, and add **Account, D1, Edit**. |
| The setup page says tables are missing, but you created them | You may have two databases. Check that the tables are in the one called exactly `storywall`, then look at the Worker's **Bindings** to see which one it uses. |
| GitHub says the redirect or callback address doesn't match | Copy the callback address from the setup page's step 3 again, or type your address followed by `/api/auth/callback/github`. |
| Error 1102 | The free plan's processing limit. Move to the paid plan. |
| "Something broke on our side" | Open the Worker's **Observability** tab. The newest error says what happened. |
| It worked until the latest change | Open the Worker's **Deployments**, select the three dots beside the earlier version, then **Rollback**. |

If you're stuck, note which step you're on and copy the error message. Never share the secrets.

## Everyday jobs

- **Change something:** edit a file on GitHub and commit to `main`. Cloudflare publishes it in a few minutes.
- **Look at the data:** open the D1 database and choose a table. The stickies themselves are in the Durable Objects, not here.
- **Take it offline:** in the Worker's **Domains** tab, turn off its `workers.dev` address. Your maps stay saved. The next publish turns the address back on, unless you also add `"workers_dev": false` to `wrangler.jsonc`. Before deleting the Worker itself, export any maps you want, and expect to lose the rest.

## To learn more

- [How Workers works](https://developers.cloudflare.com/workers/reference/how-workers-works/)
- [What are Durable Objects?](https://developers.cloudflare.com/durable-objects/concepts/what-are-durable-objects/)
- [D1: get started](https://developers.cloudflare.com/d1/get-started/)
- [How Storywall is built, and why](how-storywall-is-built.md)
