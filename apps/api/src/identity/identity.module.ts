import { Module } from '@nestjs/common';
import { ApiKeyGuard } from './api-key.guard';
import {StaffService} from './staff.service';
import {StaffController,StaffGuard} from './staff.controller';
import {StaffManagementService} from './staff-management.service';
import {StaffLifecycleService} from './staff-lifecycle.service';
import {StaffRecoveryService} from './staff-recovery.service';
@Module({ controllers:[StaffController],providers: [ApiKeyGuard,StaffService,StaffGuard,StaffManagementService,StaffLifecycleService,StaffRecoveryService], exports: [ApiKeyGuard,StaffService,StaffGuard] })
export class IdentityModule {}

