import { Body, Controller, Headers, HttpCode, HttpStatus, Param, Post, Res } from "@nestjs/common";
import { type Response } from "express";
import { ApiException } from "../common/errors/api.exception";
import { ErrorCode } from "../common/errors/error-codes";
import { LogWorkoutsDto } from "./dto/log-workouts.dto";
import { UserParamsDto } from "./dto/user-params.dto";
import { type EntryView, WorkoutPresenter } from "./workout.presenter";
import { WorkoutsService } from "./workouts.service";

const IDEMPOTENCY_KEY = /^[\x21-\x7e]{1,255}$/;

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
    @Headers("idempotency-key") idempotencyKey: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ): Promise<{ data: EntryView[]; meta: { created: number } }> {
    if (idempotencyKey !== undefined && !IDEMPOTENCY_KEY.test(idempotencyKey)) {
      throw ApiException.badRequest(ErrorCode.ValidationFailed, "Invalid Idempotency-Key header", {
        field: "Idempotency-Key",
        message: "must be 1-255 visible ASCII characters",
      });
    }

    const result = await this.workouts.log(params.userId, body, idempotencyKey);
    if (result.replayed) response.setHeader("Idempotent-Replayed", "true");
    return {
      data: result.entries.map((entry) => this.presenter.entry(entry)),
      meta: { created: result.entries.length },
    };
  }
}
