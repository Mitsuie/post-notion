import type { DashboardDailyActivity, DashboardPostsSummary } from '../types.ts';
import type { PostsSchema } from './schema.ts';
import { getJapanTodayDateString } from './dailyReport.ts';

export const DAY_MS = 24 * 60 * 60 * 1000;
export const DEFAULT_TZ_OFFSET_MINUTES = -540; // JST (+09:00)
export const ACTIVITY_RANGE_DAYS = 30;
const MIN_TZ_OFFSET_MINUTES = -840;
const MAX_TZ_OFFSET_MINUTES = 840;

export interface DashboardDateRange {
  todayDate: string; // YYYY-MM-DD
  tzOffsetMinutes: number; // Date.prototype.getTimezoneOffset() 形式（JST = -540）
  from30DaysIso: string; // クライアントローカルの30日前 0:00 の ISO 8601
  from30DaysMs: number; // クライアントローカルの30日前 0:00 の UTC エポック ms
  from7DaysMs: number; // クライアントローカルの7日前 0:00 の UTC エポック ms
  activityDates: string[]; // 29日前〜当日までの30日間（昇順 YYYY-MM-DD）
}

export interface DashboardPostPageLike {
  created_time?: string;
  properties?: Record<
    string,
    {
      type?: string;
      relation?: Array<{ id: string }>;
    }
  >;
}

export interface AggregatePostsOptions {
  pinnedCount: number | null;
  pinnedTruncated: boolean;
  recentTruncated: boolean;
  fallbackLatestPostAt?: string | null;
  isTagsConfigured?: boolean;
  isDailyReportConfigured?: boolean;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatUtcYmd(date: Date): string {
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

function parseYmdStrict(raw?: string): { year: number; month: number; day: number; ymd: string } | null {
  const trimmed = raw?.trim();
  if (!trimmed || !/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;
  const [yStr, mStr, dStr] = trimmed.split('-');
  const year = Number.parseInt(yStr, 10);
  const month = Number.parseInt(mStr, 10);
  const day = Number.parseInt(dStr, 10);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day, ymd: trimmed };
}

function parseTzOffset(raw?: string): number {
  const trimmed = raw?.trim();
  if (!trimmed || !/^-?\d+$/.test(trimmed)) {
    return DEFAULT_TZ_OFFSET_MINUTES;
  }
  const n = Number.parseInt(trimmed, 10);
  if (!Number.isInteger(n) || n < MIN_TZ_OFFSET_MINUTES || n > MAX_TZ_OFFSET_MINUTES) {
    return DEFAULT_TZ_OFFSET_MINUTES;
  }
  return n;
}

/**
 * クライアントの当日日付・タイムゾーンオフセットから集計境界を算出する純粋関数
 * - dateParam 不正・未指定時は Asia/Tokyo 当日へフォールバック
 * - tzOffsetParam 不正・未指定時は JST (-540) へフォールバック
 */
export function resolveDashboardDateRange(
  dateParam?: string,
  tzOffsetParam?: string
): DashboardDateRange {
  const parsedDate = parseYmdStrict(dateParam) ?? parseYmdStrict(getJapanTodayDateString())!;
  const tzOffsetMinutes = parseTzOffset(tzOffsetParam);

  const todayStartUtcMs =
    Date.UTC(parsedDate.year, parsedDate.month - 1, parsedDate.day) + tzOffsetMinutes * 60_000;
  const from30DaysMs = todayStartUtcMs - 30 * DAY_MS;
  const from7DaysMs = todayStartUtcMs - 7 * DAY_MS;
  const from30DaysIso = new Date(from30DaysMs).toISOString();

  const activityDates: string[] = [];
  for (let offset = ACTIVITY_RANGE_DAYS - 1; offset >= 0; offset--) {
    const d = new Date(Date.UTC(parsedDate.year, parsedDate.month - 1, parsedDate.day - offset));
    activityDates.push(formatUtcYmd(d));
  }

  return {
    todayDate: parsedDate.ymd,
    tzOffsetMinutes,
    from30DaysIso,
    from30DaysMs,
    from7DaysMs,
    activityDates,
  };
}

/**
 * 直近 30 日分のポストページ群からダッシュボードのサマリーと 30 日間アクティビティを集計する純粋関数
 */
export function aggregatePostsDashboard(
  pages: readonly DashboardPostPageLike[],
  schema: Pick<PostsSchema, 'tagsKey' | 'dailyReportKey'>,
  range: DashboardDateRange,
  options: AggregatePostsOptions
): {
  summary: DashboardPostsSummary;
  activity: {
    days: DashboardDailyActivity[];
    rangeDays: number;
  };
} {
  const dailyCounts = new Map<string, number>();
  for (const date of range.activityDates) {
    dailyCounts.set(date, 0);
  }

  let last30DaysCount = 0;
  let last7DaysCount = 0;
  let dailyReportLinked = 0;
  let untagged = 0;
  let latestPostMs = Number.NEGATIVE_INFINITY;
  let latestPostAt: string | null = null;

  const trackDailyReport =
    Boolean(schema.dailyReportKey) && options.isDailyReportConfigured !== false;
  const trackTags = Boolean(schema.tagsKey) && options.isTagsConfigured !== false;

  for (const page of pages) {
    if (!page.created_time) continue;
    const createdMs = Date.parse(page.created_time);
    if (Number.isNaN(createdMs)) continue;

    if (createdMs > latestPostMs) {
      latestPostMs = createdMs;
      latestPostAt = page.created_time;
    }

    if (createdMs < range.from30DaysMs) {
      continue;
    }

    last30DaysCount++;

    if (createdMs >= range.from7DaysMs) {
      last7DaysCount++;
    }

    const localDateStr = formatUtcYmd(new Date(createdMs - range.tzOffsetMinutes * 60_000));
    const currentDayCount = dailyCounts.get(localDateStr);
    if (currentDayCount !== undefined) {
      dailyCounts.set(localDateStr, currentDayCount + 1);
    }

    if (trackDailyReport && schema.dailyReportKey) {
      const relations = page.properties?.[schema.dailyReportKey]?.relation;
      if (Array.isArray(relations) && relations.length > 0) {
        dailyReportLinked++;
      }
    }

    if (trackTags && schema.tagsKey) {
      const relations = page.properties?.[schema.tagsKey]?.relation;
      if (!Array.isArray(relations) || relations.length === 0) {
        untagged++;
      }
    }
  }

  if (!latestPostAt && options.fallbackLatestPostAt) {
    latestPostAt = options.fallbackLatestPostAt;
  }

  const dailyReportLinkedCount = trackDailyReport ? dailyReportLinked : null;
  const dailyReportLinkedRate = trackDailyReport
    ? last30DaysCount > 0
      ? Math.round((dailyReportLinked / last30DaysCount) * 100)
      : 0
    : null;

  const untaggedCount = trackTags ? untagged : null;
  const untaggedRate = trackTags
    ? last30DaysCount > 0
      ? Math.round((untagged / last30DaysCount) * 100)
      : 0
    : null;

  const days: DashboardDailyActivity[] = range.activityDates.map((date) => ({
    date,
    count: dailyCounts.get(date) ?? 0,
  }));

  return {
    summary: {
      pinnedCount: options.pinnedCount,
      pinnedTruncated: options.pinnedTruncated,
      last7DaysCount,
      last30DaysCount,
      recentTruncated: options.recentTruncated,
      dailyReportLinkedCount,
      dailyReportLinkedRate,
      untaggedCount,
      untaggedRate,
      latestPostAt,
    },
    activity: {
      days,
      rangeDays: days.length,
    },
  };
}
