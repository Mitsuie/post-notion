/**
 * localStorage キー定義（DOM 非依存のため、Node テスト等からも安全に参照できる）
 * - キー文字列は既存値を変更しない（保存済みの設定・下書きが失われるため）
 */
export const STORAGE_KEYS = {
  theme: 'post-notion-theme',
  sortOrder: 'post-notion-sort-order',
  sortPin: 'post-notion-sort-pin',
  draft: 'post-notion-draft',
  defaultPinned: 'post-notion-pref-default-pinned',
  defaultDailyReport: 'post-notion-pref-default-daily-report',
  requireTag: 'post-notion-pref-require-tag',
  queryCache: 'post-notion-query-cache',
  dashboardWeekStart: 'post-notion-dashboard-week-start',
} as const;

export type StorageKey = (typeof STORAGE_KEYS)[keyof typeof STORAGE_KEYS];
