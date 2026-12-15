import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader, Section, StatusDot, cx, fmtDateTime } from "@/components/ui";
import { db } from "@/lib/server/supabase";
import { getActiveAdjust, getActiveRules, getAdjustVersion, listFabrics } from "@/lib/server/repo";
import type { AdjustVersion } from "@/lib/types";
import { ActivateAdjustButton, AdjustEditor } from "./AdjustEditor";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "보정 규칙" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// 2-2 성별·견종·원단 보정 규칙 관리 — 버전 저장, 켜기/끄기, 미리보기
export default async function AdjustPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const baseQ = Array.isArray(sp.base) ? sp.base[0] : sp.base;
  const [active, sizeRules, fabrics] = await Promise.all([getActiveAdjust(), getActiveRules(), listFabrics()]);
  const base = baseQ && UUID.test(baseQ) ? await getAdjustVersion(baseQ) : active;
  const vr = await db().from("mlv_adjust_rules").select("id, version, is_active, note, created_by, created_at").order("version", { ascending: false });
  const versions = (vr.data ?? []) as Pick<AdjustVersion, "id" | "version" | "is_active" | "note" | "created_by" | "created_at">[];

  return (
    <>
      <PageHeader title="보정 규칙" meta={`성별·견종(체형·모질)·원단에 따라 패턴 치수를 바꾸는 규칙 · 적용 중 v${active.version}`} />
      {!active.id && (
        <div className="mb-8 max-w-2xl border-l-2 border-bad pl-4 text-[13px] text-bad" role="alert">
          DB에 보정 규칙 테이블이 없습니다 — 마이그레이션 00138 실행 전이라 기본 가안으로 동작합니다. 저장하려면 README의 마이그레이션을 먼저 실행하세요.
        </div>
      )}

      <Section title="규칙">
        <AdjustEditor
          key={base.id ?? "default"}
          baseId={base.id}
          baseVersion={base.version}
          activeVersion={active.version}
          initial={base.rules}
          ruleset={sizeRules.rules}
          fabrics={fabrics.map((f) => ({ id: f.id, name: f.name, stretch: f.stretch_type, stretchX: f.stretch_x }))}
        />
      </Section>

      {versions.length > 0 && (
        <Section title="버전">
          <ul className="-mx-2">
            {versions.map((v) => {
              const editing = v.id === base.id;
              return (
                <li key={v.id} className="flex flex-wrap items-center gap-4 border-t border-line px-2 py-3 transition-colors first:border-t-0 hover:bg-subtle">
                  <span className={cx("w-10 text-sm tabular-nums", editing ? "font-semibold text-ink" : "text-ink-soft")}>v{v.version}</span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm">{v.note || <span className="text-muted">메모 없음</span>}</div>
                    <div className="mt-1 text-xs text-muted">
                      {fmtDateTime(v.created_at)} · {v.created_by ?? "-"}
                    </div>
                  </div>
                  {v.is_active && <StatusDot tone="ok">적용 중</StatusDot>}
                  {editing ? (
                    <span className="text-[13px] font-medium text-primary">편집 기준</span>
                  ) : (
                    <Link href={`/settings/adjust?base=${v.id}`} className="inline-flex h-8 items-center rounded-lg px-3 text-[13px] font-semibold text-ink-soft transition-colors hover:bg-line hover:text-ink">
                      이 버전에서 편집
                    </Link>
                  )}
                  {!v.is_active && v.id && <ActivateAdjustButton id={v.id} version={v.version} />}
                </li>
              );
            })}
          </ul>
        </Section>
      )}
    </>
  );
}
