export interface WeightUnitDefinition {
  name: string;
  kilogramsPerUnit: number;
}

export const WEIGHT_UNITS = {
  kg: { name: "kilogram", kilogramsPerUnit: 1 },
  lb: { name: "pound", kilogramsPerUnit: 0.45359237 },
} as const satisfies Record<string, WeightUnitDefinition>;

export type WeightUnit = keyof typeof WEIGHT_UNITS;

export const SUPPORTED_WEIGHT_UNITS = Object.keys(WEIGHT_UNITS) as WeightUnit[];

export const CANONICAL_WEIGHT_UNIT: WeightUnit = "kg";

export function isWeightUnit(value: unknown): value is WeightUnit {
  return typeof value === "string" && Object.hasOwn(WEIGHT_UNITS, value);
}
