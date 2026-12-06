import { Module } from "@nestjs/common";
import { WorkoutPresenter } from "./workout.presenter";
import { WorkoutsController } from "./workouts.controller";
import { WorkoutsRepository } from "./workouts.repository";
import { WorkoutsService } from "./workouts.service";

@Module({
  controllers: [WorkoutsController],
  providers: [WorkoutsService, WorkoutsRepository, WorkoutPresenter],
  exports: [WorkoutPresenter],
})
export class WorkoutsModule {}
