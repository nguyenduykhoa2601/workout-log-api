import { Controller, Get, Param, Query } from "@nestjs/common";
import { CANONICAL_WEIGHT_UNIT } from "../units/weight-units";
import { UserParamsDto } from "../workouts/dto/user-params.dto";
import { RecordsQueryDto } from "./dto/records-query.dto";
import { RecordsPresenter, type RecordsView } from "./records.presenter";
import { RecordsService } from "./records.service";

interface RangeView {
  from: string | null;
  to: string | null;
}

export interface RecordsResponse {
  data: {
    exerciseName: string;
    unit: string;
    range: RangeView | null;
    records: RecordsView;
  };
  meta: { message?: string };
}

export function emptyMessage(exerciseName: string, ranged: boolean): string {
  return `No sets logged for ${exerciseName}${ranged ? " in this range" : " yet"}`;
}

@Controller("users/:userId/personal-records")
export class RecordsController {
  constructor(
    private readonly records: RecordsService,
    private readonly presenter: RecordsPresenter,
  ) {}

  @Get()
  async find(
    @Param() params: UserParamsDto,
    @Query() query: RecordsQueryDto,
  ): Promise<RecordsResponse> {
    const unit = query.unit ?? CANONICAL_WEIGHT_UNIT;
    const result = await this.records.find(params.userId, query);
    const empty = result.records.heaviestSet === null;
    return {
      data: {
        exerciseName: result.exerciseName,
        unit,
        range: result.range
          ? {
              from: result.range.from?.toISOString() ?? null,
              to: result.range.to?.toISOString() ?? null,
            }
          : null,
        records: this.presenter.records(result.records, unit),
      },
      meta: empty ? { message: emptyMessage(result.exerciseName, result.range !== null) } : {},
    };
  }
}
