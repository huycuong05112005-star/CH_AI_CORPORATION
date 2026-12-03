import type { HeadquartersFloorDto } from '@ch/contracts';
import { Badge, Card, CardContent, CardHeader, CardTitle, cn } from '@ch/ui';
import { Building2, Layers, Lock, Server } from 'lucide-react';
import { useRef } from 'react';
import { getOperationalStatusMeta } from '../utils/floorColors.js';

export function FloorNavigation({
  floors,
  selectedFloorNumber,
  selectedDepartmentId,
  onSelectFloor,
  onSelectDepartment
}: {
  floors: HeadquartersFloorDto[];
  selectedFloorNumber: number | null;
  selectedDepartmentId: string | null;
  onSelectFloor: (floorNumber: number) => void;
  onSelectDepartment: (departmentId: string, floorNumber: number) => void;
}) {
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);

  return (
    <Card className="flex h-full flex-col">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-sm">
          <Layers className="h-4 w-4 text-primary" aria-hidden="true" />
          Building Floors ({floors.length})
        </CardTitle>
      </CardHeader>
      <CardContent className="flex-1 space-y-1.5 overflow-y-auto p-3 pt-0">
        <nav aria-label="Headquarters Floors Navigation" className="space-y-1.5">
          {floors.map((floor, index) => {
            const isSelectedFloor = selectedFloorNumber === floor.floorNumber;
            const singleDept =
              floor.departments.length === 1 ? floor.departments[0] : undefined;
            const isSelected =
              isSelectedFloor ||
              (singleDept !== undefined && selectedDepartmentId === singleDept.departmentId);
            const statusMeta = singleDept
              ? getOperationalStatusMeta(singleDept.operationalStatus)
              : null;

            return (
              <div key={floor.floorNumber} className="space-y-1">
                <button
                  ref={(el) => {
                    buttonRefs.current[index] = el;
                  }}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => {
                    if (singleDept) {
                      onSelectDepartment(singleDept.departmentId, floor.floorNumber);
                    } else {
                      onSelectFloor(floor.floorNumber);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      const next = (index + 1) % floors.length;
                      buttonRefs.current[next]?.focus();
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      const prev = (index - 1 + floors.length) % floors.length;
                      buttonRefs.current[prev]?.focus();
                    }
                  }}
                  className={cn(
                    'flex w-full items-center justify-between gap-2 rounded-md border px-2.5 py-2 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    isSelected
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-card text-foreground hover:bg-accent'
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono font-semibold">{floor.floorLabel}</span>
                      {floor.kind === 'EXECUTIVE' && (
                        <Building2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      )}
                      {floor.kind === 'RESERVED' && (
                        <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      )}
                      {floor.kind === 'INFRASTRUCTURE' && (
                        <Server className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      )}
                      <span className="truncate font-medium">{floor.title}</span>
                    </div>
                    {singleDept && (
                      <p
                        className={cn(
                          'mt-0.5 truncate text-[11px]',
                          isSelected ? 'text-primary-foreground/90' : 'text-muted-foreground'
                        )}
                      >
                        {singleDept.projectCount} proj · {singleDept.openTasks} open ·{' '}
                        {singleDept.configuredWorkforceCount} AI cfg
                      </p>
                    )}
                  </div>

                  {statusMeta && (
                    <Badge
                      variant={
                        isSelected
                          ? 'secondary'
                          : statusMeta.status === 'ATTENTION_REQUIRED'
                            ? 'destructive'
                            : statusMeta.status === 'ACTIVE_WORK'
                              ? 'default'
                              : statusMeta.status === 'OPEN_WORK'
                                ? 'warning'
                                : 'outline'
                      }
                      className="shrink-0 text-[10px]"
                    >
                      {statusMeta.shortLabel}
                    </Badge>
                  )}
                </button>

                {floor.departments.length > 1 && (
                  <div className="ml-3 space-y-1 border-l border-border pl-2">
                    {floor.departments.map((dept) => {
                      const deptSelected = selectedDepartmentId === dept.departmentId;
                      const meta = getOperationalStatusMeta(dept.operationalStatus);
                      return (
                        <button
                          key={dept.departmentId}
                          type="button"
                          aria-pressed={deptSelected}
                          onClick={() =>
                            onSelectDepartment(dept.departmentId, floor.floorNumber)
                          }
                          className={cn(
                            'flex w-full items-center justify-between gap-2 rounded px-2 py-1 text-left text-[11px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            deptSelected
                              ? 'bg-primary text-primary-foreground'
                              : 'hover:bg-accent'
                          )}
                        >
                          <span className="truncate font-medium">{dept.departmentName}</span>
                          <span className="font-mono text-[10px]">{meta.shortLabel}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>
      </CardContent>
    </Card>
  );
}
