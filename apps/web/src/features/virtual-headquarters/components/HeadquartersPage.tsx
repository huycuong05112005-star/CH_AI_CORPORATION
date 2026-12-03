import { Badge, Card, CardContent } from '@ch/ui';
import { motion } from 'motion/react';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { ErrorBanner, LoadingCard } from '../../../shared/components/StatePanels.js';
import { useUiStore } from '../../../shared/ui-store.js';
import { useHeadquartersOverviewQuery } from '../api/headquarters.queries.js';
import { useHeadquartersStore } from '../state/headquarters.store.js';
import { detectWebGL2Capability } from '../utils/webglCapability.js';
import { BuildingFallback2D } from './BuildingFallback2D.js';
import { DepartmentInspector } from './DepartmentInspector.js';
import { FloorNavigation } from './FloorNavigation.js';
import { HeadquartersToolbar } from './HeadquartersToolbar.js';

const LazyVirtualHQCanvas = lazy(() => import('../scene/VirtualHQCanvas.js'));

export function HeadquartersPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const theme = useUiStore((s) => s.theme);

  const isDark = useMemo(() => {
    if (theme === 'dark') return true;
    if (theme === 'light') return false;
    return typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
  }, [theme]);

  const {
    selectedFloorNumber,
    selectedDepartmentId,
    cameraMode,
    cutawayMode,
    zoomStep,
    resetCounter,
    renderPreference,
    renderFailureReason,
    sceneMetrics,
    selectFloor,
    selectDepartment,
    setCameraMode,
    setCutawayMode,
    zoomIn,
    zoomOut,
    resetCamera,
    closeInspector,
    setRenderPreference,
    reportRenderFailure,
    clearRenderFailure,
    setSceneMetrics
  } = useHeadquartersStore();

  const capability = useMemo(() => detectWebGL2Capability(), []);
  const overviewQuery = useHeadquartersOverviewQuery(true);
  const hydratedQueryOnMountRef = useRef(false);

  // Hydrate URL search params context once on mount when entering Virtual Headquarters
  useEffect(() => {
    if (hydratedQueryOnMountRef.current) return;
    hydratedQueryOnMountRef.current = true;

    const paramDept = searchParams.get('departmentId');
    const paramFloor = searchParams.get('floor');
    if (paramDept) {
      const parsedFloor = paramFloor ? Number(paramFloor) : undefined;
      selectDepartment(
        paramDept,
        parsedFloor !== undefined && !Number.isNaN(parsedFloor) ? parsedFloor : undefined
      );
    } else if (paramFloor) {
      const parsedFloor = Number(paramFloor);
      if (!Number.isNaN(parsedFloor)) {
        selectFloor(parsedFloor);
      }
    }
  }, [searchParams, selectDepartment, selectFloor]);

  // Once overview arrives, resolve floorNumber for any preselected department
  useEffect(() => {
    const overview = overviewQuery.data;
    if (!overview || !selectedDepartmentId) return;
    for (const floor of overview.floors) {
      if (floor.departments.some((d) => d.departmentId === selectedDepartmentId)) {
        if (selectedFloorNumber !== floor.floorNumber) {
          selectDepartment(selectedDepartmentId, floor.floorNumber);
        }
        break;
      }
    }
  }, [overviewQuery.data, selectedDepartmentId, selectedFloorNumber, selectDepartment]);

  const forceFallbackReason = useMemo(() => {
    if (renderFailureReason) return renderFailureReason;
    if (!capability.supported) return capability.reason;
    if (renderPreference === '2D') return 'Switched to Accessible 2D Schematic View.';
    if (renderPreference === 'AUTO' && capability.isMobileViewport) {
      return 'Mobile viewport uses optimized 2D architectural headquarters layout by default.';
    }
    if (renderPreference === 'AUTO' && capability.prefersReducedMotion) {
      return 'Reduced motion preference active — displaying accessible 2D layout by default.';
    }
    return null;
  }, [capability, renderFailureReason, renderPreference]);

  const use2DFallback = Boolean(forceFallbackReason) && renderPreference !== '3D'
    ? true
    : !capability.supported || Boolean(renderFailureReason) || renderPreference === '2D';

  const handleSelectFloor = useCallback(
    (floorNumber: number) => {
      const next = new URLSearchParams({ floor: String(floorNumber) });
      selectFloor(floorNumber);
      setSearchParams(next, { replace: true });
    },
    [selectFloor, setSearchParams]
  );

  const handleSelectDepartment = useCallback(
    (departmentId: string, floorNumber: number) => {
      const next = new URLSearchParams({ departmentId, floor: String(floorNumber) });
      selectDepartment(departmentId, floorNumber);
      setSearchParams(next, { replace: true });
    },
    [selectDepartment, setSearchParams]
  );

  const handleCloseInspector = useCallback(() => {
    closeInspector();
    setSearchParams({}, { replace: true });
  }, [closeInspector, setSearchParams]);

  const handleOpenDepartmentWorkspace = (departmentId: string) => {
    void navigate(`/departments/${departmentId}`);
  };

  if (overviewQuery.isLoading) {
    return <LoadingCard label="Loading Virtual Headquarters live operational state..." />;
  }

  if (overviewQuery.isError) {
    return <ErrorBanner error={overviewQuery.error} title="Unable to Load Virtual Headquarters" />;
  }

  const overview = overviewQuery.data;
  if (!overview) return null;

  const selectedFloor =
    selectedFloorNumber !== null
      ? overview.floors.find((f) => f.floorNumber === selectedFloorNumber)
      : undefined;

  return (
    <motion.div
      initial={capability.prefersReducedMotion ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="mx-auto max-w-[1440px] space-y-4"
    >
      {/* Header + Real Organizational Totals */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight">
              {overview.organization.name} — Virtual Headquarters
            </h1>
            <Badge variant="outline" className="font-mono text-xs">
              {use2DFallback ? '2D Interactive Fallback' : 'WebGL 2 Interactive 3D'}
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            Interactive multi-floor corporate headquarters reflecting real PostgreSQL departments,
            human business workload, and static AI Workforce blueprints.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Badge variant="secondary">{overview.totals.departmentCount} Active Depts</Badge>
          <Badge variant="secondary">{overview.totals.projectCount} Projects</Badge>
          <Badge variant="secondary">{overview.totals.openTasks} Open Tasks</Badge>
          {overview.totals.overdueTasks > 0 && (
            <Badge variant="destructive">{overview.totals.overdueTasks} Overdue</Badge>
          )}
          <Badge variant="outline">{overview.totals.configuredAgentsCount} AI Configured</Badge>
        </div>
      </div>

      {/* Camera, Cutaway, Refresh & 2D/3D Controls */}
      <HeadquartersToolbar
        cameraMode={cameraMode}
        cutawayMode={cutawayMode}
        use2DFallback={use2DFallback}
        webglSupported={capability.supported && !renderFailureReason}
        renderPreference={renderPreference}
        lastUpdatedAt={overview.lastUpdatedAt}
        isFetching={overviewQuery.isFetching}
        sceneMetrics={sceneMetrics}
        hasSelection={Boolean(selectedDepartmentId || selectedFloorNumber !== null)}
        onSetCameraMode={setCameraMode}
        onSetCutawayMode={setCutawayMode}
        onSetRenderPreference={(pref) => {
          if (pref === '3D') clearRenderFailure();
          setRenderPreference(pref);
        }}
        onZoomIn={zoomIn}
        onZoomOut={zoomOut}
        onReset={() => {
          resetCamera();
          setSearchParams({}, { replace: true });
        }}
        onRefresh={() => void overviewQuery.refetch()}
      />

      {/* Main Layout Grid: Floor Rail | 3D or 2D HQ | Inspector */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="lg:col-span-3">
          <FloorNavigation
            floors={overview.floors}
            selectedFloorNumber={selectedFloorNumber}
            selectedDepartmentId={selectedDepartmentId}
            onSelectFloor={handleSelectFloor}
            onSelectDepartment={handleSelectDepartment}
          />
        </div>

        <div className={selectedDepartmentId || selectedFloor ? 'lg:col-span-6' : 'lg:col-span-9'}>
          {use2DFallback ? (
            <BuildingFallback2D
              overview={overview}
              selectedFloorNumber={selectedFloorNumber}
              selectedDepartmentId={selectedDepartmentId}
              fallbackReason={forceFallbackReason}
              onSelectFloor={handleSelectFloor}
              onSelectDepartment={handleSelectDepartment}
              onOpenDepartmentWorkspace={handleOpenDepartmentWorkspace}
            />
          ) : (
            <Suspense
              fallback={
                <Card>
                  <CardContent className="flex h-[540px] items-center justify-center text-sm text-muted-foreground">
                    Loading WebGL 2 Architectural Building Engine...
                  </CardContent>
                </Card>
              }
            >
              <LazyVirtualHQCanvas
                overview={overview}
                selectedFloorNumber={selectedFloorNumber}
                selectedDepartmentId={selectedDepartmentId}
                cameraMode={cameraMode}
                cutawayMode={cutawayMode}
                zoomStep={zoomStep}
                resetCounter={resetCounter}
                isDark={isDark}
                onSelectFloor={handleSelectFloor}
                onSelectDepartment={handleSelectDepartment}
                onRenderFailure={reportRenderFailure}
                onMetricsUpdate={setSceneMetrics}
              />
            </Suspense>
          )}
        </div>

        {(selectedDepartmentId || selectedFloor) && (
          <div className="lg:col-span-3">
            <DepartmentInspector
              overview={overview}
              selectedFloor={selectedFloor}
              selectedDepartmentId={selectedDepartmentId}
              onClose={handleCloseInspector}
              onOpenDepartmentWorkspace={handleOpenDepartmentWorkspace}
            />
          </div>
        )}
      </div>
    </motion.div>
  );
}

export default HeadquartersPage;
