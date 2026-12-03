import { useQuery } from '@tanstack/react-query';
import { useRealtimeStore } from '../../../shared/realtime/realtime.store.js';
import {
  fetchHeadquartersDepartmentSummary,
  fetchHeadquartersOverview
} from './headquarters.api.js';

export function useHeadquartersOverviewQuery(enabled = true) {
  const realtimeStatus = useRealtimeStore((s) => s.status);
  return useQuery({
    queryKey: ['headquarters', 'overview'],
    queryFn: fetchHeadquartersOverview,
    enabled,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
    refetchInterval: enabled && realtimeStatus !== 'CONNECTED' ? 30_000 : false
  });
}

export function useHeadquartersDepartmentSummaryQuery(
  departmentId: string | null,
  enabled = true
) {
  const realtimeStatus = useRealtimeStore((s) => s.status);
  return useQuery({
    queryKey: ['headquarters', 'department-summary', departmentId],
    queryFn: () => fetchHeadquartersDepartmentSummary(departmentId!),
    enabled: Boolean(departmentId) && enabled,
    refetchOnWindowFocus: true,
    refetchInterval:
      Boolean(departmentId) && enabled && realtimeStatus !== 'CONNECTED' ? 30_000 : false
  });
}
