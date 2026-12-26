import { Hono } from 'hono';
import type { QueryDataSourceResponse } from '@notionhq/client';
import type { Bindings, DashboardData } from '../types.ts';
import { getNotionClient, validateEnv } from '../notion.ts';
import {
  filterUsedPostsProperties,
  findPropertyKey,
  parseTagsLimit,
  queryAllWithMeta,
} from '../utils/notion.ts';
import { resolvePostsSchema } from '../utils/schema.ts';
import { describeDbError, inspectDatabase, maskId } from '../utils/dbInspect.ts';
import {
  aggregatePostsDashboard,
  resolveDashboardDateRange,
  type DashboardPostPageLike,
} from '../utils/dashboardStats.ts';

// Cloudflare Workers 無料枠（50 サブリクエスト/リクエスト）に対し十分な安全マージンを保つ上限
export const MAX_RECENT_POSTS_PAGES = 10; // 最大 1,000 件
export const MAX_PINNED_POSTS_PAGES = 5; // 最大 500 件
export const MAX_TAGS_PAGES = 5; // 最大 500 件

export const dashboardRouter = new Hono<{ Bindings: Bindings }>();

function extractCreatedTime(item: QueryDataSourceResponse['results'][number] | undefined): string | null {
  if (!item || !('created_time' in item) || typeof item.created_time !== 'string') {
    return null;
  }
  return item.created_time;
}

function toDashboardPostPages(
  results: QueryDataSourceResponse['results']
): DashboardPostPageLike[] {
  const pages: DashboardPostPageLike[] = [];
  for (const item of results) {
    if (!('created_time' in item) || typeof item.created_time !== 'string') continue;
    const properties =
      'properties' in item && item.properties && typeof item.properties === 'object'
        ? (item.properties as DashboardPostPageLike['properties'])
        : undefined;
    pages.push({
      created_time: item.created_time,
      properties,
    });
  }
  return pages;
}

dashboardRouter.get('/', async (c) => {
  const env = c.env;
  const validation = validateEnv(env);
  const now = new Date().toISOString();
  const hasTagsDb = !!env.NOTION_TAGS_DATABASE_ID && env.NOTION_TAGS_DATABASE_ID.trim() !== '';
  const hasDailyReportDb =
    !!env.NOTION_DAILY_REPORT_DATABASE_ID && env.NOTION_DAILY_REPORT_DATABASE_ID.trim() !== '';

  if (!validation.valid) {
    return c.json({
      status: 'error',
      timestamp: now,
      environment: {
        configured: false,
        notionApiKeyConfigured: !!env.NOTION_API_KEY && env.NOTION_API_KEY.trim() !== '',
        missing: validation.missing,
      },
      summary: null,
      activity: null,
      postsDb: {
        connected: false,
        title: 'ポストDB',
        error: '環境変数が未設定です',
      },
      tagsDb: {
        connected: false,
        configured: hasTagsDb,
        title: 'タグDB',
        ...(hasTagsDb ? { error: '環境変数が未設定です' } : {}),
      },
      dailyReportDb: {
        connected: false,
        configured: hasDailyReportDb,
        title: '日報DB',
        ...(hasDailyReportDb ? { error: '環境変数が未設定です' } : {}),
      },
    } satisfies DashboardData);
  }

  const range = resolveDashboardDateRange(c.req.query('date'), c.req.query('tzOffset'));
  const notion = getNotionClient(env.NOTION_API_KEY);

  // Posts DB・Tags DB・Daily Report DB を並行処理（1 DB が失敗しても他は返却する）
  const [postsResult, tagsResult, dailyReportResult] = await Promise.allSettled([
    (async () => {
      const db = await inspectDatabase(notion, env.NOTION_POSTS_DATABASE_ID, 'ポストDB');
      const schema = resolvePostsSchema(db.properties);

      const [recentRes, pinnedRes] = await Promise.all([
        queryAllWithMeta(
          notion,
          {
            data_source_id: db.dataSourceId,
            filter: {
              timestamp: 'created_time',
              created_time: { on_or_after: range.from30DaysIso },
            },
            sorts: [{ timestamp: 'created_time', direction: 'descending' }],
          },
          MAX_RECENT_POSTS_PAGES
        ),
        schema.pinnedKey
          ? queryAllWithMeta(
              notion,
              {
                data_source_id: db.dataSourceId,
                filter: {
                  property: schema.pinnedKey,
                  checkbox: { equals: true },
                },
              },
              MAX_PINNED_POSTS_PAGES
            )
          : Promise.resolve(null),
      ]);

      // 直近 30 日内に投稿がない場合のみ、フォールバック 1 クエリで最終投稿日時を取得
      let fallbackLatestPostAt: string | null = null;
      if (recentRes.results.length === 0) {
        const latestRes = await notion.dataSources.query({
          data_source_id: db.dataSourceId,
          sorts: [{ timestamp: 'created_time', direction: 'descending' }],
          page_size: 1,
        });
        fallbackLatestPostAt = extractCreatedTime(latestRes.results[0]);
      }

      const aggregated = aggregatePostsDashboard(
        toDashboardPostPages(recentRes.results),
        schema,
        range,
        {
          pinnedCount: pinnedRes ? pinnedRes.results.length : null,
          pinnedTruncated: pinnedRes ? pinnedRes.truncated : false,
          recentTruncated: recentRes.truncated,
          fallbackLatestPostAt,
          isTagsConfigured: hasTagsDb,
          isDailyReportConfigured: hasDailyReportDb,
        }
      );

      return {
        postsDb: {
          connected: true,
          title: db.title,
          idMasked: maskId(env.NOTION_POSTS_DATABASE_ID),
          properties: filterUsedPostsProperties(db.properties),
          accessible: true,
          warning: db.warning,
        },
        summary: aggregated.summary,
        activity: aggregated.activity,
      };
    })(),
    (async () => {
      if (!hasTagsDb || !env.NOTION_TAGS_DATABASE_ID) {
        return {
          connected: false,
          configured: false,
          title: 'タグDB',
        };
      }
      const db = await inspectDatabase(notion, env.NOTION_TAGS_DATABASE_ID, 'タグDB');
      const tagRes = await queryAllWithMeta(
        notion,
        { data_source_id: db.dataSourceId },
        MAX_TAGS_PAGES
      );
      return {
        connected: true,
        configured: true,
        title: db.title,
        idMasked: maskId(env.NOTION_TAGS_DATABASE_ID),
        tagsCount: tagRes.results.length,
        tagsTruncated: tagRes.truncated,
        tagsLimit: parseTagsLimit(env.NOTION_TAGS_LIMIT),
        accessible: true,
        warning: db.warning,
      };
    })(),
    (async () => {
      if (!hasDailyReportDb || !env.NOTION_DAILY_REPORT_DATABASE_ID) {
        return {
          connected: false,
          configured: false,
          title: '日報DB',
        };
      }
      const db = await inspectDatabase(notion, env.NOTION_DAILY_REPORT_DATABASE_ID, '日報DB');
      const dateKey =
        findPropertyKey(db.properties, ['日付', 'Date', '作成日'], 'date', {
          allowTypeFallback: true,
        }) || '日付';
      const todayQuery = await notion.dataSources.query({
        data_source_id: db.dataSourceId,
        filter: {
          property: dateKey,
          date: { equals: range.todayDate },
        },
        page_size: 1,
      });

      return {
        connected: true,
        configured: true,
        title: db.title,
        idMasked: maskId(env.NOTION_DAILY_REPORT_DATABASE_ID),
        properties: Object.keys(db.properties),
        todayPageExists: todayQuery.results.length > 0,
        todayDate: range.todayDate,
        accessible: true,
        warning: db.warning,
      };
    })(),
  ]);

  const postsDb =
    postsResult.status === 'fulfilled'
      ? postsResult.value.postsDb
      : {
          connected: false,
          title: 'ポストDB',
          idMasked: maskId(env.NOTION_POSTS_DATABASE_ID),
          error: describeDbError(postsResult.reason, 'dashboard'),
        };

  const summary = postsResult.status === 'fulfilled' ? postsResult.value.summary : null;
  const activity = postsResult.status === 'fulfilled' ? postsResult.value.activity : null;

  const tagsDb =
    tagsResult.status === 'fulfilled'
      ? tagsResult.value
      : {
          connected: false,
          configured: hasTagsDb,
          title: 'タグDB',
          idMasked: maskId(env.NOTION_TAGS_DATABASE_ID),
          error: describeDbError(tagsResult.reason, 'dashboard'),
        };

  const dailyReportDb =
    dailyReportResult.status === 'fulfilled'
      ? dailyReportResult.value
      : {
          connected: false,
          configured: hasDailyReportDb,
          title: '日報DB',
          idMasked: maskId(env.NOTION_DAILY_REPORT_DATABASE_ID),
          error: describeDbError(dailyReportResult.reason, 'dashboard'),
        };

  const isAllOk =
    postsDb.connected &&
    (tagsDb.connected || !hasTagsDb) &&
    (dailyReportDb.connected || !hasDailyReportDb);

  return c.json({
    status: isAllOk ? 'ok' : 'degraded',
    timestamp: now,
    environment: {
      configured: true,
      notionApiKeyConfigured: true,
    },
    summary,
    activity,
    postsDb,
    tagsDb,
    dailyReportDb,
  } satisfies DashboardData);
});
