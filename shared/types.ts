/**
 * BFF（api/）とフロントエンド（src/）で共有する API 契約型定義。
 * DOM / Node / Cloudflare Workers のランタイムや外部ライブラリに依存しない純粋な型のみを定義する。
 */

export interface TagItem {
  id: string;
  name: string;
}

export interface TagsResponse {
  tags: TagItem[];
  configured?: boolean;
  limit?: number | null;
}

// GET /api/config のレスポンス（タグ DB・日報 DB が設定済みか。接続できるかは含まない）
export interface AppConfigResponse {
  tagsConfigured: boolean;
  dailyReportConfigured: boolean;
}

// GET /api/daily-report/today のレスポンス
export interface TodayDailyReportResponse {
  configured: boolean;
  connected: boolean;
  exists: boolean;
  date: string; // YYYY-MM-DD（検索対象となった日付）
  url?: string; // exists === true のときの Notion ページ URL
  error?: string; // connected === false のときの安全なエラーメッセージ
}

export interface PostTagRef {
  id: string;
  name?: string;
}

export interface PostItem {
  id: string;
  title: string;
  createdTime: string;
  createdBy: {
    id: string;
    name: string;
    avatarUrl?: string;
  };
  tags: PostTagRef[];
  pinned: boolean;
  dailyReport?: {
    id: string;
  } | null;
  commentsCount?: number;
  url?: string;
}

// GET /api/posts の1ページ分のレスポンス
export interface PostsPageResponse<T extends PostItem = PostItem> {
  posts: T[];
  nextCursor: string | null;
  hasMore: boolean;
}

export interface CreatePostPayload {
  title: string;
  body?: string;
  tagIds?: string[];
  pinned?: boolean;
  linkDailyReport?: boolean;
  clientDate?: string;
}

// POST /api/posts のレスポンス
export interface CreatePostResult {
  success: boolean;
  id: string;
  dailyReportLinked: boolean;
  // 日報未連携・本文の一部追記失敗など、投稿自体は成功したが利用者に知らせたい内容
  warning?: string;
}

export interface UpdatePostPayload {
  pinned?: boolean;
  archived?: boolean; // true でページをアーカイブ（Notion のゴミ箱へ移動）
  title?: string; // タイトルの変更（改行はスペースに置換）
}

// GET /api/posts/:id/blocks のレスポンス
export interface PostBlocksResponse {
  markdown: string;
  url: string;
}

export interface CommentItem {
  id: string;
  discussionId: string;
  text: string;
  createdTime: string;
  createdBy: {
    id: string;
    name: string;
    avatarUrl?: string;
  };
}

export interface CreateCommentPayload {
  text: string;
  discussionId?: string;
}

// GET /api/posts/:id/comments のレスポンス
export interface CommentsResponse<T extends CommentItem = CommentItem> {
  comments: T[];
  commentsCount?: number;
}

// POST /api/posts/:id/comments のレスポンス
export interface CreateCommentResponse<T extends CommentItem = CommentItem> {
  comment: T;
  commentsCount?: number;
}

// GET /api/status のレスポンス
export interface StatusData {
  status: 'ok' | 'degraded' | 'error';
  timestamp: string;
  environment?: {
    configured: boolean;
    notionApiKeyConfigured?: boolean;
    missing?: string[];
  };
  postsDb?: {
    connected: boolean;
    title?: string;
    idMasked?: string;
    properties?: string[];
    accessible?: boolean;
    error?: string;
    warning?: string;
  };
  tagsDb?: {
    connected: boolean;
    configured?: boolean;
    title?: string;
    idMasked?: string;
    tagsCount?: number;
    accessible?: boolean;
    error?: string;
    warning?: string;
  };
  dailyReportDb?: {
    connected: boolean;
    configured?: boolean;
    title?: string;
    idMasked?: string;
    properties?: string[];
    accessible?: boolean;
    error?: string;
    warning?: string;
  };
}

// ダッシュボード: 日別投稿アクティビティ（1日分）
export interface DashboardDailyActivity {
  date: string; // YYYY-MM-DD
  count: number;
}

// ダッシュボード: ポスト DB サマリー（ピン留め全件＋直近30日分の集計）
export interface DashboardPostsSummary {
  pinnedCount: number | null;
  pinnedTruncated: boolean;
  last7DaysCount: number;
  last30DaysCount: number;
  recentTruncated: boolean;
  dailyReportLinkedCount: number | null;
  dailyReportLinkedRate: number | null;
  untaggedCount: number | null;
  untaggedRate: number | null;
  latestPostAt: string | null;
}

// GET /api/dashboard のレスポンス
export interface DashboardData {
  status: 'ok' | 'degraded' | 'error';
  timestamp: string;
  environment: {
    configured: boolean;
    notionApiKeyConfigured?: boolean;
    missing?: string[];
  };
  summary: DashboardPostsSummary | null;
  activity: {
    days: DashboardDailyActivity[];
    rangeDays: number;
  } | null;
  postsDb: {
    connected: boolean;
    title?: string;
    idMasked?: string;
    properties?: string[];
    accessible?: boolean;
    error?: string;
    warning?: string;
  };
  tagsDb: {
    connected: boolean;
    configured: boolean;
    title?: string;
    idMasked?: string;
    tagsCount?: number;
    tagsTruncated?: boolean;
    tagsLimit?: number | null;
    accessible?: boolean;
    error?: string;
    warning?: string;
  };
  dailyReportDb: {
    connected: boolean;
    configured: boolean;
    title?: string;
    idMasked?: string;
    properties?: string[];
    todayPageExists?: boolean;
    todayDate?: string;
    accessible?: boolean;
    error?: string;
    warning?: string;
  };
}
