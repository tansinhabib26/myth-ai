/**
 * A small, safe maths evaluator (no eval). Supports + - * / % ^, parentheses,
 * constants pi and e, and functions like sqrt, sin, cos, tan, log, ln, abs, round.
 */
const FUNCS: Record<string, (x: number) => number> = {
  sqrt: Math.sqrt,
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  abs: Math.abs,
  round: Math.round,
  floor: Math.floor,
  ceil: Math.ceil,
  ln: Math.log,
  log: Math.log10,
  exp: Math.exp,
};
const CONSTS: Record<string, number> = { pi: Math.PI, e: Math.E };

export function evaluate(input: string): number {
  const src = input.replace(/\s+/g, '').replace(/×/g, '*').replace(/÷/g, '/').replace(/,/g, '.');
  let pos = 0;

  const peek = () => src[pos];
  const eat = (ch: string) => {
    if (src[pos] === ch) {
      pos++;
      return true;
    }
    return false;
  };

  function expr(): number {
    let v = term();
    for (;;) {
      if (eat('+')) v += term();
      else if (eat('-')) v -= term();
      else return v;
    }
  }
  function term(): number {
    let v = power();
    for (;;) {
      if (eat('*')) v *= power();
      else if (eat('/')) {
        const d = power();
        if (d === 0) throw new Error('Division by zero');
        v /= d;
      } else if (eat('%')) v %= power();
      else return v;
    }
  }
  function power(): number {
    const base = unary();
    if (eat('^')) return Math.pow(base, power());
    return base;
  }
  function unary(): number {
    if (eat('-')) return -unary();
    if (eat('+')) return unary();
    return atom();
  }
  function atom(): number {
    if (eat('(')) {
      const v = expr();
      if (!eat(')')) throw new Error('Missing )');
      return v;
    }
    const num = /^\d*\.?\d+(e[+-]?\d+)?/i.exec(src.slice(pos));
    if (num) {
      pos += num[0].length;
      return parseFloat(num[0]);
    }
    const word = /^[a-z]+/i.exec(src.slice(pos));
    if (word) {
      const name = word[0].toLowerCase();
      pos += word[0].length;
      if (name in CONSTS) return CONSTS[name];
      if (name in FUNCS) {
        if (!eat('(')) throw new Error(`${name} needs (`);
        const v = expr();
        if (!eat(')')) throw new Error('Missing )');
        return FUNCS[name](v);
      }
      throw new Error(`Unknown name: ${name}`);
    }
    throw new Error(peek() ? `Unexpected "${peek()}"` : 'Unexpected end of expression');
  }

  if (!src) throw new Error('Empty expression');
  const result = expr();
  if (pos < src.length) throw new Error(`Unexpected "${src[pos]}"`);
  if (!Number.isFinite(result)) throw new Error('Result is not a finite number');
  return result;
}

export function formatNumber(n: number): string {
  return Number.isInteger(n) ? n.toString() : parseFloat(n.toPrecision(12)).toString();
}
