// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { DashboardData } from '../types';
import { STORAGE_KEYS } from '../utils/storageKeys';
import { Dashboard } from './Dashboard';

const mockUseDashboard = vi.fn();

vi.mock('../hooks/useDashboard', () => ({
  useDashboard: (options?: { enabled?: boolean }) => mockUseDashboard(options),
}));

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.clearAllMocks();
});

// 2026-11-27 (金) 〜 2026-12-26 (土) の 30 日分
function createActivityDays(): Array<{ date: string; count: number }> {
  return Array.from({ length: 30 }, (_, i) => {
    const dt = new Date(Date.UTC(2026, 10, 27 + i));
    const yyyy = dt.getUTCFullYear();
    const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(dt.getUTCDate()).padStart(2, '0');
    return {
      date: `${yyyy}-${mm}-${dd}`,
      count: i % 4 === 0 ? 0 : (i % 5) + 1,
    };
  });
}

function createDashboardData(overrides: Partial<DashboardData> = {}): DashboardData {
  return {
    status: 'ok',
    timestamp: '2026-12-26T13:37:00.000Z',
    environment: {
      configured: true,
      notionApiKeyConfigured: true,
    },
    summary: {
      pinnedCount: 12,
      pinnedTruncated: false,
      last7DaysCount: 14,
      last30DaysCount: 58,
      recentTruncated: false,
      dailyReportLinkedCount: 36,
      dailyReportLinkedRate: 62,
      untaggedCount: 9,
      untaggedRate: 16,
      latestPostAt: '2026-12-26T12:40:00.000Z',
    },
    activity: {
      days: createActivityDays(),
      rangeDays: 30,
    },
    postsDb: {
      connected: true,
      title: 'ポストDB',
      idMasked: '3e32...85f0',
      properties: ['タイトル', 'タグ', 'ピン留め', '日報', '作成日時'],
      accessible: true,
    },
    tagsDb: {
      connected: true,
      configured: true,
      title: 'タグDB',
      idMasked: '8a1b...4c2d',
      tagsCount: 24,
      tagsTruncated: false,
      tagsLimit: 3,
      accessible: true,
    },
    dailyReportDb: {
      connected: true,
      configured: true,
      title: '日報DB',
      idMasked: '9f0e...1a3b',
      todayPageExists: true,
      todayDate: '2026-12-26',
      accessible: true,
    },
    ...overrides,
  };
}

describe('Dashboard コンポーネント', () => {
  it('2 段ヘッダー・KPI・初期表示（30日ヒートマップ・月曜始まり）・3 DB 接続ステータスを表示する', () => {
    const refetch = vi.fn();
    const onBack = vi.fn();
    mockUseDashboard.mockReturnValue({
      data: createDashboardData(),
      isLoading: false,
      isRefetching: false,
      isError: false,
      error: null,
      refetch,
    });

    const { container } = render(<Dashboard onBack={onBack} />);

    // ヘッダー 2 段構成とボタン動作
    const navRow = container.querySelector('.dashboard__header-nav');
    const mainRow = container.querySelector('.dashboard__header-main');
    expect(navRow).not.toBeNull();
    expect(mainRow).not.toBeNull();
    const backBtn = within(navRow as HTMLElement).getByRole('button', { name: /タイムラインへ/ });
    const heading = within(mainRow as HTMLElement).getByRole('heading', { name: 'ダッシュボード' });
    const refreshBtn = within(mainRow as HTMLElement).getByRole('button', {
      name: 'ダッシュボードを更新',
    });
    expect(heading).toBeTruthy();

    fireEvent.click(backBtn);
    expect(onBack).toHaveBeenCalledTimes(1);
    fireEvent.click(refreshBtn);
    expect(refetch).toHaveBeenCalledTimes(1);

    // KPI カード
    expect(screen.getByText('ピン留め (全期間)')).toBeTruthy();
    expect(screen.getByText('12')).toBeTruthy();
    expect(screen.getByText('14')).toBeTruthy();
    expect(screen.getByText('件 (7日)')).toBeTruthy();
    expect(screen.getByText('58')).toBeTruthy();
    expect(screen.getByText('件 (30日)')).toBeTruthy();
    expect(screen.getByText('36')).toBeTruthy();
    expect(screen.getByText('件 (62%)')).toBeTruthy();
    expect(screen.getByText('9')).toBeTruthy();
    expect(screen.getByText('件 (16%)')).toBeTruthy();

    // 総投稿数・コメント総数は表示しない
    expect(screen.queryByText(/総投稿数/)).toBeNull();
    expect(screen.queryByText(/コメント総数/)).toBeNull();

    // 初期表示: 30日・ヒートマップ・月曜始まり
    expect(screen.getByRole('button', { name: '30日' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'ヒートマップ' }).getAttribute('aria-pressed')).toBe(
      'true'
    );
    expect(screen.getByRole('button', { name: '月始' }).getAttribute('aria-pressed')).toBe('true');

    const heatmap = screen.getByRole('group', { name: '直近30日間の投稿ヒートマップ' });
    const cells = within(heatmap).getAllByRole('button');
    expect(cells).toHaveLength(30);

    const weekdays = Array.from(container.querySelectorAll('.dashboard__heatmap-weekday')).map(
      (el) => el.textContent
    );
    expect(weekdays).toEqual(['月', '火', '水', '木', '金', '土', '日']);
    expect(screen.getByText(/期間合計:.*（日付をタップして件数を表示）/)).toBeTruthy();

    // 3 DB 接続ステータスと API 認証キー
    expect(screen.getByText('ポストDB')).toBeTruthy();
    expect(screen.getByText('タグDB')).toBeTruthy();
    expect(screen.getByText('24件のタグ登録（選択上限 3件）')).toBeTruthy();
    expect(screen.getByText('日報DB')).toBeTruthy();
    expect(screen.getByText('本日の日報: 作成済み')).toBeTruthy();
    expect(screen.getByText('API認証キー')).toBeTruthy();
    expect(screen.getByText('設定済み')).toBeTruthy();
  });

  it('ヒートマップセルのクリックで日付・曜日・件数を表示し、再クリックで解除する', () => {
    mockUseDashboard.mockReturnValue({
      data: createDashboardData(),
      isLoading: false,
      isRefetching: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });

    render(<Dashboard onBack={vi.fn()} />);

    // 2026-12-26 (index 29): count = (29 % 5) + 1 = 5
    const targetCell = screen.getByRole('button', { name: '2026/12/26 (土): 5件' });
    fireEvent.click(targetCell);

    expect(targetCell.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('選択中: 2026/12/26 (土) — 5 件')).toBeTruthy();

    // 再クリックで解除
    fireEvent.click(targetCell);
    expect(targetCell.getAttribute('aria-pressed')).toBe('false');
    expect(screen.queryByText(/選択中:/)).toBeNull();
    expect(screen.getByText(/期間合計:/)).toBeTruthy();
  });

  it('[14日] 切替で表示セルが 14 個になり、範囲外となった選択状態が自動解除される', () => {
    mockUseDashboard.mockReturnValue({
      data: createDashboardData(),
      isLoading: false,
      isRefetching: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });

    render(<Dashboard onBack={vi.fn()} />);

    // 30日範囲の先頭（2026-11-27: 14日範囲外）を選択
    const oldCell = screen.getByRole('button', { name: '2026/11/27 (金): 0件' });
    fireEvent.click(oldCell);
    expect(screen.getByText('選択中: 2026/11/27 (金) — 0 件')).toBeTruthy();

    // [14日] に切替
    fireEvent.click(screen.getByRole('button', { name: '14日' }));
    expect(screen.getByRole('button', { name: '14日' }).getAttribute('aria-pressed')).toBe('true');

    const heatmap14 = screen.getByRole('group', { name: '直近14日間の投稿ヒートマップ' });
    expect(within(heatmap14).getAllByRole('button')).toHaveLength(14);
    expect(screen.queryByText(/選択中:/)).toBeNull();
    expect(screen.getByText(/期間合計:/)).toBeTruthy();
  });

  it('[日始] 切替で曜日ヘッダーが日始まりに変わり localStorage へ保存・復元される', () => {
    mockUseDashboard.mockReturnValue({
      data: createDashboardData(),
      isLoading: false,
      isRefetching: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });

    const { container, unmount } = render(<Dashboard onBack={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: '日始' }));
    expect(screen.getByRole('button', { name: '日始' }).getAttribute('aria-pressed')).toBe('true');
    expect(localStorage.getItem(STORAGE_KEYS.dashboardWeekStart)).toBe('sun');

    const weekdays = Array.from(container.querySelectorAll('.dashboard__heatmap-weekday')).map(
      (el) => el.textContent
    );
    expect(weekdays).toEqual(['日', '月', '火', '水', '木', '金', '土']);

    // 再マウント時も localStorage から日始まりが復元される
    unmount();
    render(<Dashboard onBack={vi.fn()} />);
    expect(screen.getByRole('button', { name: '日始' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('[棒] 切替で棒グラフが表示され、バーのクリックで件数を表示できる', () => {
    mockUseDashboard.mockReturnValue({
      data: createDashboardData(),
      isLoading: false,
      isRefetching: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });

    render(<Dashboard onBack={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: '棒' }));
    expect(screen.getByRole('button', { name: '棒' }).getAttribute('aria-pressed')).toBe('true');
    // ヒートマップ専用フッター（月始/日始）は棒グラフ表示中は非表示
    expect(screen.queryByRole('group', { name: '週の開始曜日' })).toBeNull();

    const barGroup = screen.getByRole('group', { name: '直近30日間の日別投稿数' });
    const bars = within(barGroup).getAllByRole('button');
    expect(bars).toHaveLength(30);

    const targetBar = within(barGroup).getByRole('button', { name: '2026/12/26 (土): 5件' });
    fireEvent.click(targetBar);
    expect(targetBar.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('選択中: 2026/12/26 (土) — 5 件')).toBeTruthy();
  });

  it('上限打ち切り（recentTruncated / pinnedTruncated / tagsTruncated）時に + 表記と注記を表示する', () => {
    mockUseDashboard.mockReturnValue({
      data: createDashboardData({
        summary: {
          pinnedCount: 500,
          pinnedTruncated: true,
          last7DaysCount: 120,
          last30DaysCount: 1000,
          recentTruncated: true,
          dailyReportLinkedCount: 600,
          dailyReportLinkedRate: 60,
          untaggedCount: 100,
          untaggedRate: 10,
          latestPostAt: '2026-12-26T12:40:00.000Z',
        },
        tagsDb: {
          connected: true,
          configured: true,
          title: 'タグDB',
          idMasked: '8a1b...4c2d',
          tagsCount: 500,
          tagsTruncated: true,
          tagsLimit: null,
          accessible: true,
        },
      }),
      isLoading: false,
      isRefetching: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });

    render(<Dashboard onBack={vi.fn()} />);

    expect(screen.getByText('500+')).toBeTruthy();
    expect(screen.getByText('1,000+')).toBeTruthy();
    expect(screen.getByText('件 (30日)')).toBeTruthy();
    expect(screen.getByText('500+件のタグ登録')).toBeTruthy();
    expect(
      screen.getByText(/直近30日の最新1,000件・ピン留め最新500件を集計しています/)
    ).toBeTruthy();
  });

  it('任意プロパティ不在・任意 DB 未設定・投稿なし・本日日報未作成を正しく表示する', () => {
    mockUseDashboard.mockReturnValue({
      data: createDashboardData({
        summary: {
          pinnedCount: null,
          pinnedTruncated: false,
          last7DaysCount: 0,
          last30DaysCount: 0,
          recentTruncated: false,
          dailyReportLinkedCount: null,
          dailyReportLinkedRate: null,
          untaggedCount: null,
          untaggedRate: null,
          latestPostAt: null,
        },
        tagsDb: {
          connected: false,
          configured: false,
          title: 'タグDB',
        },
        dailyReportDb: {
          connected: true,
          configured: true,
          title: '日報DB',
          idMasked: '9f0e...1a3b',
          todayPageExists: false,
          todayDate: '2026-12-26',
          accessible: true,
        },
      }),
      isLoading: false,
      isRefetching: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });

    render(<Dashboard onBack={vi.fn()} />);

    expect(screen.getByText('未設定')).toBeTruthy();
    expect(screen.getAllByText('—')).toHaveLength(2);
    expect(screen.getByText('日報連携未設定')).toBeTruthy();
    expect(screen.getByText('タグ機能未設定')).toBeTruthy();
    expect(screen.getByText('最終投稿: 投稿なし')).toBeTruthy();
    expect(screen.getByText('未設定 (任意)')).toBeTruthy();
    expect(screen.getByText('本日の日報: 未作成')).toBeTruthy();
  });

  it('通信エラー時にエラー表示と再試行ボタンを表示し、クリックで refetch を呼ぶ', () => {
    const refetch = vi.fn();
    mockUseDashboard.mockReturnValue({
      data: undefined,
      isLoading: false,
      isRefetching: false,
      isError: true,
      error: new Error('ネットワークエラー'),
      refetch,
    });

    render(<Dashboard onBack={vi.fn()} />);

    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.getByText('ダッシュボードの取得に失敗しました')).toBeTruthy();
    expect(screen.getByText('ネットワークエラー')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /再試行/ }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it('環境変数未設定時に警告バナーを表示する', () => {
    mockUseDashboard.mockReturnValue({
      data: createDashboardData({
        status: 'error',
        environment: {
          configured: false,
          notionApiKeyConfigured: false,
          missing: ['NOTION_API_KEY', 'NOTION_POSTS_DATABASE_ID'],
        },
        summary: null,
        activity: null,
        postsDb: {
          connected: false,
          title: 'ポストDB',
          error: '環境変数が未設定です',
        },
      }),
      isLoading: false,
      isRefetching: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });

    render(<Dashboard onBack={vi.fn()} />);

    expect(screen.getByText('必須の環境変数が未設定です')).toBeTruthy();
    expect(screen.getByText(/NOTION_API_KEY, NOTION_POSTS_DATABASE_ID/)).toBeTruthy();
    expect(screen.getByText('未設定')).toBeTruthy();
  });
});
