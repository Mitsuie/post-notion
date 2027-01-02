import type { Client } from '@notionhq/client';
import { getDailyReportDateKey, getDataSourceId } from './schema.ts';
import { toClientError } from './errors.ts';

export interface ResolveDailyReportResult {
  dailyPageId?: string;
  warning?: string;
}

export interface DailyReportPageRef {
  id: string;
  url: string;
}

export interface FindDailyReportPageResult {
  targetDate: string;
  page: DailyReportPageRef | null;
}

/**
 * 日本時間（Asia/Tokyo）の当日日付（YYYY-MM-DD）を取得
 */
export function getJapanTodayDateString(): string {
  return new Intl.DateTimeFormat('ja-JP', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
    .format(new Date())
    .replace(/\//g, '-');
}

/**
 * クライアント指定の日付文字列を検証し、実在する YYYY-MM-DD であればそのまま採用する。
 * 未指定または不正値（実在しない日付を含む）の場合は Asia/Tokyo の当日日付へフォールバックする。
 */
export function resolveTargetDate(clientDate?: string): string {
  const trimmed = clientDate?.trim();
  if (!trimmed || !/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return getJapanTodayDateString();
  }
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
    return getJapanTodayDateString();
  }
  return trimmed;
}

/**
 * Notion ページの公開 URL を解決する。
 * https:// で始まる有効な URL がない場合はページ ID から Notion URL を組み立てる。
 */
export function resolveNotionPageUrl(page: { id: string; url?: unknown }): string {
  if (typeof page.url === 'string' && /^https:\/\/[^/\s]+/.test(page.url)) {
    return page.url;
  }
  return `https://notion.so/${page.id.replace(/-/g, '')}`;
}

/**
 * 日報データベースから指定日付（または当日）の日報ページを検索する
 */
export async function findDailyReportPage(
  notion: Client,
  dailyDbId: string,
  clientDate?: string
): Promise<FindDailyReportPageResult> {
  const targetDate = resolveTargetDate(clientDate);

  // 日報DBのプロパティから日付プロパティ名を自動解決（5分間キャッシュ）
  const dateKey = await getDailyReportDateKey(notion, dailyDbId);

  // 当日の日報ページをクエリ検索
  const dailyQuery = await notion.dataSources.query({
    data_source_id: await getDataSourceId(notion, dailyDbId),
    filter: {
      property: dateKey,
      date: {
        equals: targetDate,
      },
    },
    page_size: 1,
  });

  const first = dailyQuery.results[0];
  if (!first) {
    return { targetDate, page: null };
  }

  const rawUrl = 'url' in first ? first.url : undefined;
  return {
    targetDate,
    page: {
      id: first.id,
      url: resolveNotionPageUrl({ id: first.id, url: rawUrl }),
    },
  };
}

/**
 * 日報データベースから指定日付（または当日）の日報ページIDを検索・解決するヘルパー
 */
export async function resolveDailyReportPageId(
  notion: Client,
  dailyDbId: string,
  clientDate?: string
): Promise<ResolveDailyReportResult> {
  try {
    const { targetDate, page } = await findDailyReportPage(notion, dailyDbId, clientDate);

    if (page) {
      return {
        dailyPageId: page.id,
      };
    }

    const warning = `日付 ${targetDate} の日報ページが見つからなかったため、日報リレーション付与をスキップしました`;
    console.warn(`[dailyReport] ${warning}`);
    return { warning };
  } catch (error: unknown) {
    console.warn('[dailyReport] 日報リレーション解決中にエラーが発生:', error);
    // Notion の生のエラーメッセージは返さず、定型文に変換する
    const { message } = toClientError(error, '日報の検索に失敗しました');
    return {
      warning: `日報連携処理中にエラーが発生したためスキップしました（${message}）`,
    };
  }
}
