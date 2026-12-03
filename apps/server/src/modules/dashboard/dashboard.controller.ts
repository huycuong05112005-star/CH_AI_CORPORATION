import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  AuthGuard,
  CurrentPrincipal,
  PermissionsGuard,
  RequirePermissions,
  type AuthenticatedPrincipal
} from '../identity-access/index.js';
import { DashboardService } from './dashboard.service.js';

@ApiTags('Executive Dashboard')
@ApiBearerAuth()
@UseGuards(AuthGuard, PermissionsGuard)
@Controller({ path: 'dashboard', version: '1' })
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get('overview')
  @RequirePermissions('organization:read')
  @ApiOperation({ summary: 'Get real organization operational aggregates for Executive Dashboard' })
  async getOverview(@CurrentPrincipal() principal: AuthenticatedPrincipal) {
    return this.dashboardService.getOverview(principal);
  }
}
