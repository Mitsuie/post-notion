import type { DashboardDailyActivity } from '../types';

export type WeekStartDay = 'mon' | 'sun';

export const WEEKDAY_LABELS: Record<WeekStartDay, readonly string[]> = {
  mon: ['月', '火', '水', '木', '金', '土', '日'],
  sun: ['日', '月', '火', '水', '木', '金', '土'],
};

const WEEKDAYS_JA = ['日', '月', '火', '水', '木', '金', '土'] as const;

export interface HeatmapWeekRow {
  label: string;
  cells: Array<DashboardDailyActivity | null>;
}

function parseYmdParts(ymd: string): { year: number; month: number; day: number } | null {
  const parts = ymd.split('-');
  if (parts.length !== 3) return null;
  const year = Number.parseInt(parts[0], 10);
  const month = Number.parseInt(parts[1], 10);
  const day = Number.parseInt(parts[2], 10);
  if (Number.isNaN(year) || Number.isNaN(month) || Number.isNaN(day)) return null;
  return { year, month, day };
}

function formatShortMonthDay(ymd: string): string {
  const parts = parseYmdParts(ymd);
  if (!parts) return ymd;
  return `${parts.month}/${parts.day}`;
}

/**
 * 日別アクティビティ配列（昇順・連続日付）を週カレンダー型の行配列へ整形する
 * - 各行は必ず 7 要素（期間外は null）
 * - 行ラベルはその行の最初の非 null 日付の M/D 表記
 */
export function buildHeatmapWeeks(
  days: readonly DashboardDailyActivity[],
  weekStart: WeekStartDay
): HeatmapWeekRow[] {
  if (days.length === 0) return [];

  const firstParts = parseYmdParts(days[0].date);
  const firstDow = firstParts
    ? new Date(Date.UTC(firstParts.year, firstParts.month - 1, firstParts.day)).getUTCDay()
    : 0;
  const leadingNulls = weekStart === 'mon' ? (firstDow + 6) % 7 : firstDow;

  const flat: Array<DashboardDailyActivity | null> = [
    ...Array.from<null>({ length: leadingNulls }).fill(null),
    ...days,
  ];
  const trailingNulls = (7 - (flat.length % 7)) % 7;
  for (let i = 0; i < trailingNulls; i++) {
    flat.push(null);
  }

  const weeks: HeatmapWeekRow[] = [];
  for (let i = 0; i < flat.length; i += 7) {
    const cells = flat.slice(i, i + 7);
    const firstNonNull = cells.find((c): c is DashboardDailyActivity => c !== null);
    weeks.push({
      label: firstNonNull ? formatShortMonthDay(firstNonNull.date) : '',
      cells,
    });
  }

  return weeks;
}

/**
 * 投稿件数と最大件数からヒートマップの濃淡レベル（0〜4）を算出する
 */
export function getHeatmapLevel(count: number, maxCount: number): 0 | 1 | 2 | 3 | 4 {
  if (count <= 0) return 0;
  const level = Math.min(4, Math.max(1, Math.ceil((count / Math.max(maxCount, 1)) * 4)));
  return level as 1 | 2 | 3 | 4;
}

/**
 * YYYY-MM-DD を YYYY/MM/DD (曜) 形式へ変換する（Date.UTC + getUTCDay 基準）
 */
export function formatActivityDateWithWeekday(ymd: string): string {
  const parts = parseYmdParts(ymd);
  if (!parts) return ymd;
  const dow = new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay();
  const mm = String(parts.month).padStart(2, '0');
  const dd = String(parts.day).padStart(2, '0');
  return `${parts.year}/${mm}/${dd} (${WEEKDAYS_JA[dow]})`;
}
