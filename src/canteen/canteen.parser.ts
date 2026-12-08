import { load } from "cheerio";
import { CanteenCategory, CanteenDiet, CanteenMeal, CanteenNutrition, CanteenPrices } from "./canteen.types";

// The Speiseplan of the Studierendenwerk Stuttgart comes from maxmanager as an HTML fragment.
// There is no JSON API, so this file turns that fragment into plain objects.
// Structure of the fragment, all siblings in document order:
//   .gruppenkopf       category heading ("HAUPTGERICHT")
//   .untergruppenkopf  optional sub heading ("LOADED FRIES")
//   .splMeal           one meal: photo, name, prices, pictograms, allergens, nutrition

export const MAXMANAGER_BASE_URL = "https://sws2.maxmanager.xyz/";

/** Legend from the Speiseplan page (ALLERGENE, ZUSATZSTOFFE, WEITERE ANGABEN). */
const CODE_LABELS: Record<string, string> = {
  Ei: "Ei",
  En: "Erdnuss",
  Fi: "Fisch",
  GlD: "Dinkel",
  GlG: "Gerste",
  GlH: "Hafer",
  GlKW: "Khorasan-Weizen",
  GlR: "Roggen",
  GlW: "Weizen",
  Kr: "Krebstiere",
  La: "Milch und Laktose",
  Lu: "Lupine",
  NuC: "Cashewnüsse",
  NuH: "Haselnüsse",
  NuM: "Mandeln",
  NuMa: "Macadamianüsse",
  NuPa: "Paranüsse",
  NuPe: "Pecannüsse",
  NuPi: "Pistazien",
  NuW: "Walnüsse",
  Se: "Sesam",
  Sf: "Senf",
  Sl: "Sellerie",
  So: "Soja",
  Sw: "Schwefeldioxid und Sulfite",
  Wt: "Weichtiere",
  GeR: "Rindergelatine",
  Ges: "Schweinegelatine",
  "1": "Konservierungsstoff",
  "2": "Farbstoff",
  "3": "Antioxidationsmittel",
  "4": "Geschmacksverstärker",
  "5": "geschwefelt",
  "6": "gewachst",
  "7": "Phosphat",
  "8": "Süßungsmittel",
  "9": "Phenylalaninquelle",
  "10": "geschwärzt",
  "11": "Alkohol",
  "12": "Nitritpökelsalz",
  "13": "Nitrat",
  "14": "Kann Aktivität und Aufmerksamkeit bei Kindern beeinträchtigen",
  "30": "Aus Fleischstücken zusammengefügt",
  "31": "Aus Fischstücken zusammengefügt"
};

/** Pictogram file name (assets/icons/VG.png) to diet and display label. */
const PICTOGRAMS: Record<string, { diet?: CanteenDiet; label?: string }> = {
  G: { diet: "meat", label: "Geflügel" },
  MSC: { diet: "fish", label: "MSC-Fisch" },
  R: { diet: "meat", label: "Rind" },
  RS: { diet: "meat", label: "Rind und Schwein" },
  S: { diet: "meat", label: "Schwein" },
  SF: { label: "Study & Fit" },
  V: { diet: "vegetarian" },
  VG: { diet: "vegan" },
  VR: { label: "Veganer Renner" }
};

/**
 * A meal can carry several diet pictograms. The highest rank wins, so the label never promises too much:
 * meat or fish beat the plant based ones, and vegetarian beats vegan (the Pasta Bar is marked vegan and
 * vegetarian but lists egg and milk, only some of its components are vegan).
 */
const DIET_RANK: Record<CanteenDiet, number> = { fish: 2, meat: 3, vegan: 0, vegetarian: 1 };

function clean(value: string) {
  return value.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
}

/** "VEGANER RENNER" -> "Veganer Renner". */
function titleCase(value: string) {
  return clean(value)
    .toLocaleLowerCase("de-DE")
    .replace(/(^|[\s/-])(\p{L})/gu, (_match, separator: string, letter: string) => separator + letter.toLocaleUpperCase("de-DE"));
}

function parseEuro(value: string | undefined) {
  if (!value) return null;
  const number = Number(value.replace(",", "."));
  return Number.isFinite(number) ? number : null;
}

function parseNumber(text: string, pattern: RegExp) {
  const match = text.match(pattern);
  if (!match) return null;
  const number = Number(match[1].replace(",", "."));
  return Number.isFinite(number) ? number : null;
}

function parsePrices(text: string): CanteenPrices {
  const match = text.match(/(\d+,\d{2})\s*\/\s*(\d+,\d{2})\s*\/\s*(\d+,\d{2})/);
  const unit = text.match(/\(je\s*([^)]+)\)/i)?.[1];

  return {
    employees: parseEuro(match?.[2]),
    guests: parseEuro(match?.[3]),
    students: parseEuro(match?.[1]),
    unit: unit ? clean(unit).replace(/^(\d+)\s*g$/i, "$1 g") : null
  };
}

function parseNutrition(text: string): CanteenNutrition | null {
  if (!/Nährwerte/i.test(text)) return null;

  return {
    carbohydrates: parseNumber(text, /Kohlenhydrate:\s*([\d.,]+)/),
    energyKcal: parseNumber(text, /\/\s*([\d.,]+)\s*kcal/),
    energyKj: parseNumber(text, /Brennwert:\s*([\d.,]+)\s*kj/i),
    fat: parseNumber(text, /Fett:\s*([\d.,]+)/),
    per: clean(text.match(/Nährwerte pro\s*([^B]+?)\s*Brennwert/i)?.[1] ?? "100 g"),
    protein: parseNumber(text, /Eiweiß:\s*([\d.,]+)/),
    salt: parseNumber(text, /Salz:\s*([\d.,]+)/),
    saturatedFat: parseNumber(text, /ges\. FS:\s*([\d.,]+)/),
    sugar: parseNumber(text, /Zucker:\s*([\d.,]+)/)
  };
}

function parseCodes(text: string) {
  // The code list is the first bracket before the nutrition block, e.g. "(3, Sl, GlW)".
  const beforeNutrition = text.split(/Nährwerte/i)[0];
  const list = beforeNutrition.match(/\(([^)]*)\)/)?.[1] ?? "";
  const codes = list
    .split(",")
    .map((code) => code.trim())
    .filter((code) => code && !/^je\s/i.test(code));

  const allergens: string[] = [];
  const additives: string[] = [];

  for (const code of codes) {
    const label = CODE_LABELS[code] ?? code;
    const target = /^\d+$/.test(code) ? additives : allergens;
    if (!target.includes(label)) target.push(label);
  }

  return { additives, allergens };
}

function slug(value: string) {
  return value
    .toLocaleLowerCase("de-DE")
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export type ParsedMenu = {
  categories: CanteenCategory[];
  closed: boolean;
};

export function parseMenuHtml(html: string): ParsedMenu {
  const $ = load(html);
  const categories: CanteenCategory[] = [];
  const seen = new Set<string>();
  let category: CanteenCategory | null = null;
  let subcategory: string | null = null;

  $(".gruppenkopf, .untergruppenkopf, .splMeal").each((_index, element) => {
    const node = $(element);

    if (node.hasClass("gruppenkopf")) {
      category = { meals: [], name: titleCase(node.find(".gruppenname").first().text()) };
      categories.push(category);
      subcategory = null;
      return;
    }

    if (node.hasClass("untergruppenkopf")) {
      subcategory = titleCase(node.find(".gruppenname").first().text()) || null;
      return;
    }

    if (!category) {
      category = { meals: [], name: "Speisen" };
      categories.push(category);
    }

    // Names sometimes miss the space after a comma ("Hähnchenstreifen,Sweet Chili").
    const name = clean(node.find("span").first().text()).replace(/,(?=\S)/g, ", ");
    if (!name) return;

    // The desktop column (.col-md-3) holds the price line and the large pictograms.
    const priceColumn = node.find(".col-md-3").first();
    const prices = parsePrices(clean(priceColumn.text()));

    const dedupeKey = `${category.name}|${name}|${prices.students}`;
    if (seen.has(dedupeKey)) return;
    seen.add(dedupeKey);

    let diet: CanteenDiet | null = null;
    const labels: string[] = [];
    priceColumn.find("img").each((_i, icon) => {
      const file = $(icon).attr("src")?.match(/icons\/([A-Za-z]+)\.png/)?.[1];
      const pictogram = file ? PICTOGRAMS[file] : undefined;
      if (!pictogram) return;
      if (pictogram.diet && (!diet || DIET_RANK[pictogram.diet] > DIET_RANK[diet])) diet = pictogram.diet;
      if (pictogram.label && !labels.includes(pictogram.label)) labels.push(pictogram.label);
    });

    const detailText = clean(node.find(".azn").first().text());
    const { additives, allergens } = parseCodes(detailText);
    const imageSrc = node.find("img.smallFoto").first().attr("src");

    category.meals.push({
      additives,
      allergens,
      category: category.name,
      diet,
      id: `${slug(category.name)}-${slug(name)}-${category.meals.length}`,
      imageUrl: imageSrc ? new URL(imageSrc, MAXMANAGER_BASE_URL).toString() : null,
      labels,
      name,
      nutrition: parseNutrition(detailText),
      prices,
      subcategory
    } satisfies CanteenMeal);
  });

  const filled = categories.filter((item) => item.meals.length);

  return { categories: filled, closed: filled.length === 0 };
}
