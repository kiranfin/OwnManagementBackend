import { DiaryEntry } from "@prisma/client";
import { EntryDto } from "./nutrition.types";

export function toEntryDto(entry: DiaryEntry): EntryDto {
  return {
    amount: entry.amount,
    brand: entry.brand,
    carbs: entry.carbs,
    clientId: entry.clientId,
    comboId: entry.comboId,
    day: entry.day,
    fat: entry.fat,
    foodId: entry.foodId,
    id: entry.id,
    kcal: entry.kcal,
    meal: entry.meal,
    name: entry.name,
    portionLabel: entry.portionLabel,
    protein: entry.protein,
    source: entry.source,
    unit: entry.unit
  };
}
