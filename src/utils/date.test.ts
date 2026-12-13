import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { formatDate, formatFullDate } from './date';

describe('formatDate', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // タイムゾーンに依存しないよう、現在時刻・入力ともローカル時刻で組み立てる
    vi.setSystemTime(new Date(2026, 9, 14, 12, 0, 0));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('今年の日時は年を省略し、時・分を2桁で表示する', () => {
    expect(formatDate(new Date(2026, 8, 3, 7, 5).toISOString())).toBe('9/3 07:05');
  });

  it('過去年の日時は年を含めて表示する', () => {
    expect(formatDate(new Date(2025, 11, 31, 23, 59).toISOString())).toBe('2025/12/31 23:59');
  });

  it('未来年の日時は年を含めて表示する', () => {
    expect(formatDate(new Date(2027, 0, 1, 0, 0).toISOString())).toBe('2027/1/1 00:00');
  });

  it('不正な日付文字列や空文字に対して NaN を含まず元の文字列を返す', () => {
    const invalidResult = formatDate('invalid-date');
    expect(invalidResult).toBe('invalid-date');
    expect(invalidResult).not.toContain('NaN');

    const emptyResult = formatDate('');
    expect(emptyResult).toBe('');
    expect(emptyResult).not.toContain('NaN');
  });
});

describe('formatFullDate', () => {
  it('正常な ISO 文字列を ja-JP 形式でフォーマットする', () => {
    const d = new Date(2026, 8, 3, 7, 5, 9);
    expect(formatFullDate(d.toISOString())).toBe(d.toLocaleString('ja-JP'));
    expect(formatFullDate(d.toISOString())).toBe('2026/9/3 7:05:09');
  });

  it('不正な日付文字列や空文字に対して Invalid Date ではなく元の文字列を返す', () => {
    const invalidResult = formatFullDate('invalid-date');
    expect(invalidResult).toBe('invalid-date');
    expect(invalidResult).not.toBe('Invalid Date');

    const emptyResult = formatFullDate('');
    expect(emptyResult).toBe('');
    expect(emptyResult).not.toBe('Invalid Date');
  });
});
