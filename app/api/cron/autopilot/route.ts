import { timingSafeEqual } from "node:crypto";
import { deliverPendingEmails } from "@/lib/email/outbox";
import { sendPendingPushes } from "@/lib/push/server";
import { after } from "next/server";
import { dailyOpportunities, dailyTool, fillIdeaBank, monthlyResearch, nightlyCleanup, refreshAi, weeklyIdeas } from "@/lib/autopilot/auto";
import { CRON_DB_TIMEOUT_MS, createAdminClient } from "@/lib/supabase/server";

// The morning jobs read pages and wait for the model: up to 5 minutes (Vercel Fluid compute, also on Hobby).
export const maxDuration = 300;

// "force" (with the secret only) runs a job again the same day, or research on a later Sunday: for an admin re-run or a test.
const JOBS: Record<string, (force: boolean) => Promise<Record<string, unknown>>> = {
  tools: (force: boolean) => dailyTool(force),
  opportunities: () => dailyOpportunities(),
  cleanup: () => nightlyCleanup(),
  ai: () => refreshAi(),
  ideas: (force: boolean) => weeklyIdeas(force),
  research: (force: boolean) => monthlyResearch(force),
  bank: () => fillIdeaBank(),
};

/**
 * Autopilot's jobs (migrations 0042–0045), called by Supabase pg_cron through pg_net
 * (supabase/setup/autopilot_cron.sql) with the CRON_SECRET the other jobs already use.
 *  - no ?job: Saturday 21:00 IST, autopilot_tick() (master switch, levels, pauses), then waiting emails and pushes.
 *    (pg_cron also runs autopilot_tick() in the database every 15 minutes; that one never calls the website.)
 *  - ?job=tools (Saturday 21:05 IST) | opportunities (21:10) | ai (21:15) | ideas (21:20) | research (21:25, first 7 days of the month) | cleanup (21:30).
 * Each job respects the master switch, its own pause, its level and the daily AI cap, and logs what it did.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return Response.json({ error: "CRON_SECRET is not set" }, { status: 503 });
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const wanted = Buffer.from(`Bearer ${secret}`);
  if (given.length !== wanted.length || !timingSafeEqual(given, wanted)) return Response.json({ error: "Unauthorized" }, { status: 401 });
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return Response.json({ error: "SUPABASE_SERVICE_ROLE_KEY is not set" }, { status: 503 });

  const url = new URL(request.url);
  const job = url.searchParams.get("job");
  const force = url.searchParams.get("force") === "1";
  if (job) {
    if (!(job in JOBS)) return Response.json({ error: "Unknown job" }, { status: 400 });
    const result = await JOBS[job](force).catch((e: unknown) => ({ state: "failed", error: e instanceof Error ? e.message : "crashed" }));
    const [email, push] = await Promise.all([deliverPendingEmails().catch(() => ({ state: "failed", sent: 0 })), sendPendingPushes().catch(() => 0)]);
    return Response.json({ ok: true, job, ran_at: new Date().toISOString(), result, email: { state: email.state, sent: email.sent }, push });
  }

  const admin = createAdminClient({ timeoutMs: CRON_DB_TIMEOUT_MS });
  const { data, error } = await admin.rpc("autopilot_tick", {});
  if (error) {
    console.error("autopilot run failed:", error.message);
    return Response.json({ error: "The run failed. Has migration 0042 been run?" }, { status: 500 });
  }
  // The idea bank fills in the background (one small part at most once an hour, only while it is low),
  // only after the database answered: no AI work while it is busy.
  after(() => fillIdeaBank().catch(() => null));
  const [email, push] = await Promise.all([
    deliverPendingEmails({ timeoutMs: CRON_DB_TIMEOUT_MS }).catch((e: unknown) => ({ state: "failed", sent: 0, error: e instanceof Error ? e.message : "crashed" })),
    sendPendingPushes({ timeoutMs: CRON_DB_TIMEOUT_MS }).catch(() => 0),
  ]);
  return Response.json({ ok: true, ran_at: new Date().toISOString(), result: data, email: { state: email.state, sent: email.sent }, push });
}
