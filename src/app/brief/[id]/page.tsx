import { notFound } from "next/navigation";
import Link from "next/link";
import { requireUser } from "@/lib/supabase/server";
import { adminDb } from "@/lib/supabase/admin";
import { getSettings } from "@/lib/settings";
import { BriefView } from "@/components/BriefView";
import type { BriefContent } from "@/lib/brief/types";

export const dynamic = "force-dynamic";

export default async function BriefPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const settings = await getSettings(user.id);
  const { data } = await adminDb()
    .from("briefs")
    .select("content")
    .eq("id", Number(id))
    .eq("user_id", user.id)
    .maybeSingle();
  if (!data) notFound();
  return (
    <div>
      <Link href="/" className="text-sm text-muted hover:text-ink">← Brief</Link>
      <div className="mt-3">
        <BriefView content={data.content as BriefContent} tz={settings.timezone} />
      </div>
    </div>
  );
}
