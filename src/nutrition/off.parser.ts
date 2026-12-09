import { FoodUnit } from "@prisma/client";

const KJ_PER_KCAL = 4.184;
/** Anything above pure fat is bad data. */
const MAX_KCAL_PER_100 = 1000;

/** The fields of an Open Food Facts product that we ask for. Numbers sometimes arrive as strings. */
export type OffProduct = {
  brands?: string | string[] | null;
  code?: string | number | null;
  nutriments?: Record<string, unknown> | null;
  product_name?: string | null;
  product_name_de?: string | null;
  quantity?: string | null;
  serving_quantity?: number | string | null;
};

/** A product mapped to our values, not stored yet. */
export type ParsedFood = {
  brand: string | null;
  carbs: number;
  fat: number;
  fiber: number | null;
  kcal: number;
  name: string;
  offCode: string;
  portions: { amount: number; label: string }[];
  protein: number;
  salt: number | null;
  sugar: number | null;
  unit: FoodUnit;
};

function num(value: unknown) {
  const parsed = typeof value === "string" ? Number(value.replace(",", ".")) : value;
  return typeof parsed === "number" && Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function round(value: number) {
  return Math.round(value * 10) / 10;
}

function clean(value: string | null | undefined) {
  const text = value?.replace(/\s+/g, " ").trim();
  return text ? text : null;
}

/** Brands come as "A, B" (product API) or as language tagged slugs like "xx:some-brand" (search API). */
function parseBrand(brands: OffProduct["brands"]) {
  const first = (Array.isArray(brands) ? brands[0] : brands?.split(",")[0]) ?? "";
  const text = clean(first);
  if (!text) return null;

  if (!/^[a-z]{2}:/.test(text)) return text;
  return text
    .slice(3)
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

/** Maps an Open Food Facts product to our food values, or null when it has no usable calories. */
export function parseOffProduct(raw: OffProduct): ParsedFood | null {
  const code = clean(raw.code === undefined || raw.code === null ? null : String(raw.code));
  const name = clean(raw.product_name_de) ?? clean(raw.product_name);
  const nutriments = raw.nutriments ?? {};
  if (!code || !name) return null;

  const kcalValue = num(nutriments["energy-kcal_100g"]);
  const kjValue = num(nutriments["energy_100g"]);
  const kcal = kcalValue ?? (kjValue === null ? null : kjValue / KJ_PER_KCAL);
  if (kcal === null || kcal > MAX_KCAL_PER_100) return null;

  const serving = num(raw.serving_quantity);
  const optional = (key: string) => {
    const value = num(nutriments[key]);
    return value === null ? null : round(value);
  };

  return {
    brand: parseBrand(raw.brands),
    carbs: round(num(nutriments["carbohydrates_100g"]) ?? 0),
    fat: round(num(nutriments["fat_100g"]) ?? 0),
    fiber: optional("fiber_100g"),
    kcal: round(kcal),
    name,
    offCode: code,
    portions: serving && serving > 0 ? [{ amount: serving, label: "1 Portion" }] : [],
    protein: round(num(nutriments["proteins_100g"]) ?? 0),
    salt: optional("salt_100g"),
    sugar: optional("sugars_100g"),
    unit: /\d\s*(ml|cl|l)\s*$/i.test(raw.quantity ?? "") ? "ML" : "G"
  };
}
