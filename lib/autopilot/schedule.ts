/**
 * When each automation runs next (IST), as scheduled in supabase/setup/autopilot_cron.sql. Pure.
 */
export const AUTOMATIONS = [
  { key: "tools", label: "Weekly tool", when: { days: [6], h: 21, m: 5 } },
  { key: "opportunities", label: "Weekly opportunities", when: { days: [6], h: 21, m: 10 } },
  { key: "ai_refresh", label: "FusionX AI knowledge refresh", when: { days: [6], h: 21, m: 15 } },
  { key: "ideas", label: "Weekly project ideas", when: { days: [6], h: 21, m: 20 } },
  { key: "research", label: "Monthly research topics", when: { days: [6], h: 21, m: 25, firstWeek: true } },
] as const;

/** e.g. "Sat 19 Dec, 9:20 pm". `now` is passed in so pages stay pure. */
export function nextRun(key: (typeof AUTOMATIONS)[number]["key"], now: Date = new Date()): string {
  const a = AUTOMATIONS.find((x) => x.key === key)!;
  const ist = new Date(now.getTime() + 330 * 60_000); // IST clock in UTC fields
  for (let i = 0; i < 40; i++) {
    const d = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() + i, a.when.h, a.when.m));
    if (d <= ist) continue;
    if (!(a.when.days as readonly number[]).includes(d.getUTCDay())) continue;
    if ("firstWeek" in a.when && a.when.firstWeek && d.getUTCDate() > 7) continue;
    return d.toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "UTC" });
  }
  return "—";
}
