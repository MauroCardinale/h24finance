import { NextResponse } from "next/server";
import { authClient, isAllowed } from "@/lib/supabase/server";
import { getSettings } from "@/lib/settings";

/** The magic link in the login email lands here. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  if (code) {
    const supabase = await authClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error && data.user) {
      if (!isAllowed(data.user.email)) {
        await supabase.auth.signOut();
        return NextResponse.redirect(new URL("/login?error=not_allowed", url.origin));
      }
      await getSettings(data.user.id);
      return NextResponse.redirect(new URL("/", url.origin));
    }
  }
  return NextResponse.redirect(new URL("/login?error=link", url.origin));
}
