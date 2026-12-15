"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Download, Minus, Plus, Ruler } from "lucide-react";
import { Button, Chips, cx, Section, Select } from "@/components/ui";
import { AppliedChips } from "@/components/studio/adjust";
import type { Applied } from "@/lib/adjust";
import { DESIGN_LABEL, SUPPORTED_DESIGNS, type Design } from "@/lib/pattern";
import { PDF_FORMAT_LABEL, type PdfFormat } from "@/lib/pdf/labels";
import { updateOrderAction } from "../actions";

export function PatternPanel({
  orderId,
  petId,
  design,
  foreleg,
  computedRows,
  nearest,
  ruleVersion,
  adjustVersion,
  applied,
  fabricId,
  fabrics,
}: {
  orderId: string;
  petId: string;
  design: Design;
  foreleg: "narrow" | "wide" | null;
  computedRows: { key: string; label: string; col?: string; value: number }[];
  nearest: string;
  ruleVersion: number;
  adjustVersion: number;
  applied: Applied[];
  fabricId: string | null;
  fabrics: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [view, setView] = useState<"sheet" | "draft" | "overlay">("sheet");
  const [dims, setDims] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [format, setFormat] = useState<PdfFormat>("a4");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string>();
  const [pending, start] = useTransition();
  const [bust, setBust] = useState(0);
  const src = `/api/orders/${orderId}/svg?view=${view}&dims=${dims ? 1 : 0}&v=${design}-${foreleg}-${fabricId}-${bust}`;

  async function download() {
    setBusy(true);
    setErr(undefined);
    try {
      const res = await fetch(`/api/pdf?ids=${orderId}&format=${format}`);
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "PDF 생성 실패");
      const blob = await res.blob();
      const name = decodeURIComponent(res.headers.get("Content-Disposition")?.split("''")[1] ?? "pattern.pdf");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = name;
      a.click();
      URL.revokeObjectURL(a.href);
      router.refresh();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const update = (patch: Parameters<typeof updateOrderAction>[1]) =>
    start(async () => {
      await updateOrderAction(orderId, patch);
      setBust((b) => b + 1);
      router.refresh();
    });

  return (
    <Section title="패턴" desc={`공식 v${ruleVersion} · 보정 규칙 v${adjustVersion} · 가까운 기성 사이즈 ${nearest}`}>
      <div className="mb-6">
        <p className="mb-2 text-xs text-muted">적용된 보정</p>
        <AppliedChips applied={applied} empty="적용된 보정 없음 — 엑셀 계산값 그대로" />
      </div>
      <div className="mb-6 flex flex-wrap items-end gap-x-8 gap-y-4">
        <div>
          <p className="mb-2 text-xs text-muted">디자인</p>
          <Chips value={design} allowNone={false} onChange={(v) => v && update({ design: v })} options={SUPPORTED_DESIGNS.map((d) => ({ value: d, label: DESIGN_LABEL[d] }))} />
        </div>
        <div>
          <p className="mb-2 text-xs text-muted">앞다리 체형</p>
          <Chips value={foreleg} onChange={(v) => update({ forelegType: v, petId })} options={[{ value: "narrow", label: "좁음" }, { value: "wide", label: "넓음" }]} />
        </div>
        <div>
          <p className="mb-2 text-xs text-muted">원단</p>
          <Select className="h-9 w-56" value={fabricId ?? ""} onChange={(e) => update({ fabricId: e.target.value || null })} aria-label="원단">
            <option value="">선택 안 함</option>
            {fabrics.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </Select>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-line">
        <div className="flex flex-wrap items-center gap-2 border-b border-line bg-surface px-3 py-2">
          <div className="flex rounded-lg bg-subtle p-1 text-[13px]" role="tablist">
            {(
              [
                ["sheet", "재단 도면"],
                ["draft", "제도 보기"],
                ["overlay", "보정 전/후"],
              ] as const
            ).map(([k, l]) => (
              <button
                key={k}
                role="tab"
                aria-selected={view === k}
                onClick={() => setView(k)}
                className={cx("h-7 rounded-md px-3 font-medium transition-colors", view === k ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink")}
              >
                {l}
              </button>
            ))}
          </div>
          {view === "sheet" && (
            <Button size="sm" variant={dims ? "secondary" : "ghost"} onClick={() => setDims(!dims)} aria-pressed={dims}>
              <Ruler className="size-4" aria-hidden /> 치수 라벨
            </Button>
          )}
          <div className="ml-auto flex items-center gap-1">
            <Button size="sm" variant="ghost" onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))} aria-label="축소">
              <Minus className="size-4" />
            </Button>
            <span className="w-12 text-center text-xs tabular-nums text-muted">{Math.round(zoom * 100)}%</span>
            <Button size="sm" variant="ghost" onClick={() => setZoom((z) => Math.min(4, z + 0.25))} aria-label="확대">
              <Plus className="size-4" />
            </Button>
          </div>
        </div>
        {view === "overlay" && (
          <p className="border-b border-line bg-surface px-3 py-2 text-xs text-muted">
            {applied.length ? "회색 점선 = 보정 전(엑셀 계산값), 실선 = 보정 후(패턴에 쓰는 선)" : "적용된 보정이 없어 두 선이 같습니다"}
          </p>
        )}
        {/* 도면은 종이 — 다크모드에서도 흰 배경 유지 */}
        <div className={cx("max-h-[70vh] overflow-auto bg-white transition-opacity", pending && "opacity-50")}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt="패턴 미리보기" style={{ width: `${zoom * 100}%`, maxWidth: "none" }} className="block" />
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-4">
        <Chips value={format} allowNone={false} onChange={(v) => v && setFormat(v)} options={(Object.keys(PDF_FORMAT_LABEL) as PdfFormat[]).map((f) => ({ value: f, label: PDF_FORMAT_LABEL[f] }))} />
        <Button className="ml-auto" onClick={download} disabled={busy}>
          <Download className="size-4" aria-hidden />
          {busy ? "만드는 중…" : "재단용 PDF"}
        </Button>
      </div>
      {err && <p className="mt-2 text-[13px] text-bad">{err}</p>}
      <p className="mt-2 text-xs text-muted">인쇄할 때 &apos;실제 크기(100%)&apos;로 출력하고, 10cm 사각형을 자로 확인하세요.</p>

      <details className="group mt-8">
        <summary className="flex cursor-pointer list-none items-center gap-1 text-[13px] font-medium text-ink-soft hover:text-ink">
          <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden />
          계산된 패턴 치수 {computedRows.length}개
        </summary>
        <dl className="mt-4 grid gap-x-10 text-sm sm:grid-cols-2">
          {computedRows.map((r) => (
            <div key={r.key} className="flex items-baseline justify-between gap-4 border-t border-line py-2">
              <dt className="text-ink-soft">
                {r.col && <span className="mr-2 font-mono text-xs text-muted">{r.col}</span>}
                {r.label}
              </dt>
              <dd className="font-medium tabular-nums">{r.value.toFixed(2)}</dd>
            </div>
          ))}
        </dl>
      </details>
    </Section>
  );
}
