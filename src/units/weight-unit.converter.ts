import { Injectable } from "@nestjs/common";
import { WEIGHT_UNITS, type WeightUnit } from "./weight-units";

const STORAGE_PRECISION = 4;
const DISPLAY_PRECISION = 2;

export function roundTo(value: number, decimals: number): number {
  const magnitude = Math.abs(value);
  const text = String(magnitude);
  if (text.includes("e")) {
    const factor = 10 ** decimals;
    return (Math.sign(value) * Math.round(magnitude * factor)) / factor;
  }
  const rounded = Number(`${Math.round(Number(`${text}e${decimals}`))}e-${decimals}`);
  return value < 0 ? -rounded : rounded;
}

@Injectable()
export class WeightUnitConverter {
  toKilograms(value: number, unit: WeightUnit): number {
    return roundTo(value * WEIGHT_UNITS[unit].kilogramsPerUnit, STORAGE_PRECISION);
  }

  fromKilograms(kilograms: number, unit: WeightUnit): number {
    return roundTo(this.fromKilogramsExact(kilograms, unit), DISPLAY_PRECISION);
  }

  fromKilogramsExact(kilograms: number, unit: WeightUnit): number {
    return kilograms / WEIGHT_UNITS[unit].kilogramsPerUnit;
  }

  present(
    original: { weight: number; unit: WeightUnit; weightKg: number },
    target: WeightUnit,
  ): number {
    if (original.unit === target) return original.weight;
    return this.fromKilograms(original.weightKg, target);
  }
}
