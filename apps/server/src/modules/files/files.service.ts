import type { Readable } from 'node:stream';
import {
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException
} from '@nestjs/common';
import type { FileAssetDto, FileAssetState } from '@ch/contracts';
import type { AppDatabase } from '@ch/database';
import {
  fileAssets,
  projectFileLinks,
  projectMembers,
  projects,
  taskFileLinks,
  tasks,
  users
} from '@ch/database/schema';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { EnvService } from '../../bootstrap/env.service.js';
import { DRIZZLE_DB } from '../../infrastructure/database/database.module.js';
import {
  OBJECT_STORAGE_PORT,
  type ObjectStoragePort
} from '../../infrastructure/storage/object-storage.port.js';
import { ActivityService } from '../activity/activity.service.js';
import {
  AuthRateLimiterService,
  AuthorizationService,
  type AuthenticatedPrincipal
} from '../identity-access/index.js';
import { OutboxWriter } from '../outbox/application/outbox-writer.service.js';
import {
  validateUploadedFileContent,
  type UploadedFilePayload
} from './file-content-validator.js';

@Injectable()
export class FilesService {
  private readonly logger = new Logger(FilesService.name);

  constructor(
    @Inject(DRIZZLE_DB) private readonly db: AppDatabase,
    @Inject(OBJECT_STORAGE_PORT) private readonly storage: ObjectStoragePort,
    private readonly envService: EnvService,
    private readonly authorizationService: AuthorizationService,
    private readonly activityService: ActivityService,
    private readonly rateLimiter: AuthRateLimiterService,
    private readonly outboxWriter: OutboxWriter
  ) {}

  private toDto(
    row: typeof fileAssets.$inferSelect,
    opts?: { uploadedByName?: string | null; projectId?: string | null; taskId?: string | null }
  ): FileAssetDto {
    return {
      id: row.id,
      organizationId: row.organizationId,
      uploadedByUserId: row.uploadedByUserId,
      uploadedByName: opts?.uploadedByName ?? null,
      originalFilename: row.originalFilename,
      mimeType: row.mimeType,
      sizeBytes: row.sizeBytes,
      sha256Checksum: row.sha256Checksum,
      storageProvider: 'LOCAL_FS',
      state: row.state as FileAssetState,
      avScanStatus: 'NOT_INTEGRATED',
      projectId: opts?.projectId ?? null,
      taskId: opts?.taskId ?? null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString()
    };
  }

  private async verifyFileScopeAccess(
    principal: AuthenticatedPrincipal,
    fileId: string,
    requireDeleteAuthority = false
  ): Promise<{
    asset: typeof fileAssets.$inferSelect;
    projectId: string | null;
    taskId: string | null;
  }> {
    const [asset] = await this.db
      .select()
      .from(fileAssets)
      .where(
        and(
          eq(fileAssets.id, fileId),
          eq(fileAssets.organizationId, principal.organizationId),
          isNull(fileAssets.deletedAt)
        )
      )
      .limit(1);

    if (!asset || asset.state === 'DELETED') {
      throw new NotFoundException('File asset not found');
    }

    const [pLink] = await this.db
      .select()
      .from(projectFileLinks)
      .where(eq(projectFileLinks.fileId, asset.id))
      .limit(1);

    const [tLink] = await this.db
      .select()
      .from(taskFileLinks)
      .where(eq(taskFileLinks.fileId, asset.id))
      .limit(1);

    let projectId = pLink?.projectId ?? null;
    const taskId = tLink?.taskId ?? null;

    if (!projectId && taskId) {
      const [taskRow] = await this.db
        .select({ projectId: tasks.projectId })
        .from(tasks)
        .where(and(eq(tasks.id, taskId), eq(tasks.organizationId, principal.organizationId)))
        .limit(1);
      projectId = taskRow?.projectId ?? null;
    }

    if (this.authorizationService.isOrgAdmin(principal)) {
      return { asset, projectId, taskId };
    }

    if (!projectId) {
      if (asset.uploadedByUserId === principal.userId) {
        return { asset, projectId: null, taskId };
      }
      throw new ForbiddenException('Access denied for file asset');
    }

    const [projectRow] = await this.db
      .select({ departmentId: projects.departmentId })
      .from(projects)
      .where(
        and(eq(projects.id, projectId), eq(projects.organizationId, principal.organizationId))
      )
      .limit(1);

    if (!projectRow) {
      throw new NotFoundException('Related project not found');
    }

    const [memberRow] = await this.db
      .select({ role: projectMembers.role })
      .from(projectMembers)
      .where(
        and(
          eq(projectMembers.projectId, projectId),
          eq(projectMembers.userId, principal.userId),
          eq(projectMembers.status, 'ACTIVE')
        )
      )
      .limit(1);

    const hasDeptScope = principal.departmentScopes.includes(projectRow.departmentId);
    if (!memberRow && !hasDeptScope) {
      throw new ForbiddenException({
        code: 'FILE_ACCESS_FORBIDDEN',
        message: 'You do not have access to deliverables of this project.'
      });
    }

    if (
      requireDeleteAuthority &&
      asset.uploadedByUserId !== principal.userId &&
      !hasDeptScope &&
      memberRow?.role !== 'PROJECT_OWNER' &&
      memberRow?.role !== 'PROJECT_MANAGER'
    ) {
      throw new ForbiddenException({
        code: 'FILE_DELETE_FORBIDDEN',
        message: 'Only uploader or project/department managers can delete this file.'
      });
    }

    return { asset, projectId, taskId };
  }

  async uploadAndLink(
    principal: AuthenticatedPrincipal,
    params: {
      file: UploadedFilePayload | undefined;
      projectId: string;
      departmentId: string;
      taskId?: string;
    }
  ): Promise<FileAssetDto> {
    await this.rateLimiter.consume(`upload:${principal.userId}`, 30, 60);

    const validated = validateUploadedFileContent(
      params.file,
      this.envService.env.STORAGE_MAX_FILE_SIZE_BYTES
    );

    const stored = await this.storage.putObject({
      organizationId: principal.organizationId,
      originalFilename: validated.originalFilename,
      mimeType: validated.mimeType,
      buffer: validated.buffer
    });

    try {
      const created = await this.db.transaction(async (tx) => {
        const [asset] = await tx
          .insert(fileAssets)
          .values({
            organizationId: principal.organizationId,
            uploadedByUserId: principal.userId,
            originalFilename: stored.originalFilename,
            storageKey: stored.objectKey,
            mimeType: stored.mimeType,
            sizeBytes: stored.sizeBytes,
            sha256Checksum: stored.sha256Checksum,
            storageProvider: 'LOCAL_FS',
            state: 'AVAILABLE',
            avScanStatus: 'NOT_INTEGRATED'
          })
          .returning();

        if (!asset) {
          throw new Error('Failed to persist file asset metadata');
        }

        await tx.insert(projectFileLinks).values({
          organizationId: principal.organizationId,
          projectId: params.projectId,
          fileId: asset.id,
          linkedByUserId: principal.userId
        });

        if (params.taskId) {
          await tx.insert(taskFileLinks).values({
            organizationId: principal.organizationId,
            taskId: params.taskId,
            fileId: asset.id,
            linkedByUserId: principal.userId
          });
        }

        await this.activityService.record(
          {
            organizationId: principal.organizationId,
            departmentId: params.departmentId,
            projectId: params.projectId,
            taskId: params.taskId ?? null,
            actorUserId: principal.userId,
            eventType: 'FILE_ATTACHED',
            resourceType: 'FILE_ASSET',
            resourceId: asset.id,
            summary: `Attached file "${asset.originalFilename}" (${asset.sizeBytes} bytes)`,
            metadata: {
              filename: asset.originalFilename,
              mimeType: asset.mimeType,
              sizeBytes: asset.sizeBytes,
              sha256Checksum: asset.sha256Checksum
            }
          },
          tx
        );

        await this.outboxWriter.record(tx, {
          organizationId: principal.organizationId,
          eventType: 'FILE_ATTACHED',
          aggregateType: 'FILE',
          aggregateId: asset.id,
          aggregateVersion: 1,
          actorUserId: principal.userId,
          departmentId: params.departmentId,
          projectId: params.projectId,
          visibilityScope: 'PROJECT'
        });

        return asset;
      });

      return this.toDto(created, {
        projectId: params.projectId,
        taskId: params.taskId ?? null
      });
    } catch (error) {
      // Compensating cleanup if database persistence fails after storage write
      await this.storage.deleteObject(stored.objectKey).catch((cleanupErr: unknown) => {
        this.logger.error(
          { err: cleanupErr, objectKey: stored.objectKey },
          'Failed compensating storage cleanup after DB error'
        );
      });
      throw error;
    }
  }

  async listByProject(
    organizationId: string,
    projectId: string
  ): Promise<FileAssetDto[]> {
    const rows = await this.db
      .select({
        asset: fileAssets,
        uploadedByName: users.fullName
      })
      .from(projectFileLinks)
      .innerJoin(fileAssets, eq(projectFileLinks.fileId, fileAssets.id))
      .leftJoin(users, eq(fileAssets.uploadedByUserId, users.id))
      .where(
        and(
          eq(projectFileLinks.organizationId, organizationId),
          eq(projectFileLinks.projectId, projectId),
          isNull(fileAssets.deletedAt)
        )
      )
      .orderBy(desc(fileAssets.createdAt));

    return rows.map((r) =>
      this.toDto(r.asset, {
        uploadedByName: r.uploadedByName,
        projectId
      })
    );
  }

  async listByTask(organizationId: string, taskId: string): Promise<FileAssetDto[]> {
    const rows = await this.db
      .select({
        asset: fileAssets,
        uploadedByName: users.fullName
      })
      .from(taskFileLinks)
      .innerJoin(fileAssets, eq(taskFileLinks.fileId, fileAssets.id))
      .leftJoin(users, eq(fileAssets.uploadedByUserId, users.id))
      .where(
        and(
          eq(taskFileLinks.organizationId, organizationId),
          eq(taskFileLinks.taskId, taskId),
          isNull(fileAssets.deletedAt)
        )
      )
      .orderBy(desc(fileAssets.createdAt));

    return rows.map((r) =>
      this.toDto(r.asset, {
        uploadedByName: r.uploadedByName,
        taskId
      })
    );
  }

  async getMetadata(principal: AuthenticatedPrincipal, fileId: string): Promise<FileAssetDto> {
    const { asset, projectId, taskId } = await this.verifyFileScopeAccess(principal, fileId, false);
    const [uploader] = await this.db
      .select({ fullName: users.fullName })
      .from(users)
      .where(eq(users.id, asset.uploadedByUserId))
      .limit(1);

    return this.toDto(asset, {
      uploadedByName: uploader?.fullName ?? null,
      projectId,
      taskId
    });
  }

  async getDownloadStream(
    principal: AuthenticatedPrincipal,
    fileId: string
  ): Promise<{ asset: FileAssetDto; stream: Readable }> {
    const { asset, projectId, taskId } = await this.verifyFileScopeAccess(principal, fileId, false);
    if (asset.state !== 'AVAILABLE') {
      throw new NotFoundException('File asset is no longer available for download');
    }
    const stream = await this.storage.getObjectStream(asset.storageKey);
    return {
      asset: this.toDto(asset, { projectId, taskId }),
      stream
    };
  }

  async deleteFile(principal: AuthenticatedPrincipal, fileId: string): Promise<FileAssetDto> {
    const { asset, projectId, taskId } = await this.verifyFileScopeAccess(principal, fileId, true);

    await this.db
      .update(fileAssets)
      .set({ state: 'DELETE_PENDING', updatedAt: new Date() })
      .where(eq(fileAssets.id, asset.id));

    try {
      await this.storage.deleteObject(asset.storageKey);
    } catch (storageErr) {
      await this.db
        .update(fileAssets)
        .set({ state: 'DELETE_FAILED', updatedAt: new Date() })
        .where(eq(fileAssets.id, asset.id));
      this.logger.error(
        { err: storageErr, fileId: asset.id },
        'Storage deletion failed; metadata marked DELETE_FAILED'
      );
      throw storageErr;
    }

    const now = new Date();
    const [updated] = await this.db.transaction(async (tx) => {
      const rows = await tx
        .update(fileAssets)
        .set({
          state: 'DELETED',
          deletedAt: now,
          updatedAt: now
        })
        .where(eq(fileAssets.id, asset.id))
        .returning();

      let departmentId: string | null = null;
      if (projectId) {
        const [p] = await tx
          .select({ departmentId: projects.departmentId })
          .from(projects)
          .where(eq(projects.id, projectId))
          .limit(1);
        departmentId = p?.departmentId ?? null;
      }

      await this.activityService.record(
        {
          organizationId: principal.organizationId,
          departmentId,
          projectId,
          taskId,
          actorUserId: principal.userId,
          eventType: 'FILE_REMOVED',
          resourceType: 'FILE_ASSET',
          resourceId: asset.id,
          summary: `Removed file "${asset.originalFilename}"`,
          metadata: { filename: asset.originalFilename }
        },
        tx
      );

      await this.outboxWriter.record(tx, {
        organizationId: principal.organizationId,
        eventType: 'FILE_REMOVED',
        aggregateType: 'FILE',
        aggregateId: asset.id,
        aggregateVersion: 1,
        actorUserId: principal.userId,
        departmentId,
        projectId,
        visibilityScope: projectId ? 'PROJECT' : 'USER',
        targetUserId: projectId ? null : asset.uploadedByUserId
      });

      return rows;
    });

    return this.toDto(updated ?? { ...asset, state: 'DELETED' }, { projectId, taskId });
  }
}
