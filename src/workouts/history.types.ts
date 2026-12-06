import { type EntryCursor } from "../common/pagination/cursor";

export interface HistoryFilter {
  userId: string;
  exerciseLike?: string;
  exerciseKeys?: string[];
  from?: Date;
  to?: Date;
  after?: EntryCursor;
  limit: number;
}
