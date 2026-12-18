# Smoke tests

These are Playwright tests for the whole site, including FusionX Autopilot. They run only against the local stack: a fresh local Postgres, the Supabase stand-in, and the app built against them. Every person in them is fake. Nothing here touches the real Supabase project.

## Run

The local stack is described in `tests/meetings-polish/local/README.txt`. LiveKit is not needed.

1. **Database.** Create a fresh database on port 5433, then apply every migration:

   ```sh
   node tests/meetings-polish/local/apply.mjs
   ```

2. **PostgREST.** Start it on port 3055.

3. **Supabase stand-in.** Start it on port 54321:

   ```sh
   node tests/meetings-polish/local/stack.mjs
   ```

4. **The app.** Build it and start it on port 3100. Set these environment variables:

   - the local keys from the stand-in
   - `CRON_SECRET=local-cron-secret`
   - `NEXT_PUBLIC_SITE_URL=http://localhost:3100`

5. **The tests.** Run these two commands:

   ```sh
   npm run test:autopilot
   npm run test:smoke
   ```

   - `test:autopilot` runs the engine checks in SQL with a mocked time.
   - `test:smoke` runs the browser tests in the Chrome already installed on the machine.
   - `node tests/autopilot/people.mjs`, `outcomes.mjs`, `auto.mjs` and `squads.mjs` run the engine checks for PR 2, PR 3, PR 4 and Squad Match.

   Build the app with `AI_GEMINI_BASE=http://127.0.0.1:4010`, `AI_GROQ_BASE=http://127.0.0.1:4010`, `OPPORTUNITY_FEEDS=off` and any `GEMINI_API_KEY` and `GROQ_API_KEY`. The tests start a local AI stand-in there (`mock-ai.mjs`), so no real AI or website is called.

Each run needs a fresh database (step 1 again). `FX_PG` must point to a folder whose `node_modules` has the `pg` package. `pg` is not a project dependency.

## What is covered

- **Sign-in and profile:** signing in and saving a profile.
- **Command Center:**
  - Today: approve a prepared mission, then "Approve all safe items".
  - Every tab loads.
  - Change plan: preview, then apply. Finished work is kept.
- **My work:**
  - Accept a task and submit its proof.
  - A peer approves it, and it becomes a contribution.
- **Control:** the master switch pauses the jobs, and a run at a mocked time does nothing.
- **Other pages:** a meeting room loads, and the public home page has no internal words.
- **App install:** the manifest and the service worker.
- **Phone notifications:**
  - The server makes its own push keys.
  - The private key is in no browser file.
  - A push reaches the subscribed test browser. This needs internet, because Chrome uses Google's push service.
- **WhatsApp:** the "Copy WhatsApp update" text.
- **People (PR 2):**
  - Open seat: opened by a lead, applied for by a community member, then accepted.
  - A community member sees only their own task and can take one community task.
  - A pitch is submitted and another member votes.
  - A project is created with a plan; a milestone done with proof sets its status.
- **Outcomes (PR 3):**
  - Now building, /impact and story pages contain no internal words.
  - The story page summary, the share card page and its 1200×627 image, and skill badges.
  - The verify page shows a certificate as valid, then as revoked.
  - The Outcomes tab loads and the Impact Report downloads as a PDF.
  - The Near Meerut and Closing soon filters.
  - Analytics count only public pages.
- **Automatic ideas, opportunities and tools (PR 4):**
  - Sunday (mocked): 15 levelled ideas for everyone, each scored 7 or more, near-duplicates dropped, the week 1 level mix, one notification per member.
  - Every member type sees the same 15. "Not for me" hides one. "Accept and start" makes a public project, "In progress · Started by …".
  - 7:00 (mocked): only items with a loading link, a future deadline and a mode are published, in their sections, with the reason for each one left out. New this week, days left, filters in the URL, See all, and Past after the deadline.
  - A college opportunity added from Command Center. The Automations card pauses one job only.
  - Tools Library: 12 seeded pages, search, categories, the home section, the daily tool (both links checked, no prices). A deleted tool shows "no longer listed", goes on the do-not-add list, and can be restored.
  - FusionX AI: 9 example questions answered from public data with links, never a closed or hidden item; private questions declined; Groq answers when Gemini fails; the chat keeps working when the automations reach their AI cap. The answers are saved to `fx-ai-answers.json` in the system temp folder.
  - Members cannot open Command Center pages.
- **Squad Match:**
  - A visitor sees "Find a team" on a team hackathon and is asked to sign in.
  - A member joins the pool as a designer; another starts a squad that needs a designer and sees them as a smart pick.
  - The invite is accepted from My work, with no code. The lead marks the squad registered, and the card shows "1 going".
  - `node tests/autopilot/squads.mjs` checks the rules in SQL: privacy, one squad per person, lead-only actions, ranking and counts.
- **Project teams:** "Ask to join" sends a request; the owner accepts it on the project page; the card says "You're in" and the project is listed under My projects → Teams you joined; Leave removes it; the owner can stop new joins. `node tests/autopilot/leave.mjs` and `owner.mjs` check the rules in SQL (owner-only accept, decline, cancel, remove with a note, stop joins, privacy).
