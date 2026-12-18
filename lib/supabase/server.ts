import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

/**
 * Server-side Supabase instance for use in Server Components, Server Actions,
 * and Route Handlers. Reads/writes the auth session via cookies so RLS sees
 * the real signed-in user, never a service-role bypass.
 *
 * See the note in lib/supabase/client.ts about generating a `Database` type
 * once this project is linked to a real Supabase project.
 */
export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // Called from a Server Component without a mutable response —
            // safe to ignore as long as proxy.ts refreshes the session.
          }
        },
      },
    }
  );
}

/**
 * Admin client using the service-role key. NEVER import this from client
 * code or expose it to a route that doesn't itself enforce authorization —
 * it bypasses RLS entirely. Reserved for trusted server-only operations
 * (e.g. audit log writes that must succeed regardless of the caller's role).
 */
export function createAdminClient({ timeoutMs }: { timeoutMs?: number } = {}) {
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      cookies: { getAll: () => [], setAll: () => {} },
      // A cron job gives up quickly when the database is busy: one that waited for every
      // call burned the whole month of Vercel compute in two days (Dec 2026).
      ...(timeoutMs ? { global: { fetch: timedFetch(timeoutMs) } } : {}),
    }
  );
}

/** Timeout for the database calls of the cron jobs: they run again a few minutes later anyway. */
export const CRON_DB_TIMEOUT_MS = 5000;

function timedFetch(ms: number): typeof fetch {
  return (input, init) => {
    const timeout = AbortSignal.timeout(ms);
    return fetch(input, { ...init, signal: init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout });
  };
}
