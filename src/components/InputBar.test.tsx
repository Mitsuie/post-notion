// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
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
