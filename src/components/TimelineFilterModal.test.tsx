// @vitest-environment happy-dom
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { DEFAULT_FILTER, type FilterState } from '../hooks/useTimelineFilter';
import { TimelineFilterModal } from './TimelineFilterModal';

function TestHarness({
  initialKeyword = '',
  onFilterChange,
}: {
  initialKeyword?: string;
  onFilterChange?: (next: FilterState) => void;
}) {
  const [filter, setFilter] = useState<FilterState>({
    ...DEFAULT_FILTER,
    keyword: initialKeyword,
  });

  const handleSetFilter: React.Dispatch<React.SetStateAction<FilterState>> = (updater) => {
    setFilter((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      onFilterChange?.(next);
      return next;
    });
  };

  return (
    <>
      <button
        type="button"
        onClick={() => handleSetFilter((prev) => ({ ...prev, keyword: '' }))}
      >
        チップ解除
      </button>
      <TimelineFilterModal
        isOpen={true}
        onClose={vi.fn()}
        filter={filter}
        setFilter={handleSetFilter}
        availableTags={[]}
        isTagsConfigured={false}
        onToggleTag={vi.fn()}
      />
    </>
  );
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('TimelineFilterModal キーワード入力の回帰テスト', () => {
  it('キーワード連続入力中にデバウンス確定しても input のフォーカスが外れず値が保持される', () => {
    const onFilterChange = vi.fn();
    render(<TestHarness onFilterChange={onFilterChange} />);

    const input = screen.getByLabelText('タイトルのキーワード') as HTMLInputElement;
    input.focus();
    expect(document.activeElement).toBe(input);

    fireEvent.change(input, { target: { value: 'n' } });
    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(onFilterChange).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: 'no' } });
    expect(document.activeElement).toBe(input);

    act(() => {
      vi.advanceTimersByTime(300);
    });

    expect(onFilterChange).toHaveBeenCalledTimes(1);
    expect(onFilterChange).toHaveBeenLastCalledWith(expect.objectContaining({ keyword: 'no' }));

    const inputAfterDebounce = screen.getByLabelText('タイトルのキーワード') as HTMLInputElement;
    expect(inputAfterDebounce).toBe(input);
    expect(document.activeElement).toBe(input);
    expect(input.value).toBe('no');

    fireEvent.change(input, { target: { value: 'not' } });
    expect(document.activeElement).toBe(input);
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(onFilterChange).toHaveBeenLastCalledWith(expect.objectContaining({ keyword: 'not' }));
    expect(document.activeElement).toBe(input);
    expect(input.value).toBe('not');
  });

  it('外部から keyword が空文字に変更された際に入力欄が即時クリアされ、再入力時に過去の draft が復活しない', () => {
    const onFilterChange = vi.fn();
    render(<TestHarness onFilterChange={onFilterChange} />);

    const input = screen.getByLabelText('タイトルのキーワード') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'abc' } });

    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(onFilterChange).toHaveBeenLastCalledWith(expect.objectContaining({ keyword: 'abc' }));
    expect(input.value).toBe('abc');

    // チップの「×」解除などで外部から keyword が '' に戻された場合
    fireEvent.click(screen.getByRole('button', { name: 'チップ解除' }));
    expect(input.value).toBe('');

    // さらに再入力しても過去の draft（'abc'）は復活しない
    fireEvent.change(input, { target: { value: 'x' } });
    expect(input.value).toBe('x');

    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(onFilterChange).toHaveBeenLastCalledWith(expect.objectContaining({ keyword: 'x' }));
    expect(input.value).toBe('x');
  });
});
