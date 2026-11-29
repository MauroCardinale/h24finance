import { NextResponse } from "next/server";
import { authClient, isAllowed } from "@/lib/supabase/server";
import { getSettings } from "@/lib/settings";

/** The magic link in the login email lands here. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const fail = (path: string) => NextResponse.redirect(new URL(path, url.origin));

  // Supabase can also send its own error in the link (e.g. expired).
  const linkError = url.searchParams.get("error_description");
  if (linkError) return fail(`/login?error=link&reason=${encodeURIComponent(linkError.slice(0, 200))}`);
  if (!code) return fail("/login?error=link&reason=missing%20code");

  try {
    const supabase = await authClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error || !data.user) {
      return fail(`/login?error=link&reason=${encodeURIComponent((error?.message ?? "no user").slice(0, 200))}`);
    }
    if (!isAllowed(data.user.email)) {
      await supabase.auth.signOut();
      return fail("/login?error=not_allowed");
    }
    await getSettings(data.user.id);
    return fail("/");
  } catch (err) {
    console.error("auth callback failed", err);
    return fail("/setup?from=login");
  }
}
