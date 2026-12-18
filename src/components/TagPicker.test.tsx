// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, createEvent, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import type { Tag } from '../types';
import { TagPicker } from './TagPicker';

const SAMPLE_TAGS: Tag[] = [
  { id: 'tag-1', name: '01 仕事' },
  { id: 'tag-2', name: '02 学習' },
  { id: 'tag-3', name: '03 メモ' },
];

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function StatefulTagPicker({
  availableTags = SAMPLE_TAGS,
  initialSelected = [],
  limit,
  onToggleSpy,
}: {
  availableTags?: Tag[];
  initialSelected?: Tag[];
  limit?: number | null;
  onToggleSpy?: (tag: Tag) => void;
}) {
  const [selectedTags, setSelectedTags] = useState<Tag[]>(initialSelected);

  const handleToggle = (tag: Tag) => {
    onToggleSpy?.(tag);
    if (limit === 1) {
      setSelectedTags((prev) =>
        prev.some((t) => t.id === tag.id) ? [] : [tag]
      );
      return;
    }
    setSelectedTags((prev) =>
      prev.some((t) => t.id === tag.id)
        ? prev.filter((t) => t.id !== tag.id)
        : [...prev, tag]
    );
  };

  return (
    <TagPicker
      availableTags={availableTags}
      selectedTags={selectedTags}
      onToggleTag={handleToggle}
      limit={limit}
    />
  );
}

describe('TagPicker キーボード操作・フォーカス管理・選択制御', () => {
  it('トリガーボタン押下でポップオーバーが開き、検索入力欄にフォーカスが当たる', () => {
    render(<StatefulTagPicker />);

    const trigger = screen.getByRole('button', { name: /タグ選択/ });
    fireEvent.click(trigger);

    const searchInput = screen.getByLabelText('タグを検索');
    expect(document.activeElement).toBe(searchInput);
    expect(screen.getByRole('listbox', { name: 'タグ一覧' })).toBeTruthy();
  });

  it('タグ一覧にフォーカスが入ると先頭候補がアクティブになり、ArrowDown / ArrowUp で上下移動し上下端でクランプされる', () => {
    const scrollIntoViewMock = vi.fn();
    const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = scrollIntoViewMock;

    try {
      render(<StatefulTagPicker />);
      fireEvent.click(screen.getByRole('button', { name: /タグ選択/ }));

      const listbox = screen.getByRole('listbox', { name: 'タグ一覧' });
      fireEvent.focus(listbox);

      const options = screen.getAllByRole('option');
      expect(listbox.getAttribute('aria-activedescendant')).toBe(options[0].id);
      expect(options[0].classList.contains('active')).toBe(true);
      expect(scrollIntoViewMock).toHaveBeenCalledWith({ block: 'nearest' });

      // 上端で ArrowUp しても先頭のまま
      fireEvent.keyDown(listbox, { key: 'ArrowUp' });
      expect(listbox.getAttribute('aria-activedescendant')).toBe(options[0].id);
      expect(options[0].classList.contains('active')).toBe(true);

      // ArrowDown で 2 番目 -> 3 番目へ移動
      fireEvent.keyDown(listbox, { key: 'ArrowDown' });
      expect(listbox.getAttribute('aria-activedescendant')).toBe(options[1].id);
      expect(options[1].classList.contains('active')).toBe(true);
      expect(options[0].classList.contains('active')).toBe(false);

      fireEvent.keyDown(listbox, { key: 'ArrowDown' });
      expect(listbox.getAttribute('aria-activedescendant')).toBe(options[2].id);
      expect(options[2].classList.contains('active')).toBe(true);

      // 下端でさらに ArrowDown しても末尾のままクランプされる
      fireEvent.keyDown(listbox, { key: 'ArrowDown' });
      expect(listbox.getAttribute('aria-activedescendant')).toBe(options[2].id);
      expect(options[2].classList.contains('active')).toBe(true);

      // ArrowUp で 2 番目へ戻る
      fireEvent.keyDown(listbox, { key: 'ArrowUp' });
      expect(listbox.getAttribute('aria-activedescendant')).toBe(options[1].id);
      expect(options[1].classList.contains('active')).toBe(true);
    } finally {
      HTMLElement.prototype.scrollIntoView = originalScrollIntoView;
    }
  });

  it('Enter / Space でアクティブ候補が選択・解除され、isComposing=true 時は反応しない', () => {
    const onToggleSpy = vi.fn();
    render(<StatefulTagPicker onToggleSpy={onToggleSpy} />);
    fireEvent.click(screen.getByRole('button', { name: /タグ選択/ }));

    const listbox = screen.getByRole('listbox', { name: 'タグ一覧' });
    fireEvent.focus(listbox);

    // IME 変換中は反応しない
    const composingEnter = createEvent.keyDown(listbox, { key: 'Enter', isComposing: true });
    Object.defineProperty(composingEnter, 'isComposing', { value: true });
    fireEvent(listbox, composingEnter);
    expect(onToggleSpy).not.toHaveBeenCalled();

    // Enter で 1 件目を選択
    fireEvent.keyDown(listbox, { key: 'Enter' });
    expect(onToggleSpy).toHaveBeenCalledTimes(1);
    expect(onToggleSpy).toHaveBeenLastCalledWith(SAMPLE_TAGS[0]);
    expect(screen.getAllByRole('option')[0].getAttribute('aria-selected')).toBe('true');

    // Space で 1 件目を解除
    fireEvent.keyDown(listbox, { key: ' ' });
    expect(onToggleSpy).toHaveBeenCalledTimes(2);
    expect(onToggleSpy).toHaveBeenLastCalledWith(SAMPLE_TAGS[0]);
    expect(screen.getAllByRole('option')[0].getAttribute('aria-selected')).toBe('false');
  });

  it('limit === 1 時は選択と同時にポップオーバーが閉じ、トリガーボタンへフォーカスが戻る', () => {
    render(<StatefulTagPicker limit={1} />);
    const trigger = screen.getByRole('button', { name: /タグ選択/ });
    fireEvent.click(trigger);

    const listbox = screen.getByRole('listbox', { name: 'タグ一覧' });
    fireEvent.focus(listbox);
    fireEvent.keyDown(listbox, { key: 'ArrowDown' });
    fireEvent.keyDown(listbox, { key: 'Enter' });

    expect(screen.queryByRole('listbox', { name: 'タグ一覧' })).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('複数選択時は選択後もポップオーバーが開いたまま連続選択できる', () => {
    render(<StatefulTagPicker />);
    fireEvent.click(screen.getByRole('button', { name: /タグ選択/ }));

    const listbox = screen.getByRole('listbox', { name: 'タグ一覧' });
    fireEvent.focus(listbox);

    fireEvent.keyDown(listbox, { key: 'Enter' });
    fireEvent.keyDown(listbox, { key: 'ArrowDown' });
    fireEvent.keyDown(listbox, { key: ' ' });

    expect(screen.getByRole('listbox', { name: 'タグ一覧' })).toBeTruthy();
    const options = screen.getAllByRole('option');
    expect(options[0].getAttribute('aria-selected')).toBe('true');
    expect(options[1].getAttribute('aria-selected')).toBe('true');
  });

  it('タグ一覧で Tab（Shift なし）を押すと defaultPrevented === false のままポップオーバーが閉じる', () => {
    render(<StatefulTagPicker />);
    fireEvent.click(screen.getByRole('button', { name: /タグ選択/ }));

    const listbox = screen.getByRole('listbox', { name: 'タグ一覧' });
    const tabEvent = createEvent.keyDown(listbox, { key: 'Tab' });
    fireEvent(listbox, tabEvent);

    expect(tabEvent.defaultPrevented).toBe(false);
    expect(screen.queryByRole('listbox', { name: 'タグ一覧' })).toBeNull();
  });

  it('検索入力欄で Shift + Tab を押すとポップオーバーが閉じてトリガーボタンへフォーカスが戻る', () => {
    render(<StatefulTagPicker />);
    const trigger = screen.getByRole('button', { name: /タグ選択/ });
    fireEvent.click(trigger);

    const searchInput = screen.getByLabelText('タグを検索');
    const shiftTabEvent = createEvent.keyDown(searchInput, { key: 'Tab', shiftKey: true });
    fireEvent(searchInput, shiftTabEvent);

    expect(shiftTabEvent.defaultPrevented).toBe(true);
    expect(screen.queryByRole('listbox', { name: 'タグ一覧' })).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('検索結果 0 件のときに検索入力欄で Tab を押すと defaultPrevented === false のままポップオーバーが閉じる', () => {
    render(<StatefulTagPicker />);
    fireEvent.click(screen.getByRole('button', { name: /タグ選択/ }));

    const searchInput = screen.getByLabelText('タグを検索');
    fireEvent.change(searchInput, { target: { value: '存在しないタグ' } });
    expect(screen.getByText('該当するタグがありません')).toBeTruthy();

    const tabEvent = createEvent.keyDown(searchInput, { key: 'Tab' });
    fireEvent(searchInput, tabEvent);

    expect(tabEvent.defaultPrevented).toBe(false);
    expect(screen.queryByRole('listbox', { name: 'タグ一覧' })).toBeNull();
  });

  it('Escape キーでポップオーバーが閉じてトリガーボタンへフォーカスが戻る', () => {
    render(<StatefulTagPicker />);
    const trigger = screen.getByRole('button', { name: /タグ選択/ });
    fireEvent.click(trigger);

    expect(screen.getByRole('listbox', { name: 'タグ一覧' })).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });

    expect(screen.queryByRole('listbox', { name: 'タグ一覧' })).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('検索クリアボタンに tabIndex={-1} が設定されており、クリックで検索語クリア後に検索欄へフォーカスが戻る', () => {
    render(<StatefulTagPicker />);
    fireEvent.click(screen.getByRole('button', { name: /タグ選択/ }));

    const searchInput = screen.getByLabelText('タグを検索') as HTMLInputElement;
    fireEvent.change(searchInput, { target: { value: '01' } });

    const clearButton = screen.getByRole('button', { name: '検索語をクリア' });
    expect(clearButton.getAttribute('tabindex')).toBe('-1');

    fireEvent.click(clearButton);
    expect(searchInput.value).toBe('');
    expect(document.activeElement).toBe(searchInput);
  });
});
