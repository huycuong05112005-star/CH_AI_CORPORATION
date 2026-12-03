import { create } from 'zustand';
import type {
  CameraMode,
  CutawayMode,
  RenderPreference,
  SceneRenderMetrics
} from '../types/headquarters.types.js';

interface HeadquartersState {
  selectedFloorNumber: number | null;
  selectedDepartmentId: string | null;
  selectedProjectId: string | null;
  selectedTaskId: string | null;
  selectedAgentId: string | null;
  lastWorkspacePath: string;
  cameraMode: CameraMode;
  cutawayMode: CutawayMode;
  zoomStep: number;
  resetCounter: number;
  renderPreference: RenderPreference;
  renderFailureReason: string | null;
  sceneMetrics: SceneRenderMetrics | null;

  selectFloor: (floorNumber: number | null) => void;
  selectDepartment: (departmentId: string | null, floorNumber?: number | null) => void;
  setWorkspaceContext: (ctx: {
    path?: string;
    departmentId?: string | null;
    projectId?: string | null;
    taskId?: string | null;
    agentId?: string | null;
  }) => void;
  setCameraMode: (mode: CameraMode) => void;
  setCutawayMode: (mode: CutawayMode) => void;
  zoomIn: () => void;
  zoomOut: () => void;
  resetCamera: () => void;
  closeInspector: () => void;
  setRenderPreference: (pref: RenderPreference) => void;
  reportRenderFailure: (reason: string) => void;
  clearRenderFailure: () => void;
  setSceneMetrics: (metrics: SceneRenderMetrics | null) => void;
}

export const useHeadquartersStore = create<HeadquartersState>((set) => ({
  selectedFloorNumber: null,
  selectedDepartmentId: null,
  selectedProjectId: null,
  selectedTaskId: null,
  selectedAgentId: null,
  lastWorkspacePath: '/',
  cameraMode: 'BUILDING_OVERVIEW',
  cutawayMode: 'COMPLETE',
  zoomStep: 0,
  resetCounter: 0,
  renderPreference: 'AUTO',
  renderFailureReason: null,
  sceneMetrics: null,

  selectFloor: (floorNumber) =>
    set({
      selectedFloorNumber: floorNumber,
      selectedDepartmentId: null,
      cameraMode: floorNumber === null ? 'BUILDING_OVERVIEW' : 'FLOOR_FOCUS'
    }),

  selectDepartment: (departmentId, floorNumber) =>
    set((state) => ({
      selectedDepartmentId: departmentId,
      selectedFloorNumber:
        floorNumber !== undefined ? floorNumber : state.selectedFloorNumber,
      cameraMode: departmentId ? 'INSPECTOR_FOCUS' : 'BUILDING_OVERVIEW'
    })),

  setWorkspaceContext: (ctx) =>
    set((state) => ({
      lastWorkspacePath: ctx.path !== undefined ? ctx.path : state.lastWorkspacePath,
      selectedDepartmentId:
        ctx.departmentId !== undefined ? ctx.departmentId : state.selectedDepartmentId,
      selectedProjectId:
        ctx.projectId !== undefined ? ctx.projectId : state.selectedProjectId,
      selectedTaskId: ctx.taskId !== undefined ? ctx.taskId : state.selectedTaskId,
      selectedAgentId: ctx.agentId !== undefined ? ctx.agentId : state.selectedAgentId
    })),

  setCameraMode: (cameraMode) => set({ cameraMode }),
  setCutawayMode: (cutawayMode) => set({ cutawayMode }),
  zoomIn: () => set((state) => ({ zoomStep: Math.min(4, state.zoomStep + 1) })),
  zoomOut: () => set((state) => ({ zoomStep: Math.max(-4, state.zoomStep - 1) })),
  resetCamera: () =>
    set((state) => ({
      selectedFloorNumber: null,
      selectedDepartmentId: null,
      cameraMode: 'BUILDING_OVERVIEW',
      cutawayMode: 'COMPLETE',
      zoomStep: 0,
      resetCounter: state.resetCounter + 1
    })),
  closeInspector: () =>
    set({
      selectedDepartmentId: null,
      selectedFloorNumber: null,
      cameraMode: 'BUILDING_OVERVIEW'
    }),
  setRenderPreference: (renderPreference) => set({ renderPreference }),
  reportRenderFailure: (renderFailureReason) =>
    set({ renderFailureReason, renderPreference: '2D' }),
  clearRenderFailure: () => set({ renderFailureReason: null }),
  setSceneMetrics: (sceneMetrics) => set({ sceneMetrics })
}));
