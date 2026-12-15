import type { Metadata } from "next";
import { requireStaff } from "@/lib/server/session";
import { DEFAULT_GUIDES, listBreedTips, listGuides } from "@/lib/server/customer";
import { Note, PageHeader, Section } from "@/components/ui";
import { BreedTipsEditor } from "./BreedTipsEditor";
import type { MeasureGuide } from "@/lib/types";
import { GuideEditor, type EditorGuide } from "./GuideEditor";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "측정 가이드 관리" };

// S12 측정 가이드 관리 (부위별 그림·문구)
export default async function GuidesPage() {
  await requireStaff();
  const tips = await listBreedTips();
  let rows: MeasureGuide[] = [];
  let loadError: string | null = null;
  try {
    rows = await listGuides();
  } catch (e) {
    loadError = e instanceof Error ? e.message : "가이드를 불러오지 못했습니다.";
  }
  // 필수 3부위가 DB에 없으면 PRD 초안을 '저장 안 됨' 상태로 보여준다
  const missing = DEFAULT_GUIDES.filter((d) => !rows.some((r) => r.part_key === d.part_key));
  const guides: EditorGuide[] = [
    ...rows.map((r) => ({ ...r, saved: true })),
    ...missing.map((d) => ({ ...d, id: `default-${d.part_key}`, saved: false })),
  ].sort((a, b) => a.sort_order - b.sort_order || a.part_key.localeCompare(b.part_key));

  return (
    <>
      <PageHeader title="측정 가이드" meta="보호자 측정 링크(/m/…)에 부위별로 나오는 그림과 문구" />
      <Note className="mb-8 max-w-2xl text-[13px] text-ink-soft">목둘레·가슴둘레·등길이는 비활성이어도 항상 기본으로 표시됩니다. 추가한 부위는 선택 입력으로 나옵니다.</Note>
      {loadError && (
        <div className="mb-8 max-w-2xl border-l-2 border-bad pl-4 text-[13px] text-bad" role="alert">
          DB 조회 실패: {loadError} — 기본 가이드를 표시합니다.
        </div>
      )}
      <GuideEditor initial={guides} />
      <Section title="견종별 팁" desc="보호자가 고른 견종에 맞는 팁만 해당 부위 화면에 나와요. '토이푸들'처럼 견종 이름이 들어가도 매칭됩니다." className="mt-12">
        <BreedTipsEditor tips={tips} parts={guides.map((g) => ({ key: g.part_key, title: g.title }))} />
      </Section>
    </>
  );
}
