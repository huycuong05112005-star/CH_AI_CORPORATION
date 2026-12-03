import { PayloadTooLargeException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { validateUploadedFileContent } from '../src/modules/files/file-content-validator.js';
import {
  buildProjectTaskStats,
  calculateProjectProgressPercent,
  canContributeToProject,
  canManageProjectMembers,
  isAllowedProjectStatusTransition
} from '../src/modules/projects/domain/project-rules.js';
import {
  canReopenTask,
  isAllowedTaskTransition
} from '../src/modules/tasks/domain/task-rules.js';

describe('Phase 1.3 Domain & Security Rules Unit Tests', () => {
  it('calculates project progress accurately from DONE / non-cancelled tasks without fabricating metrics', () => {
    expect(calculateProjectProgressPercent(0, 0)).toBe(0);
    expect(calculateProjectProgressPercent(2, 4)).toBe(50);
    expect(calculateProjectProgressPercent(3, 3)).toBe(100);

    const stats = buildProjectTaskStats({
      totalTasks: 5,
      cancelledTasks: 1,
      doneTasks: 3,
      inProgressTasks: 1,
      blockedTasks: 0,
      overdueTasks: 1
    });
    expect(stats.nonCancelledTasks).toBe(4);
    expect(stats.openTasks).toBe(1);
    expect(stats.progressPercent).toBe(75);
  });

  it('enforces project status transitions and membership permissions', () => {
    expect(isAllowedProjectStatusTransition('DRAFT', 'ACTIVE')).toBe(true);
    expect(isAllowedProjectStatusTransition('ARCHIVED', 'ACTIVE')).toBe(false);
    expect(canManageProjectMembers('PROJECT_OWNER')).toBe(true);
    expect(canManageProjectMembers('PROJECT_MANAGER')).toBe(true);
    expect(canManageProjectMembers('CONTRIBUTOR')).toBe(false);
    expect(canContributeToProject('CONTRIBUTOR')).toBe(true);
    expect(canContributeToProject('PROJECT_VIEWER')).toBe(false);
  });

  it('enforces formal task status state machine and reopen guard', () => {
    expect(isAllowedTaskTransition('BACKLOG', 'TODO')).toBe(true);
    expect(isAllowedTaskTransition('BACKLOG', 'DONE')).toBe(false);
    expect(isAllowedTaskTransition('TODO', 'IN_PROGRESS')).toBe(true);
    expect(isAllowedTaskTransition('IN_PROGRESS', 'IN_REVIEW')).toBe(true);
    expect(isAllowedTaskTransition('IN_REVIEW', 'DONE')).toBe(true);
    expect(isAllowedTaskTransition('DONE', 'IN_PROGRESS')).toBe(false);
    expect(isAllowedTaskTransition('CANCELLED', 'TODO')).toBe(false);
    expect(canReopenTask('DONE')).toBe(true);
    expect(canReopenTask('IN_PROGRESS')).toBe(false);
  });

  it('validates file content magic bytes and blocks executables, spoofing, and oversized payloads', () => {
    const validPdf = validateUploadedFileContent(
      {
        originalname: 'spec.pdf',
        mimetype: 'application/pdf',
        size: 16,
        buffer: Buffer.from('%PDF-1.7\n%test')
      },
      1024
    );
    expect(validPdf.mimeType).toBe('application/pdf');

    const validText = validateUploadedFileContent(
      {
        originalname: 'notes.txt',
        mimetype: 'text/plain',
        size: 12,
        buffer: Buffer.from('hello world\n')
      },
      1024
    );
    expect(validText.originalFilename).toBe('notes.txt');

    // Executable MZ header disguised as .pdf -> blocked
    expect(() =>
      validateUploadedFileContent(
        {
          originalname: 'malware.pdf',
          mimetype: 'application/pdf',
          size: 8,
          buffer: Buffer.from('MZ\x90\x00\x03\x00\x00\x00')
        },
        1024
      )
    ).toThrow(/prohibited/i);

    // .exe extension blocked
    expect(() =>
      validateUploadedFileContent(
        {
          originalname: 'run.exe',
          mimetype: 'application/octet-stream',
          size: 4,
          buffer: Buffer.from('test')
        },
        1024
      )
    ).toThrow(/prohibited/i);

    // Extensionless file claiming MIME text/plain -> blocked
    expect(() =>
      validateUploadedFileContent(
        {
          originalname: 'no-extension-spoof',
          mimetype: 'text/plain',
          size: 10,
          buffer: Buffer.from('plain text')
        },
        1024
      )
    ).toThrow(/extension/i);

    // Oversized file -> 413 PayloadTooLargeException
    expect(() =>
      validateUploadedFileContent(
        {
          originalname: 'large.txt',
          mimetype: 'text/plain',
          size: 2048,
          buffer: Buffer.alloc(2048, 'a')
        },
        1024
      )
    ).toThrow(PayloadTooLargeException);
  });
});
