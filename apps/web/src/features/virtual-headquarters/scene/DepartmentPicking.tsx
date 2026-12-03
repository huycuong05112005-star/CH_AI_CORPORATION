import type { ThreeEvent } from '@react-three/fiber';
import { type ReactNode, useCallback } from 'react';

export function DepartmentPicking({
  onSelect,
  onHoverChange,
  children
}: {
  onSelect: () => void;
  onHoverChange?: (hovered: boolean) => void;
  children: ReactNode;
}) {
  const handleClick = useCallback(
    (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation();
      onSelect();
    },
    [onSelect]
  );

  const handlePointerOver = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation();
      if (typeof document !== 'undefined') {
        document.body.style.cursor = 'pointer';
      }
      onHoverChange?.(true);
    },
    [onHoverChange]
  );

  const handlePointerOut = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation();
      if (typeof document !== 'undefined') {
        document.body.style.cursor = 'auto';
      }
      onHoverChange?.(false);
    },
    [onHoverChange]
  );

  return (
    <group
      onClick={handleClick}
      onPointerOver={handlePointerOver}
      onPointerOut={handlePointerOut}
    >
      {children}
    </group>
  );
}
