// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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

let originalShowModal: PropertyDescriptor | undefined;
let originalClose: PropertyDescriptor | undefined;

beforeEach(() => {
  originalShowModal = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'showModal');
  originalClose = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'close');

  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  });
});

afterEach(() => {
  cleanup();
  if (originalShowModal) {
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', originalShowModal);
  } else {
    Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
  }
  if (originalClose) {
    Object.defineProperty(HTMLDialogElement.prototype, 'close', originalClose);
  } else {
    Reflect.deleteProperty(HTMLDialogElement.prototype, 'close');
  }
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
    const commentsBtn = screen.getByRole('button', { name: /スレッド/ }) as HTMLButtonElement;

    expect(screen.queryByTitle('この投稿に返信を作成')).toBeNull();
    expect(pinBtn.disabled).toBe(true);
    expect(detailsBtn.disabled).toBe(true);
    expect(commentsBtn.disabled).toBe(true);

    fireEvent.click(pinBtn);
    fireEvent.click(detailsBtn);
    fireEvent.click(commentsBtn);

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
    const commentsBtn = screen.getByRole('button', { name: /スレッド/ }) as HTMLButtonElement;

    expect(screen.queryByTitle('この投稿に返信を作成')).toBeNull();
    expect(pinBtn.disabled).toBe(false);
    expect(detailsBtn.disabled).toBe(false);
    expect(commentsBtn.disabled).toBe(false);

    fireEvent.click(pinBtn);
    expect(onTogglePin).toHaveBeenCalledWith('post-1', true);

    fireEvent.click(detailsBtn);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/posts/post-1/blocks', expect.anything()));
  });
});

describe('PostCard モバイル表示のカード下部ボタン表記', () => {
  it('スレッドボタンの表記が PC・モバイル共通で「スレッド」に統一され、独立した返信ボタンが存在しない', () => {
    const post = makePost('post-mobile-labels', { commentsCount: 2 });
    renderPostCard(post);

    const commentsBtn = screen.getByRole('button', { name: /スレッド/ });

    expect(commentsBtn.querySelector('.hide-on-mobile')).toBeNull();
    expect(commentsBtn.querySelector('.show-on-mobile')).toBeNull();
    expect(commentsBtn.textContent).toContain('スレッド');
    expect(commentsBtn.textContent).toContain('(2)');
    expect(screen.queryByTitle('この投稿に返信を作成')).toBeNull();
  });
});

describe('PostCard 日報連携マークの配置とスレッド開閉連動', () => {
  it('dailyReport を持つ投稿では .post-card__daily-report が .post-card__meta 内に描画され、フッター内には存在しない', () => {
    const post = makePost('post-daily-report', {
      dailyReport: { id: 'dr-1' },
    });
    const { container } = renderPostCard(post);

    const meta = container.querySelector('.post-card__meta');
    const footer = container.querySelector('.post-card__footer');
    expect(meta?.querySelector('.post-card__daily-report')).not.toBeNull();
    expect(footer?.querySelector('.post-card__daily-report')).toBeNull();
  });

  it('スレッドボタンでスレッドを開き、「+ 返信を追加」で返信フォームを開いた後、スレッドボタン再押下で両方が閉じる', async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify({ comments: [], commentsCount: 0 }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      )
    );
    vi.stubGlobal('fetch', fetchMock);

    const post = makePost('post-thread-sync');
    renderPostCard(post);

    const threadBtn = screen.getByRole('button', { name: /スレッド/ });
    fireEvent.click(threadBtn);

    expect(await screen.findByText('コメントスレッド (0件)')).toBeTruthy();
    expect(screen.queryByLabelText('返信・コメント')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '+ 返信を追加' }));
    expect(screen.getByLabelText('返信・コメント')).toBeTruthy();

    fireEvent.click(threadBtn);
    expect(screen.queryByText('コメントスレッド (0件)')).toBeNull();
    expect(screen.queryByLabelText('返信・コメント')).toBeNull();
  });

  it('「スレッドを閉じる」押下でもスレッドと返信フォームの両方が閉じる', async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify({ comments: [], commentsCount: 0 }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      )
    );
    vi.stubGlobal('fetch', fetchMock);

    const post = makePost('post-thread-close-btn');
    renderPostCard(post);

    fireEvent.click(screen.getByRole('button', { name: /スレッド/ }));
    expect(await screen.findByText('コメントスレッド (0件)')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '+ 返信を追加' }));
    expect(screen.getByLabelText('返信・コメント')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'スレッドを閉じる' }));
    expect(screen.queryByText('コメントスレッド (0件)')).toBeNull();
    expect(screen.queryByLabelText('返信・コメント')).toBeNull();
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

describe('PostCard 削除確認ダイアログ（ConfirmDialog）', () => {
  it('「…」メニューから「削除」を選ぶと window.confirm を呼ばず ConfirmDialog が開き、キャンセル時は onArchive が呼ばれない', () => {
    const confirmMock = vi.fn(() => true);
    vi.stubGlobal('confirm', confirmMock);

    const onArchive = vi.fn();
    const post = makePost('post-delete-cancel');
    renderPostCard(post, vi.fn(), onArchive);

    fireEvent.click(screen.getByRole('button', { name: 'その他の操作' }));
    fireEvent.click(screen.getByRole('menuitem', { name: '削除' }));

    expect(confirmMock).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: '投稿を削除しますか？' })).toBeTruthy();
    expect(screen.getByText('Notion のゴミ箱に移動し、30 日間は復元できます。')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'キャンセル' }));
    expect(onArchive).not.toHaveBeenCalled();
    expect(screen.queryByRole('heading', { name: '投稿を削除しますか？' })).toBeNull();
  });

  it('削除確認ダイアログで「削除する」を選択したときのみ onArchive(post.id) が呼ばれる', () => {
    const confirmMock = vi.fn(() => false);
    vi.stubGlobal('confirm', confirmMock);

    const onArchive = vi.fn();
    const post = makePost('post-delete-confirm');
    renderPostCard(post, vi.fn(), onArchive);

    fireEvent.click(screen.getByRole('button', { name: 'その他の操作' }));
    fireEvent.click(screen.getByRole('menuitem', { name: '削除' }));

    expect(confirmMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '削除する' }));

    expect(onArchive).toHaveBeenCalledTimes(1);
    expect(onArchive).toHaveBeenCalledWith('post-delete-confirm');
    expect(screen.queryByRole('heading', { name: '投稿を削除しますか？' })).toBeNull();
  });
});

describe('PostCard インラインタイトル編集', () => {
  it('Enter キーで改行をスペース置換・trim した新タイトルで onUpdateTitle が呼ばれ、編集を終了する', () => {
    const onUpdateTitle = vi.fn();
    const post = makePost('post-edit-enter', { title: '元のタイトル' });
    renderPostCard(post, vi.fn(), vi.fn(), onUpdateTitle);

    fireEvent.click(screen.getByRole('button', { name: 'その他の操作' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'タイトルを編集' }));

    const textarea = screen.getByLabelText('タイトルを編集') as HTMLTextAreaElement;
    expect(textarea.value).toBe('元のタイトル');

    fireEvent.change(textarea, { target: { value: '  新しい\n改行あり\r\nタイトル  ' } });
    fireEvent.keyDown(textarea, { key: 'Enter' });

    expect(onUpdateTitle).toHaveBeenCalledTimes(1);
    expect(onUpdateTitle).toHaveBeenCalledWith('post-edit-enter', '新しい 改行あり タイトル');
    expect(screen.queryByLabelText('タイトルを編集')).toBeNull();
  });

  it('保存ボタン押下でも改行をスペース置換・trim した新タイトルで onUpdateTitle が呼ばれる', () => {
    const onUpdateTitle = vi.fn();
    const post = makePost('post-edit-btn', { title: '元のタイトル' });
    renderPostCard(post, vi.fn(), vi.fn(), onUpdateTitle);

    fireEvent.click(screen.getByRole('button', { name: 'その他の操作' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'タイトルを編集' }));

    const textarea = screen.getByLabelText('タイトルを編集') as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: '  保存ボタン\nタイトル  ' } });
    fireEvent.click(screen.getByRole('button', { name: '保存' }));

    expect(onUpdateTitle).toHaveBeenCalledTimes(1);
    expect(onUpdateTitle).toHaveBeenCalledWith('post-edit-btn', '保存ボタン タイトル');
    expect(screen.queryByLabelText('タイトルを編集')).toBeNull();
  });

  it('日本語 IME 変換確定中（isComposing: true）の Enter では保存されず編集モードを維持する', () => {
    const onUpdateTitle = vi.fn();
    const post = makePost('post-edit-ime', { title: '元のタイトル' });
    renderPostCard(post, vi.fn(), vi.fn(), onUpdateTitle);

    fireEvent.click(screen.getByRole('button', { name: 'その他の操作' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'タイトルを編集' }));

    const textarea = screen.getByLabelText('タイトルを編集') as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: '変換中タイトル' } });
    fireEvent.keyDown(textarea, { key: 'Enter', isComposing: true });

    expect(onUpdateTitle).not.toHaveBeenCalled();
    expect(screen.getByLabelText('タイトルを編集')).toBeTruthy();
  });

  it('Escape キーおよび取消ボタンで onUpdateTitle を呼ばずに編集を終了する', () => {
    const onUpdateTitle = vi.fn();
    const post = makePost('post-edit-cancel', { title: '元のタイトル' });
    renderPostCard(post, vi.fn(), vi.fn(), onUpdateTitle);

    // Escape キーでキャンセル
    fireEvent.click(screen.getByRole('button', { name: 'その他の操作' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'タイトルを編集' }));
    const textarea1 = screen.getByLabelText('タイトルを編集') as HTMLTextAreaElement;
    fireEvent.change(textarea1, { target: { value: '破棄する変更1' } });
    fireEvent.keyDown(textarea1, { key: 'Escape' });

    expect(onUpdateTitle).not.toHaveBeenCalled();
    expect(screen.queryByLabelText('タイトルを編集')).toBeNull();
    expect(screen.getByText('元のタイトル')).toBeTruthy();

    // 取消ボタンでキャンセル
    fireEvent.click(screen.getByRole('button', { name: 'その他の操作' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'タイトルを編集' }));
    const textarea2 = screen.getByLabelText('タイトルを編集') as HTMLTextAreaElement;
    fireEvent.change(textarea2, { target: { value: '破棄する変更2' } });
    fireEvent.click(screen.getByRole('button', { name: '取消' }));

    expect(onUpdateTitle).not.toHaveBeenCalled();
    expect(screen.queryByLabelText('タイトルを編集')).toBeNull();
    expect(screen.getByText('元のタイトル')).toBeTruthy();
  });
});
