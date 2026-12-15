"use client";
import { useActionState } from "react";
import { Button, ErrorText, Field, Input } from "@/components/ui";
import { login } from "./actions";

export function LoginForm() {
  const [state, action, pending] = useActionState(login, {});
  return (
    <form action={action} className="space-y-4">
      <Field label="이름">
        <Input name="name" autoComplete="username" placeholder="예: 최유림" required autoFocus />
      </Field>
      <Field label="비밀번호">
        <Input name="password" type="password" autoComplete="current-password" required />
      </Field>
      <ErrorText>{state.error}</ErrorText>
      <Button type="submit" size="lg" className="mt-2 w-full" disabled={pending}>
        {pending ? "확인 중…" : "로그인"}
      </Button>
    </form>
  );
}
