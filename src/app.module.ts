import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { LoggingModule } from "./common/logging/logging.module";
import { configuration } from "./config/configuration";
import { DatabaseModule } from "./database/database.module";
import { HealthModule } from "./health/health.module";
import { UnitsModule } from "./units/units.module";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      load: [configuration],
    }),
    LoggingModule,
    DatabaseModule,
    UnitsModule,
    HealthModule,
  ],
})
export class AppModule {}
