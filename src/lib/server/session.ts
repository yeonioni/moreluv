import "server-only";
import { createHmac, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

// 내부 작업자 세션: 이름을 서명된 쿠키에 담는다. 작업 로그·이력에 이 이름이 남는다.
const COOKIE = "mlv_staff";
const MAX_AGE = 60 * 60 * 24 * 14; // 14일 (작업대 태블릿에서 계속 쓰므로 길게)

type Payload = { name: string; iat: number };

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s) throw new Error("SESSION_SECRET 환경변수가 설정되지 않았습니다.");
  return s;
}
const mac = (body: string) => createHmac("sha256", secret()).update(body).digest("base64url");

function verify(token: string | undefined): Payload | null {
  if (!token) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const a = Buffer.from(sig);
  const b = Buffer.from(mac(body));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as Payload;
    if (!p.name || Date.now() - p.iat > MAX_AGE * 1000) return null;
    return p;
  } catch {
    return null;
  }
}

export async function setStaffCookie(name: string) {
  const body = Buffer.from(JSON.stringify({ name, iat: Date.now() })).toString("base64url");
  (await cookies()).set(COOKIE, `${body}.${mac(body)}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function clearStaffCookie() {
  (await cookies()).delete(COOKIE);
}

export async function getStaff(): Promise<string | null> {
  return verify((await cookies()).get(COOKIE)?.value)?.name ?? null;
}

/** 페이지·서버 액션 가드: 미로그인 시 로그인 페이지로 */
export async function requireStaff(): Promise<string> {
  const name = await getStaff();
  if (!name) redirect("/login");
  return name;
}

export function checkPassword(input: string): boolean {
  const expected = process.env.STAFF_PASSWORD;
  if (!expected) return false;
  const h = (s: string) => createHmac("sha256", secret()).update(s).digest();
  return timingSafeEqual(h(input), h(expected));
}
