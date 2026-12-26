// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { DashboardData } from '../types';
import { Dashboard } from './Dashboard';

const mockUseDashboard = vi.fn();

vi.mock('../hooks/useDashboard', () => ({
  useDashboard: (options?: { enabled?: boolean }) => mockUseDashboard(options),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function createActivityDays(): Array<{ date: string; count: number }> {
  return Array.from({ length: 14 }, (_, i) => {
    const day = 13 + i;
    return {
      date: `2026-12-${String(day).padStart(2, '0')}`,
      count: i % 3 === 0 ? 0 : i,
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
      rangeDays: 14,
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
  it('正常データ取得時に KPI・14日間アクティビティ・最終投稿日時・3 DB 接続ステータスを表示する', () => {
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

    render(<Dashboard onBack={onBack} />);

    // ヘッダーと操作ボタン
    expect(screen.getByRole('heading', { name: 'ダッシュボード' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /タイムラインへ/ }));
    expect(onBack).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'ダッシュボードを更新' }));
    expect(refetch).toHaveBeenCalledTimes(1);

    // KPI カード
    expect(screen.getByText('ピン留め (全期間)')).toBeTruthy();
    expect(screen.getByText('12')).toBeTruthy();
    expect(screen.getByText('14')).toBeTruthy();
    expect(screen.getByText('58 件 (30日)')).toBeTruthy();
    expect(screen.getByText('36')).toBeTruthy();
    expect(screen.getByText('件 (62%)')).toBeTruthy();
    expect(screen.getByText('9')).toBeTruthy();
    expect(screen.getByText('件 (16%)')).toBeTruthy();

    // 総投稿数・コメント総数は表示しない
    expect(screen.queryByText(/総投稿数/)).toBeNull();
    expect(screen.queryByText(/コメント総数/)).toBeNull();

    // 14 日間アクティビティと最終投稿日時
    const bars = screen.getAllByRole('listitem');
    expect(bars).toHaveLength(14);
    expect(bars[0].getAttribute('aria-label')).toBe('2026-12-13: 0件');
    expect(bars[13].getAttribute('aria-label')).toBe('2026-12-26: 13件');
    expect(screen.getByText(/最終投稿:/)).toBeTruthy();
    expect(screen.queryByText(/最終投稿: 投稿なし/)).toBeNull();

    // 3 DB 接続ステータスと API 認証キー
    expect(screen.getByText('ポストDB')).toBeTruthy();
    expect(screen.getByText('タグDB')).toBeTruthy();
    expect(screen.getByText('24件のタグ登録（選択上限 3件）')).toBeTruthy();
    expect(screen.getByText('日報DB')).toBeTruthy();
    expect(screen.getByText('本日の日報: 作成済み')).toBeTruthy();
    expect(screen.getByText('API認証キー')).toBeTruthy();
    expect(screen.getByText('設定済み')).toBeTruthy();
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
    expect(screen.getByText('1,000+ 件 (30日)')).toBeTruthy();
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
