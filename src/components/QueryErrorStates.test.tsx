// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Post, PostComment, PostsPage } from '../types';
import { NetworkError, SessionExpiredError } from '../utils/apiClient';
import { APP_TOAST_EVENT, type AppToastDetail } from '../utils/toastEvents';
import { handleQueryCacheError } from '../main';
import { ToastProvider } from './Toast';
import { Timeline } from './Timeline';
import { PostCard } from './PostCard';
import { PostComments } from './PostComments';

function makePost(id: string, extra: Partial<Post> = {}): Post {
  return {
    id,
    title: `投稿タイトル-${id}`,
    createdTime: '2026-10-01T00:00:00.000Z',
    createdBy: { id: 'u1', name: 'テストユーザー' },
    tags: [],
    pinned: false,
    commentsCount: 0,
    ...extra,
  };
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function createTestQueryClient() {
  return new QueryClient({
    queryCache: new QueryCache({ onError: handleQueryCacheError }),
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
}

function renderWithProviders(ui: React.ReactElement, queryClient = createTestQueryClient()) {
  return {
    queryClient,
    ...render(
      <QueryClientProvider client={queryClient}>
        <ToastProvider>{ui}</ToastProvider>
      </QueryClientProvider>
    ),
  };
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('API エラー時の表示と再試行', () => {
  it('Timeline: 500 応答時に空状態を表示せずエラー表示と再試行ボタンを出し、再試行成功で一覧を表示する', async () => {
    let callCount = 0;
    const post = makePost('p1');
    const fetchMock = vi.fn(() => {
      callCount++;
      if (callCount === 1) {
        return Promise.resolve(json({ message: 'サーバー設定エラー (500)' }, 500));
      }
      const page: PostsPage = { posts: [post], nextCursor: null, hasMore: false };
      return Promise.resolve(json(page));
    });
    vi.stubGlobal('fetch', fetchMock);

    renderWithProviders(<Timeline availableTags={[]} onRefresh={vi.fn()} />);

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('サーバー設定エラー (500)');
    expect(screen.queryByText('まだ投稿がありません')).toBeNull();
    expect(screen.queryByText('条件に一致する投稿が見つかりませんでした')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '再試行' }));

    await waitFor(() => expect(screen.getByText('投稿タイトル-p1')).toBeTruthy());
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('Timeline: キャッシュ表示中の再取得が 503 で失敗しても既存一覧を維持し、トーストで通知する', async () => {
    let callCount = 0;
    const post = makePost('cached-1');
    const fetchMock = vi.fn(() => {
      callCount++;
      if (callCount === 1) {
        const page: PostsPage = { posts: [post], nextCursor: null, hasMore: false };
        return Promise.resolve(json(page));
      }
      return Promise.resolve(json({ message: 'レート制限に達しました (503)' }, 503));
    });
    vi.stubGlobal('fetch', fetchMock);

    const queryClient = createTestQueryClient();
    renderWithProviders(<Timeline availableTags={[]} onRefresh={vi.fn()} />, queryClient);

    await waitFor(() => expect(screen.getByText('投稿タイトル-cached-1')).toBeTruthy());

    await queryClient.refetchQueries({ queryKey: ['posts'] });

    const toastAlert = await screen.findByRole('alert');
    expect(toastAlert.textContent).toContain('レート制限に達しました (503)');
    expect(screen.getByText('投稿タイトル-cached-1')).toBeTruthy();
    expect(screen.queryByText('投稿を読み込めませんでした')).toBeNull();
  });

  it('PostCard（本文展開）: 503 応答時に空状態を出さずエラーと再試行ボタンを表示し、再試行成功で本文を表示する', async () => {
    let callCount = 0;
    const fetchMock = vi.fn(() => {
      callCount++;
      if (callCount === 1) {
        return Promise.resolve(json({ message: '本文の取得がタイムアウトしました' }, 503));
      }
      return Promise.resolve(json({ markdown: '取得された本文テキスト', url: 'https://notion.so/p1' }));
    });
    vi.stubGlobal('fetch', fetchMock);

    renderWithProviders(<PostCard post={makePost('p1')} availableTags={[]} />);

    fireEvent.click(screen.getByRole('button', { name: /本文を表示/ }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('本文の取得がタイムアウトしました');
    expect(screen.queryByText(/本文ブロックはありません/)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '再試行' }));

    await waitFor(() => expect(screen.getByText('取得された本文テキスト')).toBeTruthy());
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('PostComments（コメント展開）: 500 応答時に空状態を出さずエラーと再試行ボタンを表示し、再試行成功でコメントを表示する', async () => {
    let callCount = 0;
    const comment: PostComment = {
      id: 'c1',
      discussionId: 'd1',
      text: '返信コメント本文',
      createdTime: '2026-10-01T01:00:00.000Z',
      createdBy: { id: 'u1', name: 'コメント投稿者' },
    };
    const fetchMock = vi.fn(() => {
      callCount++;
      if (callCount === 1) {
        return Promise.resolve(json({ message: 'コメント API エラー (500)' }, 500));
      }
      return Promise.resolve(json({ comments: [comment], commentsCount: 1 }));
    });
    vi.stubGlobal('fetch', fetchMock);

    renderWithProviders(
      <PostComments
        postId="p1"
        showComments={true}
        onCloseComments={vi.fn()}
        showReplyForm={false}
        onOpenReplyForm={vi.fn()}
        onCloseReplyForm={vi.fn()}
      />
    );

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('コメント API エラー (500)');
    expect(screen.queryByText(/まだコメントはありません/)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '再試行' }));

    await waitFor(() => expect(screen.getByText('返信コメント本文')).toBeTruthy());
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe('handleQueryCacheError', () => {
  it('SessionExpiredError の場合はトーストを発火しない', () => {
    const listener = vi.fn();
    window.addEventListener(APP_TOAST_EVENT, listener);

    handleQueryCacheError(new SessionExpiredError(), { state: { data: { posts: [] } } });

    expect(listener).not.toHaveBeenCalled();
    window.removeEventListener(APP_TOAST_EVENT, listener);
  });

  it('NetworkError はキャッシュの有無に関わらずトーストを発火する', () => {
    const details: AppToastDetail[] = [];
    const listener = (e: Event) => details.push((e as CustomEvent<AppToastDetail>).detail);
    window.addEventListener(APP_TOAST_EVENT, listener);

    handleQueryCacheError(new NetworkError('オフラインです'), { state: { data: undefined } });

    expect(details).toEqual([{ type: 'error', message: 'オフラインです' }]);
    window.removeEventListener(APP_TOAST_EVENT, listener);
  });

  it('初回取得（data === undefined）の非 NetworkError ではトーストを発火しない', () => {
    const listener = vi.fn();
    window.addEventListener(APP_TOAST_EVENT, listener);

    handleQueryCacheError(new Error('500 error'), { state: { data: undefined } });

    expect(listener).not.toHaveBeenCalled();
    window.removeEventListener(APP_TOAST_EVENT, listener);
  });

  it('キャッシュ保持中（data !== undefined）の再取得失敗ではエラーメッセージまたは既定文言でトーストを発火する', () => {
    const details: AppToastDetail[] = [];
    const listener = (e: Event) => details.push((e as CustomEvent<AppToastDetail>).detail);
    window.addEventListener(APP_TOAST_EVENT, listener);

    handleQueryCacheError(new Error('502 Bad Gateway'), { state: { data: {} } });
    handleQueryCacheError(new Error(''), { state: { data: {} } });

    expect(details).toEqual([
      { type: 'error', message: '502 Bad Gateway' },
      { type: 'error', message: 'データの再取得に失敗しました' },
    ]);
    window.removeEventListener(APP_TOAST_EVENT, listener);
  });
});
