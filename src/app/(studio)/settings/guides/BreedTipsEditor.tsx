"use client";
import { useState, useTransition } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button, cx, ErrorText, Input, Select } from "@/components/ui";
import { deleteBreedTip, saveBreedTip, type TipInput } from "./actions";

export type TipRow = { id: string; breed_name: string; part_key: string; tip: string; sort_order: number; is_active: boolean };

// 1-1 견종별 팁 — 보호자가 고른 견종에 맞는 팁만 해당 부위 화면에 나온다
export function BreedTipsEditor({ tips, parts }: { tips: TipRow[]; parts: { key: string; title: string }[] }) {
  const [draft, setDraft] = useState<TipInput>({ breed_name: "", part_key: parts[0]?.key ?? "neck", tip: "", sort_order: 0, is_active: true });
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const partTitle = (k: string) => parts.find((p) => p.key === k)?.title ?? k;
  const run = (f: () => Promise<{ error?: string }>, after?: () => void) =>
    start(async () => {
      setError(undefined);
      const r = await f();
      if (r.error) setError(r.error);
      else after?.();
    });
  const breeds = [...new Set(tips.map((t) => t.breed_name))];

  return (
    <div>
      <div className="-mx-2 overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead>
            <tr className="text-left text-xs text-muted">
              <th className="w-32 px-2 pb-2 font-medium">견종</th>
              <th className="w-28 px-2 pb-2 font-medium">부위</th>
              <th className="px-2 pb-2 font-medium">팁</th>
              <th className="w-20 px-2 pb-2 font-medium">표시</th>
              <th className="w-12 px-2 pb-2" />
            </tr>
          </thead>
          <tbody>
            {tips.map((t) => (
              <tr key={t.id} className={cx("border-t border-line transition-colors hover:bg-subtle", !t.is_active && "opacity-50")}>
                <td className="px-2 py-3 font-medium">{t.breed_name}</td>
                <td className="px-2 py-3 text-ink-soft">{partTitle(t.part_key)}</td>
                <td className="px-2 py-3 text-ink-soft">{t.tip}</td>
                <td className="px-2 py-3">
                  <input
                    type="checkbox"
                    checked={t.is_active}
                    disabled={pending}
                    aria-label="보호자 화면에 표시"
                    onChange={(e) => run(() => saveBreedTip({ ...t, is_active: e.target.checked }))}
                    className="size-4 accent-[var(--color-primary)]"
                  />
                </td>
                <td className="px-2 py-3 text-right">
                  <Button size="sm" variant="ghost" disabled={pending} aria-label="삭제" onClick={() => confirm(`${t.breed_name} 팁을 삭제할까요?`) && run(() => deleteBreedTip(t.id))}>
                    <Trash2 className="size-4" aria-hidden />
                  </Button>
                </td>
              </tr>
            ))}
            <tr className="border-t border-line">
              <td className="px-2 py-3 align-top">
                <Input list="tip-breeds" value={draft.breed_name} onChange={(e) => setDraft({ ...draft, breed_name: e.target.value })} placeholder="예: 닥스훈트" aria-label="견종" />
                <datalist id="tip-breeds">
                  {breeds.map((b) => (
                    <option key={b} value={b} />
                  ))}
                </datalist>
              </td>
              <td className="px-2 py-3 align-top">
                <Select value={draft.part_key} onChange={(e) => setDraft({ ...draft, part_key: e.target.value })} aria-label="부위">
                  {parts.map((p) => (
                    <option key={p.key} value={p.key}>
                      {p.title}
                    </option>
                  ))}
                </Select>
              </td>
              <td className="px-2 py-3 align-top" colSpan={2}>
                <Input value={draft.tip} onChange={(e) => setDraft({ ...draft, tip: e.target.value })} placeholder="예: 등이 길어요 — 꼬리 시작점을 먼저 손으로 찾고 재 주세요" aria-label="팁" />
              </td>
              <td className="px-2 py-3 text-right align-top">
                <Button size="sm" disabled={pending} aria-label="팁 추가" onClick={() => run(() => saveBreedTip(draft), () => setDraft({ ...draft, tip: "" }))}>
                  <Plus className="size-4" aria-hidden />
                </Button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
