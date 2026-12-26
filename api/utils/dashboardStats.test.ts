import { describe, it, expect, vi, afterEach } from 'vitest';
import { aggregatePostsDashboard, resolveDashboardDateRange } from './dashboardStats.ts';

afterEach(() => {
  vi.useRealTimers();
});

describe('resolveDashboardDateRange', () => {
  it('有効な date と tzOffset からクライアント基準の 7日/30日境界と 30日間配列を生成する', () => {
    const range = resolveDashboardDateRange('2026-12-26', '-540');
    expect(range.todayDate).toBe('2026-12-26');
    expect(range.tzOffsetMinutes).toBe(-540);
    // JST 2026-12-26 00:00:00 = UTC 2026-12-25T15:00:00.000Z
    // 30日前 = JST 2026-11-26 00:00:00 = UTC 2026-11-25T15:00:00.000Z
    expect(range.from30DaysIso).toBe('2026-11-25T15:00:00.000Z');
    // 7日前 = JST 2026-12-19 00:00:00 = UTC 2026-12-18T15:00:00.000Z
    expect(new Date(range.from7DaysMs).toISOString()).toBe('2026-12-18T15:00:00.000Z');
    expect(range.activityDates).toHaveLength(30);
    expect(range.activityDates[0]).toBe('2026-11-27');
    expect(range.activityDates[29]).toBe('2026-12-26');
  });

  it('UTC (tzOffset=0) や負のオフセット (UTC-5 = 300) を正しく扱う', () => {
    const range = resolveDashboardDateRange('2026-03-05', '300');
    expect(range.tzOffsetMinutes).toBe(300);
    // EST 2026-03-05 00:00:00 = UTC 2026-03-05T05:00:00.000Z
    // 30日前 = UTC 2026-02-03T05:00:00.000Z
    expect(range.from30DaysIso).toBe('2026-02-03T05:00:00.000Z');
    expect(range.activityDates).toHaveLength(30);
    expect(range.activityDates[0]).toBe('2026-02-04');
    expect(range.activityDates[29]).toBe('2026-03-05');
  });

  it('未指定・不正な date や範囲外の tzOffset は JST (-540) と Asia/Tokyo 当日にフォールバックする', () => {
    vi.useFakeTimers();
    // UTC 2026-12-25T16:00:00Z は JST 2026-12-26 01:00:00
    vi.setSystemTime(new Date('2026-12-25T16:00:00.000Z'));

    const r1 = resolveDashboardDateRange(undefined, undefined);
    expect(r1.todayDate).toBe('2026-12-26');
    expect(r1.tzOffsetMinutes).toBe(-540);

    // 存在しない日付 (2月30日) や範囲外 tzOffset (999) もフォールバック
    const r2 = resolveDashboardDateRange('2026-02-30', '999');
    expect(r2.todayDate).toBe('2026-12-26');
    expect(r2.tzOffsetMinutes).toBe(-540);

    const r3 = resolveDashboardDateRange('invalid', 'abc');
    expect(r3.todayDate).toBe('2026-12-26');
    expect(r3.tzOffsetMinutes).toBe(-540);
  });
});

describe('aggregatePostsDashboard', () => {
  const range = resolveDashboardDateRange('2026-12-26', '-540');
  const schema = {
    tagsKey: 'タグ',
    dailyReportKey: '日報',
  };

  it('7日/30日境界・30日間日別振り分け・日報連携率・タグ未設定率・最終投稿日時を正確に集計する', () => {
    const pages = [
      // 当日 JST 2026-12-26 01:00 (UTC 2026-12-25T16:00:00Z): 日報あり・タグあり
      {
        created_time: '2026-12-25T16:00:00.000Z',
        properties: {
          タグ: { type: 'relation', relation: [{ id: 't1' }] },
          日報: { type: 'relation', relation: [{ id: 'd1' }] },
        },
      },
      // 当日 JST 2026-12-26 21:40 (最新): 日報なし・タグなし
      {
        created_time: '2026-12-26T12:40:00.000Z',
        properties: {
          タグ: { type: 'relation', relation: [] },
          日報: { type: 'relation', relation: [] },
        },
      },
      // 7日前ちょうど JST 2026-12-19 00:00:00 (7日以内に含まれる): 日報あり・タグなし
      {
        created_time: '2026-12-18T15:00:00.000Z',
        properties: {
          タグ: { type: 'relation', relation: [] },
          日報: { type: 'relation', relation: [{ id: 'd2' }] },
        },
      },
      // 7日前の 1ms 前 JST 2026-12-18 23:59:59.999 (7日外・30日内・14日内): 日報なし・タグあり
      {
        created_time: '2026-12-18T14:59:59.999Z',
        properties: {
          タグ: { type: 'relation', relation: [{ id: 't2' }] },
          日報: { type: 'relation', relation: [] },
        },
      },
      // 20日前 JST 2026-12-06 10:00 (30日内・14日外): 日報あり・タグあり
      {
        created_time: '2026-12-06T01:00:00.000Z',
        properties: {
          タグ: { type: 'relation', relation: [{ id: 't3' }] },
          日報: { type: 'relation', relation: [{ id: 'd3' }] },
        },
      },
      // 31日前 (30日外なので集計対象外)
      {
        created_time: '2026-11-25T14:59:59.000Z',
        properties: {
          タグ: { type: 'relation', relation: [] },
          日報: { type: 'relation', relation: [] },
        },
      },
    ];

    const { summary, activity } = aggregatePostsDashboard(pages, schema, range, {
      pinnedCount: 12,
      pinnedTruncated: true,
      recentTruncated: true,
    });

    expect(summary).toEqual({
      pinnedCount: 12,
      pinnedTruncated: true,
      last7DaysCount: 3,
      last30DaysCount: 5,
      recentTruncated: true,
      dailyReportLinkedCount: 3,
      dailyReportLinkedRate: 60,
      untaggedCount: 2,
      untaggedRate: 40,
      latestPostAt: '2026-12-26T12:40:00.000Z',
    });

    expect(activity.rangeDays).toBe(30);
    const byDate = new Map(activity.days.map((d) => [d.date, d.count]));
    expect(byDate.get('2026-12-26')).toBe(2);
    expect(byDate.get('2026-12-19')).toBe(1);
    expect(byDate.get('2026-12-18')).toBe(1);
    expect(byDate.get('2026-12-13')).toBe(0);
    // 30日範囲内 (12/06) は days に含まれ、30日範囲外 (11/26) は含まれない
    expect(byDate.get('2026-12-06')).toBe(1);
    expect(byDate.has('2026-11-26')).toBe(false);
  });

  it('0件時は各カウント0・率0%・フォールバック最終投稿日時を返す', () => {
    const { summary, activity } = aggregatePostsDashboard([], schema, range, {
      pinnedCount: 0,
      pinnedTruncated: false,
      recentTruncated: false,
      fallbackLatestPostAt: '2026-10-01T00:00:00.000Z',
    });

    expect(summary).toEqual({
      pinnedCount: 0,
      pinnedTruncated: false,
      last7DaysCount: 0,
      last30DaysCount: 0,
      recentTruncated: false,
      dailyReportLinkedCount: 0,
      dailyReportLinkedRate: 0,
      untaggedCount: 0,
      untaggedRate: 0,
      latestPostAt: '2026-10-01T00:00:00.000Z',
    });
    expect(activity.days).toHaveLength(30);
    expect(activity.days.every((d) => d.count === 0)).toBe(true);
  });

  it('任意プロパティ不在または任意DB未設定時は該当指標を null にする', () => {
    const { summary: noPropsSummary } = aggregatePostsDashboard(
      [{ created_time: '2026-12-26T00:00:00.000Z', properties: {} }],
      { tagsKey: undefined, dailyReportKey: undefined },
      range,
      {
        pinnedCount: null,
        pinnedTruncated: false,
        recentTruncated: false,
      }
    );

    expect(noPropsSummary.pinnedCount).toBeNull();
    expect(noPropsSummary.dailyReportLinkedCount).toBeNull();
    expect(noPropsSummary.dailyReportLinkedRate).toBeNull();
    expect(noPropsSummary.untaggedCount).toBeNull();
    expect(noPropsSummary.untaggedRate).toBeNull();

    const { summary: unconfiguredDbSummary } = aggregatePostsDashboard(
      [{ created_time: '2026-12-26T00:00:00.000Z', properties: {} }],
      schema,
      range,
      {
        pinnedCount: 1,
        pinnedTruncated: false,
        recentTruncated: false,
        isTagsConfigured: false,
        isDailyReportConfigured: false,
      }
    );
    expect(unconfiguredDbSummary.dailyReportLinkedCount).toBeNull();
    expect(unconfiguredDbSummary.untaggedCount).toBeNull();
  });
});
