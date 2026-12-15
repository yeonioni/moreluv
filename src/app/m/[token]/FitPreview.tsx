"use client";
// 1-3 가상 피팅 (MVP) — 보호자 화면. 강아지 사진 1장 + 디자인 + 원단 → AI 예시 이미지
import { useRef, useState } from "react";
import { Camera, Loader2, Shirt } from "lucide-react";
import { Button, Chips, cx } from "@/components/ui";
import { DESIGN_LABEL, type Design } from "@/lib/pattern";
import { FIT_DESIGNS, FIT_DISCLAIMER, FIT_PHOTO_GUIDE } from "@/lib/fitting";

type Fabric = { id: string; name: string; swatch: string | null };
type Res = { ok: true; preview: { sourceUrl: string | null; resultUrl: string | null }; cached: boolean; left: number } | { ok: false; error: string };

export function MvpBadge({ className }: { className?: string }) {
  return <span className={cx("rounded-full border border-primary/40 bg-white px-2 py-0.5 text-[11px] font-bold tracking-wide text-primary", className)}>MVP</span>;
}

export function FitPreview({ endpoint, fabrics, left: left0, petName }: { endpoint: string; fabrics: Fabric[]; left: number; petName: string }) {
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [localUrl, setLocalUrl] = useState<string | null>(null);
  const [design, setDesign] = useState<Design>("tshirt");
  const [fabricId, setFabricId] = useState<string | null>(fabrics[0]?.id ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ src: string | null; out: string | null } | null>(null);
  const [left, setLeft] = useState(left0);
  const ref = useRef<HTMLInputElement>(null);

  if (!open) {
    return (
      <Button size="lg" variant="secondary" className="w-full" onClick={() => setOpen(true)}>
        <Shirt className="size-5 text-primary" aria-hidden />
        우리 아이가 입은 모습 미리 보기
        <MvpBadge />
      </Button>
    );
  }

  async function run() {
    if (!file) return setError("강아지 사진을 먼저 올려 주세요.");
    setBusy(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("design", design);
      if (fabricId) fd.append("fabricId", fabricId);
      const res = await fetch(endpoint, { method: "POST", body: fd });
      const j = (await res.json().catch(() => null)) as Res | null;
      if (!j) throw new Error("미리보기를 만들지 못했어요. 잠시 후 다시 시도해 주세요.");
      if (!j.ok) throw new Error(j.error);
      setResult({ src: j.preview.sourceUrl ?? localUrl, out: j.preview.resultUrl });
      setLeft(j.left);
    } catch (e) {
      setError(e instanceof Error ? e.message : "미리보기를 만들지 못했어요.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-[16px] bg-white p-5 text-left">
      <h2 className="flex items-center gap-2 text-lg font-bold">
        {petName}가 입은 모습 미리 보기 <MvpBadge />
      </h2>
      <ul className="mt-2 space-y-1 text-sm text-ink-soft">
        {FIT_PHOTO_GUIDE.map((g) => (
          <li key={g}>· {g}</li>
        ))}
      </ul>

      <input
        ref={ref}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0] ?? null;
          e.target.value = "";
          setFile(f);
          setResult(null);
          setLocalUrl(f ? URL.createObjectURL(f) : null);
        }}
      />
      <button type="button" onClick={() => ref.current?.click()} className="mt-4 flex w-full items-center justify-center gap-2 overflow-hidden rounded-xl border-2 border-dashed border-primary/30 bg-brand-pink-soft py-4 text-sm font-semibold">
        {localUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- 로컬 미리보기
          <img src={localUrl} alt="올린 강아지 사진" className="max-h-48 rounded-lg object-contain" />
        ) : (
          <>
            <Camera className="size-5 text-primary" aria-hidden />
            강아지 전신 사진 올리기
          </>
        )}
      </button>

      <p className="mb-2 mt-4 text-sm font-semibold">디자인</p>
      <Chips<Design> value={design} allowNone={false} onChange={(v) => v && setDesign(v)} options={FIT_DESIGNS.map((d) => ({ value: d, label: DESIGN_LABEL[d] }))} />
      {fabrics.length > 0 && (
        <>
          <p className="mb-2 mt-4 text-sm font-semibold">원단</p>
          <div className="flex flex-wrap gap-2">
            {fabrics.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={fabricId === f.id}
                onClick={() => setFabricId(f.id)}
                className={cx("flex h-10 items-center gap-2 rounded-full border px-3 text-sm", fabricId === f.id ? "border-primary bg-brand-pink-soft font-semibold" : "border-line-strong bg-white")}
              >
                <span className="size-4 rounded-full border border-black/10" style={{ background: f.swatch ?? "#fff" }} aria-hidden />
                {f.name}
              </button>
            ))}
          </div>
        </>
      )}

      {result && (
        <div className="mt-5">
          <div className="grid grid-cols-2 gap-2">
            {[
              ["원본", result.src],
              ["미리보기", result.out],
            ].map(([label, url]) => (
              <figure key={label} className="overflow-hidden rounded-xl bg-photo">
                {url && (
                  // eslint-disable-next-line @next/next/no-img-element -- 서명 URL
                  <img src={url} alt={label!} className="aspect-square w-full object-cover" />
                )}
                <figcaption className="py-1 text-center text-xs font-semibold">{label}</figcaption>
              </figure>
            ))}
          </div>
        </div>
      )}
      <p className="mt-3 text-xs leading-relaxed text-muted">{FIT_DISCLAIMER}. 치수 계산에는 쓰이지 않아요.</p>
      {error && (
        <p className="mt-2 text-sm font-medium text-bad" role="alert">
          {error}
        </p>
      )}
      <Button size="lg" className="mt-4 w-full" disabled={busy || !file || left <= 0} onClick={run}>
        {busy ? (
          <>
            <Loader2 className="size-5 animate-spin" aria-hidden />
            그리는 중이에요… (1분 정도)
          </>
        ) : left <= 0 ? (
          "미리보기를 모두 사용했어요"
        ) : (
          `미리보기 만들기 (${left}번 남음)`
        )}
      </Button>
    </div>
  );
}
