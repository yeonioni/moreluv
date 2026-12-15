import type { Metadata } from "next";
import Link from "next/link";
import { Database, Plus } from "lucide-react";
import { Button, ButtonLink, EmptyState, Input, Note, PageHeader, Section } from "@/components/ui";
import { listBreeds, getValidationConfig } from "@/lib/server/repo";
import { COAT_LABEL } from "@/lib/types";
import type { BreedMeasurement } from "@/lib/types";
import { AddBreedForm, SeedButtons } from "./BreedForms";
import { ExcelUpload } from "./ExcelUpload";
import { fmtRange, fmtStat, loadAllBreedRows, SOURCE_KO, summarizeBreed, type BMRow } from "./data";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "견종 DB" };

const SOURCES: BreedMeasurement["source"][] = ["consult", "fitting", "external", "seed"];

export default async function BreedsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const wq = Number(Array.isArray(sp.w) ? sp.w[0] : sp.w);
  const refW = Number.isFinite(wq) && wq > 0 ? wq : null;

  const [breeds, rows, cfg] = await Promise.all([listBreeds(), loadAllBreedRows(), getValidationConfig()]);
  const byBreed = new Map<string, BMRow[]>();
  rows.forEach((r) => byBreed.set(r.breed_id, [...(byBreed.get(r.breed_id) ?? []), r]));
  const list = breeds
    .map((b) => summarizeBreed(b, byBreed.get(b.id) ?? [], refW, cfg))
    .sort((a, b) => b.total - a.total || a.breed.name_ko.localeCompare(b.breed.name_ko, "ko"));

  const seedCount = rows.filter((r) => r.source === "seed").length;
  const realRows = rows.length - seedCount;
  const withData = new Set(rows.filter((r) => r.source !== "seed").map((r) => r.breed_id)).size;

  return (
    <>
      <PageHeader
        title="견종 체형 DB"
        meta={
          <>
            등록 {breeds.length}종 · 실측 {realRows.toLocaleString()}건 · 실데이터 보유 {withData}/100종
            {seedCount > 0 && ` · 개발용 시드 ${seedCount}건`}
          </>
        }
      />

      <Section
        title="견종별 통계"
        right={
          <form className="flex items-center gap-2" action="/breeds">
            <label htmlFor="ref-weight" className="text-[13px] text-muted">
              기준 체중
            </label>
            <Input id="ref-weight" name="w" type="number" inputMode="decimal" step="0.1" min="0" defaultValue={refW ?? ""} placeholder="견종별 중앙값" className="h-9 w-36" />
            <Button type="submit" variant="secondary">
              적용
            </Button>
            {refW && (
              <Link href="/breeds" className="px-2 text-[13px] text-muted hover:text-ink">
                초기화
              </Link>
            )}
          </form>
        }
      >
        {list.length === 0 ? (
          <EmptyState
            icon={Database}
            title="등록된 견종이 없어요"
            desc="견종을 직접 추가하거나 엑셀로 실측 데이터를 한 번에 올리세요."
            action={
              <ButtonLink href="#add-breed" variant="secondary">
                <Plus className="size-4" aria-hidden />
                견종 추가
              </ButtonLink>
            }
          />
        ) : (
          <>
            <div className="-mx-2 overflow-x-auto">
              <table className="w-full min-w-[960px] text-sm tabular-nums">
                <thead>
                  <tr className="text-left text-xs text-muted">
                    <th className="px-2 pb-3 font-medium">견종</th>
                    <th className="px-2 pb-3 font-medium">데이터</th>
                    <th className="px-2 pb-3 text-right font-medium">기준 체중</th>
                    <th className="px-2 pb-3 text-right font-medium">목둘레</th>
                    <th className="px-2 pb-3 text-right font-medium">가슴둘레</th>
                    <th className="px-2 pb-3 text-right font-medium">등길이</th>
                    <th className="px-2 pb-3 text-right font-medium">가슴/목</th>
                    <th className="px-2 pb-3 text-right font-medium">등/가슴</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map(({ breed, total, bySource, refWeight, stats }) => {
                    const few = (stats?.n ?? 0) < cfg.minSamples;
                    return (
                      <tr key={breed.id} className="border-t border-line align-top transition-colors hover:bg-subtle">
                        <td className="px-2 py-3">
                          <Link href={`/breeds/${breed.id}`} className="font-semibold text-ink hover:text-primary">
                            {breed.name_ko}
                          </Link>
                          <div className="mt-0.5 text-xs text-muted">
                            {[breed.name_en, breed.body_type, breed.default_coat && COAT_LABEL[breed.default_coat]].filter(Boolean).join(" · ") || "—"}
                          </div>
                        </td>
                        <td className="px-2 py-3">
                          <div className="font-medium">{total}건</div>
                          {total > 0 && (
                            <div className="mt-0.5 text-xs text-muted">
                              {SOURCES.filter((s) => bySource[s])
                                .map((s) => `${SOURCE_KO[s]} ${bySource[s]}`)
                                .join(" · ")}
                            </div>
                          )}
                        </td>
                        <td className="px-2 py-3 text-right">
                          {refWeight ? `${refWeight}kg` : <span className="text-muted">—</span>}
                          {stats && <div className="mt-0.5 text-xs text-muted">표본 {stats.n}</div>}
                        </td>
                        <td className="px-2 py-3 text-right">{fmtStat(stats?.neck ?? null)}</td>
                        <td className="px-2 py-3 text-right">{fmtStat(stats?.chest ?? null)}</td>
                        <td className="px-2 py-3 text-right">{fmtStat(stats?.back ?? null)}</td>
                        <td className="px-2 py-3 text-right">{fmtRange(stats?.chestNeck ?? null)}</td>
                        <td className="px-2 py-3 text-right">
                          {fmtRange(stats?.backChest ?? null)}
                          {total > 0 && few && <div className="mt-0.5 text-xs text-warn">표본 부족 · 대체 기준</div>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="mt-4 text-xs text-muted">
              cm 값은 기준 체중 ±50% 표본을 정규화한 평균 ± 표준편차, 비율은 검증의 재측정 기준 범위. 표본 {cfg.minSamples}건 미만 견종은 사이즈표·공통 비율로 대체 검증합니다.
            </p>
          </>
        )}
      </Section>

      <Section title="엑셀 일괄 업로드">
        <ExcelUpload />
      </Section>

      <Section title="견종 추가">
        <div id="add-breed" className="max-w-2xl scroll-mt-8">
          <AddBreedForm />
        </div>
      </Section>

      <Section title="개발용 시드 데이터">
        <Note className="mb-4 max-w-2xl text-[13px] text-ink-soft">
          PRD 부록 C 4견종(푸들·불독·닥스훈트·포메라니안)을 체중 4~10kg로 14건씩 만듭니다. 실제 자사몰 데이터를 올린 뒤에는 삭제하세요.
        </Note>
        <SeedButtons seedCount={seedCount} />
      </Section>
    </>
  );
}
