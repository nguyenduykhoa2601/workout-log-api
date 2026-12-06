export interface OneRepMaxFormula {
  estimate(weight: number, reps: number): number;
}

export class EpleyFormula implements OneRepMaxFormula {
  estimate(weight: number, reps: number): number {
    return weight * (1 + reps / 30);
  }
}

export const ONE_REP_MAX_FORMULA = Symbol("ONE_REP_MAX_FORMULA");

export function setVolume(weight: number, reps: number): number {
  return weight * reps;
}
