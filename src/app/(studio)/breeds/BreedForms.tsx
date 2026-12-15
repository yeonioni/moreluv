"use client";
import { useActionState, useState, useTransition } from "react";
import { Database, Plus, Trash2 } from "lucide-react";
import { Button, ErrorText, Field, Input, NumInput, Select } from "@/components/ui";
import type { Breed } from "@/lib/types";
import { addBreed, addMeasurement, deleteBreed, deleteMeasurement, deleteSeed, insertSeed, updateBreed, type ActionState } from "./actions";

export function OkText({ children }: { children?: string }) {
  if (!children) return null;
  return (
    <p className="mt-2 text-[13px] font-medium text-ok" role="status">
      {children}
    </p>
  );
}

const COAT_OPTIONS = (
  <>
    <option value="">선택 안 함</option>
    <option value="short">단모</option>
    <option value="long">장모</option>
    <option value="double">이중모</option>
  </>
);

function BreedFields({ breed }: { breed?: Breed }) {
  return (
    <>
      <Field label="한글명 *">
        <Input name="name_ko" required defaultValue={breed?.name_ko} placeholder="예: 말티즈" />
      </Field>
      <Field label="영문명">
        <Input name="name_en" defaultValue={breed?.name_en ?? ""} placeholder="Maltese" />
      </Field>
      <Field label="체형 유형">
        <Input name="body_type" defaultValue={breed?.body_type ?? ""} placeholder="예: 장허리, 통가슴" />
      </Field>
      <Field label="기본 모질">
        <Select name="default_coat" defaultValue={breed?.default_coat ?? ""}>
          {COAT_OPTIONS}
        </Select>
      </Field>
    </>
  );
}

export function AddBreedForm() {
  const [state, action, pending] = useActionState(addBreed, {} as ActionState);
  return (
    <form action={action} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <BreedFields />
      </div>
      <Button type="submit" disabled={pending}>
        <Plus className="size-4" aria-hidden />
        {pending ? "추가 중…" : "견종 추가"}
      </Button>
      <ErrorText>{state.error}</ErrorText>
      <OkText>{state.ok}</OkText>
    </form>
  );
}

export function EditBreedForm({ breed }: { breed: Breed }) {
  const [state, action, pending] = useActionState(updateBreed.bind(null, breed.id), {} as ActionState);
  const [delState, delAction, delPending] = useActionState(deleteBreed.bind(null, breed.id), {} as ActionState);
  return (
    <div className="max-w-2xl">
      <form action={action} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <BreedFields breed={breed} />
        </div>
        <Button type="submit" variant="secondary" disabled={pending}>
          {pending ? "저장 중…" : "견종 정보 저장"}
        </Button>
        <ErrorText>{state.error}</ErrorText>
        <OkText>{state.ok}</OkText>
      </form>
      <form
        action={delAction}
        className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-line pt-6"
        onSubmit={(e) => {
          if (!confirm(`'${breed.name_ko}' 견종과 실측 데이터를 모두 삭제할까요?`)) e.preventDefault();
        }}
      >
        <div>
          <p className="text-sm font-medium">견종 삭제</p>
          <p className="mt-1 text-[13px] text-muted">이 견종의 실측 데이터도 함께 지워집니다.</p>
          <ErrorText>{delState.error}</ErrorText>
        </div>
        <Button type="submit" variant="danger" size="sm" disabled={delPending}>
          <Trash2 className="size-4" aria-hidden />
          {delPending ? "삭제 중…" : "견종 삭제"}
        </Button>
      </form>
    </div>
  );
}

export function AddMeasurementForm({ breedId, defaultCoat }: { breedId: string; defaultCoat: Breed["default_coat"] }) {
  const [state, action, pending] = useActionState(addMeasurement.bind(null, breedId), {} as ActionState);
  return (
    <form action={action}>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Field label="체중 *">
          <NumInput name="weight_kg" unit="kg" required />
        </Field>
        <Field label="목둘레 *">
          <NumInput name="neck_cm" required />
        </Field>
        <Field label="가슴둘레 *">
          <NumInput name="chest_cm" required />
        </Field>
        <Field label="등길이 *">
          <NumInput name="back_cm" required />
        </Field>
        <Field label="성별">
          <Select name="sex" defaultValue="">
            <option value="">모름</option>
            <option value="m">수컷</option>
            <option value="f">암컷</option>
          </Select>
        </Field>
        <Field label="모질">
          <Select name="coat" defaultValue={defaultCoat ?? ""}>
            {COAT_OPTIONS}
          </Select>
        </Field>
        <Field label="출처">
          <Select name="source" defaultValue="consult">
            <option value="consult">자사몰 상담</option>
            <option value="fitting">피팅 완료</option>
            <option value="external">외부 자료</option>
          </Select>
        </Field>
        <div className="flex items-end">
          <Button type="submit" className="h-10 w-full" disabled={pending}>
            <Plus className="size-4" aria-hidden />
            {pending ? "저장 중…" : "실측 추가"}
          </Button>
        </div>
      </div>
      <ErrorText>{state.error}</ErrorText>
      <OkText>{state.ok}</OkText>
    </form>
  );
}

export function SeedButtons({ seedCount }: { seedCount: number }) {
  const [msg, setMsg] = useState<ActionState>({});
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<ActionState>) => start(async () => setMsg(await fn()));
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" disabled={pending} onClick={() => run(insertSeed)}>
          <Database className="size-4" aria-hidden />
          개발용 시드 데이터 넣기
        </Button>
        <Button
          variant="danger"
          size="sm"
          disabled={pending || seedCount === 0}
          onClick={() => {
            if (confirm(`개발용 시드 데이터 ${seedCount}건을 삭제할까요? (실제 데이터는 그대로 둡니다)`)) run(deleteSeed);
          }}
        >
          <Trash2 className="size-4" aria-hidden />
          시드 데이터 삭제
        </Button>
      </div>
      <ErrorText>{msg.error}</ErrorText>
      <OkText>{msg.ok}</OkText>
    </div>
  );
}

export function DeleteRowButton({ id, breedId, label }: { id: string; breedId: string; label: string }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => {
        if (confirm(`${label} 데이터를 삭제할까요?`)) start(() => deleteMeasurement(id, breedId));
      }}
      className="inline-flex size-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-bad/5 hover:text-bad disabled:cursor-not-allowed disabled:opacity-40"
      title="이 행 삭제"
      aria-label="이 행 삭제"
    >
      <Trash2 className="size-4" aria-hidden />
    </button>
  );
}
