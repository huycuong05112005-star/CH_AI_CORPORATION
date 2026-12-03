import type { HeadquartersOverviewDto } from '@ch/contracts';
import { useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import type { CameraMode, CutawayMode, SceneRenderMetrics } from '../types/headquarters.types.js';
import { BuildingEnvironment } from './BuildingEnvironment.js';
import { BuildingFacade } from './BuildingFacade.js';
import { BuildingStructure } from './BuildingStructure.js';
import { CameraController } from './CameraController.js';
import { FloorStack } from './FloorStack.js';
import { SceneLighting } from './SceneLighting.js';

export function VirtualHQScene({
  overview,
  selectedFloorNumber,
  selectedDepartmentId,
  cameraMode,
  cutawayMode,
  zoomStep,
  resetCounter,
  isDark,
  initStartedAt,
  onSelectFloor,
  onSelectDepartment,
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
  initStartedAt: number;
  onSelectFloor: (floorNumber: number) => void;
  onSelectDepartment: (departmentId: string, floorNumber: number) => void;
  onMetricsUpdate: (metrics: SceneRenderMetrics) => void;
}) {
  const { gl } = useThree();
  const reportedRef = useRef(false);

  const floorNumbers = useMemo(
    () => overview.floors.map((f) => f.floorNumber),
    [overview.floors]
  );
  const maxFloorNumber = useMemo(
    () => (floorNumbers.length > 0 ? Math.max(...floorNumbers) : 10),
    [floorNumbers]
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const initMs = reportedRef.current
        ? 0
        : Math.max(1, Math.round(performance.now() - initStartedAt));
      reportedRef.current = true;
      onMetricsUpdate({
        drawCalls: gl.info.render.calls,
        triangles: gl.info.render.triangles,
        initMs
      });
    }, 80);

    return () => window.clearTimeout(timer);
  }, [gl, overview, cutawayMode, isDark, initStartedAt, onMetricsUpdate]);

  return (
    <>
      <color attach="background" args={[isDark ? '#090d16' : '#e2e8f0']} />
      <fog attach="fog" args={[isDark ? '#090d16' : '#e2e8f0', 48, 105]} />

      <SceneLighting isDark={isDark} />
      <BuildingEnvironment isDark={isDark} />
      <BuildingStructure
        maxFloorNumber={maxFloorNumber}
        organizationName={overview.organization.name}
        isDark={isDark}
      />
      <BuildingFacade
        floorNumbers={floorNumbers}
        cutawayMode={cutawayMode}
        isDark={isDark}
      />
      <FloorStack
        overview={overview}
        selectedFloorNumber={selectedFloorNumber}
        selectedDepartmentId={selectedDepartmentId}
        cutawayMode={cutawayMode}
        isDark={isDark}
        onSelectFloor={onSelectFloor}
        onSelectDepartment={onSelectDepartment}
      />
      <CameraController
        cameraMode={cameraMode}
        selectedFloorNumber={selectedFloorNumber}
        zoomStep={zoomStep}
        resetCounter={resetCounter}
      />
    </>
  );
}
