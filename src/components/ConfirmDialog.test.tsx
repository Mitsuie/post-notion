// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ConfirmDialog } from './ConfirmDialog';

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
  vi.restoreAllMocks();
});

describe('ConfirmDialog', () => {
  it('isOpen=false では中身を描画せず、isOpen=true でタイトル・説明文・ボタンラベルを表示してキャンセルへフォーカスする', () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();

    const { rerender } = render(
      <div>
        <button type="button">トリガー</button>
        <ConfirmDialog
          isOpen={false}
          title="確認タイトル"
          description="確認メッセージです。"
          onConfirm={onConfirm}
          onCancel={onCancel}
        />
      </div>
    );

    expect(screen.queryByText('確認タイトル')).toBeNull();
    expect(HTMLDialogElement.prototype.showModal).not.toHaveBeenCalled();

    const trigger = screen.getByRole('button', { name: 'トリガー' });
    trigger.focus();
    expect(document.activeElement).toBe(trigger);

    rerender(
      <div>
        <button type="button">トリガー</button>
        <ConfirmDialog
          isOpen={true}
          title="確認タイトル"
          description="確認メッセージです。"
          onConfirm={onConfirm}
          onCancel={onCancel}
        />
      </div>
    );

    expect(HTMLDialogElement.prototype.showModal).toHaveBeenCalledTimes(1);
    const dialog = document.querySelector('dialog') as HTMLDialogElement;
    expect(dialog.open).toBe(true);

    const heading = screen.getByRole('heading', { name: '確認タイトル' });
    const desc = screen.getByText('確認メッセージです。');
    expect(dialog.getAttribute('aria-labelledby')).toBe(heading.id);
    expect(dialog.getAttribute('aria-describedby')).toBe(desc.id);

    const cancelBtn = screen.getByRole('button', { name: 'キャンセル' });
    const confirmBtn = screen.getByRole('button', { name: '確認' });
    expect(document.activeElement).toBe(cancelBtn);
    expect(confirmBtn.className).not.toContain('confirm-dialog__btn--danger');

    // 閉じると close() が呼ばれ、元のトリガーへフォーカスが戻る
    rerender(
      <div>
        <button type="button">トリガー</button>
        <ConfirmDialog
          isOpen={false}
          title="確認タイトル"
          description="確認メッセージです。"
          onConfirm={onConfirm}
          onCancel={onCancel}
        />
      </div>
    );

    expect(HTMLDialogElement.prototype.close).toHaveBeenCalledTimes(1);
    expect(dialog.open).toBe(false);
    expect(document.activeElement).toBe(trigger);
  });

  it('キャンセルボタン・Esc（cancelイベント）・バックドロップクリックで onCancel が呼ばれる', () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();

    render(
      <ConfirmDialog
        isOpen={true}
        title="削除確認"
        description="本当に削除しますか？"
        confirmLabel="削除する"
        cancelLabel="やめる"
        danger
        onConfirm={onConfirm}
        onCancel={onCancel}
      />
    );

    const dialog = document.querySelector('dialog') as HTMLDialogElement;
    const cancelBtn = screen.getByRole('button', { name: 'やめる' });
    const confirmBtn = screen.getByRole('button', { name: '削除する' });
    expect(confirmBtn.className).toContain('confirm-dialog__btn--danger');

    // 1. キャンセルボタン押下
    fireEvent.click(cancelBtn);
    expect(onCancel).toHaveBeenCalledTimes(1);

    // 2. Esc（cancel イベント）
    const cancelEvent = new Event('cancel', { cancelable: true });
    fireEvent(dialog, cancelEvent);
    expect(cancelEvent.defaultPrevented).toBe(true);
    expect(onCancel).toHaveBeenCalledTimes(2);

    // 3. カード内側クリックでは onCancel されない
    fireEvent.click(screen.getByText('本当に削除しますか？'));
    expect(onCancel).toHaveBeenCalledTimes(2);

    // 4. バックドロップ（dialog 自身）クリックで onCancel が呼ばれる
    fireEvent.click(dialog);
    expect(onCancel).toHaveBeenCalledTimes(3);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('確定ボタン押下で onConfirm が呼ばれる', () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();

    render(
      <ConfirmDialog
        isOpen={true}
        title="投稿を削除しますか？"
        description="ゴミ箱に移動します。"
        confirmLabel="削除する"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: '削除する' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('複数インスタンスを同時にレンダリングしても aria-labelledby / aria-describedby の ID が重複しない', () => {
    render(
      <>
        <ConfirmDialog
          isOpen={true}
          title="確認1"
          description="説明1"
          onConfirm={vi.fn()}
          onCancel={vi.fn()}
        />
        <ConfirmDialog
          isOpen={true}
          title="確認2"
          description="説明2"
          onConfirm={vi.fn()}
          onCancel={vi.fn()}
        />
      </>
    );

    const dialogs = Array.from(document.querySelectorAll('dialog'));
    expect(dialogs).toHaveLength(2);
    const labelIds = dialogs.map((d) => d.getAttribute('aria-labelledby'));
    const descIds = dialogs.map((d) => d.getAttribute('aria-describedby'));
    expect(labelIds[0]).toBeTruthy();
    expect(labelIds[1]).toBeTruthy();
    expect(labelIds[0]).not.toBe(labelIds[1]);
    expect(descIds[0]).not.toBe(descIds[1]);
  });

  it('showModal / close が未実装な環境でも例外を出さずに動作する', () => {
    Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
    Reflect.deleteProperty(HTMLDialogElement.prototype, 'close');

    const { rerender } = render(
      <ConfirmDialog
        isOpen={true}
        title="フォールバック確認"
        description="未実装環境テスト"
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />
    );

    expect(screen.getByRole('heading', { name: 'フォールバック確認' })).toBeTruthy();

    rerender(
      <ConfirmDialog
        isOpen={false}
        title="フォールバック確認"
        description="未実装環境テスト"
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />
    );

    expect(screen.queryByRole('heading', { name: 'フォールバック確認' })).toBeNull();
  });
});
