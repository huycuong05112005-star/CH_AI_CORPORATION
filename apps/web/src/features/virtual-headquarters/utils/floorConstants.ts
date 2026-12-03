export const EXECUTIVE_FLOOR_NUMBER = 10;
export const RESERVED_EXPANSION_FLOOR_NUMBER = 9;
export const INFRASTRUCTURE_BASEMENT_FLOOR_NUMBER = 0;

export const FLOOR_HEIGHT = 2.6;
export const BUILDING_WIDTH = 16;
export const BUILDING_DEPTH = 10;
export const SLAB_THICKNESS = 0.22;

/**
 * Compute world Y position of floor slab surface.
 * Basement B1 sits at y = -2.6, Floor 1 sits at y = 0, Floor 10 sits at y = 23.4.
 */
export function getFloorWorldY(floorNumber: number): number {
  if (floorNumber === 0) {
    return -FLOOR_HEIGHT;
  }
  return (floorNumber - 1) * FLOOR_HEIGHT;
}
