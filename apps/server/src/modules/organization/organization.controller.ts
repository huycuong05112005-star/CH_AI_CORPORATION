import { Body, Controller, Get, Patch, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { updateOrganizationSchema, type UpdateOrganizationDto } from '@ch/contracts';
import type { RequestWithCorrelation } from '../../shared/http/correlation-id.middleware.js';
import { ZodValidationPipe } from '../../shared/http/zod-validation.pipe.js';
import {
  AuthGuard,
  CurrentPrincipal,
  PermissionsGuard,
  RequirePermissions,
  type AuthenticatedPrincipal
} from '../identity-access/index.js';
import { OrganizationService } from './organization.service.js';

@ApiTags('Organization')
@ApiBearerAuth()
@UseGuards(AuthGuard, PermissionsGuard)
@Controller({ path: 'organization', version: '1' })
export class OrganizationController {
  constructor(private readonly organizationService: OrganizationService) {}

  @Get()
  @RequirePermissions('organization:read')
  @ApiOperation({ summary: 'Get current organization profile and configuration' })
  async get(@CurrentPrincipal() principal: AuthenticatedPrincipal) {
    return this.organizationService.getByOrganizationId(principal.organizationId);
  }

  @Patch()
  @RequirePermissions('organization:update')
  @ApiOperation({ summary: 'Update organization name, branding, locale, or timezone' })
  async update(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(updateOrganizationSchema)) dto: UpdateOrganizationDto,
    @Req() req: RequestWithCorrelation
  ) {
    return this.organizationService.update(principal, dto, req.correlationId ?? 'unknown');
  }
}
