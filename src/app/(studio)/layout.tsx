import { requireStaff } from "@/lib/server/session";
import { db } from "@/lib/server/supabase";
import { Sidebar } from "@/components/studio/Sidebar";

export default async function StudioLayout({ children }: { children: React.ReactNode }) {
  const staff = await requireStaff();
  // 사이드바 배지: 작업자가 확인해야 할 주문 (검증 대기)
  const { count } = await db().from("mlv_orders").select("id", { count: "exact", head: true }).eq("status", "validate");
  return (
    <div className="studio flex min-h-dvh flex-1 flex-col">
      <Sidebar staff={staff} pending={count ?? 0} />
      <div className="flex flex-1 flex-col lg:pl-60">
        <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8 lg:px-10 lg:py-10">{children}</main>
      </div>
    </div>
  );
}
