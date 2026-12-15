import type { Metadata } from "next";
import { PageHeader, Section } from "@/components/ui";
import { listFabrics } from "@/lib/server/repo";
import { FabricEditor } from "./FabricEditor";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "원단" };

// 원단 마스터 (PRD F9) — 신축 유형은 보정 규칙, 색·무늬 설명은 가상 피팅에 쓴다
export default async function FabricsPage() {
  const fabrics = await listFabrics();
  return (
    <>
      <PageHeader title="원단" meta={`${fabrics.length}종 · 신축 유형은 보정 규칙에, 색·무늬 설명은 가상 피팅에 쓰여요`} />
      <Section>
        <FabricEditor fabrics={fabrics} />
      </Section>
    </>
  );
}
