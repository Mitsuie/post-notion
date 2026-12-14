// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { SettingsDrawer, type SettingsDrawerProps } from './SettingsDrawer';

vi.mock('../hooks/useSystemStatus', () => ({
  useSystemStatus: vi.fn(() => ({
    statusData: undefined,
    isLoading: false,
    isRefetching: false,
    refetch: vi.fn(),
    isDailyReportConfigured: false,
    isTagsConfigured: false,
    isDailyReportAccessible: false,
    isTagsAccessible: false,
  })),
}));

beforeEach(() => {
  document.body.style.overflow = '';
});

afterEach(() => {
  cleanup();
  document.body.style.overflow = '';
  vi.restoreAllMocks();
});

function createProps(overrides: Partial<SettingsDrawerProps> = {}): SettingsDrawerProps {
  return {
    isOpen: true,
    onClose: vi.fn(),
    theme: 'light',
    onToggleTheme: vi.fn(),
    onRefreshAll: vi.fn(async () => {}),
    isRefreshingAll: false,
    preferences: {
      defaultPinned: false,
      defaultDailyReport: true,
      requireTag: false,
    },
    onSetDefaultPinned: vi.fn(),
    onSetDefaultDailyReport: vi.fn(),
    onSetRequireTag: vi.fn(),
    ...overrides,
  };
}

describe('SettingsDrawer アクセシビリティと開閉挙動', () => {
  it('isOpen=true で role="dialog" と aria-modal="true" が表示され、閉じるボタンへフォーカスする', () => {
    const props = createProps({ isOpen: true });
    render(<SettingsDrawer {...props} />);

    const dialog = screen.getByRole('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: '閉じる' }));
  });

  it('isOpen=true 時に兄弟要素へ inert が付与され、isOpen=false / アンマウント時に元の状態へ解除される', () => {
    const props = createProps({ isOpen: false });
    const { rerender, unmount } = render(
      <div>
        <header data-testid="sibling-header">
          <button type="button">メニュー</button>
        </header>
        <SettingsDrawer {...props} />
        <main data-testid="sibling-main">本文</main>
        <aside data-testid="sibling-already-inert" inert>
          既存の inert 要素
        </aside>
      </div>
    );

    const header = screen.getByTestId('sibling-header');
    const main = screen.getByTestId('sibling-main');
    const alreadyInert = screen.getByTestId('sibling-already-inert');

    expect(header.inert).toBe(false);
    expect(main.inert).toBe(false);
    expect(alreadyInert.inert).toBe(true);

    // 開くと自分以外の兄弟要素が inert=true になる
    rerender(
      <div>
        <header data-testid="sibling-header">
          <button type="button">メニュー</button>
        </header>
        <SettingsDrawer {...props} isOpen={true} />
        <main data-testid="sibling-main">本文</main>
        <aside data-testid="sibling-already-inert" inert>
          既存の inert 要素
        </aside>
      </div>
    );

    const dialog = screen.getByRole('dialog');
    expect(dialog.inert).toBe(false);
    expect(dialog.parentElement?.inert).toBe(false);
    expect(header.inert).toBe(true);
    expect(main.inert).toBe(true);
    expect(alreadyInert.inert).toBe(true);

    // isOpen=false にすると元の状態へ戻る
    rerender(
      <div>
        <header data-testid="sibling-header">
          <button type="button">メニュー</button>
        </header>
        <SettingsDrawer {...props} isOpen={false} />
        <main data-testid="sibling-main">本文</main>
        <aside data-testid="sibling-already-inert" inert>
          既存の inert 要素
        </aside>
      </div>
    );

    expect(header.inert).toBe(false);
    expect(main.inert).toBe(false);
    expect(alreadyInert.inert).toBe(true);

    // 再度開いた状態のままアンマウントしても元の状態へ復元される
    rerender(
      <div>
        <header data-testid="sibling-header">
          <button type="button">メニュー</button>
        </header>
        <SettingsDrawer {...props} isOpen={true} />
        <main data-testid="sibling-main">本文</main>
        <aside data-testid="sibling-already-inert" inert>
          既存の inert 要素
        </aside>
      </div>
    );
    expect(header.inert).toBe(true);
    expect(main.inert).toBe(true);

    unmount();
    expect(header.inert).toBe(false);
    expect(main.inert).toBe(false);
    expect(alreadyInert.inert).toBe(true);
  });

  it('Esc キーおよびバックドロップクリックで onClose が呼ばれ、閉じた際に元のフォーカス先へ戻る', () => {
    const onClose = vi.fn();
    const baseProps = createProps({ isOpen: false, onClose });

    const { rerender } = render(
      <div>
        <header>
          <button type="button" data-testid="open-settings-btn">
            設定メニューを開く
          </button>
        </header>
        <SettingsDrawer {...baseProps} />
      </div>
    );

    const openBtn = screen.getByTestId('open-settings-btn');
    openBtn.focus();
    expect(document.activeElement).toBe(openBtn);

    // ドロワーを開くと閉じるボタンへフォーカスが移る
    rerender(
      <div>
        <header>
          <button type="button" data-testid="open-settings-btn">
            設定メニューを開く
          </button>
        </header>
        <SettingsDrawer {...baseProps} isOpen={true} />
      </div>
    );
    expect(document.activeElement).toBe(screen.getByRole('button', { name: '閉じる' }));

    // Esc キーで onClose が呼ばれる
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);

    // バックドロップクリックで onClose が呼ばれる
    const dialog = screen.getByRole('dialog');
    const backdrop = dialog.previousElementSibling as HTMLElement | null;
    expect(backdrop).not.toBeNull();
    fireEvent.click(backdrop!);
    expect(onClose).toHaveBeenCalledTimes(2);

    // ドロワーを閉じると元のトリガーボタンへフォーカスが戻る
    rerender(
      <div>
        <header>
          <button type="button" data-testid="open-settings-btn">
            設定メニューを開く
          </button>
        </header>
        <SettingsDrawer {...baseProps} isOpen={false} />
      </div>
    );
    expect(document.activeElement).toBe(openBtn);
  });
});
