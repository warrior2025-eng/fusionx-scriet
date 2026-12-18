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
