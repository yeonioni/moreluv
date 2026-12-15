import { describe, expect, it } from "vitest";
import { CHECKLIST, tipsFor, type BreedTip } from "../shared";

const tips: BreedTip[] = [
  { breed: "닥스훈트", part: "back", tip: "꼬리 시작점 확인" },
  { breed: "푸들", part: "neck", tip: "털 눌러 재기" },
  { breed: "불독", part: "neck", tip: "조이지 않기" },
];

describe("견종별 팁 매칭", () => {
  it("고른 견종·해당 부위 팁만", () => {
    expect(tipsFor(tips, "닥스훈트", "back")).toEqual(["꼬리 시작점 확인"]);
    expect(tipsFor(tips, "닥스훈트", "neck")).toEqual([]);
  });
  it("견종명을 포함하면 매칭 (토이푸들 → 푸들)", () => expect(tipsFor(tips, "토이 푸들", "neck")).toEqual(["털 눌러 재기"]));
  it("견종을 비워 두면 없음", () => expect(tipsFor(tips, "", "neck")).toEqual([]));
  it("체크리스트 4항목 (서 있는 자세·손가락 1개·털 눌러 재기·2번 재기)", () => expect(CHECKLIST.map((c) => c.key)).toEqual(["stand", "finger", "fur", "twice"]));
});
