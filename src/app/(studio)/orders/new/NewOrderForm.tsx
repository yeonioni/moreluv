"use client";
import { useEffect, useMemo, useState, useTransition } from "react";
import { Link2, PenLine, Search } from "lucide-react";
import { Button, Card, Chips, cx, ErrorText, Field, Input, NumInput, Section, Select, Textarea } from "@/components/ui";
import { STRETCH_LABEL, type StretchType } from "@/lib/adjust";
import { DESIGN_LABEL, SUPPORTED_DESIGNS, type Design } from "@/lib/pattern";
import { COAT_LABEL } from "@/lib/types";
import type { Coat } from "@/lib/validation";
import { createOrderAction, searchPetsAction } from "../actions";

type BreedOpt = { id: string; name: string; coat: Coat | null };
export type FabricOpt = { id: string; name: string; stretch: StretchType | null; stretchX: number | null; swatch: string | null };
type PetHit = Awaited<ReturnType<typeof searchPetsAction>>[number];

export function NewOrderForm({ breeds, fabrics }: { breeds: BreedOpt[]; fabrics: FabricOpt[] }) {
  const [fabricId, setFabricId] = useState<string>("");
  const [mode, setMode] = useState<"direct" | "link">("direct");
  const [petId, setPetId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [ownerContact, setOwnerContact] = useState("");
  const [breed, setBreed] = useState("");
  const [sex, setSex] = useState<"m" | "f" | null>(null);
  const [coat, setCoat] = useState<Coat | null>(null);
  const [foreleg, setForeleg] = useState<"narrow" | "wide" | null>(null);
  const [memo, setMemo] = useState("");
  const [voc, setVoc] = useState("");
  const [design, setDesign] = useState<Design>("tshirt");
  const [m, setM] = useState({ weightKg: "", neck: "", chest: "", back: "" });
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();

  const breedHit = useMemo(() => breeds.find((b) => b.name === breed.trim()), [breeds, breed]);
  // 견종 선택 시 모질 기본값 채우기 (이벤트 핸들러에서)
  function changeBreed(v: string) {
    setBreed(v);
    const hit = breeds.find((b) => b.name === v.trim());
    if (hit?.coat && !coat) setCoat(hit.coat);
  }

  // 재주문 검색
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<PetHit[]>([]);
  useEffect(() => {
    if (q.trim().length < 1) return;
    const t = setTimeout(() => searchPetsAction(q).then(setHits), 250);
    return () => clearTimeout(t);
  }, [q]);

  function pick(p: PetHit) {
    setPetId(p.id);
    setName(p.name);
    setOwnerName(p.owner_name ?? "");
    setOwnerContact(p.owner_contact ?? "");
    setBreed(p.breed?.name_ko ?? p.breed_text ?? "");
    setSex(p.sex);
    setCoat(p.coat);
    setForeleg(p.foreleg_type);
    setMemo(p.memo ?? "");
    if (p.last) setM({ weightKg: String(p.last.weight_kg), neck: String(p.last.neck_cm), chest: String(p.last.chest_cm), back: String(p.last.back_cm) });
    setQ("");
    setHits([]);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(undefined);
    start(async () => {
      const r = await createOrderAction({
        pet: {
          petId,
          name,
          ownerName,
          ownerContact,
          breedId: breedHit?.id ?? null,
          breedText: breedHit ? null : breed.trim() || null,
          sex,
          coat,
          forelegType: foreleg,
          memo,
        },
        design,
        fabricId: fabricId || null,
        voc,
        mode,
        measurement: m,
      });
      if (r?.error) setError(r.error);
    });
  }

  return (
    <form onSubmit={submit} className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="min-w-0">
        <Section title="반려견">
          <div className="relative mb-6">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="재주문 — 이름·보호자·연락처로 찾기" className="pl-10" aria-label="기존 반려견 검색" />
            {hits.length > 0 && q && (
              <ul className="absolute z-10 mt-1 w-full overflow-hidden rounded-lg border border-line bg-surface py-1 shadow-lg">
                {hits.map((p) => (
                  <li key={p.id}>
                    <button type="button" onClick={() => pick(p)} className="flex w-full items-center justify-between gap-4 px-3 py-2 text-left text-sm hover:bg-subtle focus-visible:bg-subtle">
                      <span>
                        <b className="font-semibold">{p.name}</b> <span className="text-muted">{[p.breed?.name_ko ?? p.breed_text, p.owner_name].filter(Boolean).join(" · ")}</span>
                      </span>
                      {p.last && <span className="text-xs tabular-nums text-muted">{p.last.neck_cm}/{p.last.chest_cm}/{p.last.back_cm}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {petId && <p className="mt-2 text-xs text-ink-soft">기존 반려견 정보와 지난 치수를 불러왔어요. 수정하면 반려견 정보가 갱신됩니다.</p>}
          </div>
          <div className="grid gap-x-4 gap-y-6 sm:grid-cols-2">
            <Field label="이름">
              <Input value={name} onChange={(e) => setName(e.target.value)} required />
            </Field>
            <Field label="견종" hint={breed && !breedHit ? "DB에 없는 견종 — 사이즈표 기준으로 검증합니다" : undefined}>
              <Input value={breed} onChange={(e) => changeBreed(e.target.value)} list="breed-list" placeholder="예: 푸들, 믹스" />
              <datalist id="breed-list">
                {breeds.map((b) => (
                  <option key={b.id} value={b.name} />
                ))}
              </datalist>
            </Field>
            <Field label="보호자">
              <Input value={ownerName} onChange={(e) => setOwnerName(e.target.value)} />
            </Field>
            <Field label="연락처">
              <Input value={ownerContact} onChange={(e) => setOwnerContact(e.target.value)} inputMode="tel" />
            </Field>
          </div>
          <div className="mt-6 flex flex-wrap gap-x-8 gap-y-6">
            <Field label="성별">
              <Chips value={sex} onChange={setSex} options={[{ value: "m", label: "남아" }, { value: "f", label: "여아" }]} />
            </Field>
            <Field label="모질">
              <Chips value={coat} onChange={setCoat} options={(Object.keys(COAT_LABEL) as Coat[]).map((c) => ({ value: c, label: COAT_LABEL[c] }))} />
            </Field>
            <Field label="앞다리 체형">
              <Chips value={foreleg} onChange={setForeleg} options={[{ value: "narrow", label: "좁음" }, { value: "wide", label: "넓음" }]} />
            </Field>
          </div>
          <Field label="메모" className="mt-6">
            <Input value={memo} onChange={(e) => setMemo(e.target.value)} />
          </Field>
        </Section>

        <Section title="디자인" desc="올인원은 준비 중이에요. 세미크롭·크롭은 티셔츠 길이를 줄인 임시 버전입니다.">
          <Chips value={design} allowNone={false} onChange={(v) => v && setDesign(v)} options={SUPPORTED_DESIGNS.map((d) => ({ value: d, label: DESIGN_LABEL[d] }))} />
          <Field label="원단" className="mt-6 max-w-md" hint="신축 유형에 따라 둘레 여유가 자동 보정돼요 (설정 > 보정 규칙)">
            <Select value={fabricId} onChange={(e) => setFabricId(e.target.value)}>
              <option value="">선택 안 함</option>
              {fabrics.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} — {f.stretch ? STRETCH_LABEL[f.stretch] : "신축 미지정"}
                  {f.stretchX != null && f.stretch !== "none" ? ` ${f.stretchX}%` : ""}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="상담 메모" className="mt-6" hint="카톡 상담 내용을 붙여 두면 주문 상세에서 함께 볼 수 있어요">
            <Textarea rows={3} value={voc} onChange={(e) => setVoc(e.target.value)} />
          </Field>
        </Section>
      </div>

      <div>
        <Card className="lg:sticky lg:top-10">
          <div className="mb-6 flex rounded-lg bg-subtle p-1" role="tablist" aria-label="치수 입력 방식">
            {(
              [
                ["direct", "직접 입력", PenLine],
                ["link", "보호자 링크", Link2],
              ] as const
            ).map(([k, label, Icon]) => (
              <button
                type="button"
                key={k}
                role="tab"
                aria-selected={mode === k}
                onClick={() => setMode(k)}
                className={cx("flex h-8 flex-1 items-center justify-center gap-2 rounded-md text-[13px] font-medium transition-colors", mode === k ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink")}
              >
                <Icon className="size-4" aria-hidden />
                {label}
              </button>
            ))}
          </div>
          {mode === "direct" ? (
            <div className="space-y-4">
              <Field label="체중">
                <NumInput unit="kg" value={m.weightKg} onChange={(e) => setM({ ...m, weightKg: e.target.value })} required />
              </Field>
              <Field label="목둘레">
                <NumInput value={m.neck} onChange={(e) => setM({ ...m, neck: e.target.value })} required />
              </Field>
              <Field label="가슴둘레">
                <NumInput value={m.chest} onChange={(e) => setM({ ...m, chest: e.target.value })} required />
              </Field>
              <Field label="등길이">
                <NumInput value={m.back} onChange={(e) => setM({ ...m, back: e.target.value })} required />
              </Field>
            </div>
          ) : (
            <p className="text-sm leading-relaxed text-ink-soft">
              주문을 만들면 측정 링크와 카톡 안내문이 생겨요. 보호자가 그림 가이드를 보며 입력하면 주문이 <b className="font-semibold text-ink">검증</b> 단계로 넘어옵니다.
            </p>
          )}
          <ErrorText>{error}</ErrorText>
          <Button type="submit" size="lg" className="mt-6 w-full" disabled={pending}>
            {pending ? "저장 중…" : mode === "direct" ? "저장하고 검증" : "주문 만들고 링크 받기"}
          </Button>
        </Card>
      </div>
    </form>
  );
}
