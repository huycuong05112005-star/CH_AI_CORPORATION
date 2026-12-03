import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Req,
  UseGuards
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { updateUserSchema, type UpdateUserDto } from '@ch/contracts';
import type { RequestWithCorrelation } from '../../shared/http/correlation-id.middleware.js';
import { ZodValidationPipe } from '../../shared/http/zod-validation.pipe.js';
import {
  type AuthenticatedPrincipal,
  CurrentPrincipal,
  RequirePermissions
} from './auth.decorators.js';
import { AuthGuard, PermissionsGuard } from './auth.guards.js';
import { UsersService } from './users.service.js';

@ApiTags('Users')
@ApiBearerAuth()
@UseGuards(AuthGuard, PermissionsGuard)
@Controller({ path: 'users', version: '1' })
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @RequirePermissions('users:read')
  @ApiOperation({ summary: 'List human user accounts in current organization' })
  async list(@CurrentPrincipal() principal: AuthenticatedPrincipal) {
    return this.usersService.list(principal.organizationId);
  }

  @Get(':id')
  @RequirePermissions('users:read')
  @ApiOperation({ summary: 'Get user account details by ID' })
  async getById(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string
  ) {
    return this.usersService.getById(principal.organizationId, id);
  }

  @Patch(':id')
  @RequirePermissions('users:update')
  @ApiOperation({ summary: 'Update user profile, status, or roles' })
  async update(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(updateUserSchema)) dto: UpdateUserDto,
    @Req() req: RequestWithCorrelation
  ) {
    return this.usersService.update(principal, id, dto, req.correlationId ?? 'unknown');
  }
}
