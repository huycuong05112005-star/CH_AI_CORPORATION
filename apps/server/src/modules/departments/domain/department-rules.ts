import { BadRequestException } from '@nestjs/common';

export const EXECUTIVE_FLOOR = 10;

export function assertValidDepartmentFloor(floorNumber: number): void {
  if (floorNumber === EXECUTIVE_FLOOR) {
    throw new BadRequestException(
      'Floor 10 is reserved for Executive Management and cannot be assigned to a standard department.'
    );
  }
  if (floorNumber < 1) {
    throw new BadRequestException('Basement floors (<= 0) are reserved for Infrastructure.');
  }
}
