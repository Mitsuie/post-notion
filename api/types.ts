export type Bindings = {
  NOTION_API_KEY: string;
  NOTION_POSTS_DATABASE_ID: string;
  NOTION_TAGS_DATABASE_ID?: string;
  NOTION_TAGS_LIMIT?: string;
  NOTION_DAILY_REPORT_DATABASE_ID?: string;
  CF_ACCESS_TEAM_DOMAIN?: string;
  CF_ACCESS_AUD?: string;
};

export type {
  TagItem,
  TagsResponse,
  AppConfigResponse,
  TodayDailyReportResponse,
  PostTagRef,
  PostItem,
  PostsPageResponse,
  CreatePostPayload,
  CreatePostResult,
  UpdatePostPayload,
  PostBlocksResponse,
  CommentItem,
  CreateCommentPayload,
  CommentsResponse,
  CreateCommentResponse,
  StatusData,
  DashboardDailyActivity,
  DashboardPostsSummary,
  DashboardData,
} from '../shared/types.ts';
