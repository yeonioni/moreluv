import { describe, expect, it } from "vitest";
import { buildFitPrompt, cacheMaterial, DEFAULT_IMAGE_MODEL } from "../fitting";

const fabric = { name: "옥스포드 면 (하트 프린트)", colorDesc: "크림 바탕에 작은 핑크 하트", patternDesc: "잔잔한 하트 프린트", stretchType: "none", thickness: "보통" };

describe("가상 피팅 프롬프트", () => {
  it("디자인·원단·견종·모질을 설명문으로 바꿔 넣고, 강아지는 바꾸지 말라고 지시", () => {
    const p = buildFitPrompt({ design: "tshirt", fabric, breed: "Bichon Frise", coat: "long" });
    expect(p).toContain("short-sleeved dog t-shirt");
    expect(p).toContain("크림 바탕에 작은 핑크 하트");
    expect(p).toContain("does not cling"); // 비신축
    expect(p).toContain("Bichon Frise");
    expect(p).toContain("fur naturally peeks out"); // 장모
    expect(p).toMatch(/Do not change the dog itself — keep the exact same face.*fur color.*pose/);
  });
  it("디자인별 길이가 다름", () => {
    expect(buildFitPrompt({ design: "crop", fabric: null, breed: null, coat: null })).toContain("cropped");
  });
  it("캐시 키 재료: 입력이 같으면 같고 원단이 다르면 다름", () => {
    const x = { design: "tshirt" as const, fabric, breed: "푸들", coat: "long" as const };
    expect(cacheMaterial("h", x, "f1", DEFAULT_IMAGE_MODEL)).toBe(cacheMaterial("h", x, "f1", DEFAULT_IMAGE_MODEL));
    expect(cacheMaterial("h", x, "f1", DEFAULT_IMAGE_MODEL)).not.toBe(cacheMaterial("h", x, "f2", DEFAULT_IMAGE_MODEL));
  });
});
