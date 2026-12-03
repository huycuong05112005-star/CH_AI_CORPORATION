import { Controller, Get, Param, ParseIntPipe, ParseUUIDPipe, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  AuthGuard,
  CurrentPrincipal,
  PermissionsGuard,
  RequirePermissions,
  type AuthenticatedPrincipal
} from '../identity-access/index.js';
import { HeadquartersService } from './headquarters.service.js';

@ApiTags('Virtual Headquarters')
@ApiBearerAuth()
@UseGuards(AuthGuard, PermissionsGuard)
@Controller({ path: 'headquarters', version: '1' })
export class HeadquartersController {
  constructor(private readonly headquartersService: HeadquartersService) {}

  @Get('overview')
  @RequirePermissions('departments:read')
  @ApiOperation({
    summary: 'Get unified read-only building topology, real floor metrics, and authorized infra health'
  })
  async getOverview(@CurrentPrincipal() principal: AuthenticatedPrincipal) {
    return this.headquartersService.getOverview(principal);
  }

  @Get('floors/:floorNumber')
  @RequirePermissions('departments:read')
  @ApiOperation({ summary: 'Get real corporate floor configuration and department summaries' })
  async getFloor(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('floorNumber', ParseIntPipe) floorNumber: number
  ) {
    return this.headquartersService.getFloor(principal, floorNumber);
  }

  @Get('departments/:departmentId/summary')
  @RequirePermissions('departments:read')
  @ApiOperation({ summary: 'Get focused department inspector summary for Virtual HQ' })
  async getDepartmentSummary(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('departmentId', new ParseUUIDPipe()) departmentId: string
  ) {
    return this.headquartersService.getDepartmentSummary(principal, departmentId);
  }
}
