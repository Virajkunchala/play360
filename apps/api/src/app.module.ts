import {DeveloperMonitorService} from './operations/developer-monitor.service';
import {DeveloperMonitorController} from './operations/developer-monitor.controller';
import {CollectionsService} from './finance/collections.service';
import {CollectionsController} from './finance/collections.controller';
import {ChannelAvailabilityService} from './configuration/channel-availability.service';
import {ChannelAvailabilityController} from './configuration/channel-availability.controller';
import {GoodsReportingService} from './finance/goods-reporting.service';
import {GoodsReportingController} from './finance/goods-reporting.controller';
import {RentalsService} from './stock/rentals.service';
import {RentalsController} from './stock/rentals.controller';
import {SchedulesService} from './catalog/schedules.service';
import {SchedulesController} from './catalog/schedules.controller';
import {GoodsService} from './stock/goods.service';
import {GoodsController} from './stock/goods.controller';
import { Module } from '@nestjs/common';
import { DatabaseModule } from './database.module';
import { IdentityModule } from './identity/identity.module';
import { CatalogService } from './catalog/catalog.service';
import { FoundationController } from './catalog/foundation.controller';
import { ProviderRegistry } from './integrations/registry/provider-registry';
import { InventoryBackendRegistry } from './inventory-backends/backend-registry';
import { HealthController } from './health.controller';
import { ManagedInventoryBackend } from './inventory/managed-inventory';
import { KheloMoreService } from './integrations/khelomore/khelomore.service';
import { KheloMoreGuard } from './integrations/khelomore/khelomore.guard';
import { KheloMoreController } from './integrations/khelomore/khelomore.controller';
import {PlayoService} from './integrations/playo/playo.service';
import {PlayoController} from './integrations/playo/playo.controller';
import {OperationsController} from './operations/operations.controller';
import {OperationsService} from './operations/operations.service';
import {OperationsGuard} from './operations/operations.guard';
import {PricingService} from './pricing/pricing.service';
import {PricingController} from './pricing/pricing.controller';
import {StaffBookingsController} from './bookings/staff-bookings.controller';
import {MembershipService} from './memberships/membership.service';
import {MembershipController} from './memberships/membership.controller';
import {StaffOperationsController} from './operations/staff-operations.controller';
import {ReportingService} from './finance/reporting.service';
import {ReportingController} from './finance/reporting.controller';
import {PaymentQrService} from './finance/payment-qr.service';
import {PaymentQrController} from './finance/payment-qr.controller';

@Module({
  imports: [DatabaseModule, IdentityModule],
  providers: [DeveloperMonitorService,CollectionsService,PaymentQrService,ChannelAvailabilityService,GoodsReportingService,RentalsService,GoodsService,SchedulesService,CatalogService, ProviderRegistry, ManagedInventoryBackend, InventoryBackendRegistry, KheloMoreService, KheloMoreGuard, PlayoService,OperationsService,OperationsGuard,PricingService,MembershipService,ReportingService],
  controllers: [DeveloperMonitorController,CollectionsController,PaymentQrController,ChannelAvailabilityController,GoodsReportingController,RentalsController,GoodsController,SchedulesController,HealthController, FoundationController, KheloMoreController, PlayoController,OperationsController,PricingController,StaffBookingsController,MembershipController,StaffOperationsController,ReportingController],
})
export class AppModule {}

