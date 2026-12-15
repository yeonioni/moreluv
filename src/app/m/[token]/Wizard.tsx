"use client";
// S11 보호자 측정 마법사 — 시작 → 측정 전 체크리스트 → 기본정보 → 부위별 측정(한 화면 한 부위, 견종 팁·사진 선택) → 확인 → 제출 → (재측정 | 완료)
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, Camera, Check, ChevronLeft, Loader2, PlayCircle, Ruler, Sparkles } from "lucide-react";
import { Button, Chips, ErrorText, Field, Input, NumInput, cx } from "@/components/ui";
import { COAT_LABEL } from "@/lib/types";
import { PART_LABEL, quickRange, type Coat, type Part } from "@/lib/validation";
import {
  CHECKLIST,
  CM_RANGE,
  tipsFor,
  WEIGHT_RANGE,
  type CustomerView,
  type PhotoResult,
  type PublicGuide,
  type SubmitBody,
  type SubmitResult,
} from "./shared";
import { Hearts, PhotoCard, StatusScreen } from "./Screens";
import { FitPreview } from "./FitPreview";

type OpenView = Extract<CustomerView, { kind: "open" }>;
type Screen = "intro" | "checklist" | "basic" | "part" | "confirm" | "submitting" | "remeasure" | "done" | "thanks";
type Check = { status: "empty" | "invalid" | "out" | "ok"; side?: "low" | "high" };

const toNum = (s: string) => (s.trim() === "" ? NaN : Number(s.replace(",", ".")));
const fmt = (n: number | undefined | null) => (n == null || Number.isNaN(n) ? "" : String(Math.round(n * 10) / 10));
const inc = (m: Record<string, number>, k: string) => ({ ...m, [k]: (m[k] ?? 0) + 1 });

/** 업로드 전 휴대폰에서 줄이기 (긴 변 1600px JPEG) — 아이폰 HEIC 도 JPEG 로 바뀐다. 실패하면 원본 그대로 */
async function shrink(file: File): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k);
    c.height = Math.round(bmp.height * k);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("toBlob"))), "image/jpeg", 0.85));
  } catch {
    return file;
  }
}

export function Wizard({ token, view }: { token: string; view: OpenView }) {
  const [screen, setScreen] = useState<Screen>(view.phase === "remeasure" ? "remeasure" : view.phase === "done" ? "thanks" : "intro");
  const [mode, setMode] = useState<"full" | "remeasure">(view.phase === "remeasure" ? "remeasure" : "full");
  const [partIdx, setPartIdx] = useState(0);

  const [name, setName] = useState(view.petName);
  const [breed, setBreed] = useState(view.breed);
  const [weight, setWeight] = useState(fmt(view.weightKg));
  const [sex, setSex] = useState<"m" | "f" | null>(view.sex);
  const [coat, setCoat] = useState<Coat | null>(view.coat);
  const [basicError, setBasicError] = useState<string | null>(null);

  const [vals, setVals] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(view.values).map(([k, v]) => [k, fmt(v)])),
  );
  const prevVals = view.values; // 재측정 시 "지난번 값" 표시용
  const [warnShown, setWarnShown] = useState<Record<string, string>>({}); // 부위 → 경고를 띄운 값
  const [accepted, setAccepted] = useState<Record<string, string>>({}); // 부위 → "이 값이 맞아요" 누른 값
  const [warnings, setWarnings] = useState<Record<string, number>>({});
  const [overrides, setOverrides] = useState<Record<string, number>>({});
  const [partError, setPartError] = useState<string | null>(null);

  const [submitError, setSubmitError] = useState<string | null>(null);

  const [remeasureParts, setRemeasureParts] = useState<string[]>(view.remeasureParts);
  const [message, setMessage] = useState<string | null>(view.message);
  const [remeasureLeft, setRemeasureLeft] = useState(view.remeasureLeft);
  const [result, setResult] = useState<Extract<SubmitResult, { ok: true }> | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);

  // 1-1 측정 전 체크리스트 · 부위별 사진(선택)
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const allChecked = CHECKLIST.every((c) => checked[c.key]);
  const [photos, setPhotos] = useState<Record<string, { path: string; url: string | null }>>({});
  const [photoBusy, setPhotoBusy] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function uploadPhoto(part: string, file: File) {
    setPhotoError(null);
    setPhotoBusy(part);
    try {
      const fd = new FormData();
      fd.append("part", part);
      fd.append("file", await shrink(file), "photo.jpg");
      const res = await fetch(`/api/m/${encodeURIComponent(token)}/photo`, { method: "POST", body: fd });
      const j = (await res.json().catch(() => null)) as PhotoResult | null;
      if (!j) throw new Error("사진을 올리지 못했어요. 잠시 후 다시 시도해 주세요.");
      if (!j.ok) throw new Error(j.error);
      setPhotos((m) => ({ ...m, [part]: { path: j.path, url: j.url } }));
    } catch (e) {
      setPhotoError(e instanceof Error ? e.message : "사진을 올리지 못했어요.");
    } finally {
      setPhotoBusy(null);
    }
  }

  const parts: PublicGuide[] = useMemo(
    () => (mode === "remeasure" ? view.guides.filter((g) => remeasureParts.includes(g.key)) : view.guides),
    [mode, remeasureParts, view.guides],
  );
  const guide = parts[Math.min(partIdx, parts.length - 1)];
  const weightNum = toNum(weight);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [screen, partIdx]);

  // ── 범위 체크 ──
  function check(g: PublicGuide, raw: string): Check {
    const v = toNum(raw ?? "");
    if (raw == null || raw.trim() === "") return { status: "empty" };
    if (!Number.isFinite(v) || v < CM_RANGE[0] || v > CM_RANGE[1]) return { status: "invalid" };
    if (g.core) {
      const [lo, hi] = quickRange(g.key as Part, Number.isFinite(weightNum) ? weightNum : null);
      if (v < lo) return { status: "out", side: "low" };
      if (v > hi) return { status: "out", side: "high" };
    }
    return { status: "ok" };
  }

  /** 범위를 벗어났고 아직 "이 값이 맞아요"를 안 눌렀으면 경고를 띄우고 true */
  function raiseWarn(g: PublicGuide): boolean {
    const raw = vals[g.key] ?? "";
    const c = check(g, raw);
    if (c.status !== "out" || accepted[g.key] === raw) return false;
    if (warnShown[g.key] !== raw) {
      setWarnShown((m) => ({ ...m, [g.key]: raw }));
      setWarnings((m) => inc(m, g.key));
    }
    return true;
  }

  // ── 이동 ──
  const firstPart = () => {
    setPartIdx(0);
    setPartError(null);
    setScreen("part");
  };
  function nextFromBasic() {
    if (!name.trim()) return setBasicError("아이 이름을 적어 주세요.");
    if (!Number.isFinite(weightNum) || weightNum < WEIGHT_RANGE[0] || weightNum > WEIGHT_RANGE[1])
      return setBasicError(`체중을 kg 단위로 적어 주세요 (${WEIGHT_RANGE[0]}~${WEIGHT_RANGE[1]}kg).`);
    setBasicError(null);
    firstPart();
  }
  function goNextPart() {
    setPartError(null);
    setPhotoError(null);
    if (partIdx + 1 < parts.length) setPartIdx(partIdx + 1);
    else setScreen("confirm");
  }
  function nextFromPart(skip = false) {
    if (skip && !guide.core) {
      setVals((m) => ({ ...m, [guide.key]: "" }));
      return goNextPart();
    }
    const c = check(guide, vals[guide.key] ?? "");
    if (c.status === "empty") return setPartError("잰 값을 입력해 주세요.");
    if (c.status === "invalid") return setPartError(`cm 단위로 ${CM_RANGE[0]}~${CM_RANGE[1]} 사이 숫자를 입력해 주세요.`);
    if (raiseWarn(guide)) return;
    goNextPart();
  }
  function acceptValue() {
    const raw = vals[guide.key] ?? "";
    setAccepted((m) => ({ ...m, [guide.key]: raw }));
    setOverrides((m) => inc(m, guide.key));
    goNextPart();
  }
  function retry() {
    setVals((m) => ({ ...m, [guide.key]: "" }));
    setWarnShown((m) => ({ ...m, [guide.key]: "" }));
    setTimeout(() => inputRef.current?.focus(), 0); // 경고 패널이 닫히고 입력칸이 다시 그려진 뒤

  }
  function back() {
    if (screen === "checklist") return setScreen("intro");
    if (screen === "basic") return setScreen(mode === "remeasure" ? "confirm" : "checklist");
    if (screen === "part") {
      setPartError(null);
      if (partIdx > 0) return setPartIdx(partIdx - 1);
      return setScreen(mode === "remeasure" ? "remeasure" : "basic");
    }
    if (screen === "confirm") {
      setPartIdx(parts.length - 1);
      return setScreen("part");
    }
  }
  function editPart(key: string) {
    const i = parts.findIndex((g) => g.key === key);
    if (i < 0) return;
    setPartIdx(i);
    setScreen("part");
  }
  function startRemeasure() {
    setMode("remeasure");
    setVals((m) => ({ ...m, ...Object.fromEntries(remeasureParts.map((k) => [k, ""])) }));
    setAccepted({});
    setWarnShown({});
    firstPart();
  }

  // ── 제출 ──
  async function submit() {
    setSubmitError(null);
    setScreen("submitting");
    const values: Record<string, number> = {};
    for (const g of view.guides) {
      const v = toNum(vals[g.key] ?? "");
      if (Number.isFinite(v)) values[g.key] = Math.round(v * 10) / 10;
    }
    const body: SubmitBody = {
      pet: { name: name.trim(), breed: breed.trim(), sex, coat },
      weightKg: Math.round(weightNum * 10) / 10,
      values,
      meta: { overrides, warnings },
      photos: Object.fromEntries(Object.entries(photos).map(([k, v]) => [k, v.path])),
    };
    try {
      const res = await fetch(`/api/m/${encodeURIComponent(token)}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const j = (await res.json().catch(() => null)) as SubmitResult | null;
      if (!j) throw new Error("제출 중 문제가 생겼어요. 잠시 후 다시 시도해 주세요.");
      if (!j.ok) throw new Error(j.error);
      setResult(j);
      setRemeasureLeft(j.remeasureLeft);
      if (j.next === "remeasure") {
        setRemeasureParts(j.remeasureParts);
        setMessage(j.message);
        setMode("remeasure");
        setScreen("remeasure");
      } else {
        setScreen("done");
      }
    } catch (e) {
      setSubmitError(e instanceof Error ? e.message : "제출하지 못했어요.");
      setScreen("confirm");
    }
  }

  // ── 진행 표시 ──
  const total = parts.length + (mode === "full" ? 3 : 1);
  const stepNo =
    screen === "checklist" ? 1 : screen === "basic" ? 2 : screen === "part" ? (mode === "full" ? 3 : 1) + partIdx : screen === "confirm" ? total : 0;

  // ═════════ 화면 ═════════

  if (screen === "intro") {
    return (
      <section className="flex flex-1 flex-col gap-5 pt-1">
        <PhotoCard src="front" alt="몰럽 옷을 입은 강아지" priority />
        <div>
          <h1 className="text-2xl font-bold leading-snug">
            {view.petName}에게 꼭 맞는 옷,
            <br />
            치수부터 함께 재 볼까요?
          </h1>
          <p className="mt-2 text-[15px] text-ink-soft">
            그림을 보면서 {view.guides.map((g) => g.title).join(" · ")}을 차례로 재 주세요. 5분이면 충분해요.
          </p>
        </div>
        <div className="flex items-center gap-3 rounded-[16px] bg-brand-pink-soft p-5">
          <Ruler className="size-6 shrink-0 text-primary" aria-hidden />
          <p className="text-[15px] leading-relaxed">
            <b className="font-bold">준비물</b> 줄자 (없으면 끈 + 자)
            <br />
            혼자 어려우면 한 분은 간식으로 시선을 끌어 주세요.
          </p>
        </div>
        <BottomBar>
          <Button size="lg" className="w-full" onClick={() => setScreen("checklist")}>
            시작할게요
          </Button>
        </BottomBar>
      </section>
    );
  }

  if (screen === "checklist") {
    return (
      <section className="flex flex-1 flex-col pt-1">
        <TopNav onBack={back} step={stepNo} total={total} />
        <h1 className="mt-3 text-xl font-bold">재기 전에 하나씩 확인해 주세요</h1>
        <p className="mt-1 text-sm text-ink-soft">이 네 가지만 지키면 치수가 훨씬 정확해져요.</p>
        <ul className="mt-5 space-y-3">
          {CHECKLIST.map((c) => {
            const on = !!checked[c.key];
            return (
              <li key={c.key}>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  onClick={() => setChecked((m) => ({ ...m, [c.key]: !on }))}
                  className={cx(
                    "flex w-full items-center gap-4 rounded-[16px] border-2 bg-white p-4 text-left transition-colors",
                    on ? "border-primary" : "border-transparent",
                  )}
                >
                  <span className={cx("flex size-7 shrink-0 items-center justify-center rounded-full border-2", on ? "border-primary bg-primary text-white" : "border-line-strong")}>
                    {on && <Check className="size-4" aria-hidden />}
                  </span>
                  <span>
                    <span className="block text-[16px] font-bold">{c.title}</span>
                    <span className="mt-0.5 block text-sm text-ink-soft">{c.desc}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        <BottomBar>
          <Button size="lg" className="w-full" disabled={!allChecked} onClick={() => setScreen("basic")}>
            {allChecked ? "모두 확인했어요" : `${CHECKLIST.filter((c) => checked[c.key]).length}/${CHECKLIST.length} 확인`}
          </Button>
        </BottomBar>
      </section>
    );
  }

  if (screen === "basic") {
    return (
      <section className="flex flex-1 flex-col pt-1">
        <TopNav onBack={back} step={stepNo} total={total} />
        <h1 className="mt-3 text-xl font-bold">먼저 아이를 소개해 주세요</h1>
        <p className="mt-1 text-sm text-ink-soft">체중은 아이에게 맞는 범위를 확인하는 데 써요.</p>
        <div className="mt-5 space-y-5 rounded-[16px] bg-white p-5">
          <Field label="이름">
            <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoComplete="off" />
          </Field>
          <Field label="견종" hint="잘 모르면 '믹스'라고 적어 주세요">
            <Input value={breed} onChange={(e) => setBreed(e.target.value)} maxLength={40} placeholder="예: 말티즈, 푸들, 믹스" autoComplete="off" />
          </Field>
          <Field label="체중">
            <NumInput unit="kg" value={weight} onChange={(e) => setWeight(e.target.value)} placeholder="예: 4.2" min={WEIGHT_RANGE[0]} max={WEIGHT_RANGE[1]} />
          </Field>
          <div>
            <span className="mb-1.5 block text-sm font-semibold">성별</span>
            <Chips<"m" | "f"> name="성별" value={sex} onChange={setSex} options={[{ value: "m", label: "남아" }, { value: "f", label: "여아" }]} />
          </div>
          <div>
            <span className="mb-1.5 block text-sm font-semibold">털 종류</span>
            <Chips<Coat> name="털 종류" value={coat} onChange={setCoat} options={(Object.keys(COAT_LABEL) as Coat[]).map((c) => ({ value: c, label: COAT_LABEL[c] }))} />
            <span className="mt-1 block text-xs text-muted">이중모: 포메라니안·스피츠처럼 속털이 빽빽한 아이</span>
          </div>
        </div>
        <ErrorText>{basicError}</ErrorText>
        <BottomBar>
          <Button size="lg" className="w-full" onClick={nextFromBasic}>
            다음
          </Button>
        </BottomBar>
      </section>
    );
  }

  if (screen === "part" && guide) {
    const raw = vals[guide.key] ?? "";
    const c = check(guide, raw);
    const showWarn = c.status === "out" && warnShown[guide.key] === raw && accepted[guide.key] !== raw;
    const prev = mode === "remeasure" ? prevVals[guide.key] : undefined;
    const breedTips = tipsFor(view.tips ?? [], breed, guide.key);
    const photo = photos[guide.key];
    return (
      <section className="flex flex-1 flex-col pt-1">
        <TopNav onBack={back} step={stepNo} total={total} />
        {/* 이미지는 남는 세로 공간만 차지 → 설명·주의사항·입력칸이 한 화면에 들어오게 (작은 폰에선 최소 높이까지 줄어듦) */}
        <div className="relative mt-3 flex min-h-32 max-h-[46dvh] flex-[1_1_0] items-center justify-center overflow-hidden rounded-[16px] bg-[#FAE7ED]">
          {guide.image ? (
            // eslint-disable-next-line @next/next/no-img-element -- 관리자가 지정한 경로/URL 그대로 표시
            <img src={guide.image} alt={`${guide.title} 재는 위치`} className="absolute inset-0 h-full w-full object-contain p-2" />
          ) : (
            <Ruler className="size-16 text-primary/50" aria-hidden />
          )}
        </div>
        <div className="mt-4">
          <h1 className="text-2xl font-bold">{guide.title}</h1>
          <p className="mt-1.5 text-[16px] leading-relaxed">{guide.description}</p>
          {guide.mistakes.length > 0 && (
            <ul className="mt-3 space-y-1.5 rounded-xl bg-brand-butter/60 px-4 py-3 text-[14px] leading-relaxed">
              {guide.mistakes.map((m) => (
                <li key={m} className="flex gap-2">
                  <span aria-hidden>⚠︎</span>
                  {m}
                </li>
              ))}
            </ul>
          )}
          {breedTips.length > 0 && (
            <div className="mt-3 rounded-xl bg-brand-pink-soft px-4 py-3 text-[14px] leading-relaxed">
              <p className="flex items-center gap-1.5 font-bold">
                <Sparkles className="size-4 text-primary" aria-hidden />
                {breed.trim()} 맞춤 팁
              </p>
              <ul className="mt-1 space-y-1">
                {breedTips.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="mt-3 flex items-center gap-3">
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void uploadPhoto(guide.key, f);
              }}
            />
            {photo?.url && (
              // eslint-disable-next-line @next/next/no-img-element -- 서명 URL 미리보기
              <img src={photo.url} alt={`${guide.title} 측정 사진`} className="size-12 rounded-lg object-cover" />
            )}
            <button
              type="button"
              disabled={photoBusy === guide.key}
              onClick={() => fileRef.current?.click()}
              className="inline-flex h-10 items-center gap-1.5 rounded-full border border-primary/30 bg-white px-4 text-sm font-semibold text-ink disabled:opacity-50"
            >
              {photoBusy === guide.key ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Camera className="size-4 text-primary" aria-hidden />}
              {photo ? "사진 다시 올리기" : "재는 모습 사진 올리기 (선택)"}
            </button>
          </div>
          {photoError && <p className="mt-1 text-xs font-medium text-bad">{photoError}</p>}
          {guide.video && (
            <a href={guide.video} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-primary underline-offset-2 hover:underline">
              <PlayCircle className="size-4" aria-hidden />
              영상으로 보기
            </a>
          )}
        </div>

        <BottomBar>
          {showWarn ? (
            <div className="rounded-[16px] border border-warn/40 bg-white p-4" role="alert">
              <p className="flex items-center gap-2 font-bold text-ink">
                <AlertTriangle className="size-5 text-warn" aria-hidden />
                다시 한번 재 주세요
              </p>
              <p className="mt-1 text-sm text-ink-soft">
                {raw}cm는 {name || "아이"} 체중에 비해 {c.side === "low" ? "조금 작게" : "조금 크게"} 나온 것 같아요. 이것만 확인해 주세요.
              </p>
              <ul className="mt-2 space-y-1 text-sm">
                {[...guide.mistakes, "네 발로 선 자세인지, 줄자가 꼬이거나 조이지 않았는지"].map((m) => (
                  <li key={m}>· {m}</li>
                ))}
              </ul>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Button variant="secondary" size="lg" className="px-2" onClick={retry}>
                  다시 잴게요
                </Button>
                <Button size="lg" className="px-2" onClick={acceptValue}>
                  이 값이 맞아요
                </Button>
              </div>
            </div>
          ) : (
            <>
              <label className="block">
                <span className="mb-1.5 flex items-baseline justify-between text-sm font-semibold">
                  {guide.title} {guide.core ? "" : "(선택)"}
                  {prev != null && <span className="text-xs font-normal text-muted">지난번 {prev}cm</span>}
                </span>
                <NumInput
                  ref={inputRef}
                  value={raw}
                  placeholder="0.0"
                  className="h-16 text-2xl"
                  min={CM_RANGE[0]}
                  max={CM_RANGE[1]}
                  enterKeyHint="next"
                  onChange={(e) => {
                    setPartError(null);
                    setVals((m) => ({ ...m, [guide.key]: e.target.value }));
                  }}
                  onBlur={() => raiseWarn(guide)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") nextFromPart();
                  }}
                />
              </label>
              <ErrorText>{partError}</ErrorText>
              <div className="mt-3 flex gap-2">
                {!guide.core && (
                  <Button variant="secondary" size="lg" className="shrink-0" onClick={() => nextFromPart(true)}>
                    건너뛰기
                  </Button>
                )}
                <Button size="lg" className="flex-1" onClick={() => nextFromPart()}>
                  {partIdx + 1 < parts.length ? "다음 부위" : "다 쟀어요"}
                </Button>
              </div>
            </>
          )}
        </BottomBar>
      </section>
    );
  }

  if (screen === "confirm" || screen === "submitting") {
    const busy = screen === "submitting";
    return (
      <section className="flex flex-1 flex-col pt-1">
        <TopNav onBack={busy ? undefined : back} step={stepNo || total} total={total} />
        <h1 className="mt-3 text-xl font-bold">입력한 내용을 확인해 주세요</h1>
        <div className="mt-4 divide-y divide-line rounded-[16px] bg-white px-5">
          <Row label="아이" value={[name, breed, weight && `${weight}kg`].filter(Boolean).join(" · ")} onEdit={busy ? undefined : () => setScreen("basic")} />
          {view.guides.map((g) => {
            const v = vals[g.key];
            if (!g.core && !v) return null;
            const changed = mode === "remeasure" && remeasureParts.includes(g.key);
            return (
              <Row
                key={g.key}
                label={g.title}
                value={v ? `${v}cm` : "-"}
                badge={changed ? "다시 잼" : accepted[g.key] === v && v ? "확인함" : undefined}
                onEdit={busy || (mode === "remeasure" && !changed) ? undefined : () => editPart(g.key)}
              />
            );
          })}
        </div>

        <ErrorText>{submitError}</ErrorText>
        <BottomBar>
          <Button size="lg" className="w-full" onClick={submit} disabled={busy}>
            {busy ? (
              <>
                <Loader2 className="size-5 animate-spin" aria-hidden />
                치수를 확인하고 있어요…
              </>
            ) : (
              "제출하기"
            )}
          </Button>
          {busy && <p className="mt-2 text-center text-xs text-muted">최대 30초 정도 걸릴 수 있어요. 창을 닫지 말아 주세요.</p>}
        </BottomBar>
      </section>
    );
  }

  if (screen === "remeasure") {
    return (
      <section className="flex flex-1 flex-col gap-5 pt-1">
        <div className="rounded-[16px] bg-brand-pink-soft p-5">
          <h1 className="text-xl font-bold">한 번만 더 재 주시겠어요?</h1>
          <p className="mt-2 text-[15px] leading-relaxed text-ink-soft">
            {view.petName}에게 더 꼭 맞게 만들 수 있도록 아래 부위만 다시 재 주세요. 나머지 값은 그대로 둘게요.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {remeasureParts.map((k) => (
              <span key={k} className="rounded-full border border-primary/30 bg-white px-4 py-1.5 text-sm font-semibold">
                {view.guides.find((g) => g.key === k)?.title ?? PART_LABEL[k as Part] ?? k}
              </span>
            ))}
          </div>
        </div>
        {message && (
          <div className="whitespace-pre-line rounded-[16px] bg-white p-5 text-[15px] leading-relaxed">{message}</div>
        )}
        <BottomBar>
          <Button size="lg" className="w-full" onClick={startRemeasure}>
            다시 재기 시작
          </Button>
        </BottomBar>
      </section>
    );
  }

  // done / thanks
  const stillOff = result?.grade === "remeasure" && remeasureLeft <= 0;
  return (
    <StatusScreen
      icon="heart"
      photo
      title={screen === "thanks" ? "이미 치수를 보내 주셨어요" : "고마워요! 치수를 잘 받았어요"}
      desc={
        stillOff ? (
          <>몇 가지 값이 평소 범위와 조금 달라요. 몰럽에서 직접 확인하고 연락드릴게요.</>
        ) : (
          <>
            몰럽에서 {view.petName}의 치수를 확인한 뒤
            <br />
            옷 제작을 시작할게요.
          </>
        )
      }
    >
      <Hearts className="mx-auto mt-5 h-5 w-10 opacity-70" />
      {view.fitting?.enabled && (
        <div className="mt-6">
          <FitPreview endpoint={`/api/m/${encodeURIComponent(token)}/fit`} fabrics={view.fitting.fabrics} left={view.fitting.left} petName={view.petName} />
        </div>
      )}
    </StatusScreen>
  );
}

// ───────── 작은 부품 ─────────

function TopNav({ onBack, step, total }: { onBack?: () => void; step: number; total: number }) {
  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        onClick={onBack}
        disabled={!onBack}
        aria-label="이전"
        className="flex size-10 shrink-0 items-center justify-center rounded-full bg-white text-ink disabled:opacity-30"
      >
        <ChevronLeft className="size-5" aria-hidden />
      </button>
      <div className="flex flex-1 gap-1" aria-label={`${total}단계 중 ${step}단계`}>
        {Array.from({ length: total }, (_, i) => (
          <span key={i} className={cx("h-1.5 flex-1 rounded-full", i < step ? "bg-primary" : "bg-brand-pink")} />
        ))}
      </div>
      <span className="w-10 text-right text-xs font-semibold text-muted">
        {step}/{total}
      </span>
    </div>
  );
}

/** 엄지로 누르기 쉽게 화면 아래에 붙는 영역 */
function BottomBar({ children }: { children: ReactNode }) {
  return <div className="sticky bottom-0 -mx-4 mt-auto bg-gradient-to-t from-bg via-bg to-bg/0 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-5">{children}</div>;
}

function Row({ label, value, badge, onEdit }: { label: string; value: string; badge?: string; onEdit?: () => void }) {
  return (
    <div className="flex min-h-14 items-center gap-3 py-3">
      <span className="w-20 shrink-0 text-sm text-ink-soft">{label}</span>
      <span className="flex-1 text-[16px] font-semibold">
        {value}
        {badge && <span className="ml-2 rounded-full bg-brand-butter px-2 py-0.5 text-xs font-semibold">{badge}</span>}
      </span>
      {onEdit && (
        <button type="button" onClick={onEdit} className="h-9 rounded-full px-3 text-sm font-semibold text-primary hover:bg-brand-pink-soft">
          수정
        </button>
      )}
    </div>
  );
}

