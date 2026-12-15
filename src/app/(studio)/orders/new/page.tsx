import type { Metadata } from "next";
import { listBreeds } from "@/lib/server/repo";
import { PageHeader } from "@/components/ui";
import { NewOrderForm } from "./NewOrderForm";

export const metadata: Metadata = { title: "새 주문" };
export const dynamic = "force-dynamic";

export default async function NewOrderPage() {
  const breeds = await listBreeds();
  return (
    <>
      <PageHeader title="새 주문" />
      <NewOrderForm breeds={breeds.map((b) => ({ id: b.id, name: b.name_ko, coat: b.default_coat }))} />
    </>
  );
}
