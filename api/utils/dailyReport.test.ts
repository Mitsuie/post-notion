import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Client } from '@notionhq/client';
import {
  findDailyReportPage,
  getJapanTodayDateString,
  resolveDailyReportPageId,
  resolveNotionPageUrl,
  resolveTargetDate,
} from './dailyReport.ts';
import { invalidateSchemaCache } from './schema.ts';

function createFakeNotion(options: {
  results?: Array<Record<string, unknown>>;
  datePropName?: string;
  queryError?: Error;
}) {
  const propName = options.datePropName ?? '日付';
  const retrieveDatabase = vi.fn(async ({ database_id }: { database_id: string }) => ({
    data_sources: [{ id: `ds-${database_id}` }],
  }));
  const retrieveDataSource = vi.fn(async () => ({
    properties: {
      タイトル: { type: 'title' },
      [propName]: { type: 'date' },
    },
  }));
  const query = vi.fn(async () => {
    if (options.queryError) {
      throw options.queryError;
    }
    return {
      results: options.results ?? [],
      has_more: false,
      next_cursor: null,
    };
  });

  const client = {
    databases: { retrieve: retrieveDatabase },
    dataSources: { retrieve: retrieveDataSource, query },
  } as unknown as Client;

  return { client, query, retrieveDatabase, retrieveDataSource };
}

beforeEach(() => {
  invalidateSchemaCache();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('resolveTargetDate', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // 2026-12-26 15:30 UTC -> 2026-12-27 00:30 JST
    vi.setSystemTime(new Date('2026-12-26T15:30:00.000Z'));
  });

  it('実在する YYYY-MM-DD をそのまま採用する', () => {
    expect(resolveTargetDate('2026-05-10')).toBe('2026-05-10');
    expect(resolveTargetDate(' 2024-02-29 ')).toBe('2024-02-29'); // うるう年
  });

  it('未指定・空文字は Asia/Tokyo 当日へフォールバックする', () => {
    expect(getJapanTodayDateString()).toBe('2026-12-27');
    expect(resolveTargetDate(undefined)).toBe('2026-12-27');
    expect(resolveTargetDate('')).toBe('2026-12-27');
    expect(resolveTargetDate('   ')).toBe('2026-12-27');
  });

  it('不正フォーマットや実在しない日付は Asia/Tokyo 当日へフォールバックする', () => {
    expect(resolveTargetDate('2026/12/26')).toBe('2026-12-27');
    expect(resolveTargetDate('not-a-date')).toBe('2026-12-27');
    expect(resolveTargetDate('2026-02-30')).toBe('2026-12-27');
    expect(resolveTargetDate('2025-02-29')).toBe('2026-12-27'); // 平年の2/29
    expect(resolveTargetDate('2026-13-01')).toBe('2026-12-27');
  });
});

describe('resolveNotionPageUrl', () => {
  it('https:// で始まる有効な URL をそのまま返す', () => {
    expect(
      resolveNotionPageUrl({
        id: '11111111-2222-3333-4444-555555555555',
        url: 'https://www.notion.so/2026-12-26-11111111222233334444555555555555',
      })
    ).toBe('https://www.notion.so/2026-12-26-11111111222233334444555555555555');
  });

  it('url 欠損・非 https://・不正値時はハイフン除去した https://notion.so/<id> へフォールバックする', () => {
    const id = '11111111-2222-3333-4444-555555555555';
    const expected = 'https://notion.so/11111111222233334444555555555555';

    expect(resolveNotionPageUrl({ id })).toBe(expected);
    expect(resolveNotionPageUrl({ id, url: undefined })).toBe(expected);
    expect(resolveNotionPageUrl({ id, url: '' })).toBe(expected);
    expect(resolveNotionPageUrl({ id, url: 'http://www.notion.so/foo' })).toBe(expected);
    expect(resolveNotionPageUrl({ id, url: 'javascript:alert(1)' })).toBe(expected);
    expect(resolveNotionPageUrl({ id, url: 'https://' })).toBe(expected);
    expect(resolveNotionPageUrl({ id, url: 12345 })).toBe(expected);
  });
});

describe('findDailyReportPage', () => {
  it('該当ページがあるとき id と解決済み url を返す', async () => {
    const { client, query } = createFakeNotion({
      datePropName: 'Date',
      results: [
        {
          id: 'aaaa1111-bbbb-2222-cccc-3333dddd4444',
          url: 'https://www.notion.so/daily-aaaa1111bbbb2222cccc3333dddd4444',
        },
      ],
    });

    const result = await findDailyReportPage(client, 'daily-db', '2026-12-26');
    expect(result).toEqual({
      targetDate: '2026-12-26',
      page: {
        id: 'aaaa1111-bbbb-2222-cccc-3333dddd4444',
        url: 'https://www.notion.so/daily-aaaa1111bbbb2222cccc3333dddd4444',
      },
    });
    expect(query).toHaveBeenCalledWith({
      data_source_id: 'ds-daily-db',
      filter: {
        property: 'Date',
        date: { equals: '2026-12-26' },
      },
      page_size: 1,
    });
  });

  it('該当ページの url が欠損している場合は notion.so フォールバック URL を返す', async () => {
    const { client } = createFakeNotion({
      results: [{ id: 'aaaa1111-bbbb-2222-cccc-3333dddd4444' }],
    });

    const result = await findDailyReportPage(client, 'daily-db', '2026-12-26');
    expect(result).toEqual({
      targetDate: '2026-12-26',
      page: {
        id: 'aaaa1111-bbbb-2222-cccc-3333dddd4444',
        url: 'https://notion.so/aaaa1111bbbb2222cccc3333dddd4444',
      },
    });
  });

  it('該当ページがないときは page: null を返す', async () => {
    const { client } = createFakeNotion({ results: [] });

    const result = await findDailyReportPage(client, 'daily-db', '2026-12-26');
    expect(result).toEqual({
      targetDate: '2026-12-26',
      page: null,
    });
  });
});

describe('resolveDailyReportPageId', () => {
  it('該当ページがあるときは dailyPageId を返す', async () => {
    const { client } = createFakeNotion({
      results: [
        {
          id: 'daily-page-1',
          url: 'https://www.notion.so/daily-page-1',
        },
      ],
    });

    const result = await resolveDailyReportPageId(client, 'daily-db', '2026-12-26');
    expect(result).toEqual({ dailyPageId: 'daily-page-1' });
  });

  it('該当ページがないときは warning を返す', async () => {
    const { client } = createFakeNotion({ results: [] });

    const result = await resolveDailyReportPageId(client, 'daily-db', '2026-12-26');
    expect(result.dailyPageId).toBeUndefined();
    expect(result.warning).toContain('2026-12-26');
  });

  it('エラー時は生のエラー文字列を含めず定型 warning を返す', async () => {
    const { client } = createFakeNotion({
      queryError: Object.assign(new Error('SECRET_RAW_ERROR_DETAILS'), { code: 'unauthorized' }),
    });

    const result = await resolveDailyReportPageId(client, 'daily-db', '2026-12-26');
    expect(result.dailyPageId).toBeUndefined();
    expect(result.warning).toContain('Notion への接続権限がありません');
    expect(result.warning).not.toContain('SECRET_RAW_ERROR_DETAILS');
  });
});
