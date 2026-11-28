import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

function redirectTo(request: NextRequest, pathname: string) {
  const url = request.nextUrl.clone();
  url.pathname = pathname;
  url.search = "";
  return NextResponse.redirect(url);
}

/** Keeps the login session fresh and sends signed-out visitors to /login. */
export async function middleware(request: NextRequest) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  // Misconfigured deployment: show the setup checklist instead of crashing.
  if (!supabaseUrl || !supabaseKey || !/^https?:\/\//.test(supabaseUrl)) {
    return redirectTo(request, "/setup");
  }

  let response = NextResponse.next({ request });
  try {
    const supabase = createServerClient(supabaseUrl, supabaseKey, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (toSet) => {
          toSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          toSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    });

    const { data } = await supabase.auth.getUser();
    if (!data.user) return redirectTo(request, "/login");
    return response;
  } catch (err) {
    console.error("middleware: Supabase session check failed", err);
    return redirectTo(request, "/setup");
  }
}

export const config = {
  // Everything except: login flow, setup page, cron endpoints, static files and PWA assets.
  matcher: [
    "/((?!login|setup|auth|api/cron|_next/static|_next/image|favicon.ico|icon.png|manifest.webmanifest|sw.js|offline.html|icons).*)",
  ],
};
