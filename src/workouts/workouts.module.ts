import { Module } from "@nestjs/common";
import { IdempotencyModule } from "../idempotency/idempotency.module";
import { WorkoutPresenter } from "./workout.presenter";
import { WorkoutsController } from "./workouts.controller";
import { WorkoutsRepository } from "./workouts.repository";
import { WorkoutsService } from "./workouts.service";

@Module({
  imports: [IdempotencyModule],
  controllers: [WorkoutsController],
  providers: [WorkoutsService, WorkoutsRepository, WorkoutPresenter],
  exports: [WorkoutPresenter],
})
export class WorkoutsModule {}
