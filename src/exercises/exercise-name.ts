const INVISIBLE_CODE_POINTS = new Set([0x00ad, 0x200b, 0x200c, 0x200d, 0x2060, 0xfeff]);

function stripInvisible(value: string): string {
  return [...value].filter((char) => !INVISIBLE_CODE_POINTS.has(char.codePointAt(0) ?? 0)).join("");
}

export function displayExerciseName(raw: string): string {
  return stripInvisible(raw.normalize("NFKC")).trim().replace(/\s+/g, " ");
}

export function exerciseKey(raw: string): string {
  return displayExerciseName(raw)
    .replace(/[\s_-]+/g, " ")
    .trim()
    .toLowerCase();
}
