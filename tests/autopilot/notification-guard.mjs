// Members can only mark their own notifications read (migration 0053). LOCAL test Postgres only, on a fresh
// database:   node tests/autopilot/notification-guard.mjs
import { createRequire } from "node:module";
import path from "node:path";
const pg = createRequire(path.join(process.env.FX_PG ?? process.cwd(), "noop.js"))("pg");
const db = new pg.Client({ host: "127.0.0.1", port: 5433, user: "postgres", database: "postgres" });
await db.connect();

const results = [];
const check = (name, ok, info) => { results.push({ name, ok }); console.log(`${ok ? "  ok  " : "  FAIL"} ${name}${ok || info === undefined ? "" : "  " + JSON.stringify(info)}`); };
const q = async (sql, params = []) => (await db.query(sql, params)).rows;
const one = async (sql, params = []) => (await q(sql, params))[0];
const as = async (role, uid, sql, params = []) => {
  await db.query("begin");
  try {
    await db.query("select set_config('request.jwt.claim.sub', $1, true), set_config('role', $2, true)", [uid ?? "", role]);
    const rows = (await db.query(sql, params)).rows;
    await db.query("commit");
    return rows;
  } catch (e) { await db.query("rollback"); throw e; }
};

const stamp = Date.now();
const person = async (n) => {
  const id = (await one("insert into auth.users (email) values ($1) returning id", [`guard-${n}-${stamp}@example.com`])).id;
  await q("insert into profiles (id, full_name) values ($1, 'Guard Test') on conflict (id) do nothing", [id]);
  return id;
};
const me = await person(1), other = await person(2);
const note = async (uid) => (await one("insert into notifications (user_id, title, body, link) values ($1, 'Your interview is tomorrow', 'At 4 pm', '/recruitment/status') returning id", [uid])).id;
const row = (id) => one("select user_id, title, body, link, is_read, created_at, emailed_at, email_after, email_summary from notifications where id = $1", [id]);

console.log("\na member on their own notification");
const mine = await note(me);
const before = await row(mine);
await as("authenticated", me, "update notifications set is_read = true where id = $1", [mine]);
check("can mark it read", (await row(mine)).is_read === true);
await as("authenticated", me, "update notifications set is_read = false where id = $1", [mine]);
check("can mark it unread again", (await row(mine)).is_read === false);
await as("authenticated", me, "update notifications set title = 'You are selected!', body = 'Pay the fee here', link = 'https://example.com/pay', is_read = true where id = $1", [mine]);
let after = await row(mine);
check("cannot change the title, body or link", after.title === before.title && after.body === before.body && after.link === before.link, after);
check("the read mark in the same update still counts", after.is_read === true);
await as("authenticated", me, "update notifications set email_after = now() + interval '1 year', email_summary = 'x', created_at = now() - interval '9 days', user_id = $2 where id = $1", [mine, other]);
after = await row(mine);
check("cannot change when it is emailed, its summary, its date or its owner",
  after.email_after === before.email_after && after.email_summary === before.email_summary
  && after.created_at.getTime() === before.created_at.getTime() && after.user_id === me, after);
await as("authenticated", me, "update notifications set is_read = true where user_id = $1 and is_read = false", [me]);
check("Mark all read (the site's query) works", (await one("select bool_and(is_read) ok from notifications where user_id = $1", [me])).ok === true);

console.log("\nsomeone else's notification");
const theirs = await note(other);
const n = (await as("authenticated", me, "update notifications set is_read = true, title = 'x' where id = $1 returning id", [theirs])).length;
check("a member cannot touch it at all", n === 0 && (await row(theirs)).is_read === false && (await row(theirs)).title === "Your interview is tomorrow");

console.log("\nthe database's own functions still can");
await q(`create or replace function pg_temp.retitle(p_id uuid) returns void language plpgsql security definer as $$
  begin update public.notifications set title = 'Your role in Tech is now Lead.', is_read = false where id = p_id; end $$`);
const notice = await note(me);
await as("authenticated", me, "select pg_temp.retitle($1)", [notice]);
check("a security definer function called by a member can still rewrite it (like the role notice)", (await row(notice)).title === "Your role in Tech is now Lead.");
await as("service_role", null, "update notifications set title = 'Changed by the server' where id = $1", [notice]);
check("the service key can still change it", (await row(notice)).title === "Changed by the server");
const claimed = (await as("service_role", null, "select * from claim_notification_emails(100, true)")).filter((m) => m.id === notice);
check("the email queue still works", claimed.length === 1 && claimed[0].title === "Changed by the server", claimed);

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
await db.end();
process.exit(failed ? 1 : 0);
