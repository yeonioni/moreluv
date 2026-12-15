"use server";
import { redirect } from "next/navigation";
import { checkPassword, clearStaffCookie, setStaffCookie } from "@/lib/server/session";

export async function login(_: unknown, form: FormData): Promise<{ error?: string }> {
  const name = String(form.get("name") ?? "").trim();
  const password = String(form.get("password") ?? "");
  if (!name) return { error: "이름을 입력해 주세요." };
  if (!checkPassword(password)) return { error: "비밀번호가 맞지 않습니다." };
  await setStaffCookie(name.slice(0, 20));
  redirect("/orders");
}

export async function logout() {
  await clearStaffCookie();
  redirect("/login");
}
