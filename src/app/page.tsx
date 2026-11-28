import { requireUser } from "@/lib/supabase/server";
import { adminDb } from "@/lib/supabase/admin";
import { getSettings } from "@/lib/settings";
import { BriefView } from "@/components/BriefView";
import { OnDemandPanel } from "@/components/OnDemandPanel";
import { t } from "@/lib/i18n";
import type { BriefContent } from "@/lib/brief/types";
import { localParts } from "@/lib/schedule";

export const dynamic = "force-dynamic";

export default async function Home() {
  const user = await requireUser();
  const settings = await getSettings(user.id);
  const today = localParts(new Date(), settings.timezone).date;

  const { data } = await adminDb()
    .from("briefs")
    .select("content, local_date")
    .eq("user_id", user.id)
    .eq("kind", "morning")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const isToday = data?.local_date === today;

  return (
    <div className="space-y-8">
      <OnDemandPanel defaultLanguage={settings.language} />
      {data ? (
        <>
          {!isToday && <p className="text-sm text-muted">{t("noMorning", settings.language)}</p>}
          <BriefView content={data.content as BriefContent} tz={settings.timezone} />
        </>
      ) : (
        <p className="text-sm text-muted">{t("noMorning", settings.language)}</p>
      )}
    </div>
  );
}
