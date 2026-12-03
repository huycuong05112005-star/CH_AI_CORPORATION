import type { DepartmentOperationalStatus } from '@ch/contracts';

export type CameraMode =
  | 'BUILDING_OVERVIEW'
  | 'FLOOR_FOCUS'
  | 'DEPARTMENT_FOCUS'
  | 'INSPECTOR_FOCUS';

export type CutawayMode = 'COMPLETE' | 'EMPHASIZE_FLOOR' | 'ISOLATE_FLOOR';

export type RenderPreference = 'AUTO' | '3D' | '2D';

export interface SceneRenderMetrics {
  drawCalls: number;
  triangles: number;
  initMs: number;
}

export interface OperationalBadgeMeta {
  status: DepartmentOperationalStatus;
  label: string;
  shortLabel: string;
  hexColor: string;
}
