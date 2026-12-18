// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, createEvent, fireEvent, render, screen } from '@testing-library/react';
import { InputBar } from './InputBar';

function getPinButton() {
  return screen.getByRole('button', { name: /ピン|固定/ }) as HTMLButtonElement;
}

function getDailyReportButton() {
  return screen.getByRole('button', { name: /日報/ }) as HTMLButtonElement;
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('InputBar デフォルト設定同期とトグル・送信後リセットの回帰テスト', () => {
  it('未操作状態なら defaultPinned / defaultDailyReport の変更に追従する', () => {
    const onSubmit = vi.fn();
    const { rerender } = render(
      <InputBar
        availableTags={[]}
        isTagsConfigured={false}
        isDailyReportConfigured={true}
        defaultPinned={false}
        defaultDailyReport={true}
        onSubmit={onSubmit}
      />
    );

    expect(getPinButton().getAttribute('aria-pressed')).toBe('false');
    expect(getDailyReportButton().getAttribute('aria-pressed')).toBe('true');

    rerender(
      <InputBar
        availableTags={[]}
        isTagsConfigured={false}
        isDailyReportConfigured={true}
        defaultPinned={true}
        defaultDailyReport={false}
        onSubmit={onSubmit}
      />
    );

    expect(getPinButton().getAttribute('aria-pressed')).toBe('true');
    expect(getDailyReportButton().getAttribute('aria-pressed')).toBe('false');
  });

  it('手動トグル後は上書き状態を維持し、送信後はデフォルト設定へリセットして再び追従する', () => {
    const onSubmit = vi.fn();
    const { rerender } = render(
      <InputBar
        availableTags={[]}
        isTagsConfigured={false}
        isDailyReportConfigured={true}
        defaultPinned={false}
        defaultDailyReport={true}
        onSubmit={onSubmit}
      />
    );

    // 手動で両方トグルして上書きする
    fireEvent.click(getPinButton());
    fireEvent.click(getDailyReportButton());
    expect(getPinButton().getAttribute('aria-pressed')).toBe('true');
    expect(getDailyReportButton().getAttribute('aria-pressed')).toBe('false');

    // 手動操作後にデフォルト設定が変化しても、手動上書きが優先維持される
    rerender(
      <InputBar
        availableTags={[]}
        isTagsConfigured={false}
        isDailyReportConfigured={true}
        defaultPinned={false}
        defaultDailyReport={false}
        onSubmit={onSubmit}
      />
    );
    expect(getPinButton().getAttribute('aria-pressed')).toBe('true');
    expect(getDailyReportButton().getAttribute('aria-pressed')).toBe('false');

    // タイトルを入力して送信
    const titleInput = screen.getByLabelText('タイトル') as HTMLTextAreaElement;
    fireEvent.change(titleInput, { target: { value: 'テスト投稿' } });
    fireEvent.click(screen.getByRole('button', { name: /投稿/ }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'テスト投稿',
        pinned: true,
        linkDailyReport: false,
      }),
      expect.objectContaining({
        onError: expect.any(Function),
      })
    );

    // 送信後はデフォルト設定（defaultPinned=false, defaultDailyReport=false）に戻る
    expect(titleInput.value).toBe('');
    expect(getPinButton().getAttribute('aria-pressed')).toBe('false');
    expect(getDailyReportButton().getAttribute('aria-pressed')).toBe('false');

    // リセット後は再びデフォルト設定の変更に追従する
    rerender(
      <InputBar
        availableTags={[]}
        isTagsConfigured={false}
        isDailyReportConfigured={true}
        defaultPinned={true}
        defaultDailyReport={true}
        onSubmit={onSubmit}
      />
    );
    expect(getPinButton().getAttribute('aria-pressed')).toBe('true');
    expect(getDailyReportButton().getAttribute('aria-pressed')).toBe('true');
  });

  it('送信失敗の onError 時は送信前の手動トグル状態を復元する', () => {
    const onSubmit = vi.fn((_input, options) => {
      options?.onError?.(new Error('submit failed'));
    });

    render(
      <InputBar
        availableTags={[]}
        isTagsConfigured={false}
        isDailyReportConfigured={true}
        defaultPinned={false}
        defaultDailyReport={true}
        onSubmit={onSubmit}
      />
    );

    fireEvent.click(getPinButton());
    fireEvent.click(getDailyReportButton());

    const titleInput = screen.getByLabelText('タイトル') as HTMLTextAreaElement;
    fireEvent.change(titleInput, { target: { value: '失敗する投稿' } });
    fireEvent.click(screen.getByRole('button', { name: /投稿/ }));

    expect(titleInput.value).toBe('失敗する投稿');
    expect(getPinButton().getAttribute('aria-pressed')).toBe('true');
    expect(getDailyReportButton().getAttribute('aria-pressed')).toBe('false');
  });
});

describe('InputBar 入力バリデーション・タグ必須制御・送信時クリア／復元フロー', () => {
  const sampleTags = [
    { id: 'tag-1', name: '仕事' },
    { id: 'tag-2', name: 'メモ' },
  ];

  it('タイトルが空または空白のみの場合は送信ボタンが disabled で、クリックや Cmd/Ctrl+Enter でも onSubmit が呼ばれない', () => {
    const onSubmit = vi.fn();
    render(
      <InputBar
        availableTags={sampleTags}
        isTagsConfigured={true}
        isDailyReportConfigured={false}
        onSubmit={onSubmit}
      />
    );

    const titleInput = screen.getByLabelText('タイトル') as HTMLTextAreaElement;
    const submitBtn = screen.getByRole('button', { name: /投稿/ }) as HTMLButtonElement;

    // 初期状態（空）
    expect(submitBtn.disabled).toBe(true);
    fireEvent.click(submitBtn);
    fireEvent.keyDown(titleInput, { key: 'Enter', ctrlKey: true });
    expect(onSubmit).not.toHaveBeenCalled();

    // 空白・改行のみ
    fireEvent.change(titleInput, { target: { value: '   \u3000  ' } });
    expect(submitBtn.disabled).toBe(true);
    fireEvent.click(submitBtn);
    fireEvent.keyDown(titleInput, { key: 'Enter', metaKey: true });
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('requireTag=true かつタグDB有効・登録タグありの場合、タグ未選択だと送信ボタンが disabled となり、タグ選択後に送信可能になる', () => {
    const onSubmit = vi.fn();
    render(
      <InputBar
        availableTags={sampleTags}
        isTagsConfigured={true}
        isDailyReportConfigured={false}
        requireTag={true}
        onSubmit={onSubmit}
      />
    );

    const titleInput = screen.getByLabelText('タイトル') as HTMLTextAreaElement;
    const submitBtn = screen.getByRole('button', { name: /投稿/ }) as HTMLButtonElement;

    // タイトルのみ入力してもタグ未選択のため disabled
    fireEvent.change(titleInput, { target: { value: 'タグ必須テスト' } });
    expect(submitBtn.disabled).toBe(true);
    fireEvent.keyDown(titleInput, { key: 'Enter', ctrlKey: true });
    expect(onSubmit).not.toHaveBeenCalled();

    // タグを選択すると送信可能になる
    fireEvent.click(screen.getByRole('button', { name: /タグ選択/ }));
    fireEvent.click(screen.getByRole('option', { name: '仕事' }));
    expect(submitBtn.disabled).toBe(false);

    fireEvent.click(submitBtn);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'タグ必須テスト',
        tagIds: ['tag-1'],
      }),
      expect.any(Object)
    );
  });

  it('送信成功時はタイトル・本文・選択タグが即クリアされ、送信失敗（onError）時はすべて送信前の値へ復元される', () => {
    let capturedOnError: ((err: unknown) => void) | undefined;
    const onSubmit = vi.fn((_input, options) => {
      capturedOnError = options?.onError;
    });

    render(
      <InputBar
        availableTags={sampleTags}
        isTagsConfigured={true}
        isDailyReportConfigured={false}
        onSubmit={onSubmit}
      />
    );

    const titleInput = screen.getByLabelText('タイトル') as HTMLTextAreaElement;
    const bodyInput = screen.getByLabelText('本文') as HTMLTextAreaElement;
    const submitBtn = screen.getByRole('button', { name: /投稿/ }) as HTMLButtonElement;

    // タイトル・本文・複数タグを入力
    fireEvent.change(titleInput, { target: { value: '送信テストタイトル' } });
    fireEvent.change(bodyInput, { target: { value: '- 詳細メモ1\n- 詳細メモ2' } });
    fireEvent.click(screen.getByRole('button', { name: /タグ選択/ }));
    fireEvent.click(screen.getByRole('option', { name: '仕事' }));
    fireEvent.click(screen.getByRole('option', { name: 'メモ' }));

    expect(screen.getByText('#仕事')).toBeTruthy();
    expect(screen.getByText('#メモ')).toBeTruthy();

    // 送信直後にタイトル・本文・選択タグが即クリアされる
    fireEvent.click(submitBtn);
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        title: '送信テストタイトル',
        body: '- 詳細メモ1\n- 詳細メモ2',
        tagIds: ['tag-1', 'tag-2'],
      }),
      expect.any(Object)
    );
    expect(titleInput.value).toBe('');
    expect(bodyInput.value).toBe('');
    expect(screen.queryByText('#仕事')).toBeNull();
    expect(screen.queryByText('#メモ')).toBeNull();

    // 送信失敗（onError）時にタイトル・本文・選択タグすべてが送信前の値へ復元される
    act(() => {
      capturedOnError?.(new Error('network error'));
    });
    expect(titleInput.value).toBe('送信テストタイトル');
    expect(bodyInput.value).toBe('- 詳細メモ1\n- 詳細メモ2');
    expect(screen.getByText('#仕事')).toBeTruthy();
    expect(screen.getByText('#メモ')).toBeTruthy();
  });

  it('タイトル欄・本文欄のプレースホルダーが簡素な表記になっている', () => {
    render(
      <InputBar
        availableTags={sampleTags}
        isTagsConfigured={true}
        isDailyReportConfigured={false}
        onSubmit={vi.fn()}
      />
    );

    const titleInput = screen.getByLabelText('タイトル') as HTMLTextAreaElement;
    const bodyInput = screen.getByLabelText('本文') as HTMLTextAreaElement;
    expect(titleInput.placeholder).toBe('タイトル');
    expect(bodyInput.placeholder).toBe('本文');
  });

  it('本文欄で Tab / Shift + Tab によるフォーカス移動が妨げられず、Cmd/Ctrl + ] / [ でインデント／アウトデントされる', async () => {
    render(
      <InputBar
        availableTags={sampleTags}
        isTagsConfigured={true}
        isDailyReportConfigured={false}
        onSubmit={vi.fn()}
      />
    );

    const bodyInput = screen.getByLabelText('本文') as HTMLTextAreaElement;
    fireEvent.change(bodyInput, { target: { value: '- メモ' } });
    bodyInput.setSelectionRange(4, 4);

    // Tab / Shift + Tab では defaultPrevented にならず値も変わらない
    const tabEvent = createEvent.keyDown(bodyInput, { key: 'Tab' });
    fireEvent(bodyInput, tabEvent);
    expect(tabEvent.defaultPrevented).toBe(false);
    expect(bodyInput.value).toBe('- メモ');

    const shiftTabEvent = createEvent.keyDown(bodyInput, { key: 'Tab', shiftKey: true });
    fireEvent(bodyInput, shiftTabEvent);
    expect(shiftTabEvent.defaultPrevented).toBe(false);
    expect(bodyInput.value).toBe('- メモ');

    // Cmd/Ctrl + ] でインデント、Cmd/Ctrl + [ でアウトデント
    const indentEvent = createEvent.keyDown(bodyInput, { key: ']', ctrlKey: true });
    fireEvent(bodyInput, indentEvent);
    expect(indentEvent.defaultPrevented).toBe(true);
    expect(bodyInput.value).toBe('  - メモ');

    await new Promise((resolve) => setTimeout(resolve, 0));

    const outdentEvent = createEvent.keyDown(bodyInput, { key: '[', metaKey: true });
    fireEvent(bodyInput, outdentEvent);
    expect(outdentEvent.defaultPrevented).toBe(true);
    expect(bodyInput.value).toBe('- メモ');
  });
});
