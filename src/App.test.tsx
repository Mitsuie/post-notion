// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { CreatePostInput, CreatePostResult, TodayDailyReportResponse } from './types';
import { TODAY_DAILY_REPORT_QUERY_KEY } from './hooks/useTodayDailyReport';
import App from './App';

const mockUseAppConfig = vi.fn();
const mockUseTodayDailyReport = vi.fn();
const mockCreatePost = vi.fn();

vi.mock('./hooks/useAppConfig', () => ({
  useAppConfig: () => mockUseAppConfig(),
}));

vi.mock('./hooks/useTodayDailyReport', async () => {
  const actual = await vi.importActual<typeof import('./hooks/useTodayDailyReport')>(
    './hooks/useTodayDailyReport'
  );
  return {
    ...actual,
    useTodayDailyReport: (options: { enabled: boolean }) => mockUseTodayDailyReport(options),
  };
});

vi.mock('./hooks/useTags', () => ({
  useTags: () => ({ data: { tags: [], configured: false } }),
}));

vi.mock('./hooks/usePosts', () => ({
  usePostMutations: () => ({
    createPost: mockCreatePost,
    isCreating: false,
    togglePin: vi.fn(),
    archivePost: vi.fn(),
    updateTitle: vi.fn(),
  }),
}));

vi.mock('./hooks/useUserPreferences', () => ({
  useUserPreferences: () => ({
    preferences: {
      defaultPinned: false,
      defaultDailyReport: false,
      requireTag: false,
    },
    setDefaultPinned: vi.fn(),
    setDefaultDailyReport: vi.fn(),
    setRequireTag: vi.fn(),
  }),
}));

vi.mock('./components/Toast', () => ({
  useToast: () => ({
    error: vi.fn(),
    warning: vi.fn(),
    info: vi.fn(),
  }),
}));

vi.mock('./components/InputBar', () => ({
  InputBar: ({
    onSubmit,
  }: {
    onSubmit: (
      input: CreatePostInput,
      options?: { onError?: (err: unknown) => void; onSuccess?: () => void }
    ) => void;
  }) => (
    <button
      type="button"
      data-testid="mock-submit"
      onClick={() => onSubmit({ title: 'テスト投稿', linkDailyReport: true })}
    >
      投稿
    </button>
  ),
}));

vi.mock('./components/Timeline', () => ({
  Timeline: ({ onRefresh }: { onRefresh: () => void }) => (
    <button type="button" data-testid="mock-refresh" onClick={onRefresh}>
      更新
    </button>
  ),
}));

vi.mock('./components/Dashboard', () => ({
  Dashboard: () => <div data-testid="mock-dashboard" />,
}));

vi.mock('./components/SettingsDrawer', () => ({
  SettingsDrawer: () => null,
}));

vi.mock('./components/SessionExpiredModal', () => ({
  SessionExpiredModal: () => null,
}));

vi.mock('./components/ScrollToTopButton', () => ({
  ScrollToTopButton: () => null,
}));

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    media: '(prefers-color-scheme: dark)',
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));

  mockUseAppConfig.mockReturnValue({
    data: { tagsConfigured: false, dailyReportConfigured: true },
  });
  mockUseTodayDailyReport.mockReturnValue({
    data: undefined,
    isLoading: false,
    isError: false,
  });
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function renderApp(queryClient = new QueryClient()) {
  const result = render(
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  );
  return { ...result, queryClient };
}

describe('App ヘッダーの本日の日報ボタン', () => {
  it('日報DB未設定時はボタンを描画せず、useTodayDailyReport を enabled: false で呼ぶ', () => {
    mockUseAppConfig.mockReturnValue({
      data: { tagsConfigured: false, dailyReportConfigured: false },
    });

    const { container } = renderApp();
    const actions = container.querySelector('.app-header__actions');
    expect(actions).not.toBeNull();
    // ダッシュボードボタンと設定ボタンの 2 つのみ
    expect(actions?.children).toHaveLength(2);
    expect(mockUseTodayDailyReport).toHaveBeenCalledWith({ enabled: false });
  });

  it('初回読み込み中は disabled なボタンを「本日の日報を確認中...」で描画する', () => {
    mockUseTodayDailyReport.mockReturnValue({
      data: undefined,
      isLoading: true,
      isError: false,
    });

    renderApp();
    const btn = screen.getByRole('button', { name: '本日の日報を確認中...' });
    expect((btn as HTMLButtonElement).disabled).toBe(true);
    expect(btn.getAttribute('title')).toBe('本日の日報を確認中...');
    expect(mockUseTodayDailyReport).toHaveBeenCalledWith({ enabled: true });
  });

  it('本日の日報ページ未作成時は disabled なボタンを「本日の日報ページは未作成です」で描画する', () => {
    const data: TodayDailyReportResponse = {
      configured: true,
      connected: true,
      exists: false,
      date: '2026-12-26',
    };
    mockUseTodayDailyReport.mockReturnValue({
      data,
      isLoading: false,
      isError: false,
    });

    renderApp();
    const btn = screen.getByRole('button', { name: '本日の日報ページは未作成です' });
    expect((btn as HTMLButtonElement).disabled).toBe(true);
    expect(btn.getAttribute('title')).toBe('本日の日報ページは未作成です');
  });

  it('日報DB接続エラー時は disabled なボタンをエラー理由付きで描画する', () => {
    const data: TodayDailyReportResponse = {
      configured: true,
      connected: false,
      exists: false,
      date: '2026-12-26',
      error: 'Notion への接続権限がありません。インテグレーション設定を確認してください',
    };
    mockUseTodayDailyReport.mockReturnValue({
      data,
      isLoading: false,
      isError: false,
    });

    renderApp();
    const btn = screen.getByRole('button', {
      name: 'Notion への接続権限がありません。インテグレーション設定を確認してください',
    });
    expect((btn as HTMLButtonElement).disabled).toBe(true);
    expect(btn.getAttribute('title')).toBe(
      'Notion への接続権限がありません。インテグレーション設定を確認してください'
    );
  });

  it('クエリエラー（isError: true）時はフォールバック文言で disabled なボタンを描画する', () => {
    mockUseTodayDailyReport.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
    });

    renderApp();
    const btn = screen.getByRole('button', { name: '日報DBに接続できません' });
    expect((btn as HTMLButtonElement).disabled).toBe(true);
  });

  it('本日の日報ページ作成済みかつ安全な URL のときはダッシュボードボタンの左隣に新しいタブで開くリンクを描画する', () => {
    const data: TodayDailyReportResponse = {
      configured: true,
      connected: true,
      exists: true,
      date: '2026-12-26',
      url: 'https://www.notion.so/daily-2026-12-26',
    };
    mockUseTodayDailyReport.mockReturnValue({
      data,
      isLoading: false,
      isError: false,
    });

    const { container } = renderApp();
    const link = screen.getByRole('link', { name: '本日の日報を Notion で開く' });
    expect(link.getAttribute('href')).toBe('https://www.notion.so/daily-2026-12-26');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(link.getAttribute('title')).toBe('本日の日報を Notion で開く');

    // .app-header__actions の並び順（左 → 右）: 本日の日報 → ダッシュボード → 設定メニュー
    const actions = container.querySelector('.app-header__actions');
    expect(actions?.children).toHaveLength(3);
    expect(actions?.children[0]).toBe(link);
    expect(actions?.children[1].getAttribute('aria-label')).toBe('ダッシュボードを表示');
    expect(actions?.children[2].getAttribute('aria-label')).toBe('設定メニューを開く');
  });

  it('作成済みでも安全でない URL の場合はリンクにせず disabled ボタンで描画する', () => {
    const data: TodayDailyReportResponse = {
      configured: true,
      connected: true,
      exists: true,
      date: '2026-12-26',
      url: 'javascript:alert(1)',
    };
    mockUseTodayDailyReport.mockReturnValue({
      data,
      isLoading: false,
      isError: false,
    });

    renderApp();
    expect(screen.queryByRole('link', { name: '本日の日報を Notion で開く' })).toBeNull();
    const btn = screen.getByRole('button', { name: '本日の日報ページは未作成です' });
    expect((btn as HTMLButtonElement).disabled).toBe(true);
  });

  it('手動更新時に本日の日報クエリも invalidate される', async () => {
    const queryClient = new QueryClient();
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

    renderApp(queryClient);
    fireEvent.click(screen.getByTestId('mock-refresh'));

    await waitFor(() =>
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: TODAY_DAILY_REPORT_QUERY_KEY })
    );
  });

  it('直前キャッシュが未作成の状態で日報連携投稿が成功したとき本日の日報クエリを invalidate される', () => {
    const queryClient = new QueryClient();
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

    mockUseTodayDailyReport.mockReturnValue({
      data: {
        configured: true,
        connected: true,
        exists: false,
        date: '2026-12-26',
      },
      isLoading: false,
      isError: false,
    });
    mockCreatePost.mockImplementation(
      (
        _input: CreatePostInput,
        callbacks?: { onSuccess?: (data: CreatePostResult) => void }
      ) => {
        callbacks?.onSuccess?.({
          success: true,
          id: 'post-1',
          dailyReportLinked: true,
        });
      }
    );

    renderApp(queryClient);
    fireEvent.click(screen.getByTestId('mock-submit'));

    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: TODAY_DAILY_REPORT_QUERY_KEY });
  });
});
