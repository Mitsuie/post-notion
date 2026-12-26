import { describe, expect, it } from 'vitest';
import type { DashboardDailyActivity } from '../types';
import {
  buildHeatmapWeeks,
  formatActivityDateWithWeekday,
  getHeatmapLevel,
  WEEKDAY_LABELS,
} from './dashboardActivity';

function generateDays(startYmd: string, count: number): DashboardDailyActivity[] {
  const [y, m, d] = startYmd.split('-').map((v) => Number.parseInt(v, 10));
  return Array.from({ length: count }, (_, i) => {
    const dt = new Date(Date.UTC(y, m - 1, d + i));
    const yyyy = dt.getUTCFullYear();
    const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(dt.getUTCDate()).padStart(2, '0');
    return { date: `${yyyy}-${mm}-${dd}`, count: i };
  });
}

describe('dashboardActivity', () => {
  it('WEEKDAY_LABELS が月曜始まり・日曜始まりの正しい順序を持つ', () => {
    expect(WEEKDAY_LABELS.mon).toEqual(['月', '火', '水', '木', '金', '土', '日']);
    expect(WEEKDAY_LABELS.sun).toEqual(['日', '月', '火', '水', '木', '金', '土']);
  });

  it('buildHeatmapWeeks: 空配列では空配列を返す', () => {
    expect(buildHeatmapWeeks([], 'mon')).toEqual([]);
    expect(buildHeatmapWeeks([], 'sun')).toEqual([]);
  });

  it('buildHeatmapWeeks: 月曜始まりで先頭・末尾を null パディングし各行 7 要素と M/D ラベルを返す', () => {
    // 2026-11-27 (金) 〜 2026-12-26 (土) の 30 日間
    const days = generateDays('2026-11-27', 30);
    const weeks = buildHeatmapWeeks(days, 'mon');

    expect(weeks).toHaveLength(5);
    for (const week of weeks) {
      expect(week.cells).toHaveLength(7);
    }

    // 1行目: 月〜木が null、金=11/27、土=11/28、日=11/29
    expect(weeks[0].label).toBe('11/27');
    expect(weeks[0].cells.slice(0, 4)).toEqual([null, null, null, null]);
    expect(weeks[0].cells[4]?.date).toBe('2026-11-27');
    expect(weeks[0].cells[6]?.date).toBe('2026-11-29');

    // 2〜4行目のラベル
    expect(weeks[1].label).toBe('11/30');
    expect(weeks[2].label).toBe('12/7');
    expect(weeks[3].label).toBe('12/14');

    // 5行目: 月=12/21 〜 土=12/26、日=null
    expect(weeks[4].label).toBe('12/21');
    expect(weeks[4].cells[0]?.date).toBe('2026-12-21');
    expect(weeks[4].cells[5]?.date).toBe('2026-12-26');
    expect(weeks[4].cells[6]).toBeNull();
  });

  it('buildHeatmapWeeks: 日曜始まりで正しくパディングする', () => {
    // 2026-11-27 (金: getUTCDay=5) 〜 2026-12-26 (土: getUTCDay=6)
    const days = generateDays('2026-11-27', 30);
    const weeks = buildHeatmapWeeks(days, 'sun');

    expect(weeks).toHaveLength(5);
    // 1行目: 日〜木 (5個) が null、金=11/27、土=11/28
    expect(weeks[0].label).toBe('11/27');
    expect(weeks[0].cells.slice(0, 5)).toEqual([null, null, null, null, null]);
    expect(weeks[0].cells[5]?.date).toBe('2026-11-27');
    expect(weeks[0].cells[6]?.date).toBe('2026-11-28');

    // 最終行: 日=12/20 〜 土=12/26 (パディングなし)
    expect(weeks[4].label).toBe('12/20');
    expect(weeks[4].cells[0]?.date).toBe('2026-12-20');
    expect(weeks[4].cells[6]?.date).toBe('2026-12-26');
  });

  it('getHeatmapLevel: 0件は 0、1件以上は maxCount に応じた 1〜4 を返す', () => {
    expect(getHeatmapLevel(0, 10)).toBe(0);
    expect(getHeatmapLevel(-1, 10)).toBe(0);
    expect(getHeatmapLevel(0, 0)).toBe(0);

    expect(getHeatmapLevel(1, 8)).toBe(1);
    expect(getHeatmapLevel(2, 8)).toBe(1);
    expect(getHeatmapLevel(3, 8)).toBe(2);
    expect(getHeatmapLevel(4, 8)).toBe(2);
    expect(getHeatmapLevel(5, 8)).toBe(3);
    expect(getHeatmapLevel(6, 8)).toBe(3);
    expect(getHeatmapLevel(7, 8)).toBe(4);
    expect(getHeatmapLevel(8, 8)).toBe(4);
    expect(getHeatmapLevel(10, 8)).toBe(4);
    expect(getHeatmapLevel(1, 0)).toBe(4);
  });

  it('formatActivityDateWithWeekday: YYYY/MM/DD (曜) 形式へ変換する', () => {
    expect(formatActivityDateWithWeekday('2026-12-26')).toBe('2026/12/26 (土)');
    expect(formatActivityDateWithWeekday('2026-12-27')).toBe('2026/12/27 (日)');
    expect(formatActivityDateWithWeekday('2026-11-30')).toBe('2026/11/30 (月)');
    expect(formatActivityDateWithWeekday('invalid')).toBe('invalid');
  });
});
