import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createServerClient } from "@supabase/ssr";
import { env } from "@/lib/env";

export async function authClient() {
  const cookieStore = await cookies();
  return createServerClient(env.supabaseUrl(), env.supabaseAnonKey(), {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (toSet) => {
        try {
          toSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Called from a Server Component: cookies are refreshed by the middleware instead.
        }
      },
    },
  });
}

export function isAllowed(email: string | undefined | null): boolean {
  if (!email) return false;
  const allowed = env.allowedEmails();
  return allowed.length === 0 ? false : allowed.includes(email.toLowerCase());
}

/** Returns the signed-in, allowed user or null. */
export async function currentUser() {
  const supabase = await authClient();
  const { data } = await supabase.auth.getUser();
  const user = data.user;
  if (!user || !isAllowed(user.email)) return null;
  return user;
}

/** For pages: redirect to /login when not signed in. */
export async function requireUser() {
  const user = await currentUser();
  if (!user) redirect("/login");
  return user;
}
