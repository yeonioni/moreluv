import type { Metadata } from "next";
import Image from "next/image";
import { redirect } from "next/navigation";
import { getStaff } from "@/lib/server/session";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "로그인" };

export default async function LoginPage() {
  if (await getStaff()) redirect("/orders");
  return (
    <main className="studio flex flex-1 items-center justify-center px-6 py-12">
      <div className="w-full max-w-xs">
        <Image src="/brand/logo.png" alt="more luv" width={128} height={72} priority />
        <h1 className="mt-8 text-xl font-semibold tracking-tight">패턴 스튜디오에 로그인</h1>
        <p className="mb-8 mt-1 text-[13px] text-muted">작업 기록에 이름이 남아요.</p>
        <LoginForm />
      </div>
    </main>
  );
}
