"use client";
import { useState, useTransition } from "react";
import { ImageOff, Plus } from "lucide-react";
import { Button, ErrorText, Field, Input, Section, StatusDot, Textarea, cx } from "@/components/ui";
import type { MeasureGuide } from "@/lib/types";
import { saveGuide, type GuideInput } from "./actions";

export type EditorGuide = MeasureGuide & { saved: boolean };

const CORE = ["neck", "chest", "back"];
const BUILTIN_IMAGES = ["/guides/neck.svg", "/guides/chest.svg", "/guides/back.svg"];

const toInput = (g: EditorGuide): GuideInput => ({
  part_key: g.part_key,
  title: g.title,
  description: g.description,
  mistakes: (g.mistakes ?? []).join("\n"),
  image_path: g.image_path ?? "",
  video_url: g.video_url ?? "",
  sort_order: g.sort_order,
  is_active: g.is_active,
});

export function GuideEditor({ initial }: { initial: EditorGuide[] }) {
  const [drafts, setDrafts] = useState<number[]>([]); // 새 부위 카드 (임시 id)
  const nextOrder = Math.max(0, ...initial.map((g) => g.sort_order)) + 1;
  return (
    <div>
      {initial.map((g) => (
        <GuideCard key={g.id} guide={g} isNew={false} />
      ))}
      {drafts.map((id, i) => (
        <GuideCard
          key={id}
          isNew
          guide={{ id: `new-${id}`, part_key: "", title: "", description: "", mistakes: [], image_path: null, video_url: null, sort_order: nextOrder + i, is_active: true, saved: false }}
          onCancel={() => setDrafts((d) => d.filter((x) => x !== id))}
        />
      ))}
      <div className="border-t border-line pt-8">
        <Button variant="secondary" onClick={() => setDrafts((d) => [...d, Date.now()])}>
          <Plus className="size-4" aria-hidden />
          부위 추가
        </Button>
      </div>
      <datalist id="guide-images">
        {BUILTIN_IMAGES.map((p) => (
          <option key={p} value={p} />
        ))}
      </datalist>
    </div>
  );
}

function GuideCard({ guide, isNew, onCancel }: { guide: EditorGuide; isNew: boolean; onCancel?: () => void }) {
  const [f, setF] = useState<GuideInput>(() => toInput(guide));
  const [created, setCreated] = useState(false); // 새 부위를 저장한 뒤엔 일반 수정 모드
  const [msg, setMsg] = useState<{ ok?: boolean; error?: string } | null>(null);
  const [pending, start] = useTransition();
  const [imgBroken, setImgBroken] = useState<string | null>(null);
  const core = CORE.includes(guide.part_key);
  const newMode = isNew && !created;
  const set = <K extends keyof GuideInput>(k: K, v: GuideInput[K]) => {
    setMsg(null);
    setF((x) => ({ ...x, [k]: v }));
  };

  function onSave() {
    start(async () => {
      const r = await saveGuide(f, newMode);
      setMsg(r);
      // 새 부위는 저장되면 목록(서버 새로고침)에 나타나므로 임시 카드는 닫는다
      if (r.ok && newMode) {
        setCreated(true);
        onCancel?.();
      }
    });
  }

  const img = f.image_path.trim();
  const previewable = img.startsWith("/") || /^https?:\/\//i.test(img);

  return (
    <Section
      className={cx(!f.is_active && !core && "opacity-60")}
      title={
        <span className="flex flex-wrap items-center gap-2">
          {f.title || "새 부위"}
          {!newMode && <code className="rounded-md bg-subtle px-2 py-0.5 font-mono text-xs font-normal text-ink-soft">{f.part_key}</code>}
          {core && <span className="text-xs font-normal text-muted">필수</span>}
        </span>
      }
      right={
        <>
          {!guide.saved && !isNew && <StatusDot tone="warn">기본값 · 저장 안 됨</StatusDot>}
          {!f.is_active && <StatusDot tone="gray">{core ? "비활성 (기본으로 표시됨)" : "비활성"}</StatusDot>}
        </>
      }
    >
      <div className="grid gap-8 md:grid-cols-[minmax(0,1fr)_240px]">
        <div className="space-y-4">
          {newMode && (
            <Field label="부위 키 (영문)" hint="영문 소문자·숫자·_ · 저장 후 변경 불가 · 예: waist, leg_front">
              <Input value={f.part_key} onChange={(e) => set("part_key", e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""))} placeholder="waist" />
            </Field>
          )}
          <div className="grid gap-4 sm:grid-cols-[1fr_120px]">
            <Field label="부위 이름">
              <Input value={f.title} onChange={(e) => set("title", e.target.value)} maxLength={40} placeholder="허리둘레" />
            </Field>
            <Field label="순서">
              <Input type="number" inputMode="numeric" value={f.sort_order} onChange={(e) => set("sort_order", Number(e.target.value))} className="tabular-nums" />
            </Field>
          </div>
          <Field label="측정 위치 설명" hint="그림 바로 아래 표시 · 1~2문장">
            <Textarea rows={2} value={f.description} onChange={(e) => set("description", e.target.value)} maxLength={500} />
          </Field>
          <Field label="흔한 실수 (한 줄에 하나)" hint="앞의 2개까지 표시 · 범위를 벗어나면 '다시 볼 포인트'로도 표시">
            <Textarea rows={3} value={f.mistakes} onChange={(e) => set("mistakes", e.target.value)} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="그림 경로" hint="public 경로 또는 https:// 주소">
              <Input value={f.image_path} onChange={(e) => set("image_path", e.target.value)} list="guide-images" placeholder="/guides/neck.svg" />
            </Field>
            <Field label="영상 주소 (선택)" hint="'영상으로 보기' 링크로 표시">
              <Input value={f.video_url} onChange={(e) => set("video_url", e.target.value)} placeholder="https://" />
            </Field>
          </div>
          <label className="flex h-8 cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-primary" checked={f.is_active} onChange={(e) => set("is_active", e.target.checked)} />
            보호자 화면에 표시
          </label>
        </div>

        <div>
          <span className="mb-2 block text-xs text-muted">보호자 화면 미리보기</span>
          <div className="flex aspect-[4/3] items-center justify-center overflow-hidden rounded-xl border border-line bg-surface">
            {previewable && imgBroken !== img ? (
              // eslint-disable-next-line @next/next/no-img-element -- 임의 경로·외부 URL 미리보기
              <img src={img} alt={`${f.title} 가이드 그림`} className="size-full object-contain p-2" onError={() => setImgBroken(img)} />
            ) : (
              <span className="flex flex-col items-center gap-2 text-xs text-muted">
                <ImageOff className="size-6" aria-hidden />
                {img ? "그림을 불러올 수 없어요" : "그림 없음"}
              </span>
            )}
          </div>
          <div className="mt-4 text-[13px] leading-relaxed">
            <p className="font-semibold">{f.title || <span className="text-muted">부위 이름</span>}</p>
            <p className="mt-1 text-ink-soft">{f.description || <span className="text-muted">측정 위치 설명</span>}</p>
            {f.mistakes
              .split("\n")
              .map((s) => s.trim())
              .filter(Boolean)
              .slice(0, 2)
              .map((m) => (
                <p key={m} className="mt-1 text-xs text-muted">
                  ⚠︎ {m}
                </p>
              ))}
          </div>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-2">
        <Button onClick={onSave} disabled={pending}>
          {pending ? "저장 중…" : newMode ? "부위 추가" : "저장"}
        </Button>
        {newMode && onCancel && (
          <Button variant="ghost" onClick={onCancel} disabled={pending}>
            취소
          </Button>
        )}
        {msg?.ok && (
          <span className="ml-2 text-[13px] font-medium text-ok" role="status">
            저장했습니다
          </span>
        )}
      </div>
      <ErrorText>{msg?.error}</ErrorText>
    </Section>
  );
}
