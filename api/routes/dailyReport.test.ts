import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Client } from '@notionhq/client';
import { app } from '../app.ts';
import { invalidateSchemaCache } from '../utils/schema.ts';

const ORIGIN = 'http://localhost';
const POSTS_DB = '0123456789abcdef0123456789abcdef';
const DAILY_DB = '00000000111111112222222233333333';
const DAILY_DS = 'aaaaaaaa-0000-0000-0000-000000000003';
const ENV: Record<string, string> = {
  NOTION_API_KEY: 'secret_key',
  NOTION_POSTS_DATABASE_ID: POSTS_DB,
  NOTION_DAILY_REPORT_DATABASE_ID: DAILY_DB,
};

function getTodayDailyReport(query = 'date=2026-12-26', env: Record<string, string> = ENV) {
  const qs = query ? `?${query}` : '';
  return app.request(`${ORIGIN}/api/daily-report/today${qs}`, {}, env);
}

let notion: ReturnType<typeof vi.fn>;

beforeEach(() => {
  invalidateSchemaCache();
  notion = vi.fn();
  vi.spyOn(Client.prototype as any, 'request').mockImplementation(notion as any);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

function mockDailyReportNotion(options: {
  pages?: Array<Record<string, unknown>>;
  queryError?: Error;
}) {
  notion.mockImplementation(async ({ path, method }: any) => {
    const [kind, id, action] = path.split('/');
    if (method === 'get' && kind === 'databases' && id === DAILY_DB) {
      return {
        title: [{ plain_text: '日報DB' }],
        data_sources: [{ id: DAILY_DS }],
      };
    }
    if (method === 'get' && kind === 'data_sources' && id === DAILY_DS && !action) {
      return {
        properties: {
          タイトル: { type: 'title' },
          日付: { type: 'date' },
        },
      };
    }
    if (method === 'post' && kind === 'data_sources' && id === DAILY_DS && action === 'query') {
      if (options.queryError) {
        throw options.queryError;
      }
      return {
        results: options.pages ?? [],
        has_more: false,
        next_cursor: null,
      };
    }
    throw new Error(`unexpected ${method} ${path}`);
  });
}

describe('GET /api/daily-report/today', () => {
  it('日報DB未設定時は Notion API を呼ばず configured: false を返す', async () => {
    const res = await getTodayDailyReport('date=2026-12-26', {
      NOTION_API_KEY: 'secret_key',
      NOTION_POSTS_DATABASE_ID: POSTS_DB,
      NOTION_DAILY_REPORT_DATABASE_ID: '   ',
    });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      configured: false,
      connected: false,
      exists: false,
      date: '2026-12-26',
    });
    expect(notion).not.toHaveBeenCalled();
  });

  it('必須環境変数（APIキー / Posts DB）不足時は Notion API を呼ばず configured: false を返す', async () => {
    const res = await getTodayDailyReport('date=2026-12-26', {
      NOTION_API_KEY: '',
      NOTION_POSTS_DATABASE_ID: POSTS_DB,
      NOTION_DAILY_REPORT_DATABASE_ID: DAILY_DB,
    });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      configured: false,
      connected: false,
      exists: false,
      date: '2026-12-26',
    });
    expect(notion).not.toHaveBeenCalled();
  });

  it('日報DB接続済み・当日ページありのとき exists: true と url を返す', async () => {
    mockDailyReportNotion({
      pages: [
        {
          id: '11111111-2222-3333-4444-555555555555',
          url: 'https://www.notion.so/2026-12-26-11111111222233334444555555555555',
        },
      ],
    });

    const res = await getTodayDailyReport('date=2026-12-26');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      configured: true,
      connected: true,
      exists: true,
      date: '2026-12-26',
      url: 'https://www.notion.so/2026-12-26-11111111222233334444555555555555',
    });
  });

  it('日報DB接続済み・当日ページなしのとき exists: false（url なし）を返す', async () => {
    mockDailyReportNotion({ pages: [] });

    const res = await getTodayDailyReport('date=2026-12-26');
    expect(res.status).toBe(200);
    const json: any = await res.json();
    expect(json).toEqual({
      configured: true,
      connected: true,
      exists: false,
      date: '2026-12-26',
    });
    expect('url' in json).toBe(false);
  });

  it('Notion API エラー時は HTTP 200 で connected: false と安全な定型エラーメッセージを返す', async () => {
    mockDailyReportNotion({
      queryError: Object.assign(new Error('SECRET_INTERNAL_NOTION_ERROR'), {
        code: 'unauthorized',
      }),
    });

    const res = await getTodayDailyReport('date=2026-12-26');
    expect(res.status).toBe(200);
    const json: any = await res.json();
    expect(json).toEqual({
      configured: true,
      connected: false,
      exists: false,
      date: '2026-12-26',
      error: 'Notion への接続権限がありません。インテグレーション設定を確認してください',
    });
    expect(JSON.stringify(json)).not.toContain('SECRET_INTERNAL_NOTION_ERROR');
  });

  it('validation_error 時はスキーマキャッシュが破棄され、次回リクエストで再解決される', async () => {
    let queryAttempts = 0;
    let dbRetrieveCount = 0;
    let dsRetrieveCount = 0;

    notion.mockImplementation(async ({ path, method }: any) => {
      const [kind, id, action] = path.split('/');
      if (method === 'get' && kind === 'databases' && id === DAILY_DB) {
        dbRetrieveCount++;
        return { data_sources: [{ id: DAILY_DS }] };
      }
      if (method === 'get' && kind === 'data_sources' && id === DAILY_DS && !action) {
        dsRetrieveCount++;
        return {
          properties: {
            タイトル: { type: 'title' },
            [dsRetrieveCount === 1 ? '旧日付' : '新日付']: { type: 'date' },
          },
        };
      }
      if (method === 'post' && kind === 'data_sources' && id === DAILY_DS && action === 'query') {
        queryAttempts++;
        if (queryAttempts === 1) {
          throw Object.assign(new Error('Could not find property with name: 旧日付'), {
            code: 'validation_error',
          });
        }
        return {
          results: [
            {
              id: 'aaaa1111-2222-3333-4444-555555555555',
              url: 'https://www.notion.so/daily-after-retry',
            },
          ],
          has_more: false,
          next_cursor: null,
        };
      }
      throw new Error(`unexpected ${method} ${path}`);
    });

    const firstRes = await getTodayDailyReport('date=2026-12-26');
    expect(firstRes.status).toBe(200);
    const firstJson: any = await firstRes.json();
    expect(firstJson).toEqual({
      configured: true,
      connected: false,
      exists: false,
      date: '2026-12-26',
      error: '日報DBへの接続に失敗しました',
    });
    expect(JSON.stringify(firstJson)).not.toContain('旧日付');
    expect(dbRetrieveCount).toBe(1);
    expect(dsRetrieveCount).toBe(1);

    // スキーマキャッシュが破棄されているため、2回目で databases.retrieve / dataSources.retrieve が再実行される
    const secondRes = await getTodayDailyReport('date=2026-12-26');
    expect(secondRes.status).toBe(200);
    expect(await secondRes.json()).toEqual({
      configured: true,
      connected: true,
      exists: true,
      date: '2026-12-26',
      url: 'https://www.notion.so/daily-after-retry',
    });
    expect(dbRetrieveCount).toBe(2);
    expect(dsRetrieveCount).toBe(2);
  });
});
