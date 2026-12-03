import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  updateUserPreferenceSchema,
  type UpdateUserPreferenceDto
} from '@ch/contracts';
import { ZodValidationPipe } from '../../shared/http/zod-validation.pipe.js';
import {
  AuthGuard,
  CurrentPrincipal,
  type AuthenticatedPrincipal
} from '../identity-access/index.js';
import { PreferencesService } from './preferences.service.js';

@ApiTags('User Preferences')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller({ path: 'users/me/preferences', version: '1' })
export class PreferencesController {
  constructor(private readonly preferencesService: PreferencesService) {}

  @Get()
  @ApiOperation({ summary: 'Get persistent user UI preferences' })
  async get(@CurrentPrincipal() principal: AuthenticatedPrincipal) {
    return this.preferencesService.getOrCreate(principal);
  }

  @Patch()
  @ApiOperation({ summary: 'Update persistent user UI preferences' })
  async update(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(updateUserPreferenceSchema)) dto: UpdateUserPreferenceDto
  ) {
    return this.preferencesService.update(principal, dto);
  }
}
