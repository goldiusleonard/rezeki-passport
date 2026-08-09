import { redirect } from "next/navigation";
import IncomeView from "../components/IncomeView";
import { requireUser } from "@/lib/supabase/server";

async function getIncomeUser() {
  try {
    const { supabase, user } = await requireUser();
    const { data: profile } = await supabase
      .from("profiles")
      .select("name, language, work_types, goal")
      .eq("id", user.id)
      .maybeSingle();
    return { user, profile };
  } catch {
    return null;
  }
}

export default async function IncomePage() {
  const current = await getIncomeUser();
  if (!current) redirect("/");

  const { user, profile } = current;
  const lang = profile?.language === "BM" ? "BM" : "EN";
  return <main className="min-h-screen bg-[#EFEAE0] p-4 sm:p-6 lg:p-8">
    <div className="mx-auto max-w-5xl">
      <IncomeView
        user={{
          user_id: user.id,
          name: profile?.name ?? user.email ?? "User",
          email: user.email ?? "",
          work_types: profile?.work_types ?? [],
          preferred_language: lang,
          goal: profile?.goal ?? "",
        }}
        lang={lang}
      />
    </div>
  </main>;
}
