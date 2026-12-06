import { Module } from '@nestjs/common';
import { DevicesModule } from '../devices/devices.module';
import { InspectionsModule } from '../inspections/inspections.module';
import { MaintenanceModule } from '../maintenance/maintenance.module';
import { MovementsModule } from '../movements/movements.module';
import { SyncController } from './sync.controller';
import { SyncService } from './sync.service';

@Module({
  imports: [
    DevicesModule,
    MovementsModule,
    InspectionsModule,
    MaintenanceModule,
  ],
  controllers: [SyncController],
  providers: [SyncService],
})
export class SyncModule {}
