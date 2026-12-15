import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { PageHeader, Section, StatusDot, cx, fmtDateTime } from "@/components/ui";
import { db, must } from "@/lib/server/supabase";
import { getActiveRules, getRuleVersion, getSeams, getValidationConfig } from "@/lib/server/repo";
import { DEFAULT_PATTERN_PARAMS } from "@/lib/pattern";
import type { RuleVersion } from "@/lib/types";
import { RuleEditor } from "./RuleEditor";
import { ActivateButton, FitConfigForm, SeamsForm, ValidationForm } from "./SettingsForms";
import { ReviewBadge } from "@/components/studio/adjust";
import { fittingEnabled, getFitConfig, imageModel } from "@/lib/server/fitting";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "공식·설정" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function SettingsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const baseQ = Array.isArray(sp.base) ? sp.base[0] : sp.base;

  const active = await getActiveRules(); // 없으면 v1 생성
  const [versions, base, seams, cfg] = await Promise.all([
    db()
      .from("mlv_size_rules")
      .select("id, version, is_active, note, created_by, created_at")
      .order("version", { ascending: false })
      .then((r) => must(r, "공식 버전 조회") as Pick<RuleVersion, "id" | "version" | "is_active" | "note" | "created_by" | "created_at">[]),
    baseQ && UUID.test(baseQ) ? getRuleVersion(baseQ) : Promise.resolve(active),
    getSeams(),
    getValidationConfig(),
  ]);
  const fitCfg = await getFitConfig();
  const activeParams = { ...DEFAULT_PATTERN_PARAMS, ...active.pattern_params };
  const baseParams = { ...DEFAULT_PATTERN_PARAMS, ...base.pattern_params };

  return (
    <>
      <PageHeader
        title="공식·설정"
        meta={`적용 중 v${active.version} · 주문은 생성 당시 버전을 유지합니다`}
        right={
          <Link href="/settings/guides" className="inline-flex items-center gap-1 text-[13px] text-muted transition-colors hover:text-ink">
            측정 가이드
            <ChevronRight className="size-4" aria-hidden />
          </Link>
        }
      />

      <Section title="공식 버전">
        <ul className="-mx-2">
          {versions.map((v) => {
            const editing = v.id === base.id;
            return (
              <li key={v.id} className="flex flex-wrap items-center gap-4 border-t border-line px-2 py-3 transition-colors first:border-t-0 hover:bg-subtle">
                <span className={cx("w-10 text-sm tabular-nums", editing ? "font-semibold text-ink" : "text-ink-soft")}>v{v.version}</span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm">{v.note || <span className="text-muted">메모 없음</span>}</div>
                  <div className="mt-0.5 text-xs text-muted">
                    {fmtDateTime(v.created_at)} · {v.created_by ?? "-"}
                  </div>
                </div>
                {v.is_active && <StatusDot tone="ok">적용 중</StatusDot>}
                {editing ? (
                  <span className="text-[13px] font-medium text-primary">편집 기준</span>
                ) : (
                  <Link href={`/settings?base=${v.id}#rules`} className="inline-flex h-8 items-center rounded-lg px-3 text-[13px] font-semibold text-ink-soft transition-colors hover:bg-line hover:text-ink">
                    이 버전에서 편집
                  </Link>
                )}
                {!v.is_active && <ActivateButton id={v.id} version={v.version} />}
              </li>
            );
          })}
        </ul>
      </Section>

      <Section
        title={
          <span id="rules" className="scroll-mt-8">
            사이즈 공식 · 제도 파라미터
          </span>
        }
      >
        <RuleEditor
          key={base.id}
          baseId={base.id}
          baseVersion={base.version}
          baseRules={base.rules}
          baseParams={baseParams}
          activeVersion={active.version}
          activeRules={active.rules}
          activeParams={activeParams}
        />
      </Section>

      <Section title="부위별 시접" desc="cm · 골선은 시접 없음 · 기본 1cm (Q8 확인 전)">
        <SeamsForm initial={seams} />
      </Section>

      <Section title="실측 검증 기준">
        <ValidationForm initial={cfg} />
      </Section>

      <Section
        title={
          <span className="flex items-center gap-2">
            가상 피팅 (MVP) <ReviewBadge />
          </span>
        }
      >
        <FitConfigForm initial={fitCfg.maxPerOrder} enabled={fittingEnabled()} model={imageModel()} />
      </Section>
    </>
  );
}
