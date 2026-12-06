export function displayExerciseName(raw: string): string {
  return raw.trim().replace(/\s+/g, " ");
}

export function exerciseKey(raw: string): string {
  return displayExerciseName(raw).toLowerCase();
}
