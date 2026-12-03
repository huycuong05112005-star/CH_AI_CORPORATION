import type { HeadquartersOverviewDto } from '@ch/contracts';
import { Canvas } from '@react-three/fiber';
import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type * as THREE from 'three';
import type { CameraMode, CutawayMode, SceneRenderMetrics } from '../types/headquarters.types.js';
import { disposeCachedSignTextures } from '../utils/canvasTextures.js';
import { VirtualHQScene } from './VirtualHQScene.js';

class CanvasErrorBoundary extends Component<
  { onError: (reason: string) => void; children: ReactNode },
  { hasError: boolean }
> {
  constructor(props: { onError: (reason: string) => void; children: ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  override componentDidCatch(error: Error): void {
    this.props.onError(error.message || 'WebGL scene initialization error.');
  }

  override render() {
    if (this.state.hasError) {
      return null;
    }
    return this.props.children;
  }
}

export default function VirtualHQCanvas({
  overview,
  selectedFloorNumber,
  selectedDepartmentId,
  cameraMode,
  cutawayMode,
  zoomStep,
  resetCounter,
  isDark,
  onSelectFloor,
  onSelectDepartment,
  onRenderFailure,
  onMetricsUpdate
}: {
  overview: HeadquartersOverviewDto;
  selectedFloorNumber: number | null;
  selectedDepartmentId: string | null;
  cameraMode: CameraMode;
  cutawayMode: CutawayMode;
  zoomStep: number;
  resetCounter: number;
  isDark: boolean;
  onSelectFloor: (floorNumber: number) => void;
  onSelectDepartment: (departmentId: string, floorNumber: number) => void;
  onRenderFailure: (reason: string) => void;
  onMetricsUpdate: (metrics: SceneRenderMetrics) => void;
}) {
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const initStartedAt = useMemo(() => performance.now(), []);

  useEffect(() => {
    return () => {
      disposeCachedSignTextures();
      if (rendererRef.current) {
        rendererRef.current.dispose();
        rendererRef.current = null;
      }
      if (typeof document !== 'undefined') {
        document.body.style.cursor = 'auto';
      }
    };
  }, []);

  if (contextLost) {
    return null;
  }

  return (
    <div
      data-testid="hq-3d-canvas-container"
      className="relative h-[540px] w-full overflow-hidden rounded-lg border border-border bg-card shadow-inner lg:h-[640px]"
    >
      <CanvasErrorBoundary onError={onRenderFailure}>
        <Canvas
          shadows
          dpr={[1, 2]}
          frameloop="demand"
          camera={{ position: [21, 18, 27], fov: 42, near: 0.5, far: 180 }}
          gl={{ antialias: true, powerPreference: 'high-performance' }}
          onCreated={({ gl }) => {
            rendererRef.current = gl;
            const canvas = gl.domElement;
            const handleLost = (e: Event) => {
              e.preventDefault();
              setContextLost(true);
              onRenderFailure('WebGL rendering context was lost. Switched to interactive 2D view.');
            };
            canvas.addEventListener('webglcontextlost', handleLost, false);
          }}
        >
          <VirtualHQScene
            overview={overview}
            selectedFloorNumber={selectedFloorNumber}
            selectedDepartmentId={selectedDepartmentId}
            cameraMode={cameraMode}
            cutawayMode={cutawayMode}
            zoomStep={zoomStep}
            resetCounter={resetCounter}
            isDark={isDark}
            initStartedAt={initStartedAt}
            onSelectFloor={onSelectFloor}
            onSelectDepartment={onSelectDepartment}
            onMetricsUpdate={onMetricsUpdate}
          />
        </Canvas>
      </CanvasErrorBoundary>

      <div className="pointer-events-none absolute bottom-3 left-3 rounded-md border border-border bg-card/90 px-2.5 py-1 text-[11px] text-muted-foreground backdrop-blur-xs">
        Drag to orbit · Scroll to zoom · Click a floor or room to inspect
      </div>
    </div>
  );
}
