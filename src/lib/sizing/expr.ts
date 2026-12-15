// 사이즈 공식용 작은 수식 평가기 (eval 미사용).
// 지원: 숫자, 식별자, + - * /, 괄호, 단항 -, 함수 호출 lookup(table, x)
// 대표님이 관리자 화면에서 공식을 고쳐도 안전하게 계산하기 위함.

type Token =
  | { t: "num"; v: number }
  | { t: "id"; v: string }
  | { t: "op"; v: "+" | "-" | "*" | "/" | "(" | ")" | "," };

function tokenize(src: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === " " || c === "\t") {
      i++;
    } else if (/[0-9.]/.test(c)) {
      let j = i;
      while (j < src.length && /[0-9.]/.test(src[j])) j++;
      const v = Number(src.slice(i, j));
      if (Number.isNaN(v)) throw new Error(`숫자 형식 오류: ${src.slice(i, j)}`);
      out.push({ t: "num", v });
      i = j;
    } else if (/[A-Za-z_]/.test(c)) {
      let j = i;
      while (j < src.length && /[A-Za-z0-9_]/.test(src[j])) j++;
      out.push({ t: "id", v: src.slice(i, j) });
      i = j;
    } else if ("+-*/(),".includes(c)) {
      out.push({ t: "op", v: c as "+" });
      i++;
    } else {
      throw new Error(`허용되지 않는 문자: '${c}'`);
    }
  }
  return out;
}

export type Node =
  | { k: "num"; v: number }
  | { k: "ref"; name: string }
  | { k: "neg"; a: Node }
  | { k: "bin"; op: "+" | "-" | "*" | "/"; a: Node; b: Node }
  | { k: "call"; fn: string; args: Node[] };

export function parse(src: string): Node {
  const toks = tokenize(src);
  let p = 0;
  const peek = () => toks[p];
  const isOp = (v: string) => peek()?.t === "op" && peek()!.v === v;
  const expect = (v: string) => {
    if (!isOp(v)) throw new Error(`'${v}'가 필요합니다: ${src}`);
    p++;
  };

  function expr(): Node {
    let a = term();
    while (isOp("+") || isOp("-")) {
      const op = (toks[p++] as { v: "+" | "-" }).v;
      a = { k: "bin", op, a, b: term() };
    }
    return a;
  }
  function term(): Node {
    let a = unary();
    while (isOp("*") || isOp("/")) {
      const op = (toks[p++] as { v: "*" | "/" }).v;
      a = { k: "bin", op, a, b: unary() };
    }
    return a;
  }
  function unary(): Node {
    if (isOp("-")) {
      p++;
      return { k: "neg", a: unary() };
    }
    return atom();
  }
  function atom(): Node {
    const tk = toks[p++];
    if (!tk) throw new Error(`수식이 끝났습니다: ${src}`);
    if (tk.t === "num") return { k: "num", v: tk.v };
    if (tk.t === "id") {
      if (isOp("(")) {
        p++;
        const args: Node[] = [];
        if (!isOp(")")) {
          args.push(expr());
          while (isOp(",")) {
            p++;
            args.push(expr());
          }
        }
        expect(")");
        return { k: "call", fn: tk.v, args };
      }
      return { k: "ref", name: tk.v };
    }
    if (tk.v === "(") {
      const n = expr();
      expect(")");
      return n;
    }
    throw new Error(`예상치 못한 '${tk.v}': ${src}`);
  }

  const n = expr();
  if (p !== toks.length) throw new Error(`수식 끝에 남은 내용이 있습니다: ${src}`);
  return n;
}

/** 수식이 참조하는 식별자 (함수 첫 인자인 테이블명 제외) */
export function refs(n: Node, out = new Set<string>()): Set<string> {
  switch (n.k) {
    case "ref":
      out.add(n.name);
      break;
    case "neg":
      refs(n.a, out);
      break;
    case "bin":
      refs(n.a, out);
      refs(n.b, out);
      break;
    case "call":
      n.args.forEach((a, i) => {
        if (!(n.fn === "lookup" && i === 0)) refs(a, out);
      });
      break;
  }
  return out;
}

export type EvalEnv = {
  vars: Record<string, number>;
  tables: Record<string, [number, number][]>;
};

/** 구간 선형보간 (양 끝은 고정) */
export function interp(points: [number, number][], x: number): number {
  const pts = [...points].sort((a, b) => a[0] - b[0]);
  if (x <= pts[0][0]) return pts[0][1];
  if (x >= pts[pts.length - 1][0]) return pts[pts.length - 1][1];
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    if (x <= x1) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  return pts[pts.length - 1][1];
}

export function evaluate(n: Node, env: EvalEnv): number {
  switch (n.k) {
    case "num":
      return n.v;
    case "ref": {
      const v = env.vars[n.name];
      if (v === undefined) throw new Error(`알 수 없는 값: ${n.name}`);
      return v;
    }
    case "neg":
      return -evaluate(n.a, env);
    case "bin": {
      const a = evaluate(n.a, env);
      const b = evaluate(n.b, env);
      if (n.op === "+") return a + b;
      if (n.op === "-") return a - b;
      if (n.op === "*") return a * b;
      if (b === 0) throw new Error("0으로 나눌 수 없습니다");
      return a / b;
    }
    case "call": {
      if (n.fn === "lookup") {
        const t = n.args[0];
        if (t?.k !== "ref" || n.args.length !== 2) throw new Error("lookup(표이름, 값) 형식이어야 합니다");
        const table = env.tables[t.name];
        if (!table) throw new Error(`알 수 없는 표: ${t.name}`);
        return interp(table, evaluate(n.args[1], env));
      }
      if (n.fn === "min") return Math.min(...n.args.map((a) => evaluate(a, env)));
      if (n.fn === "max") return Math.max(...n.args.map((a) => evaluate(a, env)));
      throw new Error(`알 수 없는 함수: ${n.fn}`);
    }
  }
}
