import type { Metadata } from "next";
import { listOrders } from "@/lib/server/repo";
import { PageHeader } from "@/components/ui";
import { STATUS_LABEL } from "@/lib/types";
import { BatchPrint } from "./BatchPrint";

export const metadata: Metadata = { title: "일괄 출력" };
export const dynamic = "force-dynamic";

export default async function PrintPage() {
  const [pattern, printed] = await Promise.all([listOrders("pattern"), listOrders("printed")]);
  const rows = [...pattern, ...printed].map((o) => ({
    id: o.id,
    orderNo: o.order_no,
    pet: o.pet.name,
    breed: o.pet.breed?.name_ko ?? o.pet.breed_text ?? "",
    status: o.status,
    createdAt: o.created_at,
  }));
  return (
    <>
      <PageHeader title="일괄 출력" meta={rows.length ? `${STATUS_LABEL.pattern} ${pattern.length}건 · ${STATUS_LABEL.printed} ${printed.length}건` : undefined} />
      <BatchPrint rows={rows} />
    </>
  );
}
