import { describe, expect, it } from 'vitest';
import { evaluate, formatNumber } from './calc';

describe('calculator', () => {
  it('follows operator precedence and powers', () => {
    expect(evaluate('2 + 3 * 4')).toBe(14);
    expect(evaluate('(18.5 * 4) ^ 2 / 3')).toBeCloseTo(1825.333333, 5);
    expect(evaluate('2 ^ 3 ^ 2')).toBe(512);
    expect(evaluate('-3 + 5')).toBe(2);
  });
  it('supports functions and constants', () => {
    expect(evaluate('sqrt(144)')).toBe(12);
    expect(evaluate('round(pi * 100)')).toBe(314);
    expect(evaluate('2 × 3 ÷ 4')).toBe(1.5);
  });
  it('rejects unsafe or broken input', () => {
    expect(() => evaluate('alert(1)')).toThrow(/Unknown name/);
    expect(() => evaluate('1 / 0')).toThrow(/Division by zero/);
    expect(() => evaluate('(1 + 2')).toThrow(/Missing/);
    expect(() => evaluate('')).toThrow();
  });
  it('formats numbers cleanly', () => {
    expect(formatNumber(0.1 + 0.2)).toBe('0.3');
    expect(formatNumber(42)).toBe('42');
  });
});
