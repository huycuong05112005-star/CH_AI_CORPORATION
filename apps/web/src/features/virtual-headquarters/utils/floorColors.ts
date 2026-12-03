import type { DepartmentOperationalStatus } from '@ch/contracts';
import type { OperationalBadgeMeta } from '../types/headquarters.types.js';

const ACCENT_PALETTE = [
  '#2563eb', // blue
  '#0891b2', // cyan
  '#059669', // emerald
  '#7c3aed', // violet
  '#d97706', // amber
  '#0284c7', // sky
  '#4f46e5', // indigo
  '#0d9488' // teal
];

export function getDepartmentAccentColor(departmentCode: string, floorNumber: number): string {
  let hash = floorNumber * 31;
  for (let i = 0; i < departmentCode.length; i += 1) {
    hash = (hash * 33 + departmentCode.charCodeAt(i)) >>> 0;
  }
  return ACCENT_PALETTE[hash % ACCENT_PALETTE.length]!;
}

export function getOperationalStatusMeta(
  status: DepartmentOperationalStatus
): OperationalBadgeMeta {
  switch (status) {
    case 'ATTENTION_REQUIRED':
      return {
        status,
        label: 'Attention Required (Overdue / Blocked)',
        shortLabel: 'ATTENTION',
        hexColor: '#dc2626'
      };
    case 'ACTIVE_WORK':
      return {
        status,
        label: 'Active Human Work (In Progress / Review)',
        shortLabel: 'ACTIVE',
        hexColor: '#2563eb'
      };
    case 'OPEN_WORK':
      return {
        status,
        label: 'Open Work Queued (Todo / Backlog)',
        shortLabel: 'OPEN',
        hexColor: '#d97706'
      };
    case 'QUIET':
    default:
      return {
        status,
        label: 'Quiet (No Open Work)',
        shortLabel: 'QUIET',
        hexColor: '#64748b'
      };
  }
}
