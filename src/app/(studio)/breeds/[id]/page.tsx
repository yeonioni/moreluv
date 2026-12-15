import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, Ruler } from "lucide-react";
import { Button, EmptyState, Input, PageHeader, Section } from "@/components/ui";
import { db, must } from "@/lib/server/supabase";
import { getValidationConfig } from "@/lib/server/repo";
import { COAT_LABEL, type Breed } from "@/lib/types";
import { PART_LABEL, PARTS } from "@/lib/validation";
import { AddMeasurementForm, DeleteRowButton, EditBreedForm } from "../BreedForms";
import { fmtRange, fmtStat, SOURCE_KO, summarizeBreed, type BMRow } from "../data";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "견종 상세" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function BreedDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const sp = await searchParams;
  const wq = Number(Array.isArray(sp.w) ? sp.w[0] : sp.w);
  const hasW = Number.isFinite(wq) && wq > 0;

  const [breedR, rowsR, cfg] = await Promise.all([
    db().from("mlv_breeds").select("*").eq("id", id).maybeSingle(),
    db()
      .from("mlv_breed_measurements")
      .select("id, breed_id, weight_kg, sex, coat, neck_cm, chest_cm, back_cm, source, order_id, created_at")
      .eq("breed_id", id)
      .order("weight_kg")
      .limit(5000),
    getValidationConfig(),
  ]);
  const breed = must(breedR, "견종 조회") as Breed | null;
  if (!breed) notFound();
  const rows = must(rowsR, "실측 데이터 조회") as BMRow[];
  const sum = summarizeBreed(breed, rows, hasW ? wq : null, cfg);
  const st = sum.stats;

  return (
    <>
      <PageHeader
        back={
          <Link href="/breeds" className="inline-flex items-center gap-1 text-[13px] text-muted hover:text-ink">
            <ChevronLeft className="size-4" aria-hidden />
            견종 DB
          </Link>
        }
        title={breed.name_ko}
        meta={[breed.name_en, breed.body_type, breed.default_coat && `기본 ${COAT_LABEL[breed.default_coat]}`, `실측 ${rows.length}건`].filter(Boolean).join(" · ")}
      />

      <Section
        title="통계"
        desc={sum.refWeight ? `기준 체중 ${sum.refWeight}kg${hasW ? "" : " (중앙값)"}` : undefined}
        right={
          <form className="flex items-center gap-2" action={`/breeds/${id}`}>
            <Input name="w" type="number" inputMode="decimal" step="0.1" min="0" defaultValue={hasW ? wq : ""} placeholder="기준 체중 kg" aria-label="기준 체중 kg" className="h-9 w-32" />
            <Button type="submit" variant="secondary">
              적용
            </Button>
          </form>
        }
      >
        {st && st.n > 0 ? (
          <>
            <dl className="max-w-xl text-sm">
              {PARTS.map((p) => (
                <div key={p} className="flex items-baseline justify-between gap-4 border-t border-line py-3 first:border-t-0 first:pt-0">
                  <dt className="text-ink-soft">{PART_LABEL[p]}</dt>
                  <dd className="font-semibold tabular-nums">
                    {fmtStat(st[p])}
                    <span className="ml-1 text-xs font-normal text-muted">cm</span>
                  </dd>
                </div>
              ))}
              <div className="flex items-baseline justify-between gap-4 border-t border-line py-3">
                <dt className="text-ink-soft">가슴/목 비율 범위</dt>
                <dd className="font-semibold tabular-nums">{fmtRange(st.chestNeck)}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-4 border-t border-line py-3">
                <dt className="text-ink-soft">등길이/가슴 비율 범위</dt>
                <dd className="font-semibold tabular-nums">{fmtRange(st.backChest)}</dd>
              </div>
            </dl>
            <p className={st.n < cfg.minSamples ? "mt-2 text-[13px] text-warn" : "mt-2 text-xs text-muted"}>
              평균 ± 표준편차 · 기준 체중 ±50% 표본 {st.n}건
              {st.n < cfg.minSamples && ` — ${cfg.minSamples}건 미만이라 검증은 사이즈표·공통 비율로 대체합니다`}
            </p>
          </>
        ) : (
          <EmptyState icon={Ruler} title="통계를 낼 실측 데이터가 없어요" desc="아래에서 실측을 추가하면 평균과 비율 범위가 계산됩니다." />
        )}
      </Section>

      <Section title="실측 추가">
        <AddMeasurementForm breedId={id} defaultCoat={breed.default_coat} />
      </Section>

      <Section title="원천 데이터" right={rows.length > 0 && <span className="text-[13px] tabular-nums text-muted">{rows.length}건</span>}>
        {rows.length === 0 ? (
          <p className="text-[13px] text-muted">아직 실측 데이터가 없습니다.</p>
        ) : (
          <div className="-mx-2 overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm tabular-nums">
              <thead>
                <tr className="text-left text-xs text-muted">
                  <th className="px-2 pb-3 text-right font-medium">체중</th>
                  <th className="px-2 pb-3 text-right font-medium">목</th>
                  <th className="px-2 pb-3 text-right font-medium">가슴</th>
                  <th className="px-2 pb-3 text-right font-medium">등길이</th>
                  <th className="px-2 pb-3 pl-6 font-medium">성별</th>
                  <th className="px-2 pb-3 font-medium">모질</th>
                  <th className="px-2 pb-3 font-medium">출처</th>
                  <th className="px-2 pb-3 text-right font-medium">등록일</th>
                  <th className="w-10 px-2 pb-3">
                    <span className="sr-only">삭제</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-t border-line transition-colors hover:bg-subtle">
                    <td className="px-2 py-2 text-right">{Number(r.weight_kg)}kg</td>
                    <td className="px-2 py-2 text-right">{Number(r.neck_cm)}</td>
                    <td className="px-2 py-2 text-right">{Number(r.chest_cm)}</td>
                    <td className="px-2 py-2 text-right">{Number(r.back_cm)}</td>
                    <td className="px-2 py-2 pl-6 text-ink-soft">{r.sex === "m" ? "수" : r.sex === "f" ? "암" : "—"}</td>
                    <td className="px-2 py-2 text-ink-soft">{r.coat ? COAT_LABEL[r.coat] : "—"}</td>
                    <td className="px-2 py-2 text-ink-soft">
                      <span className={r.source === "seed" ? "text-muted" : undefined}>{SOURCE_KO[r.source]}</span>
                      {r.order_id && (
                        <Link href={`/orders/${r.order_id}`} className="ml-2 text-xs text-primary hover:underline">
                          주문
                        </Link>
                      )}
                    </td>
                    <td className="px-2 py-2 text-right text-xs text-muted">{new Date(r.created_at).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" })}</td>
                    <td className="px-2 py-1 text-right">
                      <DeleteRowButton id={r.id} breedId={id} label={`${Number(r.weight_kg)}kg · ${Number(r.neck_cm)}/${Number(r.chest_cm)}/${Number(r.back_cm)}cm`} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section title="견종 정보">
        <EditBreedForm breed={breed} />
      </Section>
    </>
  );
}
