import { Body, Controller, HttpCode, HttpStatus, Param, Post } from "@nestjs/common";
import { LogWorkoutsDto } from "./dto/log-workouts.dto";
import { UserParamsDto } from "./dto/user-params.dto";
import { type EntryView, WorkoutPresenter } from "./workout.presenter";
import { WorkoutsService } from "./workouts.service";

@Controller("users/:userId/workouts")
export class WorkoutsController {
  constructor(
    private readonly workouts: WorkoutsService,
    private readonly presenter: WorkoutPresenter,
  ) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async log(
    @Param() params: UserParamsDto,
    @Body() body: LogWorkoutsDto,
  ): Promise<{ data: EntryView[]; meta: { created: number } }> {
    const entries = await this.workouts.log(params.userId, body);
    return {
      data: entries.map((entry) => this.presenter.entry(entry)),
      meta: { created: entries.length },
    };
  }
}
