import { Badge, Button } from '@ch/ui';
import {
  Compass,
  Crosshair,
  Layers,
  Monitor,
  RefreshCw,
  RotateCcw,
  ZoomIn,
  ZoomOut
} from 'lucide-react';
import type {
  CameraMode,
  CutawayMode,
  RenderPreference,
  SceneRenderMetrics
} from '../types/headquarters.types.js';

export function HeadquartersToolbar({
  cameraMode,
  cutawayMode,
  use2DFallback,
  webglSupported,
  renderPreference,
  lastUpdatedAt,
  isFetching,
  sceneMetrics,
  hasSelection,
  onSetCameraMode,
  onSetCutawayMode,
  onSetRenderPreference,
  onZoomIn,
  onZoomOut,
  onReset,
  onRefresh
}: {
  cameraMode: CameraMode;
  cutawayMode: CutawayMode;
  use2DFallback: boolean;
  webglSupported: boolean;
  renderPreference: RenderPreference;
  lastUpdatedAt?: string;
  isFetching: boolean;
  sceneMetrics: SceneRenderMetrics | null;
  hasSelection: boolean;
  onSetCameraMode: (mode: CameraMode) => void;
  onSetCutawayMode: (mode: CutawayMode) => void;
  onSetRenderPreference: (pref: RenderPreference) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onReset: () => void;
  onRefresh: () => void;
}) {
  return (
    <div
      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-3"
      role="toolbar"
      aria-label="Virtual Headquarters Controls"
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <Button
          type="button"
          size="sm"
          variant={cameraMode === 'BUILDING_OVERVIEW' ? 'default' : 'outline'}
          onClick={() => onSetCameraMode('BUILDING_OVERVIEW')}
        >
          <Compass className="h-3.5 w-3.5" aria-hidden="true" />
          Overview
        </Button>
        <Button
          type="button"
          size="sm"
          variant={cameraMode === 'DEPARTMENT_FOCUS' ? 'default' : 'outline'}
          disabled={!hasSelection}
          onClick={() => onSetCameraMode('DEPARTMENT_FOCUS')}
        >
          <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
          Focus Selected
        </Button>

        {!use2DFallback && (
          <>
            <Button
              type="button"
              size="sm"
              variant="outline"
              aria-label="Zoom in camera"
              onClick={onZoomIn}
            >
              <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              aria-label="Zoom out camera"
              onClick={onZoomOut}
            >
              <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </>
        )}

        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={onReset}
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          Reset View
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {!use2DFallback && (
          <div className="flex items-center gap-1">
            <Layers className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
            <select
              aria-label="Architectural cutaway mode"
              value={cutawayMode}
              onChange={(e) => onSetCutawayMode(e.target.value as CutawayMode)}
              className="h-8 rounded-md border border-border bg-background px-2 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="COMPLETE">Full Building</option>
              <option value="EMPHASIZE_FLOOR">Emphasize Floor</option>
              <option value="ISOLATE_FLOOR">Isolate Selected Floor</option>
            </select>
          </div>
        )}

        {webglSupported && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() =>
              onSetRenderPreference(
                use2DFallback || renderPreference === '2D' ? '3D' : '2D'
              )
            }
          >
            <Monitor className="h-3.5 w-3.5" aria-hidden="true" />
            {use2DFallback ? 'Switch to 3D' : '2D Schematic'}
          </Button>
        )}

        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={isFetching}
          onClick={onRefresh}
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          {isFetching ? 'Refreshing...' : 'Refresh'}
        </Button>

        {sceneMetrics && !use2DFallback && (
          <Badge variant="outline" className="hidden font-mono text-[10px] xl:inline-flex">
            {sceneMetrics.drawCalls} calls · {sceneMetrics.triangles} tris
          </Badge>
        )}

        {lastUpdatedAt && (
          <span className="text-[11px] text-muted-foreground">
            Updated {new Date(lastUpdatedAt).toLocaleTimeString()}
          </span>
        )}
      </div>
    </div>
  );
}
