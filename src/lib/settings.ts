import { adminDb } from "@/lib/supabase/admin";
import type { Language } from "@/lib/types";

export interface UserSettings {
  user_id: string;
  brief_time: string; // "07:00:00"
  timezone: string;
  language: Language;
}

export async function getSettings(userId: string): Promise<UserSettings> {
  const db = adminDb();
  const { data } = await db.from("settings").select("*").eq("user_id", userId).maybeSingle();
  if (data) return data as UserSettings;
  const { data: created, error } = await db
    .from("settings")
    .upsert({ user_id: userId }, { onConflict: "user_id" })
    .select("*")
    .single();
  if (error) throw new Error(`settings: ${error.message}`);
  return created as UserSettings;
}
