import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { ImageError, sanitizeImage, sniffImage } from "../image";

async function jpegWithExif() {
  return sharp({ create: { width: 2400, height: 1200, channels: 3, background: "#e7c8d3" } })
    .jpeg()
    .withExif({ IFD0: { Make: "TestPhone", Model: "X" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "37/1 30/1 0/1" } })
    .withMetadata({ orientation: 6 })
    .toBuffer();
}

describe("업로드 사진 정리", () => {
  it("EXIF(GPS·기기) 제거 + 방향 보정 + 긴 변 1600px", async () => {
    const src = await jpegWithExif();
    expect((await sharp(src).metadata()).exif).toBeTruthy();
    const out = await sanitizeImage(src);
    const meta = await sharp(out.data).metadata();
    expect(meta.exif).toBeUndefined();
    expect(meta.orientation).toBeUndefined();
    // Orientation 6 (90도) 이 실제 회전으로 반영 → 세로 사진
    expect(meta.height).toBe(1600);
    expect(meta.width).toBe(800);
    expect(out.contentType).toBe("image/jpeg");
  });
  it("형식 제한 (매직 바이트)", async () => {
    expect(sniffImage(new TextEncoder().encode("GIF89a........"))).toBeNull();
    await expect(sanitizeImage(new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'/>"))).rejects.toBeInstanceOf(ImageError);
  });
  it("크기 제한 10MB", async () => {
    const big = new Uint8Array(10 * 1024 * 1024 + 1);
    big.set([0xff, 0xd8, 0xff]);
    await expect(sanitizeImage(big)).rejects.toThrow(/10MB/);
  });
  it("PNG 출력 (이미지 편집 API 입력용)", async () => {
    const out = await sanitizeImage(await jpegWithExif(), { format: "png", maxSide: 1024 });
    expect(sniffImage(out.data)).toBe("png");
  });
});
