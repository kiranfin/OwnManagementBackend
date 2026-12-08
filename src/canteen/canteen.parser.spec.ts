import { parseMenuHtml } from "./canteen.parser";

function meal(options: { name: string; prices?: string; icons?: string[]; details?: string; photo?: string }) {
  const icons = (options.icons ?? []).map((icon) => `<img src="assets/icons/${icon}.png">`).join("");
  const photo = options.photo ? `<img class="smallFoto" src="${options.photo}">` : "";

  return `
    <div class="splMeal">
      ${photo}
      <span>${options.name}</span>
      <div class="col-md-3">${options.prices ?? ""} ${icons}</div>
      <div class="azn">${options.details ?? ""}</div>
    </div>`;
}

const group = (name: string) => `<div class="gruppenkopf"><div class="gruppenname">${name}</div></div>`;
const subgroup = (name: string) => `<div class="untergruppenkopf"><div class="gruppenname">${name}</div></div>`;

describe("parseMenuHtml", () => {
  it("reads categories, prices, diet and codes of a meal", () => {
    const html =
      group("HAUPTGERICHT") +
      subgroup("LOADED FRIES") +
      meal({
        details:
          "(3, Sl, GlW, je 100 g) Nährwerte pro 100 g Brennwert: 600 kj / 143 kcal Fett: 5,1 g ges. FS: 1 g Kohlenhydrate: 20 g Zucker: 2,5 g Eiweiß: 4 g Salz: 0,9 g",
        icons: ["G", "SF"],
        name: "Hähnchenstreifen,Sweet Chili",
        photo: "/fotos/1.jpg",
        prices: "3,50 / 5,20 / 6,90"
      });

    const { categories, closed } = parseMenuHtml(html);
    const [item] = categories[0].meals;

    expect(closed).toBe(false);
    expect(categories[0].name).toBe("Hauptgericht");
    expect(item).toMatchObject({
      additives: ["Antioxidationsmittel"],
      allergens: ["Sellerie", "Weizen"],
      diet: "meat",
      id: "hauptgericht-haehnchenstreifen-sweet-chili-0",
      imageUrl: "https://sws2.maxmanager.xyz/fotos/1.jpg",
      labels: ["Geflügel", "Study & Fit"],
      name: "Hähnchenstreifen, Sweet Chili",
      prices: { employees: 5.2, guests: 6.9, students: 3.5, unit: null },
      subcategory: "Loaded Fries"
    });
    expect(item.nutrition).toMatchObject({ carbohydrates: 20, energyKcal: 143, energyKj: 600, fat: 5.1, salt: 0.9, sugar: 2.5 });
  });

  it("never promises vegan when a meal is also marked vegetarian", () => {
    const { categories } = parseMenuHtml(group("Pasta") + meal({ icons: ["VG", "V"], name: "Pasta Bar", prices: "3,00 / 4,00 / 5,00" }));

    expect(categories[0].meals[0].diet).toBe("vegetarian");
  });

  it("drops duplicates and puts meals without heading into a fallback category", () => {
    const html = meal({ name: "Salat", prices: "1,00 / 2,00 / 3,00" }) + meal({ name: "Salat", prices: "1,00 / 2,00 / 3,00" });
    const { categories } = parseMenuHtml(html);

    expect(categories).toHaveLength(1);
    expect(categories[0].name).toBe("Speisen");
    expect(categories[0].meals).toHaveLength(1);
  });

  it("marks a day without meals as closed", () => {
    expect(parseMenuHtml(group("Hauptgericht"))).toEqual({ categories: [], closed: true });
  });
});
