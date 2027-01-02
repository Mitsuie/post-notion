import { Hono } from 'hono';
import type { Bindings, TodayDailyReportResponse } from '../types.ts';
import { getNotionClient, validateEnv } from '../notion.ts';
import { findDailyReportPage, resolveTargetDate } from '../utils/dailyReport.ts';
import { invalidateSchemaCache, isValidationError } from '../utils/schema.ts';
import { toClientError } from '../utils/errors.ts';

export const dailyReportRouter = new Hono<{ Bindings: Bindings }>();

/**
 * 本日の日報ページの存在有無と Notion ページ URL を返す
 * - 日報DB未設定または必須環境変数不足時は Notion API を呼ばずに configured: false を返す
 * - Notion API エラー時はタイムライン体験を阻害しないよう HTTP 200 で connected: false を返す
 */
dailyReportRouter.get('/today', async (c) => {
  const env = c.env;
  const validation = validateEnv(env);
  const targetDate = resolveTargetDate(c.req.query('date'));

  if (!validation.valid || !validation.hasDailyReportDb || !env.NOTION_DAILY_REPORT_DATABASE_ID) {
    return c.json({
      configured: false,
      connected: false,
      exists: false,
      date: targetDate,
    } satisfies TodayDailyReportResponse);
  }

  const dailyDbId = env.NOTION_DAILY_REPORT_DATABASE_ID;
  const notion = getNotionClient(env.NOTION_API_KEY);

  try {
    const { targetDate: resolvedDate, page } = await findDailyReportPage(
      notion,
      dailyDbId,
      targetDate
    );

    if (page) {
      return c.json({
        configured: true,
        connected: true,
        exists: true,
        date: resolvedDate,
        url: page.url,
      } satisfies TodayDailyReportResponse);
    }

    return c.json({
      configured: true,
      connected: true,
      exists: false,
      date: resolvedDate,
    } satisfies TodayDailyReportResponse);
  } catch (error: unknown) {
    if (isValidationError(error)) {
      invalidateSchemaCache(dailyDbId);
    }
    console.warn('[dailyReport] 本日の日報ページ取得に失敗:', error);
    const { message } = toClientError(error, '日報DBへの接続に失敗しました');
    return c.json({
      configured: true,
      connected: false,
      exists: false,
      date: targetDate,
      error: message,
    } satisfies TodayDailyReportResponse);
  }
});
