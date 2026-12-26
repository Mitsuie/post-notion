import type { Client } from '@notionhq/client';
import { pickDataSource } from './schema.ts';
import { toClientError } from './errors.ts';

/**
 * 接続確認の失敗理由を定型文に変換する
 * - Notion の生メッセージは返さず、原因の切り分けに必要な粒度のみ残す
 */
export function describeDbError(reason: unknown, logPrefix: string = 'status'): string {
  console.error(`[${logPrefix}] Notion database check failed:`, reason);
  return toClientError(reason, 'データベースに接続できませんでした').message;
}

/**
 * データベースのタイトルと、使用するデータソースのプロパティ定義を取得する
 * - 診断用のため、スキーマキャッシュを使わず毎回 Notion に問い合わせる
 * - データソースが複数ある場合は先頭を使い、警告文を返す（schema.ts の getDataSourceId と同じ選び方）
 */
export async function inspectDatabase(notion: Client, databaseId: string, fallbackTitle: string) {
  const db = await notion.databases.retrieve({ database_id: databaseId });
  const { dataSourceId, dataSourceCount } = pickDataSource(db, databaseId);
  const dataSource = await notion.dataSources.retrieve({ data_source_id: dataSourceId });
  return {
    title: ('title' in db ? db.title?.map((t) => t.plain_text).join('') : undefined) || fallbackTitle,
    dataSourceId,
    properties: ('properties' in dataSource ? dataSource.properties : undefined) || {},
    warning:
      dataSourceCount > 1
        ? `データソースが ${dataSourceCount} 件あるため、先頭のデータソースを使用しています`
        : undefined,
  };
}

/**
 * ID を安全にマスク表示（例: 3e32...85f0）
 */
export function maskId(id?: string): string {
  if (!id || id.length < 8) return '****';
  return `${id.substring(0, 4)}...${id.substring(id.length - 4)}`;
}
