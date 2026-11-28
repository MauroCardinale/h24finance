import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/supabase/server";
import { adminDb } from "@/lib/supabase/admin";
import { getSettings } from "@/lib/settings";
import { t } from "@/lib/i18n";

export const dynamic = "force-dynamic";

async function save(formData: FormData) {
  "use server";
  const user = await requireUser();
  const time = String(formData.get("brief_time") ?? "07:00");
  const language = formData.get("language") === "it" ? "it" : "en";
  const timezone = String(formData.get("timezone") ?? "Europe/Rome");
  if (!/^\d{2}:\d{2}$/.test(time)) return;
  try {
    new Intl.DateTimeFormat("en", { timeZone: timezone });
  } catch {
    return;
  }
  await adminDb().from("settings").update({
    brief_time: time, language, timezone, updated_at: new Date().toISOString(),
  }).eq("user_id", user.id);
  revalidatePath("/", "layout");
}

const ZONES = ["Europe/Rome", "Europe/Zurich", "Europe/London", "Europe/Berlin", "America/New_York"];

export default async function SettingsPage() {
  const user = await requireUser();
  const s = await getSettings(user.id);
  const field = "mt-1 w-full rounded-lg border border-line bg-bg px-3 py-2 text-base";
  return (
    <div>
      <h1 className="text-2xl font-bold tracking-tight">{t("settings", s.language)}</h1>
      <form action={save} className="mt-4 space-y-4">
        <label className="block">
          <span className="text-sm font-medium">Morning brief time</span>
          <input type="time" name="brief_time" defaultValue={s.brief_time.slice(0, 5)} className={field} />
        </label>
        <label className="block">
          <span className="text-sm font-medium">Time zone</span>
          <select name="timezone" defaultValue={s.timezone} className={field}>
            {ZONES.map((z) => <option key={z}>{z}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="text-sm font-medium">Brief language</span>
          <select name="language" defaultValue={s.language} className={field}>
            <option value="en">English</option>
            <option value="it">Italiano</option>
          </select>
        </label>
        <button className="rounded-lg bg-accent px-4 py-2.5 font-semibold text-bg">Save</button>
      </form>
      <p className="mt-6 text-sm text-muted">Signed in as {user.email}</p>
      <form action="/auth/signout" method="post" className="mt-2">
        <button className="text-sm underline">Sign out</button>
      </form>
    </div>
  );
}
