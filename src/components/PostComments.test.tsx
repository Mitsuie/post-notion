// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, createEvent, fireEvent, render, screen, waitFor } from '@testing-library/react';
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

  it('返信欄のプレースホルダーが簡素な表記になっている', () => {
    renderPostComments();
    const textarea = screen.getByLabelText('返信・コメント') as HTMLTextAreaElement;
    expect(textarea.placeholder).toBe('返信・コメント');
  });

  it('Cmd/Ctrl + ] / [ で単一行・複数行の 2 スペースインデント／アウトデントが動作し、Shift 併用や Tab では発火しない', async () => {
    renderPostComments();
    const textarea = screen.getByLabelText('返信・コメント') as HTMLTextAreaElement;

    // 単一行: Cmd + ] でインデント
    fireEvent.change(textarea, { target: { value: '- item' } });
    textarea.setSelectionRange(6, 6);
    const cmdIndentEvent = createEvent.keyDown(textarea, { key: ']', metaKey: true });
    fireEvent(textarea, cmdIndentEvent);
    expect(cmdIndentEvent.defaultPrevented).toBe(true);
    expect(textarea.value).toBe('  - item');

    await new Promise((resolve) => setTimeout(resolve, 0));

    // 単一行: Ctrl + [ でアウトデント
    const ctrlOutdentEvent = createEvent.keyDown(textarea, { key: '[', ctrlKey: true });
    fireEvent(textarea, ctrlOutdentEvent);
    expect(ctrlOutdentEvent.defaultPrevented).toBe(true);
    expect(textarea.value).toBe('- item');

    await new Promise((resolve) => setTimeout(resolve, 0));

    // 複数行選択: Ctrl + ] で一括インデント、Cmd + [ で一括アウトデント
    fireEvent.change(textarea, { target: { value: '- line1\n- line2' } });
    textarea.setSelectionRange(0, 15);
    const multiIndentEvent = createEvent.keyDown(textarea, { key: ']', ctrlKey: true });
    fireEvent(textarea, multiIndentEvent);
    expect(multiIndentEvent.defaultPrevented).toBe(true);
    expect(textarea.value).toBe('  - line1\n  - line2');

    await new Promise((resolve) => setTimeout(resolve, 0));

    const multiOutdentEvent = createEvent.keyDown(textarea, { key: '[', metaKey: true });
    fireEvent(textarea, multiOutdentEvent);
    expect(multiOutdentEvent.defaultPrevented).toBe(true);
    expect(textarea.value).toBe('- line1\n- line2');

    await new Promise((resolve) => setTimeout(resolve, 0));

    // Cmd/Ctrl + Shift + ] / [ では発火しない
    const shiftIndentEvent = createEvent.keyDown(textarea, { key: ']', metaKey: true, shiftKey: true });
    fireEvent(textarea, shiftIndentEvent);
    expect(shiftIndentEvent.defaultPrevented).toBe(false);
    expect(textarea.value).toBe('- line1\n- line2');

    const shiftOutdentEvent = createEvent.keyDown(textarea, { key: '[', ctrlKey: true, shiftKey: true });
    fireEvent(textarea, shiftOutdentEvent);
    expect(shiftOutdentEvent.defaultPrevented).toBe(false);
    expect(textarea.value).toBe('- line1\n- line2');

    // Tab / Shift + Tab では defaultPrevented にならず、テキストも変化しない
    const tabEvent = createEvent.keyDown(textarea, { key: 'Tab' });
    fireEvent(textarea, tabEvent);
    expect(tabEvent.defaultPrevented).toBe(false);
    expect(textarea.value).toBe('- line1\n- line2');

    const shiftTabEvent = createEvent.keyDown(textarea, { key: 'Tab', shiftKey: true });
    fireEvent(textarea, shiftTabEvent);
    expect(shiftTabEvent.defaultPrevented).toBe(false);
    expect(textarea.value).toBe('- line1\n- line2');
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
