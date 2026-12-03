import type {
  HeadquartersDepartmentInspectorDto,
  HeadquartersFloorDto,
  HeadquartersOverviewDto
} from '@ch/contracts';
import { apiFetch } from '../../../shared/api-client.js';

export function fetchHeadquartersOverview(): Promise<HeadquartersOverviewDto> {
  return apiFetch<HeadquartersOverviewDto>('/headquarters/overview');
}

export function fetchHeadquartersFloor(floorNumber: number): Promise<HeadquartersFloorDto> {
  return apiFetch<HeadquartersFloorDto>(`/headquarters/floors/${floorNumber}`);
}

export function fetchHeadquartersDepartmentSummary(
  departmentId: string
): Promise<HeadquartersDepartmentInspectorDto> {
  return apiFetch<HeadquartersDepartmentInspectorDto>(
    `/headquarters/departments/${departmentId}/summary`
  );
}
