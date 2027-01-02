// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider, focusManager } from '@tanstack/react-query';
import type { TodayDailyReportResponse } from '../types';
import * as dateUtils from '../utils/date';
import { useTodayDailyReport } from './useTodayDailyReport';

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        refetchOnWindowFocus: false,
      },
    },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { queryClient, wrapper };
}

describe('useTodayDailyReport', () => {
  it('enabled: false のときは通信しない', async () => {
    const { wrapper } = createWrapper();
    const { result } = renderHook(() => useTodayDailyReport({ enabled: false }), { wrapper });

    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.current.data).toBeUndefined();
  });

  it('enabled: true のとき当日日付付きでリクエストを送りレスポンスを返す', async () => {
    vi.spyOn(dateUtils, 'getTodayLocalDateString').mockReturnValue('2026-12-26');
    const responseBody: TodayDailyReportResponse = {
      configured: true,
      connected: true,
      exists: true,
      date: '2026-12-26',
      url: 'https://www.notion.so/daily-2026-12-26',
    };
    fetchMock.mockResolvedValue(json(responseBody));

    const { wrapper } = createWrapper();
    const { result } = renderHook(() => useTodayDailyReport({ enabled: true }), { wrapper });

    await waitFor(() => expect(result.current.data).toEqual(responseBody));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/daily-report/today?date=2026-12-26');
  });

  it('同日内の staleTime 期間中はウィンドウ復帰で再取得せず、日付跨ぎ後は即座に最新日付で再取得する', async () => {
    const todaySpy = vi.spyOn(dateUtils, 'getTodayLocalDateString').mockReturnValue('2026-12-26');

    const day1Response: TodayDailyReportResponse = {
      configured: true,
      connected: true,
      exists: true,
      date: '2026-12-26',
      url: 'https://www.notion.so/daily-2026-12-26',
    };
    const day2Response: TodayDailyReportResponse = {
      configured: true,
      connected: true,
      exists: false,
      date: '2026-12-27',
    };

    fetchMock.mockImplementation((url: string) => {
      if (url.includes('date=2026-12-26')) return Promise.resolve(json(day1Response));
      if (url.includes('date=2026-12-27')) return Promise.resolve(json(day2Response));
      return Promise.reject(new Error(`unexpected url: ${url}`));
    });

    const { wrapper } = createWrapper();
    const { result } = renderHook(() => useTodayDailyReport({ enabled: true }), { wrapper });

    await waitFor(() => expect(result.current.data).toEqual(day1Response));
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // 同日内かつ staleTime（5分）以内なので、フォーカス復帰しても再取得されない
    act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // 日付跨ぎ（0:00 超過）後のフォーカス復帰では、staleTime 内でも最新日付で即座に再取得される
    todaySpy.mockReturnValue('2026-12-27');
    act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });

    await waitFor(() => expect(result.current.data).toEqual(day2Response));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][0]).toBe('/api/daily-report/today?date=2026-12-27');
  });
});
