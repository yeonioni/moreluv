"use client";
import { useState, useTransition } from "react";
import { Check, Copy, RefreshCw } from "lucide-react";
import { Button, Chips, cx, ErrorText, Field, Input, Section, StatusDot } from "@/components/ui";
import { FIT_LABEL, STATUS_LABEL, type Fitting, type OrderStatus } from "@/lib/types";
import { linkCopiedAction, renewLinkAction, saveFittingAction, setStatusAction } from "../actions";

export function LinkBox({ orderId, url, message, expiresAt, submittedAt }: { orderId: string; url: string; message: string; expiresAt: string | null; submittedAt: string | null }) {
  const [copied, setCopied] = useState<"msg" | "url" | null>(null);
  const [pending, start] = useTransition();
  const expired = expiresAt ? new Date(expiresAt) < new Date() : false;
  const doCopy = (kind: "msg" | "url") => {
    void navigator.clipboard.writeText(kind === "msg" ? message : url);
    setCopied(kind);
    setTimeout(() => setCopied(null), 1500);
    void linkCopiedAction(orderId);
  };
  return (
    <Section title="보호자 측정 링크" right={submittedAt ? <StatusDot tone="ok">입력 완료</StatusDot> : <StatusDot tone="warn">대기 중</StatusDot>}>
      <p className="mb-4 break-all rounded-lg bg-subtle px-3 py-2 font-mono text-xs text-ink-soft">{url}</p>
      <div className="flex flex-col gap-2">
        <Button size="sm" onClick={() => doCopy("msg")}>
          {copied === "msg" ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
          {copied === "msg" ? "복사됨" : "카톡 안내문 복사"}
        </Button>
        <div className="flex gap-2">
          <Button size="sm" variant="secondary" className="flex-1" onClick={() => doCopy("url")}>
            {copied === "url" ? "복사됨" : "링크만 복사"}
          </Button>
          <Button size="sm" variant="ghost" disabled={pending} onClick={() => start(() => renewLinkAction(orderId).then(() => {}))}>
            <RefreshCw className="size-4" aria-hidden />
            재발급
          </Button>
        </div>
      </div>
      <p className={cx("mt-3 text-xs", expired ? "font-semibold text-bad" : "text-muted")}>
        {submittedAt
          ? `입력 ${new Date(submittedAt).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}`
          : expired
            ? "링크가 만료됐어요 — 재발급하세요"
            : `${expiresAt ? new Date(expiresAt).toLocaleDateString("ko-KR") : "-"}까지 유효`}
      </p>
    </Section>
  );
}

export function StatusPanel({ orderId, status }: { orderId: string; status: OrderStatus }) {
  const [pending, start] = useTransition();
  const next: Partial<Record<OrderStatus, OrderStatus>> = { printed: "made" };
  const n = next[status];
  return (
    <div className="flex flex-wrap gap-2">
      {n && (
        <Button size="sm" variant="secondary" disabled={pending} onClick={() => start(() => setStatusAction(orderId, n).then(() => {}))}>
          {STATUS_LABEL[n]}로 표시
        </Button>
      )}
      {status !== "canceled" && status !== "fitted" && (
        <Button size="sm" variant="ghost" disabled={pending} onClick={() => confirmCancel() && start(() => setStatusAction(orderId, "canceled").then(() => {}))}>
          주문 취소
        </Button>
      )}
    </div>
  );
}
function confirmCancel() {
  return typeof window !== "undefined" && window.confirm("이 주문을 취소할까요?");
}

export function FittingPanel({ orderId, fittings }: { orderId: string; fittings: Fitting[] }) {
  const last = fittings[fittings.length - 1];
  const [result, setResult] = useState<Fitting["result"]>(last?.result ?? null);
  const [parts, setParts] = useState(last?.fix_parts.map((p) => `${p.part}${p.amount_cm ? ` ${p.amount_cm}` : ""}`).join(", ") ?? "");
  const [returned, setReturned] = useState(last?.returned ?? false);
  const [reason, setReason] = useState<"size" | "other" | null>(last?.return_reason ?? null);
  const [note, setNote] = useState(last?.note ?? "");
  const [msg, setMsg] = useState<string>();
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  return (
    <Section title="피팅·판매 결과">
      <div className="space-y-6">
        <Field label="착용 적합">
          <Chips value={result} onChange={setResult} options={(Object.keys(FIT_LABEL) as (keyof typeof FIT_LABEL)[]).map((k) => ({ value: k, label: FIT_LABEL[k] }))} />
        </Field>
        {result && result !== "pass" && (
          <Field label="수정 부위·수정량" hint="예: 목둘레 +1, 등길이 -2">
            <Input value={parts} onChange={(e) => setParts(e.target.value)} />
          </Field>
        )}
        <Field label="교환·반품">
          <Chips
            value={returned ? reason ?? "other" : null}
            onChange={(v) => {
              setReturned(!!v);
              setReason(v);
            }}
            options={[
              { value: "size", label: "반품 — 사이즈" },
              { value: "other", label: "반품 — 기타" },
            ]}
          />
        </Field>
        <Field label="메모">
          <Input value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <ErrorText>{error}</ErrorText>
        <Button
          variant="secondary"
          className="w-full"
          disabled={pending || !result}
          onClick={() =>
            start(async () => {
              setError(undefined);
              const fixParts = parts
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean)
                .map((s) => {
                  const m = s.match(/^(.*?)\s*([+-]?\d+(?:\.\d+)?)$/);
                  return m ? { part: m[1], amount_cm: Number(m[2]) } : { part: s };
                });
              const r = await saveFittingAction(orderId, { result, fixParts: result === "pass" ? [] : fixParts, returned, returnReason: reason, note });
              if (r.error) setError(r.error);
              else setMsg("저장했어요. 통과·부분 수정이면 견종 DB에 치수가 쌓입니다.");
            })
          }
        >
          결과 저장
        </Button>
        {msg && <p className="text-[13px] text-ok">{msg}</p>}
      </div>
    </Section>
  );
}

