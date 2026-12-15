import "server-only";
import sharp from "sharp";
import { randomUUID } from "crypto";
import { db } from "./supabase";

// 업로드 사진 정리 — 형식 확인(매직 바이트) → 회전 보정 → 크기 제한 → JPEG 재인코딩.
// sharp 는 기본적으로 메타데이터를 쓰지 않으므로 재인코딩 결과에는 EXIF(GPS·기기 정보)가 남지 않는다.

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10MB
export const BUCKET = "moreluv";

export class ImageError extends Error {}

export function sniffImage(buf: Uint8Array): "jpeg" | "png" | "webp" | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpeg";
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return "png";
  if (String.fromCharCode(...buf.slice(0, 4)) === "RIFF" && String.fromCharCode(...buf.slice(8, 12)) === "WEBP") return "webp";
  return null;
}

/** 사진 정리. format: jpeg(측정 사진) / png(이미지 편집 API 입력용) */
export async function sanitizeImage(input: Uint8Array, opts: { maxSide?: number; format?: "jpeg" | "png" } = {}) {
  if (input.byteLength > MAX_UPLOAD_BYTES) throw new ImageError("사진이 너무 커요. 10MB 이하로 올려 주세요.");
  if (!sniffImage(input)) throw new ImageError("JPG·PNG·WEBP 사진만 올릴 수 있어요.");
  const max = opts.maxSide ?? 1600;
  try {
    const img = sharp(input, { limitInputPixels: 50_000_000, failOn: "error" })
      .rotate() // EXIF 방향대로 실제 회전 후 메타데이터 제거
      .resize({ width: max, height: max, fit: "inside", withoutEnlargement: true });
    const out = await (opts.format === "png" ? img.png() : img.jpeg({ quality: 85, mozjpeg: true })).toBuffer({ resolveWithObject: true });
    return { data: out.data, width: out.info.width, height: out.info.height, contentType: opts.format === "png" ? "image/png" : "image/jpeg" };
  } catch {
    throw new ImageError("사진을 읽을 수 없어요. 다른 사진으로 다시 시도해 주세요.");
  }
}

export async function putObject(path: string, data: Uint8Array, contentType: string) {
  const r = await db().storage.from(BUCKET).upload(path, data, { contentType, upsert: true });
  if (r.error) throw new Error(`사진 저장 실패: ${r.error.message}`);
  return path;
}

export async function getObject(path: string): Promise<Buffer> {
  const r = await db().storage.from(BUCKET).download(path);
  if (r.error || !r.data) throw new Error(`사진을 불러오지 못했습니다: ${r.error?.message ?? ""}`);
  return Buffer.from(await r.data.arrayBuffer());
}

/** 비공개 버킷 → 서명 URL (기본 1시간) */
export async function signedUrls(paths: string[], seconds = 3600): Promise<Record<string, string>> {
  const uniq = [...new Set(paths.filter(Boolean))];
  if (!uniq.length) return {};
  const r = await db().storage.from(BUCKET).createSignedUrls(uniq, seconds);
  if (r.error) {
    console.error("[image] 서명 URL 실패:", r.error.message);
    return {};
  }
  return Object.fromEntries((r.data ?? []).filter((x) => x.signedUrl && x.path).map((x) => [x.path!, x.signedUrl as string]));
}

export const newObjectName = (prefix: string, ext = "jpg") => `${prefix}-${randomUUID()}.${ext}`;
