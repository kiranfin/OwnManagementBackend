export type CanteenDiet = "vegan" | "vegetarian" | "meat" | "fish";

export type CanteenNutrition = {
  /** Reference amount, usually "100 g". */
  per: string;
  energyKj: number | null;
  energyKcal: number | null;
  fat: number | null;
  saturatedFat: number | null;
  carbohydrates: number | null;
  sugar: number | null;
  protein: number | null;
  salt: number | null;
};

export type CanteenPrices = {
  students: number | null;
  employees: number | null;
  guests: number | null;
  /** Set for buffet items that are sold by weight, e.g. "100 g". */
  unit: string | null;
};

export type CanteenMeal = {
  id: string;
  category: string;
  /** Second level heading inside a category, e.g. "Loaded Fries" inside "Mensa Special". */
  subcategory: string | null;
  name: string;
  imageUrl: string | null;
  prices: CanteenPrices;
  diet: CanteenDiet | null;
  /** Display labels from the pictograms except vegan and vegetarian, e.g. "Veganer Renner", "Schwein". */
  labels: string[];
  allergens: string[];
  additives: string[];
  nutrition: CanteenNutrition | null;
};

export type CanteenCategory = {
  name: string;
  meals: CanteenMeal[];
};

export type CanteenDay = {
  locationId: number;
  locationName: string;
  date: string;
  closed: boolean;
  categories: CanteenCategory[];
  fetchedAt: string;
};

export type CanteenLocation = {
  id: number;
  name: string;
};
