"use client";
// 1-3 가상 피팅 (MVP) — 작업자용. 저장된 미리보기 + 새로 만들기
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, Loader2, Wand2 } from "lucide-react";
import { Badge, Button, Chips, ErrorText, Section, Select, fmtDateTime } from "@/components/ui";
import { DESIGN_LABEL, type Design } from "@/lib/pattern";
import { FIT_DESIGNS, FIT_DISCLAIMER, FIT_PHOTO_GUIDE } from "@/lib/fitting";
import type { FitPreview } from "@/lib/server/fitting";

type Res = { ok: true; cached: boolean; left: number } | { ok: false; error: string };

export function FitPanel({
  orderId,
  enabled,
  previews,
  left,
  max,
  design: design0,
  fabricId: fabric0,
  fabrics,
}: {
  orderId: string;
  enabled: boolean;
  previews: FitPreview[];
  left: number;
  max: number;
  design: Design;
  fabricId: string | null;
  fabrics: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [design, setDesign] = useState<Design>(FIT_DESIGNS.includes(design0) ? design0 : "tshirt");
  const [fabricId, setFabricId] = useState(fabric0 ?? fabrics[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [note, setNote] = useState<string>();
  const ref = useRef<HTMLInputElement>(null);

  async function run() {
    setBusy(true);
    setError(undefined);
    setNote(undefined);
    try {
      const fd = new FormData();
      fd.append("design", design);
      if (fabricId) fd.append("fabricId", fabricId);
      if (file) fd.append("file", file);
      const res = await fetch(`/api/orders/${orderId}/fit`, { method: "POST", body: fd });
      const j = (await res.json().catch(() => null)) as Res | null;
      if (!j) throw new Error("미리보기를 만들지 못했어요.");
      if (!j.ok) throw new Error(j.error);
      setNote(j.cached ? "같은 사진·디자인·원단으로 만든 미리보기가 있어 저장된 이미지를 보여 줍니다 (횟수 차감 없음)." : `만들었어요. ${j.left}번 남았습니다.`);
      setFile(null);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section
      title={
        <span className="flex items-center gap-2">
          가상 피팅 미리보기 <Badge tone="pink">MVP</Badge>
        </span>
      }
      desc={`${FIT_DISCLAIMER} · 치수·패턴 계산에는 쓰지 않습니다 · 주문당 ${max}회`}
    >
      {previews.length > 0 && (
        <ul className="mb-8 space-y-6">
          {previews.map((p) => (
            <li key={p.id}>
              <div className="grid grid-cols-2 gap-4">
                {[
                  ["원본 사진", p.sourceUrl],
                  ["AI 미리보기", p.resultUrl],
                ].map(([label, url]) => (
                  <figure key={label} className="min-w-0">
                    <div className="overflow-hidden rounded-xl border border-line bg-subtle">
                      {url && (
                        // eslint-disable-next-line @next/next/no-img-element -- 비공개 버킷 서명 URL
                        <img src={url} alt={label!} className="aspect-square w-full object-contain" />
                      )}
                    </div>
                    <figcaption className="mt-2 text-xs text-muted">{label}</figcaption>
                  </figure>
                ))}
              </div>
              <p className="mt-1 text-[13px] text-ink-soft">
                {DESIGN_LABEL[p.design]}
                {p.fabricName && ` · ${p.fabricName}`} · {fmtDateTime(p.createdAt)} · {p.requestedBy ?? "-"}
              </p>
            </li>
          ))}
        </ul>
      )}

      {enabled ? (
        <div className="space-y-4">
          <p className="text-[13px] text-muted">사진 가이드: {FIT_PHOTO_GUIDE.join(" · ")}</p>
          <div className="flex flex-wrap items-end gap-x-8 gap-y-4">
            <div>
              <p className="mb-2 text-xs text-muted">강아지 전신 사진</p>
              <input
                ref={ref}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => {
                  setFile(e.target.files?.[0] ?? null);
                  e.target.value = "";
                }}
              />
              <Button size="sm" variant="secondary" onClick={() => ref.current?.click()}>
                <Camera className="size-4" aria-hidden />
                {file ? file.name.slice(0, 24) : "사진 고르기"}
              </Button>
            </div>
            <div>
              <p className="mb-2 text-xs text-muted">디자인</p>
              <Chips<Design> value={design} allowNone={false} onChange={(v) => v && setDesign(v)} options={FIT_DESIGNS.map((d) => ({ value: d, label: DESIGN_LABEL[d] }))} />
            </div>
            <div>
              <p className="mb-2 text-xs text-muted">원단 (색·무늬)</p>
              <Select className="h-9 w-56" value={fabricId} onChange={(e) => setFabricId(e.target.value)} aria-label="원단">
                <option value="">기본 (연핑크 면)</option>
                {fabrics.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </Select>
            </div>
            <Button className="ml-auto" disabled={busy || !file || left <= 0} onClick={run}>
              {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Wand2 className="size-4" aria-hidden />}
              {busy ? "만드는 중… (1분 정도)" : left <= 0 ? "생성 횟수를 모두 썼어요" : `미리보기 만들기 · ${left}회 남음`}
            </Button>
          </div>
          <ErrorText>{error}</ErrorText>
          {note && <p className="text-[13px] text-ok">{note}</p>}
        </div>
      ) : null}
    </Section>
  );
}
