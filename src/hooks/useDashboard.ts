import { useQuery } from '@tanstack/react-query';
import type { DashboardData } from '../types';
import { apiFetch } from '../utils/apiClient';
import { getTodayLocalDateString } from '../utils/date';

interface UseDashboardOptions {
  enabled?: boolean;
}

export function useDashboard(options?: UseDashboardOptions) {
  return useQuery<DashboardData>({
    queryKey: ['dashboard'],
    queryFn: async () => {
      const params = new URLSearchParams({
        date: getTodayLocalDateString(),
        tzOffset: String(new Date().getTimezoneOffset()),
      });
      return apiFetch<DashboardData>(`/api/dashboard?${params.toString()}`);
    },
    staleTime: 1000 * 60 * 5, // 5分キャッシュ
    gcTime: 1000 * 60 * 60, // 1時間保持
    enabled: options?.enabled ?? true,
  });
}
