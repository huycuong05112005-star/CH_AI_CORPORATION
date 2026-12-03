import type { ServerResponse } from 'node:http';
import {
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Res,
  UseGuards
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  AuthGuard,
  CurrentPrincipal,
  PermissionsGuard,
  RequirePermissions,
  type AuthenticatedPrincipal
} from '../identity-access/index.js';
import { FilesService } from './files.service.js';

@ApiTags('Deliverables & Files')
@ApiBearerAuth()
@UseGuards(AuthGuard, PermissionsGuard)
@Controller({ path: 'files', version: '1' })
export class FilesController {
  constructor(private readonly filesService: FilesService) {}

  @Get(':id')
  @RequirePermissions('files:read')
  @ApiOperation({ summary: 'Get deliverable file metadata' })
  async getMetadata(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string
  ) {
    return this.filesService.getMetadata(principal, id);
  }

  @Get(':id/download')
  @RequirePermissions('files:read')
  @ApiOperation({ summary: 'Download deliverable file content with authorization check' })
  async download(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Res() res: ServerResponse
  ): Promise<void> {
    const { asset, stream } = await this.filesService.getDownloadStream(principal, id);
    const safeName = asset.originalFilename.replace(/["\\\r\n]/g, '_');

    res.statusCode = 200;
    res.setHeader('Content-Type', asset.mimeType);
    res.setHeader('Content-Length', String(asset.sizeBytes));
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    res.setHeader('ETag', `"${asset.sha256Checksum}"`);
    res.setHeader('X-Content-SHA256', asset.sha256Checksum);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');

    await new Promise<void>((resolve, reject) => {
      stream.on('error', reject);
      res.on('finish', resolve);
      res.on('error', reject);
      stream.pipe(res);
    });
  }

  @Delete(':id')
  @RequirePermissions('files:delete')
  @ApiOperation({ summary: 'Remove deliverable file asset and object payload' })
  async remove(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string
  ) {
    return this.filesService.deleteFile(principal, id);
  }
}
