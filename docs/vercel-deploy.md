# Deploying to Vercel (task 5.10): the exact steps

> **Status: prepared, not deployed.** Deploying puts the app on the public internet and connects it to the real
> Firebase project, so it is a Tier 3 step. Everything marked [AGENT] below up to step 5 is already done and tested; from
> step 6 on, "[ME]" means you do it by hand in a browser.

## What was checked about Vercel (2026-10-26)
- **Time limit.** A free (Hobby) function may run up to 300 s with Fluid Compute (on by default); an older note says 60 s.
  The game plans for 60 s: routes that play NPC turns set `maxDuration = 60`, and the NPC time budget is 20 s
  (`NPC_TIME_BUDGET_MS`, `src/services/limits.ts`). A request that runs out of budget saves what it played and answers
  "more NPC turns waiting"; the browser then calls `POST /api/games/{id}/advance`.
- **Region.** Vercel's page "Configuring regions for Vercel Functions" says the **Hobby plan can use a single region**, and
  that new projects default to Washington, D.C. (`iad1`), which is far from your database. Your Firestore database is in
  **`africa-south1` (Johannesburg)**. Vercel's list of regions has exactly one in Africa: **`cpt1` (Cape Town, South Africa)**,
  so that is the closest. It is set in a file in the project, `vercel.json` (`{"regions": ["cpt1"]}`), which is already
  committed, so nothing needs to be clicked. (The same setting also exists in the dashboard: project > Settings > Functions >
  Function Regions. If both disagree, check the dashboard shows Cape Town after the first deploy.)
- **Private key.** In Vercel paste `FIREBASE_ADMIN_PRIVATE_KEY` **without** the surrounding double quotes (Vercel keeps
  whatever you type as part of the value). The server now also copes if the quotes are there, so a pasted quote cannot
  break it; both ways are tested with a real generated key.

- **A dependency problem found on the first deploy.** Every API call answered an empty 500
  (`ERR_REQUIRE_ESM ... jose`, in the Vercel logs, on `nodejs24.x`). firebase-admin's login check pulled in `jwks-rsa` 4, which
  loads an ES-module package with `require()`; Vercel's runtime refuses that although a developer's Node allows it. The fix
  pins `jwks-rsa` 3.2.2 under firebase-admin (`overrides` in `package.json`). `package.json` also says
  `"engines": {"node": "24.x"}` (Vercel supports 22.x and 24.x; 24.x is its default), which keeps the Node version fixed.

## Already done by me [AGENT]
1. `npm test`, `npm run test:emulator` and `npm run build` pass (the build lists all 11 API routes).
2. `vercel.json` sets the region (Cape Town).
3. The live smoke script `npm run smoke:api` is written and rehearsed against the real routes on the emulators (see below).

## The steps
4. **[ME]** Sign in to https://vercel.com **with the `fortunecookieee` GitHub account** (the one that owns the repository
   `fortunecookieee/geopolitics-game`). If Vercel shows another account, sign out first. Signing in with a different GitHub
   account means the repository will not appear in the list.
5. **[ME]** Open https://vercel.com/dashboard and choose **Add New... > Project**. Under "Import Git Repository" pick
   `fortunecookieee/geopolitics-game` and press **Import**. If it is not listed, press "Adjust GitHub App Permissions" and
   allow that repository.
6. **[ME]** Leave "Framework Preset" as **Next.js**, "Root Directory" empty, and the build and output settings alone.
7. **[ME]** Open **Environment Variables** (still on that screen) and add each of these, one by one. For every variable
   untick "Preview" and "Development" and leave only **Production** ticked (nobody else's code should ever see these).
   The values are the ones already in your local `.env.local` file (open it in VS Code and copy each value after the `=`;
   **never paste the file or a value into a chat**):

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
   | `FIREBASE_ADMIN_PRIVATE_KEY` | `.env.local`: everything after the `=`, **without the surrounding double quotes**, from `-----BEGIN PRIVATE KEY-----` to `-----END PRIVATE KEY-----`, with its `\n` characters left as they are | **SECRET: switch on "Sensitive"** |
   | `GEMINI_API_KEY` | `.env.local` (the server refuses to start without it, even before the commentary feature exists) | **SECRET: switch on "Sensitive"** |
   | `GEMINI_MODEL` | `.env.local` | server only |

   Never add the admin key or the Gemini key with a `NEXT_PUBLIC_` name: that would put it in every visitor's browser.
8. **[ME]** Press **Deploy** and wait for "Congratulations". Then open the project and go to **Settings > Domains**: the
   **production domain** is the short one, for example `geodominion.vercel.app` (not the long per-deployment address
   with random letters). Copy that one.
9. **[ME]** After the deploy, open **Settings > Functions** and check that **Function Regions** shows
   **Cape Town, South Africa (cpt1)**.
10. **[ME]** Open https://console.firebase.google.com, choose your project, then **Authentication > Settings > Authorized
    domains > Add domain**, and add **only the production domain**, without `https://`
    (for example `geodominion.vercel.app`). Do **not** add the long per-deployment addresses or any preview address:
    signing in is then refused anywhere except on the production site, which is what you want.
11. **[AGENT]** Run the live API smoke test and tell me what it printed:
    `npm run smoke:api -- --run --url https://geodominion.vercel.app` (your production domain). It asks you to type
    the project ID first, makes two throwaway accounts and one throwaway game, checks the 12 things below, and deletes
    everything it made. Preview first with `npm run smoke:api` (it connects to nothing). If it is interrupted:
    `npm run smoke:api -- --cleanup-only`.
12. **[ME]** Try the site by hand (what you can and cannot try is listed next).
13. **[ME]** If anything is wrong: Vercel > your project > **Deployments** > the failed one > **Logs**, and tell me what it
    says (never paste a key or a token).

## What the smoke test checks (12 steps)
A visitor is refused and unknown games are 404; garbage and wrongly written headers are refused; a game is created with the
name from the verified token and no uid or email in any answer; a visitor can read the game and its events; a second
account is refused (403) on every move and on advance; ending a turn plays and saves the NPC turns and a repeat is
refused as stale (409); advance does nothing on the owner's turn and the game list shows the game; bad input is refused
(400, 413); a tampered token is refused (401); a deleted account's old token is refused (401, not 403); a revoked token is
refused (401); then the throwaway game and accounts are deleted and nothing is left. The last three are the live version of the
skipped **4.2b**.

## What you will and will not be able to test on the live site at this stage
**You can:**
- Open the home page, `/signup` and `/login`. Create an account, log in, log out, wrong password, the forms being empty
  again after a log-out: the same seven 4.1b checks, now on the internet and on your phone. Check the display name (never the
  email) shows top right.
- Type `https://<production domain>/api/games` into the address bar: you should see the JSON answer
  `{"error":"unauthorized", ...}` (a visitor is refused). And `https://<production domain>/api/games/doesnotexist`:
  `{"error":"not_found", ...}`.
- Run the smoke script (step 11) for everything about games.

**You cannot yet:**
- Start, watch or play a game in the browser. There is no game screen until Phase 8; the game exists only as the API.
  (The smoke script plays one turn through the API for you.)
- See a shareable game link page, live updates, the battle dice animation, the "Log in to play" prompt (Phase 8).
- See AI commentary (Phase 7). NPCs are a stand-in that only strengthens a country and never attacks (the real NPC brain is Phase 6),
  so a real game cannot be lost or won yet except through the API.
- Test on other people's accounts or a custom domain.
