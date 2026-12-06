import { Controller, Get, Param, Query } from "@nestjs/common";
import { CANONICAL_WEIGHT_UNIT, type WeightUnit } from "../units/weight-units";
import { UserParamsDto } from "../workouts/dto/user-params.dto";
import { compareMetric, type MetricChange } from "./compare";
import { CompareQueryDto } from "./dto/compare-query.dto";
import { RecordsQueryDto } from "./dto/records-query.dto";
import { RecordsPresenter, type RecordsView } from "./records.presenter";
import { RecordsService } from "./records.service";
import { type PersonalRecords, RECORD_METRICS } from "./records.types";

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
  return `No weighted sets logged for ${exerciseName}${ranged ? " in this range" : " yet"}`;
}

export interface ComparisonResponse {
  data: {
    exerciseName: string;
    unit: string;
    current: { range: RangeView; records: RecordsView };
    previous: { range: RangeView; records: RecordsView };
    changes: Record<keyof PersonalRecords, MetricChange>;
  };
  meta: { message?: string };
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

  @Get("compare")
  async compare(
    @Param() params: UserParamsDto,
    @Query() query: CompareQueryDto,
  ): Promise<ComparisonResponse> {
    const unit: WeightUnit = query.unit ?? CANONICAL_WEIGHT_UNIT;
    const result = await this.records.compare(params.userId, query);
    const current = this.presenter.records(result.current.records, unit);
    const previous = this.presenter.records(result.previous.records, unit);
    const currentRaw = this.presenter.rawValues(result.current.records, unit);
    const previousRaw = this.presenter.rawValues(result.previous.records, unit);
    const changes = Object.fromEntries(
      RECORD_METRICS.map((metric) => [
        metric,
        compareMetric(currentRaw[metric], previousRaw[metric]),
      ]),
    ) as Record<keyof PersonalRecords, MetricChange>;
    const empty = current.heaviestSet === null && previous.heaviestSet === null;

    return {
      data: {
        exerciseName: result.exerciseName,
        unit,
        current: { range: toRangeView(result.current.range), records: current },
        previous: { range: toRangeView(result.previous.range), records: previous },
        changes,
      },
      meta: empty ? { message: emptyMessage(result.exerciseName, true) } : {},
    };
  }
}

function toRangeView(range: { from: Date; to: Date }): RangeView {
  return { from: range.from.toISOString(), to: range.to.toISOString() };
}
