import type { Metadata } from "next";
import { listBreeds, listFabrics } from "@/lib/server/repo";
import { PageHeader } from "@/components/ui";
import { NewOrderForm } from "./NewOrderForm";

export const metadata: Metadata = { title: "새 주문" };
export const dynamic = "force-dynamic";

export default async function NewOrderPage() {
  const [breeds, fabrics] = await Promise.all([listBreeds(), listFabrics({ activeOnly: true })]);
  return (
    <>
      <PageHeader title="새 주문" />
      <NewOrderForm
        breeds={breeds.map((b) => ({ id: b.id, name: b.name_ko, coat: b.default_coat }))}
        fabrics={fabrics.map((f) => ({ id: f.id, name: f.name, stretch: f.stretch_type, stretchX: f.stretch_x, swatch: f.swatch }))}
      />
    </>
  );
}
