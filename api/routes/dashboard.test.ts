import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Client } from '@notionhq/client';
import { app } from '../app.ts';

const ORIGIN = 'http://localhost';
const POSTS_DB = '0123456789abcdef0123456789abcdef';
const TAGS_DB = 'fedcba9876543210fedcba9876543210';
const DAILY_DB = '00000000111111112222222233333333';
const POSTS_DS = 'aaaaaaaa-0000-0000-0000-000000000001';
const TAGS_DS = 'aaaaaaaa-0000-0000-0000-000000000002';
const DAILY_DS = 'aaaaaaaa-0000-0000-0000-000000000003';
const ENV: Record<string, string> = {
  NOTION_API_KEY: 'secret_key',
  NOTION_POSTS_DATABASE_ID: POSTS_DB,
  NOTION_TAGS_DATABASE_ID: TAGS_DB,
  NOTION_TAGS_LIMIT: '3',
  NOTION_DAILY_REPORT_DATABASE_ID: DAILY_DB,
};

function getDashboard(query = 'date=2026-12-26&tzOffset=-540', env: Record<string, string> = ENV) {
  const qs = query ? `?${query}` : '';
  return app.request(`${ORIGIN}/api/dashboard${qs}`, {}, env);
}

let notion: ReturnType<typeof vi.fn>;
beforeEach(() => {
  notion = vi.fn();
  vi.spyOn(Client.prototype as any, 'request').mockImplementation(notion as any);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

interface MockOptions {
  recentPosts?: any[];
  pinnedPosts?: any[];
  fallbackLatestPost?: any | null;
  tags?: any[];
  todayDailyPages?: any[];
  failPath?: { path: string; error: Error };
}

function mockNotionDashboard(options: MockOptions = {}) {
  const databases: Record<string, { title: string; dataSources: string[] }> = {
    [POSTS_DB]: { title: 'ポストDB', dataSources: [POSTS_DS] },
    [TAGS_DB]: { title: 'タグDB', dataSources: [TAGS_DS] },
    [DAILY_DB]: { title: '日報DB', dataSources: [DAILY_DS] },
  };
  const properties: Record<string, Record<string, { type: string }>> = {
    [POSTS_DS]: {
      タイトル: { type: 'title' },
      タグ: { type: 'relation' },
      ピン留め: { type: 'checkbox' },
      日報: { type: 'relation' },
      作成日時: { type: 'created_time' },
      メモ: { type: 'rich_text' },
    },
    [TAGS_DS]: { Name: { type: 'title' } },
    [DAILY_DS]: { 日付: { type: 'date' }, タイトル: { type: 'title' } },
  };

  notion.mockImplementation(async ({ path, method, body }: any) => {
    if (options.failPath && path === options.failPath.path) {
      throw options.failPath.error;
    }
    const [kind, id, action] = path.split('/');
    if (method === 'get' && kind === 'databases' && databases[id]) {
      const db = databases[id];
      return {
        title: [{ plain_text: db.title }],
        data_sources: db.dataSources.map((dsId) => ({ id: dsId })),
      };
    }
    if (method === 'get' && kind === 'data_sources' && !action && properties[id]) {
      return { properties: properties[id] };
    }
    if (method === 'post' && kind === 'data_sources' && action === 'query') {
      if (id === POSTS_DS) {
        if (body?.filter?.property === 'ピン留め') {
          return {
            results: options.pinnedPosts ?? [],
            has_more: false,
            next_cursor: null,
          };
        }
        if (body?.filter?.timestamp === 'created_time') {
          return {
            results: options.recentPosts ?? [],
            has_more: false,
            next_cursor: null,
          };
        }
        // フォールバック最新1件クエリ（filter なし・page_size: 1）
        return {
          results: options.fallbackLatestPost ? [options.fallbackLatestPost] : [],
          has_more: false,
          next_cursor: null,
        };
      }
      if (id === TAGS_DS) {
        return {
          results: options.tags ?? [{ id: 'tag-1' }, { id: 'tag-2' }],
          has_more: false,
          next_cursor: null,
        };
      }
      if (id === DAILY_DS) {
        return {
          results: options.todayDailyPages ?? [],
          has_more: false,
          next_cursor: null,
        };
      }
    }
    throw new Error(`unexpected ${method} ${path}`);
  });
}

describe('GET /api/dashboard', () => {
  it('必須の環境変数が未設定なら Notion を呼ばずに status: error を返す', async () => {
    const res = await getDashboard('date=2026-12-26&tzOffset=-540', {
      ...ENV,
      NOTION_API_KEY: '',
      NOTION_POSTS_DATABASE_ID: ' ',
    });
    expect(res.status).toBe(200);
    const json: any = await res.json();
    expect(json).toMatchObject({
      status: 'error',
      environment: {
        configured: false,
        notionApiKeyConfigured: false,
        missing: ['NOTION_API_KEY', 'NOTION_POSTS_DATABASE_ID'],
      },
      summary: null,
      activity: null,
      postsDb: { connected: false, error: '環境変数が未設定です' },
      tagsDb: { connected: false, configured: true, error: '環境変数が未設定です' },
      dailyReportDb: { connected: false, configured: true, error: '環境変数が未設定です' },
    });
    expect(notion).not.toHaveBeenCalled();
  });

  it('3 DB すべて正常接続時、サマリー・30日間アクティビティ・タグ件数・本日の日報有無・マスクIDを返す', async () => {
    mockNotionDashboard({
      recentPosts: [
        {
          id: 'post-1',
          created_time: '2026-12-26T12:40:00.000Z', // JST 12/26 21:40
          properties: {
            タグ: { type: 'relation', relation: [{ id: 't1' }] },
            日報: { type: 'relation', relation: [{ id: 'd1' }] },
          },
        },
        {
          id: 'post-2',
          created_time: '2026-12-20T01:00:00.000Z', // JST 12/20 10:00 (7日以内)
          properties: {
            タグ: { type: 'relation', relation: [] },
            日報: { type: 'relation', relation: [] },
          },
        },
        {
          id: 'post-3',
          created_time: '2026-12-10T01:00:00.000Z', // JST 12/10 (30日以内・7日外・14日外)
          properties: {
            タグ: { type: 'relation', relation: [{ id: 't2' }] },
            日報: { type: 'relation', relation: [{ id: 'd2' }] },
          },
        },
      ],
      pinnedPosts: [{ id: 'pin-1' }, { id: 'pin-2' }],
      tags: [{ id: 'tag-1' }, { id: 'tag-2' }, { id: 'tag-3' }],
      todayDailyPages: [{ id: 'daily-2026-12-26' }],
    });

    const res = await getDashboard();
    expect(res.status).toBe(200);
    const json: any = await res.json();

    expect(json.status).toBe('ok');
    expect(json.environment).toEqual({ configured: true, notionApiKeyConfigured: true });
    expect(json.summary).toEqual({
      pinnedCount: 2,
      pinnedTruncated: false,
      last7DaysCount: 2,
      last30DaysCount: 3,
      recentTruncated: false,
      dailyReportLinkedCount: 2,
      dailyReportLinkedRate: 67,
      untaggedCount: 1,
      untaggedRate: 33,
      latestPostAt: '2026-12-26T12:40:00.000Z',
    });
    expect(json.activity.rangeDays).toBe(30);
    expect(json.activity.days).toHaveLength(30);
    expect(json.activity.days[0].date).toBe('2026-11-27');
    expect(json.activity.days[29].date).toBe('2026-12-26');
    expect(json.activity.days.find((d: any) => d.date === '2026-12-26')?.count).toBe(1);
    expect(json.activity.days.find((d: any) => d.date === '2026-12-20')?.count).toBe(1);
    expect(json.activity.days.find((d: any) => d.date === '2026-12-10')?.count).toBe(1);

    expect(json.postsDb).toEqual({
      connected: true,
      title: 'ポストDB',
      idMasked: '0123...cdef',
      properties: ['タイトル', 'タグ', 'ピン留め', '日報', '作成日時'],
      accessible: true,
    });
    expect(json.tagsDb).toEqual({
      connected: true,
      configured: true,
      title: 'タグDB',
      idMasked: 'fedc...3210',
      tagsCount: 3,
      tagsTruncated: false,
      tagsLimit: 3,
      accessible: true,
    });
    expect(json.dailyReportDb).toEqual({
      connected: true,
      configured: true,
      title: '日報DB',
      idMasked: '0000...3333',
      properties: ['日付', 'タイトル'],
      todayPageExists: true,
      todayDate: '2026-12-26',
      accessible: true,
    });

    const raw = JSON.stringify(json);
    expect(raw).not.toContain(POSTS_DB);
    expect(raw).not.toContain(TAGS_DB);
    expect(raw).not.toContain(DAILY_DB);
  });

  it('直近 30 日が 0 件のときフォールバック 1 クエリで過去投稿の latestPostAt を取得する', async () => {
    mockNotionDashboard({
      recentPosts: [],
      pinnedPosts: [],
      fallbackLatestPost: {
        id: 'old-post',
        created_time: '2026-08-15T03:00:00.000Z',
      },
      todayDailyPages: [],
    });

    const json: any = await (await getDashboard()).json();
    expect(json.status).toBe('ok');
    expect(json.summary.last30DaysCount).toBe(0);
    expect(json.summary.latestPostAt).toBe('2026-08-15T03:00:00.000Z');
    expect(json.dailyReportDb.todayPageExists).toBe(false);

    const fallbackCalls = notion.mock.calls.filter(
      ([args]: any) =>
        args.path === `data_sources/${POSTS_DS}/query` &&
        args.body?.page_size === 1 &&
        !args.body?.filter
    );
    expect(fallbackCalls).toHaveLength(1);
  });

  it('一部 DB エラー時は status: degraded となり、生の Notion エラー詳細が露出しない', async () => {
    mockNotionDashboard({
      recentPosts: [],
      failPath: {
        path: `data_sources/${TAGS_DS}/query`,
        error: Object.assign(new Error('SECRET_INTERNAL_TOKEN_LEAK'), { code: 'unauthorized' }),
      },
    });

    const json: any = await (await getDashboard()).json();
    expect(json.status).toBe('degraded');
    expect(json.postsDb.connected).toBe(true);
    expect(json.dailyReportDb.connected).toBe(true);
    expect(json.tagsDb).toEqual({
      connected: false,
      configured: true,
      title: 'タグDB',
      idMasked: 'fedc...3210',
      error: 'Notion への接続権限がありません。インテグレーション設定を確認してください',
    });
    expect(JSON.stringify(json)).not.toContain('SECRET_INTERNAL_TOKEN_LEAK');
  });

  it('任意 DB（タグ DB / 日報 DB）未設定時は該当 DB を問い合わせずに status: ok を返す', async () => {
    mockNotionDashboard({
      recentPosts: [
        {
          id: 'post-1',
          created_time: '2026-12-26T00:00:00.000Z',
          properties: {},
        },
      ],
      pinnedPosts: [{ id: 'pin-1' }],
    });

    const json: any = await (
      await getDashboard('date=2026-12-26&tzOffset=-540', {
        NOTION_API_KEY: 'secret_key',
        NOTION_POSTS_DATABASE_ID: POSTS_DB,
        NOTION_TAGS_DATABASE_ID: '',
        NOTION_DAILY_REPORT_DATABASE_ID: '   ',
      })
    ).json();

    expect(json.status).toBe('ok');
    expect(json.postsDb.connected).toBe(true);
    expect(json.tagsDb).toEqual({ connected: false, configured: false, title: 'タグDB' });
    expect(json.dailyReportDb).toEqual({ connected: false, configured: false, title: '日報DB' });
    expect(json.summary.dailyReportLinkedCount).toBeNull();
    expect(json.summary.untaggedCount).toBeNull();

    const paths = notion.mock.calls.map(([args]: any) => args.path);
    expect(
      paths.some(
        (p: string) =>
          p.includes(TAGS_DB) || p.includes(TAGS_DS) || p.includes(DAILY_DB) || p.includes(DAILY_DS)
      )
    ).toBe(false);
  });
});
