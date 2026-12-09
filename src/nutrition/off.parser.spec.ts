import { parseOffProduct } from "./off.parser";

const nutriments = { "carbohydrates_100g": 60, "energy-kcal_100g": 368, "fat_100g": 6.5, "fiber_100g": 8.8, "proteins_100g": 13, "salt_100g": 0.01, "sugars_100g": 1 };

describe("parseOffProduct", () => {
  it("maps the per 100 values and prefers the German name", () => {
    const food = parseOffProduct({ code: "123", nutriments, product_name: "Oat flakes", product_name_de: "Haferflocken", quantity: "500 g" });

    expect(food).toMatchObject({ carbs: 60, fat: 6.5, fiber: 8.8, kcal: 368, name: "Haferflocken", offCode: "123", protein: 13, salt: 0, sugar: 1, unit: "G" });
  });

  it("converts kJ when kcal is missing", () => {
    const food = parseOffProduct({ code: "1", nutriments: { energy_100g: 1000 }, product_name: "X" });

    expect(food?.kcal).toBe(239);
  });

  it("drops products without calories or name and absurd values", () => {
    expect(parseOffProduct({ code: "1", nutriments: {}, product_name: "X" })).toBeNull();
    expect(parseOffProduct({ code: "1", nutriments, product_name: " " })).toBeNull();
    expect(parseOffProduct({ code: "1", nutriments: { "energy-kcal_100g": 5000 }, product_name: "X" })).toBeNull();
  });

  it("detects millilitres from the quantity", () => {
    expect(parseOffProduct({ code: "1", nutriments, product_name: "Saft", quantity: "1 l" })?.unit).toBe("ML");
    expect(parseOffProduct({ code: "1", nutriments, product_name: "Cola", quantity: "330ml" })?.unit).toBe("ML");
    expect(parseOffProduct({ code: "1", nutriments, product_name: "Brot", quantity: "500 g" })?.unit).toBe("G");
  });

  it("turns the serving quantity into a portion", () => {
    expect(parseOffProduct({ code: "1", nutriments, product_name: "X", serving_quantity: "30" })?.portions).toEqual([{ amount: 30, label: "1 Portion" }]);
    expect(parseOffProduct({ code: "1", nutriments, product_name: "X", serving_quantity: 0 })?.portions).toEqual([]);
  });

  it("reads both brand formats", () => {
    expect(parseOffProduct({ brands: "Ferrero, Nutella", code: "1", nutriments, product_name: "X" })?.brand).toBe("Ferrero");
    expect(parseOffProduct({ brands: ["xx:kolln-muesli"], code: "1", nutriments, product_name: "X" })?.brand).toBe("Kolln Muesli");
  });
});
