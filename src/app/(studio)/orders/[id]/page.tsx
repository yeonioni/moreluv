import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, Link2 } from "lucide-react";
import { adjustContextOf, finalMeasurement, getAdjustVersion, getOrderFull, getRuleVersion, listFabrics } from "@/lib/server/repo";
import { applyAdjust, STRETCH_LABEL, type AdjustResult } from "@/lib/adjust";
import { linkMessage } from "@/lib/server/llm";
import { nearestSize } from "@/lib/sizing";
import { DESIGN_LABEL } from "@/lib/pattern";
import { COAT_LABEL, SOURCE_LABEL, STATUS_LABEL, STATUS_ORDER } from "@/lib/types";
import { cx, EmptyState, fmtDateTime, GradeBadge, PageHeader, Section } from "@/components/ui";
import { ValidationPanel } from "./ValidationPanel";
import { PatternPanel } from "./PatternPanel";
import { SizingPanel } from "./SizingPanel";
import { MeasurePhotos } from "./MeasurePhotos";
import { FitPanel } from "./FitPanel";
import { fittingEnabled, getFitConfig, listPreviews, previewsLeft } from "@/lib/server/fitting";
import { signedUrls } from "@/lib/server/image";
import { FittingPanel, LinkBox, StatusPanel } from "./SidePanels";

export const metadata: Metadata = { title: "주문 상세" };
export const dynamic = "force-dynamic";

/** 링크 남은 일수 (요청 시점 기준 — 동적 렌더 페이지) */
function daysLeft(expiresAt: string | null) {
  return expiresAt ? Math.max(1, Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 86400e3)) : 14;
}

/** 진행 단계: 점과 선 (균등 알약 대신) */
function Stepper({ status }: { status: string }) {
  const cur = STATUS_ORDER.indexOf(status as (typeof STATUS_ORDER)[number]);
  if (status === "canceled") return <p className="text-[13px] font-medium text-muted">취소된 주문</p>;
  return (
    <ol className="flex items-center overflow-x-auto">
      {STATUS_ORDER.map((s, i) => {
        const done = i < cur;
        const now = i === cur;
        return (
          <li key={s} className="flex shrink-0 items-center">
            {i > 0 && <span className={cx("mx-2 h-px w-6 sm:w-8", i <= cur ? "bg-primary" : "bg-line-strong")} aria-hidden />}
            <span className="flex items-center gap-2">
              <span className={cx("size-2 rounded-full", done && "bg-primary", now && "bg-primary ring-4 ring-primary-soft", !done && !now && "bg-line-strong")} aria-hidden />
              <span className={cx("text-[13px]", now ? "font-semibold text-ink" : done ? "text-ink-soft" : "text-muted")} aria-current={now ? "step" : undefined}>
                {STATUS_LABEL[s]}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const o = await getOrderFull(id);
  if (!o) notFound();

  const latest = o.measurements[o.measurements.length - 1] ?? null;
  const latestV = latest?.validations[latest.validations.length - 1] ?? null;
  const final = finalMeasurement(o);
  const afterPattern = ["pattern", "printed", "made", "fitted"].includes(o.status);
  const [rule, adjustV, fabrics] = await Promise.all([getRuleVersion(o.rule_version_id), getAdjustVersion(o.adjust_version_id ?? null), listFabrics({ activeOnly: true })]);
  const base = process.env.APP_URL ?? "http://localhost:3000";
  const url = `${base.replace(/\/$/, "")}/m/${o.measure_token}`;
  const days = daysLeft(o.measure_token_expires_at);

  let nearest = "-";
  let adj: AdjustResult | null = null;
  if (final) {
    const body = { N: Number(final.neck_cm), C: Number(final.chest_cm), B: Number(final.back_cm) };
    // 엑셀 계산 → 보정 규칙 (패턴 입력과 같은 값)
    adj = applyAdjust(body, adjustContextOf(o, o.fabric), adjustV.rules, { ruleset: rule.rules, params: rule.pattern_params });
    nearest = nearestSize(body).row.size;
  }
  // 1-1 측정 사진: 사진이 있는 가장 최근 실측
  const photoM = [...o.measurements].reverse().find((m) => Object.keys((m.extra as { photos?: object })?.photos ?? {}).length > 0) ?? null;
  const photoUrls = photoM ? await signedUrls(Object.values((photoM.extra as { photos: Record<string, string> }).photos)) : {};
  // 1-3 가상 피팅 (키 없으면 생성 숨김, 저장된 결과만)
  const fitOn = fittingEnabled();
  const [previews, fitLeft, fitCfg] = await Promise.all([listPreviews(o.id), previewsLeft(o.id), getFitConfig()]);
  const breed = o.pet.breed?.name_ko ?? o.pet.breed_text;
  const meta = [o.order_no, o.pet.owner_name, o.pet.owner_contact, o.pet.coat && COAT_LABEL[o.pet.coat], o.pet.sex && (o.pet.sex === "m" ? "남아" : "여아"), DESIGN_LABEL[o.design], o.fabric && `${o.fabric.name}${o.fabric.stretch_type ? ` (${STRETCH_LABEL[o.fabric.stretch_type]})` : ""}`].filter(Boolean);
  const showLink = !!o.measure_token && ["input", "validate"].includes(o.status);

  return (
    <>
      <PageHeader
        back={
          <Link href="/orders" className="inline-flex items-center gap-1 rounded text-[13px] text-muted transition-colors hover:text-ink">
            <ChevronLeft className="size-4" aria-hidden />
            주문
          </Link>
        }
        title={
          <>
            {o.pet.name}
            {breed && <span className="ml-2 text-base font-normal text-muted">{breed}</span>}
          </>
        }
        meta={
          <span className="flex flex-wrap gap-x-2">
            {meta.map((m, i) => (
              <span key={i} className={i === 0 ? "font-mono text-xs leading-5" : undefined}>
                {i > 0 && <span className="mr-2 text-line-strong">·</span>}
                {m}
              </span>
            ))}
          </span>
        }
        right={<StatusPanel orderId={o.id} status={o.status} />}
      />
      <div className="-mt-4 mb-10">
        <Stepper status={o.status} />
      </div>

      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_288px]">
        <div className="min-w-0">
          {!latest ? (
            <Section title="치수 검증">
              <EmptyState icon={Link2} title="보호자 입력을 기다리는 중" desc="측정 링크를 카톡으로 보내면, 보호자가 입력하는 즉시 여기에 검증 결과가 나타납니다." />
            </Section>
          ) : latestV ? (
            <ValidationPanel orderId={o.id} validation={latestV} measurement={latest} canProceed={o.status === "validate"} decided={!!latestV.decision || afterPattern} />
          ) : null}

          {photoM && <MeasurePhotos m={photoM} urls={photoUrls} />}

          {final && adj && (
            <SizingPanel
              orderId={o.id}
              adjust={adj}
              ruleset={rule.rules}
              ruleVersion={rule.version}
              adjustVersion={adjustV.version}
              nearest={nearest}
              weightKg={Number(final.weight_kg)}
            />
          )}

          {afterPattern && final && (
            <PatternPanel
              orderId={o.id}
              petId={o.pet.id}
              design={o.design}
              foreleg={o.pet.foreleg_type}
              nearest={nearest}
              ruleVersion={rule.version}
              adjustVersion={adjustV.version}
              applied={adj?.applied ?? []}
              fabricId={o.fabric_id ?? null}
              fabrics={fabrics.map((f) => ({ id: f.id, name: f.name }))}
            />
          )}

          {(fitOn || previews.length > 0) && (
            <FitPanel
              orderId={o.id}
              enabled={fitOn}
              previews={previews}
              left={fitLeft}
              max={fitCfg.maxPerOrder}
              design={o.design}
              fabricId={o.fabric_id ?? null}
              fabrics={fabrics.map((f) => ({ id: f.id, name: f.name }))}
            />
          )}

          {o.measurements.length > 0 && (
            <Section title="실측 이력" right={<span className="text-xs text-muted">{o.measurements.length}건</span>}>
              <div className="-mx-2 overflow-x-auto">
                <table className="w-full min-w-[520px] text-sm">
                  <thead>
                    <tr className="text-left text-xs text-muted">
                      <th className="px-2 pb-2 font-medium">시각</th>
                      <th className="px-2 pb-2 font-medium">출처</th>
                      <th className="px-2 pb-2 text-right font-medium">체중</th>
                      <th className="px-2 pb-2 text-right font-medium">목</th>
                      <th className="px-2 pb-2 text-right font-medium">가슴</th>
                      <th className="px-2 pb-2 text-right font-medium">등길이</th>
                      <th className="px-2 pb-2 font-medium">판정</th>
                    </tr>
                  </thead>
                  <tbody className="tabular-nums">
                    {o.measurements.map((m) => {
                      const v = m.validations[m.validations.length - 1];
                      return (
                        <tr key={m.id} className="border-t border-line">
                          <td className="px-2 py-3 text-xs text-muted">{fmtDateTime(m.created_at)}</td>
                          <td className="px-2 py-3 text-ink-soft">
                            {SOURCE_LABEL[m.source]}
                            {m.is_final && <span className="ml-2 rounded-md bg-primary-soft px-1.5 py-0.5 text-xs font-semibold text-ink">최종</span>}
                          </td>
                          <td className="px-2 py-3 text-right">{m.weight_kg}</td>
                          <td className="px-2 py-3 text-right">{m.neck_cm}</td>
                          <td className="px-2 py-3 text-right">{m.chest_cm}</td>
                          <td className="px-2 py-3 text-right">{m.back_cm}</td>
                          <td className="px-2 py-3">{v && <GradeBadge grade={v.grade} size="sm" />}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Section>
          )}

          {o.voc && (
            <Section title="상담 메모">
              <p className="whitespace-pre-line text-sm leading-relaxed text-ink-soft">{o.voc}</p>
            </Section>
          )}
        </div>

        <aside className="min-w-0 lg:border-l lg:border-line lg:pl-8">
          {showLink && <LinkBox orderId={o.id} url={url} message={linkMessage(o.pet.name, url, days)} expiresAt={o.measure_token_expires_at} submittedAt={o.customer_submitted_at} />}
          {["printed", "made", "fitted"].includes(o.status) && <FittingPanel orderId={o.id} fittings={o.fittings} />}
          <Section title="기록">
            <ol className="space-y-4 border-l border-line pl-4">
              {[...o.events].reverse().map((e) => (
                <li key={e.id} className="relative">
                  <span className="absolute -left-[21px] top-1 size-2 rounded-full border-2 border-canvas bg-line-strong" aria-hidden />
                  <p className="text-[13px] leading-snug">{e.message}</p>
                  <p className="mt-1 text-xs text-muted">
                    {fmtDateTime(e.created_at)}
                    {e.actor && ` · ${e.actor}`}
                  </p>
                </li>
              ))}
            </ol>
          </Section>
        </aside>
      </div>
    </>
  );
}
