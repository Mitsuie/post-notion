import type {
  CommentItem,
  CommentsResponse,
  CreateCommentResponse,
  PostItem,
  PostsPageResponse,
} from '../../shared/types';

export type {
  TagItem as Tag,
  TagsResponse,
  AppConfigResponse as AppConfig,
  TodayDailyReportResponse,
  CreatePostPayload as CreatePostInput,
  CreatePostResult,
  UpdatePostPayload,
  PostBlocksResponse,
  CreateCommentPayload as CreateCommentInput,
  StatusData,
  DashboardDailyActivity,
  DashboardPostsSummary,
  DashboardData,
} from '../../shared/types';

export interface Post extends PostItem {
  isOptimistic?: boolean; // 楽観的更新フラグ
}

// GET /api/posts の1ページ分のレスポンス
export type PostsPage = PostsPageResponse<Post>;

export interface PostComment extends CommentItem {
  isOptimistic?: boolean;
}

export type PostCommentsResponse = CommentsResponse<PostComment>;
export type CreatePostCommentResponse = CreateCommentResponse<PostComment>;
