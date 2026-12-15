// 1-1 보호자가 올린 부위별 측정 사진 ↔ 입력값 나란히
import { Section, fmtDateTime } from "@/components/ui";
import { SOURCE_LABEL, type Measurement } from "@/lib/types";

const PART_TITLE: Record<string, string> = { neck: "목둘레", chest: "가슴둘레", back: "등길이" };

export function MeasurePhotos({ m, urls }: { m: Measurement; urls: Record<string, string> }) {
  const photos = ((m.extra as { photos?: Record<string, string> })?.photos ?? {}) as Record<string, string>;
  const parts = (m.extra as { parts?: Record<string, number> })?.parts ?? {};
  const value = (k: string) => (k === "neck" ? m.neck_cm : k === "chest" ? m.chest_cm : k === "back" ? m.back_cm : parts[k]);
  const entries = Object.entries(photos).filter(([, p]) => urls[p]);
  if (!entries.length) return null;
  return (
    <Section title="측정 사진" desc={`${SOURCE_LABEL[m.source]} · ${fmtDateTime(m.created_at)} — 줄자 위치가 가이드와 맞는지 확인하세요`}>
      <div className="grid gap-6 sm:grid-cols-3">
        {entries.map(([k, p]) => (
          <figure key={k} className="min-w-0">
            <a href={urls[p]} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-xl border border-line bg-subtle">
              {/* eslint-disable-next-line @next/next/no-img-element -- 비공개 버킷 서명 URL */}
              <img src={urls[p]} alt={`${PART_TITLE[k] ?? k} 측정 사진`} className="aspect-square w-full object-cover" />
            </a>
            <figcaption className="mt-2 flex items-baseline justify-between text-sm">
              <span className="text-ink-soft">{PART_TITLE[k] ?? k}</span>
              <span className="font-semibold tabular-nums">{value(k) ?? "-"}cm</span>
            </figcaption>
          </figure>
        ))}
      </div>
    </Section>
  );
}
