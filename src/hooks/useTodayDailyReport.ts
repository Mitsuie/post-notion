import { useQuery } from '@tanstack/react-query';
import type { TodayDailyReportResponse } from '../types';
import { apiFetch } from '../utils/apiClient';
import { getTodayLocalDateString } from '../utils/date';

export const TODAY_DAILY_REPORT_QUERY_KEY = ['daily-report', 'today'] as const;

interface UseTodayDailyReportOptions {
  enabled: boolean;
}

export function useTodayDailyReport({ enabled }: UseTodayDailyReportOptions) {
  return useQuery<TodayDailyReportResponse>({
    queryKey: TODAY_DAILY_REPORT_QUERY_KEY,
    queryFn: async () => {
      const today = getTodayLocalDateString();
      return apiFetch<TodayDailyReportResponse>(
        `/api/daily-report/today?date=${encodeURIComponent(today)}`
      );
    },
    enabled,
    staleTime: 1000 * 60 * 5, // 5分キャッシュ
    gcTime: 1000 * 60 * 30, // 30分保持
    refetchOnWindowFocus: (query) => {
      const fetchedDate = query.state.data?.date;
      if (fetchedDate && fetchedDate !== getTodayLocalDateString()) {
        return 'always';
      }
      return true;
    },
  });
}
