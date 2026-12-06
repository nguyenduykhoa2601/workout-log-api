import { Injectable } from "@nestjs/common";
import { WEIGHT_UNITS, type WeightUnit } from "./weight-units";

const STORAGE_PRECISION = 4;
const DISPLAY_PRECISION = 2;

export function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

@Injectable()
export class WeightUnitConverter {
  toKilograms(value: number, unit: WeightUnit): number {
    return roundTo(value * WEIGHT_UNITS[unit].kilogramsPerUnit, STORAGE_PRECISION);
  }

  fromKilograms(kilograms: number, unit: WeightUnit): number {
    return roundTo(kilograms / WEIGHT_UNITS[unit].kilogramsPerUnit, DISPLAY_PRECISION);
  }

  present(
    original: { weight: number; unit: WeightUnit; weightKg: number },
    target: WeightUnit,
  ): number {
    if (original.unit === target) return original.weight;
    return this.fromKilograms(original.weightKg, target);
  }
}
