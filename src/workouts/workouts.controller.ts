import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Req,
  Res,
} from "@nestjs/common";
import { type Request, type Response } from "express";
import { ApiException } from "../common/errors/api.exception";
import { ErrorCode } from "../common/errors/error-codes";
import { HistoryQueryDto, UnitQueryDto } from "./dto/history-query.dto";
import { LogWorkoutsDto } from "./dto/log-workouts.dto";
import { EntryParamsDto, UserParamsDto } from "./dto/user-params.dto";
import { type EntryView, WorkoutPresenter } from "./workout.presenter";
import { WorkoutsService } from "./workouts.service";

const EMPTY_HISTORY_MESSAGE = "No workouts found for the given filters";

export interface HistoryResponse {
  data: EntryView[];
  meta: {
    count: number;
    nextCursor: string | null;
    hasMore: boolean;
    unit: string | null;
    message?: string;
  };
}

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
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<{ data: EntryView[]; meta: { created: number } }> {
    const keyHeaders = request.rawHeaders.filter(
      (value, index) => index % 2 === 0 && value.toLowerCase() === "idempotency-key",
    );
    if (keyHeaders.length > 1) {
      throw ApiException.badRequest(ErrorCode.ValidationFailed, "Invalid Idempotency-Key header", {
        field: "Idempotency-Key",
        message: "must be sent once",
      });
    }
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

  @Get()
  async history(
    @Param() params: UserParamsDto,
    @Query() query: HistoryQueryDto,
  ): Promise<HistoryResponse> {
    const page = await this.workouts.history(params.userId, query);
    return {
      data: page.entries.map((entry) => this.presenter.entry(entry, query.unit)),
      meta: {
        count: page.entries.length,
        nextCursor: page.nextCursor,
        hasMore: page.nextCursor !== null,
        unit: query.unit ?? null,
        ...(page.entries.length === 0 ? { message: EMPTY_HISTORY_MESSAGE } : {}),
      },
    };
  }

  @Get(":entryId")
  async findOne(
    @Param() params: EntryParamsDto,
    @Query() query: UnitQueryDto,
  ): Promise<{ data: EntryView }> {
    const entry = await this.workouts.findOne(params.userId, params.entryId);
    return { data: this.presenter.entry(entry, query.unit) };
  }
}
