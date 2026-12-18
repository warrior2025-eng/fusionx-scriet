-- FusionX Autopilot schedules (run in the Supabase SQL editor AFTER the migrations). Running it again replaces
-- the jobs; nothing is duplicated. pg_cron runs in UTC; the IST times are in the comments (IST = UTC + 5:30).
-- Uses the 'fx_cron_secret' already in the vault for the other jobs.

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

-- The website jobs run once a week, Saturday 21:00 IST (15:30 UTC), a few minutes apart: it keeps the Vercel
-- compute low (the free plan ran out in Dec 2026). The engine runs inside the database and never calls the
-- website, so it stays every 15 minutes (task offers, reminders, check-ins, the daily digest, the weekly email).
-- Emails and phone notifications go out from the meeting reminder job, every minute.

-- ── The engine itself, every 15 minutes (needs only pg_cron) ─────────
select cron.unschedule(jobid) from cron.job where jobname = 'fx-autopilot';
select cron.schedule('fx-autopilot', '*/15 * * * *', $$ select public.autopilot_tick(); $$);

-- ── Website jobs ───────────────────────────────────────────────────────
-- One helper per call: GET https://fxscriet.com/api/cron/autopilot[?job=…] with the secret.
select cron.unschedule(jobid) from cron.job where jobname in
  ('fx-autopilot-send', 'fx-autopilot-tools', 'fx-autopilot-opportunities', 'fx-autopilot-cleanup', 'fx-autopilot-ai', 'fx-autopilot-ideas', 'fx-autopilot-research');

-- Emails and phone notifications and the idea bank, Saturday 21:00 IST (15:30 UTC).
-- Meeting and interview reminder emails still go out from their own jobs.
select cron.schedule('fx-autopilot-send', '30 15 * * 6', $$
  select net.http_get(url := 'https://fxscriet.com/api/cron/autopilot',
    headers := jsonb_build_object('Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'fx_cron_secret')),
    timeout_milliseconds := 290000);
$$);
-- Tools Library, Saturday 21:05 IST (15:35 UTC).
select cron.schedule('fx-autopilot-tools', '35 15 * * 6', $$
  select net.http_get(url := 'https://fxscriet.com/api/cron/autopilot?job=tools',
    headers := jsonb_build_object('Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'fx_cron_secret')),
    timeout_milliseconds := 290000);
$$);
-- Opportunities, Saturday 21:10 IST (15:40 UTC).
select cron.schedule('fx-autopilot-opportunities', '40 15 * * 6', $$
  select net.http_get(url := 'https://fxscriet.com/api/cron/autopilot?job=opportunities',
    headers := jsonb_build_object('Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'fx_cron_secret')),
    timeout_milliseconds := 290000);
$$);
-- Deadline clean-up and 7-day purge, Saturday 21:30 IST (16:00 UTC).
select cron.schedule('fx-autopilot-cleanup', '0 16 * * 6', $$
  select net.http_get(url := 'https://fxscriet.com/api/cron/autopilot?job=cleanup',
    headers := jsonb_build_object('Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'fx_cron_secret')),
    timeout_milliseconds := 290000);
$$);
-- FusionX AI knowledge refresh, Saturday 21:15 IST (15:45 UTC).
select cron.schedule('fx-autopilot-ai', '45 15 * * 6', $$
  select net.http_get(url := 'https://fxscriet.com/api/cron/autopilot?job=ai',
    headers := jsonb_build_object('Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'fx_cron_secret')),
    timeout_milliseconds := 290000);
$$);
-- Project ideas, Saturday 21:20 IST (15:50 UTC).
select cron.schedule('fx-autopilot-ideas', '50 15 * * 6', $$
  select net.http_get(url := 'https://fxscriet.com/api/cron/autopilot?job=ideas',
    headers := jsonb_build_object('Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'fx_cron_secret')),
    timeout_milliseconds := 290000);
$$);
-- Research topics: every Saturday 21:25 IST; the website runs it only in the first 7 days of the month.
select cron.schedule('fx-autopilot-research', '55 15 * * 6', $$
  select net.http_get(url := 'https://fxscriet.com/api/cron/autopilot?job=research',
    headers := jsonb_build_object('Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'fx_cron_secret')),
    timeout_milliseconds := 290000);
$$);

-- ── Check ──────────────────────────────────────────────────────────────
--   select jobname, schedule, active from cron.job where jobname like 'fx-autopilot%' order by jobname;
