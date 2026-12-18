-- Run ONCE in the Supabase SQL Editor. Safe to run again. No deploy is needed for this part.
--  1. Migration 0053: members can only mark their notifications read (same as supabase/migrations/0053_notification_content_guard.sql).
--  2. The Autopilot engine back to every 15 minutes. It runs inside the database and never calls the website,
--     so it adds no Vercel compute. It brings back task offers that move on after 24 hours, reminders,
--     Friday check-ins, the 7 pm daily digest and the Monday weekly email. The website jobs stay on Saturday night.
begin;
-- Members can mark their own notifications read, and change nothing else in them.
--
-- The update policy (0002) lets a member update their own notification rows, which the site uses only to set
-- is_read. The email and push columns are already kept as they were (0015, 0042), but the title, body and
-- link were not: a member could rewrite a notification before its email was sent and so get an email from
-- the site with their own text in it.
--
-- Now every column except is_read stays as it was when a member updates a row through the API. Database
-- functions that change notifications (for example the role notice in 0039) run as their owner, not as the
-- member, so they are not affected. The service key is not affected either.
--
-- One trigger function and its trigger; no policy, table or row changes. Safe to run again.

create or replace function guard_notification_content()
returns trigger language plpgsql set search_path = public as $$
-- Not security definer on purpose: current_user is then the role that made the update.
declare
  read_now boolean := new.is_read;
begin
  if current_user in ('authenticated', 'anon') then
    new := old;
    new.is_read := read_now;
  end if;
  return new;
end $$;

drop trigger if exists trg_guard_notification_content on notifications;
create trigger trg_guard_notification_content before update on notifications
  for each row execute function guard_notification_content();

revoke all on function guard_notification_content() from public, anon, authenticated;

-- ── 2. The engine, every 15 minutes (as in supabase/setup/autopilot_cron.sql) ──
select cron.unschedule(jobid) from cron.job where jobname = 'fx-autopilot';
select cron.schedule('fx-autopilot', '*/15 * * * *', $$ select public.autopilot_tick(); $$);
commit;

-- Check: fx-autopilot shows */15 * * * *, the website jobs (fx-autopilot-send and the others) 30 15 * * 6 and similar.
select jobname, schedule, active from cron.job order by jobname;
