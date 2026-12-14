// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Post, Tag } from '../types';
import { ToastProvider } from './Toast';
import { PostCard } from './PostCard';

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

function renderPostCard(
  post: Post,
  onTogglePin = vi.fn(),
  onArchive = vi.fn(),
  onUpdateTitle = vi.fn(),
  options: {
    availableTags?: Tag[];
    selectedTagIds?: string[];
    onToggleTag?: (tagId: string) => void;
  } = {}
) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  return {
    onTogglePin,
    onArchive,
    onUpdateTitle,
    ...render(
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <PostCard
            post={post}
            availableTags={options.availableTags ?? []}
            selectedTagIds={options.selectedTagIds}
            onTogglePin={onTogglePin}
            onArchive={onArchive}
            onUpdateTitle={onUpdateTitle}
            onToggleTag={options.onToggleTag}
          />
        </ToastProvider>
      </QueryClientProvider>
    ),
  };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('PostCard 楽観的送信中（isOptimistic）の操作抑止', () => {
  it('isOptimistic: true の場合、Notionリンクが表示されず操作ボタンが無効化される', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const post = makePost('temp-1700000000000', { isOptimistic: true });
    const { onTogglePin } = renderPostCard(post);

    expect(document.querySelector('a[href*="notion.so"]')).toBeNull();
    expect(screen.queryByRole('link', { name: /Notion/ })).toBeNull();

    const pinBtn = screen.getByRole('button', { name: /固定/ }) as HTMLButtonElement;
    const detailsBtn = screen.getByRole('button', { name: /本文を表示/ }) as HTMLButtonElement;
    const commentsBtn = screen.getByRole('button', { name: /返信一覧/ }) as HTMLButtonElement;
    const replyBtn = screen.getByTitle('この投稿に返信を作成') as HTMLButtonElement;

    expect(pinBtn.disabled).toBe(true);
    expect(detailsBtn.disabled).toBe(true);
    expect(commentsBtn.disabled).toBe(true);
    expect(replyBtn.disabled).toBe(true);

    fireEvent.click(pinBtn);
    fireEvent.click(detailsBtn);
    fireEvent.click(commentsBtn);
    fireEvent.click(replyBtn);

    expect(onTogglePin).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    { label: 'false', isOptimistic: false },
    { label: 'undefined', isOptimistic: undefined },
  ])('isOptimistic: $label の場合、Notionリンクが表示され操作ボタンが有効になる', async ({ isOptimistic }) => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify({ markdown: '本文テスト', url: 'https://notion.so/post1' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      )
    );
    vi.stubGlobal('fetch', fetchMock);

    const post = makePost('post-1', isOptimistic === undefined ? {} : { isOptimistic });
    const { onTogglePin } = renderPostCard(post);

    const notionLink = document.querySelector('a[href*="notion.so"]') as HTMLAnchorElement | null;
    expect(notionLink).not.toBeNull();
    expect(notionLink?.getAttribute('href')).toBe('https://notion.so/post1');

    const pinBtn = screen.getByRole('button', { name: /固定/ }) as HTMLButtonElement;
    const detailsBtn = screen.getByRole('button', { name: /本文を表示/ }) as HTMLButtonElement;
    const commentsBtn = screen.getByRole('button', { name: /返信一覧/ }) as HTMLButtonElement;
    const replyBtn = screen.getByTitle('この投稿に返信を作成') as HTMLButtonElement;

    expect(pinBtn.disabled).toBe(false);
    expect(detailsBtn.disabled).toBe(false);
    expect(commentsBtn.disabled).toBe(false);
    expect(replyBtn.disabled).toBe(false);

    fireEvent.click(pinBtn);
    expect(onTogglePin).toHaveBeenCalledWith('post-1', true);

    fireEvent.click(detailsBtn);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/posts/post-1/blocks', expect.anything()));
  });
});

describe('PostCard モバイル表示のカード下部ボタン表記', () => {
  it('返信一覧ボタンのモバイル表記が「スレッド」で、返信作成ボタンの「返信」と重複しない', () => {
    const post = makePost('post-mobile-labels', { commentsCount: 2 });
    renderPostCard(post);

    const commentsBtn = screen.getByRole('button', { name: /返信一覧/ });
    const replyBtn = screen.getByTitle('この投稿に返信を作成');

    const commentsDesktopLabel = commentsBtn.querySelector('.hide-on-mobile')?.textContent;
    const commentsMobileLabel = commentsBtn.querySelector('.show-on-mobile')?.textContent;
    const replyDesktopLabel = replyBtn.querySelector('.hide-on-mobile')?.textContent;
    const replyMobileLabel = replyBtn.querySelector('.show-on-mobile')?.textContent;

    expect(commentsDesktopLabel).toBe('返信一覧');
    expect(commentsMobileLabel).toBe('スレッド');
    expect(commentsBtn.textContent).toContain('(2)');
    expect(replyDesktopLabel).toBe('返信');
    expect(replyMobileLabel).toBe('返信');
    expect(commentsMobileLabel).not.toBe(replyMobileLabel);
  });
});

describe('PostCard タグバッジによる絞り込みトグル', () => {
  const availableTags: Tag[] = [
    { id: 'tag-1', name: '仕事' },
    { id: 'tag-2', name: 'メモ' },
  ];

  it('onToggleTag と selectedTagIds を渡すとタグが button になり、選択状態が aria-pressed に反映されクリックで onToggleTag が呼ばれる', () => {
    const onToggleTag = vi.fn();
    const post = makePost('post-tags', {
      tags: [{ id: 'tag-1' }, { id: 'tag-2' }],
    });

    renderPostCard(post, vi.fn(), vi.fn(), vi.fn(), {
      availableTags,
      selectedTagIds: ['tag-1'],
      onToggleTag,
    });

    const selectedBtn = screen.getByRole('button', { name: '#仕事' });
    const unselectedBtn = screen.getByRole('button', { name: '#メモ' });

    expect(selectedBtn.getAttribute('aria-pressed')).toBe('true');
    expect(selectedBtn.getAttribute('title')).toBe('#仕事 の絞り込みを解除');
    expect(unselectedBtn.getAttribute('aria-pressed')).toBe('false');
    expect(unselectedBtn.getAttribute('title')).toBe('#メモ で絞り込む');

    fireEvent.click(selectedBtn);
    fireEvent.click(unselectedBtn);

    expect(onToggleTag).toHaveBeenNthCalledWith(1, 'tag-1');
    expect(onToggleTag).toHaveBeenNthCalledWith(2, 'tag-2');
  });

  it('onToggleTag が未指定の場合は従来通り span として描画される', () => {
    const post = makePost('post-tags-static', {
      tags: [{ id: 'tag-1', name: '仕事' }],
    });

    renderPostCard(post);

    expect(screen.queryByRole('button', { name: '#仕事' })).toBeNull();
    const tagSpan = screen.getByText('#仕事');
    expect(tagSpan.tagName).toBe('SPAN');
  });
});
