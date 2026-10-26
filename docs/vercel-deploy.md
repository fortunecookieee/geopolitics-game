# Deploying to Vercel (task 5.10): the exact steps

> **Not done yet, and not to be started without the owner's go.** Deploying puts the app on the public internet and
> connects it to the real Firebase project, so it is a Tier 3 step. These are the steps, in order. "[ME]" means the
> owner does it by hand; "[AGENT]" means Claude does it after the owner says go.

## What was checked about Vercel's limits (2026-10-26)
Vercel's page "Configuring Maximum Duration for Vercel Functions" says a free (Hobby) function may run up to
**300 seconds** with Fluid Compute (on by default); an older Vercel note says 60 seconds for Hobby. The game plans for the
smaller number: routes that play NPC turns set `maxDuration = 60`, and the NPC time budget is **20 seconds**
(`NPC_TIME_BUDGET_MS` in `src/services/limits.ts`). If a request runs out of budget it saves what it played and answers
"more NPC turns waiting"; the browser then calls `POST /api/games/{id}/advance`.

## The steps
1. **[AGENT]** Run the checks first: `npm test`, `npm run test:emulator`, `npm run build` (a local production build).
2. **[ME]** Open https://vercel.com/dashboard and choose **Add New... > Project**.
3. **[ME]** Under "Import Git Repository" pick your `geopolitics-game` repository and press **Import**.
4. **[ME]** Leave "Framework Preset" as **Next.js**, "Root Directory" empty, and the build and output settings alone.
5. **[ME]** Open **Environment Variables** (still on that screen) and add each of these, one by one. For every variable
   leave **Production** and **Preview** ticked. The values are the ones already in your local `.env.local` file
   (open it in VS Code and copy each value after the `=`; do not paste the file into any chat):

   | Name | Where the value comes from | Secret? |
   |---|---|---|
   | `NEXT_PUBLIC_FIREBASE_API_KEY` | `.env.local` | public |
   | `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | `.env.local` | public |
   | `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | `.env.local` | public |
   | `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET` | `.env.local` | public |
   | `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` | `.env.local` | public |
   | `NEXT_PUBLIC_FIREBASE_APP_ID` | `.env.local` | public |
   | `FIREBASE_ADMIN_PROJECT_ID` | `.env.local` | server only |
   | `FIREBASE_ADMIN_CLIENT_EMAIL` | `.env.local` | server only |
   | `FIREBASE_ADMIN_PRIVATE_KEY` | `.env.local` (the whole key, from `-----BEGIN PRIVATE KEY-----` to `-----END PRIVATE KEY-----`, with its `\n` characters as they are) | **SECRET: switch on "Sensitive"** |
   | `GEMINI_API_KEY` | `.env.local` (the server refuses to start without it, even before the commentary feature exists) | **SECRET: switch on "Sensitive"** |
   | `GEMINI_MODEL` | `.env.local` | server only |

   Never add the admin key or Gemini key with a `NEXT_PUBLIC_` name: that would put it in every visitor's browser.
6. **[ME]** Press **Deploy** and wait for "Congratulations". Copy the address it shows (it ends in `.vercel.app`).
7. **[ME]** Open https://console.firebase.google.com, choose your project, then **Authentication > Settings > Authorized
   domains > Add domain**, and add the `.vercel.app` address **without** `https://` (for example `geopolitics-game-xyz.vercel.app`).
   Without this, signing in on the live site is refused.
8. **[AGENT]** Run the live smoke script against the deployed API (it will ask you to type the project ID first, like the
   Firestore smoke test): a visitor gets 401, a real token is accepted (this is the skipped **4.2b** check, with the
   revocation flag), a second account gets 403, create a game, play one turn, clean up. It lives in `scripts/lib/`.
9. **[ME]** Open the live address in a private window and on your phone: sign up, start a game, play a turn.
10. **[ME]** If anything is wrong, Vercel > your project > **Deployments** > the failed one > **Logs**, and tell me what
    it says (never paste a key).
