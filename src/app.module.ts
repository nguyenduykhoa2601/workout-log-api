import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { LoggingModule } from "./common/logging/logging.module";
import { configuration } from "./config/configuration";
import { DatabaseModule } from "./database/database.module";
import { ExercisesModule } from "./exercises/exercises.module";
import { HealthModule } from "./health/health.module";
import { RecordsModule } from "./records/records.module";
import { UnitsModule } from "./units/units.module";
import { WorkoutsModule } from "./workouts/workouts.module";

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
    ExercisesModule,
    RecordsModule,
    WorkoutsModule,
    HealthModule,
  ],
})
export class AppModule {}
