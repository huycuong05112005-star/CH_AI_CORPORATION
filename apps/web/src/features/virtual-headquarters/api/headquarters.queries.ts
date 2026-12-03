import { useQuery } from '@tanstack/react-query';
import {
  fetchHeadquartersDepartmentSummary,
  fetchHeadquartersOverview
} from './headquarters.api.js';

export function useHeadquartersOverviewQuery(enabled = true) {
  return useQuery({
    queryKey: ['headquarters', 'overview'],
    queryFn: fetchHeadquartersOverview,
    enabled,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
    refetchInterval: enabled ? 30_000 : false
  });
}

export function useHeadquartersDepartmentSummaryQuery(
  departmentId: string | null,
  enabled = true
) {
  return useQuery({
    queryKey: ['headquarters', 'department-summary', departmentId],
    queryFn: () => fetchHeadquartersDepartmentSummary(departmentId!),
    enabled: Boolean(departmentId) && enabled,
    refetchOnWindowFocus: true,
    refetchInterval: Boolean(departmentId) && enabled ? 30_000 : false
  });
}
