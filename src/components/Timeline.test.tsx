// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Post, PostsPage, Tag } from '../types';
import { handleQueryCacheError } from '../main';
import { ToastProvider } from './Toast';
import { Timeline } from './Timeline';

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

function renderTimeline(availableTags: Tag[] = []) {
  const queryClient = new QueryClient({
    queryCache: new QueryCache({ onError: handleQueryCacheError }),
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  const onRefresh = vi.fn();

  return {
    queryClient,
    onRefresh,
    ...render(
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <Timeline availableTags={availableTags} onRefresh={onRefresh} />
        </ToastProvider>
      </QueryClientProvider>
    ),
  };
}

function parsePostsRequest(input: RequestInfo | URL): URLSearchParams {
  const raw = typeof input === 'string' ? input : input.toString();
  const url = new URL(raw, 'http://localhost');
  return url.searchParams;
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Timeline 空状態・フィルターリセット・ページングの結合テスト', () => {
  it('初期状態（直近30日）で0件のときはフィルター空状態が表示され、「全期間・全タグを表示」押下後に0件なら「まだ投稿がありません」が表示される', async () => {
    const fetchMock = vi.fn((_input: RequestInfo | URL) => {
      const page: PostsPage = { posts: [], nextCursor: null, hasMore: false };
      return Promise.resolve(json(page));
    });
    vi.stubGlobal('fetch', fetchMock);

    renderTimeline();

    // DEFAULT_FILTER（datePreset: '30d'）で from クエリ付きのリクエストが飛ぶ
    await waitFor(() => {
      expect(screen.getByText('条件に一致する投稿が見つかりませんでした')).toBeTruthy();
    });
    expect(screen.getByText('指定した期間内に作成された投稿がありません。')).toBeTruthy();
    expect(screen.queryByText('まだ投稿がありません')).toBeNull();

    const firstParams = parsePostsRequest(fetchMock.mock.calls[0][0]);
    expect(firstParams.has('from')).toBe(true);

    // 「全期間・全タグを表示」で CLEARED_FILTER（datePreset: 'all'）へ切り替わる
    fireEvent.click(screen.getByRole('button', { name: '全期間・全タグを表示' }));

    await waitFor(() => {
      expect(screen.getByText('まだ投稿がありません')).toBeTruthy();
    });
    expect(screen.queryByText('条件に一致する投稿が見つかりませんでした')).toBeNull();

    const lastCall = fetchMock.mock.calls[fetchMock.mock.calls.length - 1];
    const clearedParams = parsePostsRequest(lastCall[0]);
    expect(clearedParams.has('from')).toBe(false);
    expect(clearedParams.has('tags')).toBe(false);
    expect(clearedParams.has('q')).toBe(false);
  });

  it('タグ・キーワード条件で0件のとき、「直近30日に戻す」および「全期間・全タグを表示」でそれぞれ DEFAULT_FILTER・CLEARED_FILTER へリセットされる', async () => {
    const availableTags: Tag[] = [
      { id: 'tag-1', name: '仕事' },
      { id: 'tag-2', name: 'メモ' },
    ];
    const defaultPost = makePost('default-30d');
    const allPost = makePost('all-period');

    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const params = parsePostsRequest(input);
      if (params.has('tags') || params.has('q')) {
        return Promise.resolve(json({ posts: [], nextCursor: null, hasMore: false } satisfies PostsPage));
      }
      if (params.has('from')) {
        return Promise.resolve(json({ posts: [defaultPost], nextCursor: null, hasMore: false } satisfies PostsPage));
      }
      return Promise.resolve(json({ posts: [allPost], nextCursor: null, hasMore: false } satisfies PostsPage));
    });
    vi.stubGlobal('fetch', fetchMock);

    renderTimeline(availableTags);

    await waitFor(() => {
      expect(screen.getByText('投稿タイトル-default-30d')).toBeTruthy();
    });

    // フィルターパネルを開いてタグ「仕事」＋キーワード「一致しない語」を設定
    fireEvent.click(screen.getByRole('button', { name: /^フィルター/ }));
    fireEvent.click(screen.getByRole('button', { name: '仕事' }));
    const keywordInput = screen.getByLabelText('タイトルのキーワード') as HTMLInputElement;
    fireEvent.change(keywordInput, {
      target: { value: '一致しない語' },
    });

    // デバウンス後に from & tags=tag-1 & q=一致しない語 のリクエストが送信され、フィルター0件表示になる
    await waitFor(() => {
      const filteredParams = parsePostsRequest(fetchMock.mock.calls[fetchMock.mock.calls.length - 1][0]);
      expect(filteredParams.has('from')).toBe(true);
      expect(filteredParams.get('tags')).toBe('tag-1');
      expect(filteredParams.get('q')).toBe('一致しない語');
      expect(screen.getByText('条件に一致する投稿が見つかりませんでした')).toBeTruthy();
      expect(screen.getByText(/「一致しない語」をタイトルに含む投稿が/)).toBeTruthy();
    });

    // 1. 「直近30日に戻す」で DEFAULT_FILTER（datePreset='30d'・tags=[]・keyword=''）へ戻る
    fireEvent.click(screen.getByRole('button', { name: '直近30日に戻す' }));

    await waitFor(() => {
      expect(screen.getByText('投稿タイトル-default-30d')).toBeTruthy();
    });
    expect(screen.getByText('作成日: 直近30日')).toBeTruthy();
    expect(screen.queryByText('キーワード: 一致しない語')).toBeNull();
    expect(screen.getByRole('button', { name: '直近30日 (デフォルト)' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: '仕事' }).getAttribute('aria-pressed')).toBe('false');
    expect(keywordInput.value).toBe('');

    // 再びタグ＋「すべて（全期間）」＋キーワードで0件状態を作り、今度は「全期間・全タグを表示」を押す
    fireEvent.click(screen.getByRole('button', { name: '仕事' }));
    fireEvent.click(screen.getByRole('button', { name: 'すべて（全期間）' }));
    fireEvent.change(keywordInput, {
      target: { value: '該当なし2' },
    });

    await waitFor(() => {
      const filteredParams2 = parsePostsRequest(fetchMock.mock.calls[fetchMock.mock.calls.length - 1][0]);
      expect(filteredParams2.has('from')).toBe(false);
      expect(filteredParams2.get('tags')).toBe('tag-1');
      expect(filteredParams2.get('q')).toBe('該当なし2');
      expect(screen.getByText('条件に一致する投稿が見つかりませんでした')).toBeTruthy();
      expect(screen.getByText(/「該当なし2」をタイトルに含む投稿が/)).toBeTruthy();
    });

    // 2. 「全期間・全タグを表示」で CLEARED_FILTER（from/tags/q すべてなし）へ戻る
    fireEvent.click(screen.getByRole('button', { name: '全期間・全タグを表示' }));

    await waitFor(() => {
      expect(screen.getByText('投稿タイトル-all-period')).toBeTruthy();
    });
    expect(screen.queryByText('適用中:')).toBeNull();
    expect(screen.getByRole('button', { name: 'すべて（全期間）' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: '仕事' }).getAttribute('aria-pressed')).toBe('false');
    expect(keywordInput.value).toBe('');
    const clearedParams = parsePostsRequest(fetchMock.mock.calls[fetchMock.mock.calls.length - 1][0]);
    expect(clearedParams.has('from')).toBe(false);
    expect(clearedParams.has('tags')).toBe(false);
    expect(clearedParams.has('q')).toBe(false);
  });

  it('投稿一覧が表示され、hasNextPage=true 時に「さらに読み込む」押下で cursor 付き次ページを取得して一覧に追加する', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const params = parsePostsRequest(input);
      const cursor = params.get('cursor');
      if (!cursor) {
        return Promise.resolve(
          json({
            posts: [makePost('p1'), makePost('p2')],
            nextCursor: 'cursor-page-2',
            hasMore: true,
          } satisfies PostsPage)
        );
      }
      if (cursor === 'cursor-page-2') {
        return Promise.resolve(
          json({
            posts: [makePost('p3')],
            nextCursor: null,
            hasMore: false,
          } satisfies PostsPage)
        );
      }
      return Promise.resolve(json({ posts: [], nextCursor: null, hasMore: false } satisfies PostsPage));
    });
    vi.stubGlobal('fetch', fetchMock);

    renderTimeline();

    await waitFor(() => {
      expect(screen.getByText('投稿タイトル-p1')).toBeTruthy();
      expect(screen.getByText('投稿タイトル-p2')).toBeTruthy();
    });
    expect(screen.getByText('(2 件表示・さらに読み込めます)')).toBeTruthy();

    const loadMoreBtn = screen.getByRole('button', { name: 'さらに読み込む' });
    fireEvent.click(loadMoreBtn);

    await waitFor(() => {
      expect(screen.getByText('投稿タイトル-p3')).toBeTruthy();
    });
    expect(screen.getByText('投稿タイトル-p1')).toBeTruthy();
    expect(screen.getByText('投稿タイトル-p2')).toBeTruthy();
    expect(screen.getByText('(3 件表示)')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'さらに読み込む' })).toBeNull();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const page2Params = parsePostsRequest(fetchMock.mock.calls[1][0]);
    expect(page2Params.get('cursor')).toBe('cursor-page-2');
  });

  it('固定優先 ON 時にピン留め投稿のみが返却された場合はフラット一覧で表示され、固定優先ボタン押下で pin=1/0 と title が切り替わる', async () => {
    const oldPinnedPost = makePost('old-pinned', {
      title: '30日以上前のピン留め投稿',
      createdTime: '2025-01-01T00:00:00.000Z',
      pinned: true,
    });

    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const params = parsePostsRequest(input);
      if (params.get('pin') === '1') {
        return Promise.resolve(
          json({ posts: [oldPinnedPost], nextCursor: null, hasMore: false } satisfies PostsPage)
        );
      }
      return Promise.resolve(
        json({ posts: [], nextCursor: null, hasMore: false } satisfies PostsPage)
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    renderTimeline();

    // 初期表示（pin=1・from あり）でピン留め投稿のみが返却された場合、フィルター空状態ではなく投稿カードが表示される
    await waitFor(() => {
      expect(screen.getByText('30日以上前のピン留め投稿')).toBeTruthy();
    });
    expect(screen.queryByText('条件に一致する投稿が見つかりませんでした')).toBeNull();

    const firstParams = parsePostsRequest(fetchMock.mock.calls[0][0]);
    expect(firstParams.get('pin')).toBe('1');
    expect(firstParams.has('from')).toBe(true);

    const pinButton = screen.getByRole('button', { name: /固定優先/ });
    expect(pinButton.getAttribute('aria-pressed')).toBe('true');
    expect(pinButton.getAttribute('title')).toBe(
      'ピン固定優先: 有効（作成日フィルターに関わらず最上部に表示 / クリックで無効化）'
    );

    // フィルターパネル内に作成日フィルターの注記が表示される
    fireEvent.click(screen.getByRole('button', { name: /^フィルター/ }));
    expect(
      screen.getByText('※ 固定優先 ON 時は、ピン留め投稿を作成日に関わらず表示します')
    ).toBeTruthy();

    // 固定優先 OFF へ切り替え → pin=0 のリクエストが飛び、title も更新される
    fireEvent.click(pinButton);

    await waitFor(() => {
      const offParams = parsePostsRequest(fetchMock.mock.calls[fetchMock.mock.calls.length - 1][0]);
      expect(offParams.get('pin')).toBe('0');
      expect(offParams.has('from')).toBe(true);
      expect(screen.getByText('条件に一致する投稿が見つかりませんでした')).toBeTruthy();
    });
    expect(pinButton.getAttribute('aria-pressed')).toBe('false');
    expect(pinButton.getAttribute('title')).toBe('ピン固定優先: 無効 (クリックで有効化)');

    // 再度 ON へ切り替え → pin=1 状態のキャッシュ済みピン留め投稿と有効時の title が復帰する
    fireEvent.click(pinButton);

    await waitFor(() => {
      expect(screen.getByText('30日以上前のピン留め投稿')).toBeTruthy();
    });
    expect(screen.queryByText('条件に一致する投稿が見つかりませんでした')).toBeNull();
    expect(pinButton.getAttribute('aria-pressed')).toBe('true');
    expect(pinButton.getAttribute('title')).toBe(
      'ピン固定優先: 有効（作成日フィルターに関わらず最上部に表示 / クリックで無効化）'
    );
  });
});
