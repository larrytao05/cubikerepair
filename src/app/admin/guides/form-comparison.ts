import type { GuideDocument } from "../../../lib/guides/content";

export function comparable(value: GuideDocument): string {
  return JSON.stringify(value, (_, item: unknown) => {
    if (item === null) return "";
    if (typeof item === "object" && !Array.isArray(item)) {
      return Object.fromEntries(
        Object.entries(item).sort(([left], [right]) => left.localeCompare(right)),
      );
    }
    return item;
  });
}
