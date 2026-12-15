import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// 공유 Supabase DB. 이 앱의 테이블은 mlv_ 접두사.
let cached: SupabaseClient | null = null;

// service_role 키로 서버에서만 접근 (RLS 켜고 공개 정책 없음 → 브라우저 직접 조회 차단)
export function db(): SupabaseClient {
  if (cached) return cached;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase 환경변수(NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)가 설정되지 않았습니다.");
  cached = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
  return cached;
}

/** Supabase 응답 오류를 예외로 */
export function must<T>(r: { data: T | null; error: { message: string } | null }, what = "DB 작업"): T {
  if (r.error) throw new Error(`${what} 실패: ${r.error.message}`);
  return r.data as T;
}

/** Supabase 기본 1000행 제한을 넘겨 전부 가져오기 */
export async function selectAll<T>(table: string, columns: string, what: string, pageSize = 1000, orderBy = "id"): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const r = await db().from(table).select(columns).order(orderBy).range(from, from + pageSize - 1);
    const rows = must(r, what) as T[];
    out.push(...rows);
    if (rows.length < pageSize) break;
  }
  return out;
}
