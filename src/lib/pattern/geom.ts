// 패턴 기하 유틸. 단위 cm, 좌표계: x 오른쪽 +, y 아래쪽 + (SVG 와 동일)

export type Pt = { x: number; y: number };
export const pt = (x: number, y: number): Pt => ({ x, y });

export type Seg = { kind: "line"; to: Pt } | { kind: "cubic"; c1: Pt; c2: Pt; to: Pt };

export const add = (a: Pt, b: Pt): Pt => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a: Pt, b: Pt): Pt => ({ x: a.x - b.x, y: a.y - b.y });
export const mul = (a: Pt, k: number): Pt => ({ x: a.x * k, y: a.y * k });
export const len = (a: Pt): number => Math.hypot(a.x, a.y);
export const lerp = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
export const dist = (a: Pt, b: Pt) => len(sub(a, b));

export function cubicAt(p0: Pt, c1: Pt, c2: Pt, p3: Pt, t: number): Pt {
  const u = 1 - t;
  return {
    x: u * u * u * p0.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * p3.x,
    y: u * u * u * p0.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * p3.y,
  };
}

/** 시작점 + 세그먼트들 → 폴리라인 (곡선은 길이에 비례해 샘플링, 최소 0.2cm 간격) */
export function flatten(start: Pt, segs: Seg[]): Pt[] {
  const out: Pt[] = [start];
  let cur = start;
  for (const s of segs) {
    if (s.kind === "line") {
      out.push(s.to);
    } else {
      const approxLen = dist(cur, s.c1) + dist(s.c1, s.c2) + dist(s.c2, s.to);
      const n = Math.max(12, Math.ceil(approxLen / 0.2));
      for (let i = 1; i <= n; i++) out.push(cubicAt(cur, s.c1, s.c2, s.to, i / n));
    }
    cur = s.to;
  }
  return out;
}

export function polylineLength(pts: Pt[]): number {
  let l = 0;
  for (let i = 1; i < pts.length; i++) l += dist(pts[i - 1], pts[i]);
  return l;
}

/** 폴리라인 위에서 시작점부터 길이 s 인 지점과 접선 방향 */
export function pointAtLength(pts: Pt[], s: number): { p: Pt; dir: Pt } {
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const d = dist(pts[i - 1], pts[i]);
    if (acc + d >= s && d > 0) {
      const t = (s - acc) / d;
      const dir = mul(sub(pts[i], pts[i - 1]), 1 / d);
      return { p: lerp(pts[i - 1], pts[i], t), dir };
    }
    acc += d;
  }
  const n = pts.length;
  const d = sub(pts[n - 1], pts[n - 2]);
  return { p: pts[n - 1], dir: mul(d, 1 / (len(d) || 1)) };
}

export function signedArea(poly: Pt[]): number {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    a += p.x * q.y - q.x * p.y;
  }
  return a / 2;
}

export type BBox = { minX: number; minY: number; maxX: number; maxY: number };
export function bbox(pts: Pt[]): BBox {
  const b = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const p of pts) {
    b.minX = Math.min(b.minX, p.x);
    b.minY = Math.min(b.minY, p.y);
    b.maxX = Math.max(b.maxX, p.x);
    b.maxY = Math.max(b.maxY, p.y);
  }
  return b;
}

/** 두 직선(점+방향)의 교점. 평행이면 null */
export function intersectLines(p: Pt, r: Pt, q: Pt, s: Pt): Pt | null {
  const cross = r.x * s.y - r.y * s.x;
  if (Math.abs(cross) < 1e-9) return null;
  const qp = sub(q, p);
  const t = (qp.x * s.y - qp.y * s.x) / cross;
  return add(p, mul(r, t));
}

/**
 * 변(edge)별로 다른 폭의 시접을 적용한 외곽선.
 * edges: 닫힌 외곽선을 순서대로 나눈 폴리라인들 (edges[i] 끝점 = edges[i+1] 시작점)
 * 각 변은 법선 방향으로 평행이동하고, 꼭짓점은 인접 변의 연장선 교점(마이터)으로 잇는다.
 */
export function offsetOutline(edges: { pts: Pt[]; d: number }[]): Pt[] {
  const all = edges.flatMap((e) => e.pts.slice(0, -1));
  // 외곽선 방향에 따라 바깥 법선 부호 결정 (y 아래 좌표계에서 area>0 = 시계 방향)
  const sign = signedArea(all) > 0 ? 1 : -1;
  const normal = (a: Pt, b: Pt): Pt => {
    const d = sub(b, a);
    const l = len(d) || 1;
    return { x: (sign * d.y) / l, y: (-sign * d.x) / l };
  };

  const shifted = edges.map(({ pts, d }) => {
    if (d === 0) return pts.map((p) => ({ ...p }));
    return pts.map((p, i) => {
      const nPrev = i > 0 ? normal(pts[i - 1], p) : null;
      const nNext = i < pts.length - 1 ? normal(p, pts[i + 1]) : null;
      let n: Pt;
      if (nPrev && nNext) {
        const m = add(nPrev, nNext);
        const ml = len(m);
        // 마이터 길이 제한 (곡선 내부 꺾임 대비)
        const cos = ml / 2;
        n = ml < 1e-9 ? nPrev : mul(m, 1 / ml / Math.max(cos, 0.5));
      } else n = (nPrev ?? nNext)!;
      return add(p, mul(n, d));
    });
  });

  // 꼭짓점 연결
  const k = shifted.length;
  for (let i = 0; i < k; i++) {
    const a = shifted[i];
    const b = shifted[(i + 1) % k];
    const a1 = a[a.length - 2];
    const a2 = a[a.length - 1];
    const b1 = b[0];
    const b2 = b[1];
    const corner = edges[i].pts[edges[i].pts.length - 1];
    const x = intersectLines(a2, sub(a2, a1), b1, sub(b2, b1));
    const maxD = Math.max(edges[i].d, edges[(i + 1) % k].d) * 4 + 0.01;
    if (x && dist(x, corner) <= maxD) {
      a[a.length - 1] = x;
      b[0] = x;
    }
  }
  return shifted.flatMap((s) => s);
}

export function pathD(pts: Pt[], close = false, digits = 3): string {
  const f = (v: number) => Number(v.toFixed(digits));
  return pts.map((p, i) => `${i ? "L" : "M"}${f(p.x)} ${f(p.y)}`).join(" ") + (close ? " Z" : "");
}
