// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from './Toast';
import { PostComments } from './PostComments';

function createDefaultFetchMock() {
  return vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input.toString();
    if (url.endsWith('/comments') && init?.method === 'POST') {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            comment: {
              id: 'c-new',
              discussionId: 'disc-1',
              text: 'created',
              createdTime: '2026-12-14T00:00:00.000Z',
              createdBy: { id: 'u1', name: '自分' },
            },
            commentsCount: 1,
          }),
          { status: 201, headers: { 'content-type': 'application/json' } }
        )
      );
    }
    return Promise.resolve(
      new Response(JSON.stringify({ comments: [], commentsCount: 0 }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    );
  });
}

function renderPostComments(
  overrides: Partial<{
    postId: string;
    showComments: boolean;
    showReplyForm: boolean;
    onOpenReplyForm: () => void;
    onCloseReplyForm: () => void;
  }> = {}
) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  const props = {
    postId: 'post-1',
    showComments: false,
    showReplyForm: true,
    onOpenReplyForm: vi.fn(),
    onCloseReplyForm: vi.fn(),
    ...overrides,
  };

  const result = render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <PostComments {...props} />
      </ToastProvider>
    </QueryClientProvider>
  );

  return {
    ...result,
    ...props,
    rerenderWithProps: (nextOverrides: Partial<typeof props>) => {
      result.rerender(
        <QueryClientProvider client={queryClient}>
          <ToastProvider>
            <PostComments {...props} {...nextOverrides} />
          </ToastProvider>
        </QueryClientProvider>
      );
    },
  };
}

beforeEach(() => {
  vi.stubGlobal('fetch', createDefaultFetchMock());
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('PostComments Markdown 入力補助・送信・自動リサイズ', () => {
  it('箇条書き・To-Do・番号リストの末尾で Enter を押すと次行へ自動継続される', () => {
    renderPostComments();
    const textarea = screen.getByLabelText('返信・コメント') as HTMLTextAreaElement;

    // 箇条書き: "- item" -> "- item\n- "
    fireEvent.change(textarea, { target: { value: '- item' } });
    textarea.setSelectionRange(6, 6);
    fireEvent.keyDown(textarea, { key: 'Enter' });
    expect(textarea.value).toBe('- item\n- ');

    // To-Do: "- [ ] task" -> "- [ ] task\n- [ ] "
    fireEvent.change(textarea, { target: { value: '- [ ] task' } });
    textarea.setSelectionRange(10, 10);
    fireEvent.keyDown(textarea, { key: 'Enter' });
    expect(textarea.value).toBe('- [ ] task\n- [ ] ');

    // 番号リスト: "1. first" -> "1. first\n2. "
    fireEvent.change(textarea, { target: { value: '1. first' } });
    textarea.setSelectionRange(8, 8);
    fireEvent.keyDown(textarea, { key: 'Enter' });
    expect(textarea.value).toBe('1. first\n2. ');
  });

  it('Tab / Shift+Tab で 2 スペースインデント／アウトデントされる', async () => {
    renderPostComments();
    const textarea = screen.getByLabelText('返信・コメント') as HTMLTextAreaElement;

    fireEvent.change(textarea, { target: { value: '- item' } });
    textarea.setSelectionRange(6, 6);
    fireEvent.keyDown(textarea, { key: 'Tab' });
    expect(textarea.value).toBe('  - item');

    // useMarkdownShortcuts 内の setTimeout によるカーソル位置復元を待つ
    await new Promise((resolve) => setTimeout(resolve, 0));

    fireEvent.keyDown(textarea, { key: 'Tab', shiftKey: true });
    expect(textarea.value).toBe('- item');
  });

  it('Cmd/Ctrl + Enter で POST /api/posts/:id/comments が送信される', async () => {
    const fetchMock = createDefaultFetchMock();
    vi.stubGlobal('fetch', fetchMock);

    const { onCloseReplyForm } = renderPostComments({ postId: 'post-42' });
    const textarea = screen.getByLabelText('返信・コメント') as HTMLTextAreaElement;

    fireEvent.change(textarea, { target: { value: 'テストコメント本文' } });
    fireEvent.keyDown(textarea, { key: 'Enter', ctrlKey: true });

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/posts/post-42/comments',
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ text: 'テストコメント本文' }),
        })
      );
    });

    await waitFor(() => {
      expect(onCloseReplyForm).toHaveBeenCalledTimes(1);
      expect(textarea.value).toBe('');
    });
  });

  it('useAutoResizeTextarea により文字入力時・上限超過時・空文字クリア時の高さ制御が破綻しない', () => {
    let mockScrollHeight = 0;
    vi.spyOn(HTMLTextAreaElement.prototype, 'scrollHeight', 'get').mockImplementation(
      () => mockScrollHeight
    );

    const { rerenderWithProps } = renderPostComments({ showReplyForm: true });
    const textarea = screen.getByLabelText('返信・コメント') as HTMLTextAreaElement;

    // scrollHeight === 0 の環境では 0px に潰れない
    fireEvent.change(textarea, { target: { value: '1行目' } });
    expect(textarea.style.height).not.toBe('0px');

    // 上限 (220px) 未満の入力時は scrollHeight に合わせて伸び、overflowY は hidden
    mockScrollHeight = 140;
    fireEvent.change(textarea, { target: { value: '1行目\n2行目\n3行目' } });
    expect(textarea.style.height).toBe('140px');
    expect(textarea.style.overflowY).toBe('hidden');

    // 上限 (220px) を超えた場合のみ 220px で頭打ちになり overflowY が auto になる
    mockScrollHeight = 320;
    fireEvent.change(textarea, { target: { value: '1\n2\n3\n4\n5\n6\n7\n8\n9\n10' } });
    expect(textarea.style.height).toBe('220px');
    expect(textarea.style.overflowY).toBe('auto');

    // フォームを一旦閉じて再度開いた際も入力残存分に合わせてリサイズされる
    rerenderWithProps({ showReplyForm: false });
    mockScrollHeight = 180;
    rerenderWithProps({ showReplyForm: true });
    const reopenedTextarea = screen.getByLabelText('返信・コメント') as HTMLTextAreaElement;
    expect(reopenedTextarea.style.height).toBe('180px');
    expect(reopenedTextarea.style.overflowY).toBe('hidden');

    // 空文字クリア時は初期高さへ復帰する
    fireEvent.change(reopenedTextarea, { target: { value: '' } });
    expect(reopenedTextarea.style.height).toBe('');
    expect(reopenedTextarea.style.overflowY).toBe('hidden');
  });
});

describe('PostComments スレッド表示と返信送信の結合フロー', () => {
  it('スレッド展開で取得したコメント一覧が表示され、件数がヘッダに表示される', async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            comments: [
              {
                id: 'c-1',
                discussionId: 'd-1',
                text: '1件目のコメント内容',
                createdTime: '2026-12-14T00:00:00.000Z',
                createdBy: { id: 'u-1', name: 'ユーザーA' },
              },
              {
                id: 'c-2',
                discussionId: 'd-1',
                text: '2件目のコメント内容',
                createdTime: '2026-12-14T01:00:00.000Z',
                createdBy: { id: 'u-2', name: 'ユーザーB' },
              },
            ],
            commentsCount: 2,
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
      )
    );
    vi.stubGlobal('fetch', fetchMock);

    renderPostComments({
      postId: 'post-thread-1',
      showComments: true,
      showReplyForm: false,
    });

    await waitFor(() => {
      expect(screen.getByText('コメントスレッド (2件)')).toBeTruthy();
    });
    expect(screen.getByText('ユーザーA')).toBeTruthy();
    expect(screen.getByText('1件目のコメント内容')).toBeTruthy();
    expect(screen.getByText('ユーザーB')).toBeTruthy();
    expect(screen.getByText('2件目のコメント内容')).toBeTruthy();
  });

  it('送信ボタンによる返信送信成功時にフォーム入力がクリアされて onCloseReplyForm が呼ばれる', async () => {
    const fetchMock = createDefaultFetchMock();
    vi.stubGlobal('fetch', fetchMock);

    const { onCloseReplyForm } = renderPostComments({
      postId: 'post-submit-ok',
      showComments: false,
      showReplyForm: true,
    });

    const textarea = screen.getByLabelText('返信・コメント') as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: '  ボタン送信の返信  ' } });
    fireEvent.click(screen.getByRole('button', { name: '送信する' }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/posts/post-submit-ok/comments',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ text: 'ボタン送信の返信' }),
        })
      );
    });

    await waitFor(() => {
      expect(onCloseReplyForm).toHaveBeenCalledTimes(1);
      expect(textarea.value).toBe('');
    });
  });

  it('返信送信失敗時に入力テキストがフォームに保持され、エラートーストが表示される', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/comments') && init?.method === 'POST') {
        return Promise.resolve(
          new Response(JSON.stringify({ message: 'サーバーエラー' }), {
            status: 500,
            headers: { 'content-type': 'application/json' },
          })
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({ comments: [], commentsCount: 0 }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const { onCloseReplyForm } = renderPostComments({
      postId: 'post-submit-err',
      showComments: false,
      showReplyForm: true,
    });

    const textarea = screen.getByLabelText('返信・コメント') as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: '失敗時に残すべき返信' } });
    fireEvent.click(screen.getByRole('button', { name: '送信する' }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('コメントの送信に失敗しました（入力内容は残っています）');
    expect(textarea.value).toBe('失敗時に残すべき返信');
    expect(onCloseReplyForm).not.toHaveBeenCalled();
  });

  it('コメント 0 件かつ返信フォーム非表示のときは簡潔な空状態文言のみが表示され、スレッドを閉じるボタンは表示されない', async () => {
    renderPostComments({
      postId: 'post-empty-closed-form',
      showComments: true,
      showReplyForm: false,
    });

    await waitFor(() => {
      expect(screen.getByText('まだコメントはありません。')).toBeTruthy();
    });
    expect(screen.queryByRole('button', { name: 'スレッドを閉じる' })).toBeNull();
  });

  it('コメント 0 件かつ返信フォーム表示中のときも簡潔な空状態文言のみが表示され、スレッドを閉じるボタンは表示されない', async () => {
    renderPostComments({
      postId: 'post-empty-open-form',
      showComments: true,
      showReplyForm: true,
    });

    await waitFor(() => {
      expect(screen.getByText('まだコメントはありません。')).toBeTruthy();
    });
    expect(screen.queryByRole('button', { name: 'スレッドを閉じる' })).toBeNull();
  });
});

describe('PostComments 返信フォーム展開時の自動スクロール', () => {
  function setupAutoScrollMocks(options: {
    rect: { top: number; bottom: number; height: number };
    viewportHeight?: number;
    scrollY?: number;
    reducedMotion?: boolean;
  }) {
    const viewportHeight = options.viewportHeight ?? 800;
    const scrollY = options.scrollY ?? 0;
    const reducedMotion = options.reducedMotion ?? false;

    const scrollToSpy = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    vi.stubGlobal('innerHeight', viewportHeight);
    vi.stubGlobal('visualViewport', { height: viewportHeight });
    vi.stubGlobal('scrollY', scrollY);
    vi.stubGlobal(
      'matchMedia',
      vi.fn((query: string) => ({
        matches: reducedMotion && query === '(prefers-reduced-motion: reduce)',
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }))
    );

    const rectSpy = vi
      .spyOn(Element.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: Element) {
        const isReplyForm =
          this.tagName === 'FORM' && this.classList.contains('post-comments__form');
        const top = isReplyForm ? options.rect.top : 0;
        const bottom = isReplyForm ? options.rect.bottom : 0;
        const height = isReplyForm ? options.rect.height : 0;
        return {
          x: 0,
          y: top,
          top,
          bottom,
          left: 0,
          right: isReplyForm ? 360 : 0,
          width: isReplyForm ? 360 : 0,
          height,
          toJSON: () => ({}),
        } as DOMRect;
      });

    return { scrollToSpy, rectSpy };
  }

  it('フォーム下端がビューポート下端からはみ出している場合、window.scrollTo で下端＋24px余白が収まる位置へ behavior: smooth でスクロールする', async () => {
    const { scrollToSpy } = setupAutoScrollMocks({
      rect: { top: 680, bottom: 880, height: 200 },
      viewportHeight: 800,
      scrollY: 100,
      reducedMotion: false,
    });

    const { rerenderWithProps } = renderPostComments({
      showComments: true,
      showReplyForm: false,
    });

    expect(scrollToSpy).not.toHaveBeenCalled();

    rerenderWithProps({ showReplyForm: true });

    await waitFor(() => {
      expect(scrollToSpy).toHaveBeenCalledTimes(1);
    });

    // deltaY = 880 - (800 - 24) = 104, top = 100 + 104 = 204
    expect(scrollToSpy).toHaveBeenCalledWith({
      top: 204,
      behavior: 'smooth',
    });
  });

  it('フォーム全体がすでにビューポート内に収まっている場合は window.scrollTo が呼ばれない', async () => {
    const { scrollToSpy, rectSpy } = setupAutoScrollMocks({
      rect: { top: 200, bottom: 400, height: 200 },
      viewportHeight: 800,
      scrollY: 0,
    });

    const { rerenderWithProps } = renderPostComments({
      showComments: true,
      showReplyForm: false,
    });

    rerenderWithProps({ showReplyForm: true });

    await waitFor(() => {
      expect(rectSpy).toHaveBeenCalled();
    });

    expect(scrollToSpy).not.toHaveBeenCalled();
  });

  it('prefers-reduced-motion: reduce が有効な場合は behavior: auto で window.scrollTo が呼ばれる', async () => {
    const { scrollToSpy } = setupAutoScrollMocks({
      rect: { top: 680, bottom: 880, height: 200 },
      viewportHeight: 800,
      scrollY: 0,
      reducedMotion: true,
    });

    const { rerenderWithProps } = renderPostComments({
      showComments: true,
      showReplyForm: false,
    });

    expect(scrollToSpy).not.toHaveBeenCalled();

    rerenderWithProps({ showReplyForm: true });

    await waitFor(() => {
      expect(scrollToSpy).toHaveBeenCalledTimes(1);
    });

    expect(scrollToSpy).toHaveBeenCalledWith({
      top: 104,
      behavior: 'auto',
    });
  });
});
