export interface OneRepMaxFormula {
  readonly name: string;
  estimate(weight: number, reps: number): number;
}

export class EpleyFormula implements OneRepMaxFormula {
  readonly name = "epley";

  estimate(weight: number, reps: number): number {
    return weight * (1 + reps / 30);
  }
}

export const ONE_REP_MAX_FORMULA = Symbol("ONE_REP_MAX_FORMULA");

export function setVolume(weight: number, reps: number): number {
  return weight * reps;
}
