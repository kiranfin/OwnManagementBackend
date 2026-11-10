import { NewsArticle, NewsBlock, NewsRelated, NewsSpan } from "./news.types";

type ImageVariants = Record<string, string>;
type TagesschauImage = { alttext?: string; copyright?: string; imageVariants?: ImageVariants; title?: string };

/** The parts of a tagesschau article (api2u details JSON) we read. Nothing is documented, so all is optional. */
export type TagesschauArticle = {
  content?: TagesschauContent[];
  date?: string;
  details?: string;
  detailsweb?: string;
  ressort?: string;
  shareURL?: string;
  teaserImage?: TagesschauImage;
  title?: string;
  topline?: string;
};

type TagesschauContent = {
  box?: { image?: TagesschauImage; link?: string; subtitle?: string; text?: string; title?: string };
  gallery?: TagesschauImage[];
  quotation?: { text?: string };
  related?: { date?: string; details?: string; detailsweb?: string; sophoraId?: string; teaserImage?: TagesschauImage; title?: string; topline?: string }[];
  type?: string;
  value?: string;
};

const ENTITIES: Record<string, string> = { amp: "&", apos: "'", gt: ">", lt: "<", nbsp: " ", quot: '"' };

function decodeEntities(value: string) {
  return value.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, entity: string) => {
    if (entity.startsWith("#")) {
      const code = entity[1]?.toLowerCase() === "x" ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
    }
    return ENTITIES[entity.toLowerCase()] ?? match;
  });
}

function clean(value: string | undefined | null) {
  const text = value?.replace(/\s+/g, " ").trim();
  return text ? text : null;
}

/** Plain text of a small HTML snippet, e.g. "<h2>Mehrarbeit gefordert</h2>". */
function plainText(html: string | undefined) {
  return clean(decodeEntities((html ?? "").replace(/<br\s*\/?>/gi, " ").replace(/<[^>]*>/g, "")));
}

function attribute(tag: string, name: string) {
  const match = tag.match(new RegExp(`${name}\\s*=\\s*"([^"]*)"`, "i")) ?? tag.match(new RegExp(`${name}\\s*=\\s*'([^']*)'`, "i"));
  return match ? decodeEntities(match[1]) : null;
}

/**
 * Only JSON on www.tagesschau.de/api2u counts as an article. The backend fetches these urls itself,
 * so nothing else may get through (SSRF).
 */
export function normalizeArticleUrl(value: string | null | undefined) {
  if (!value) return null;

  try {
    const url = new URL(value);
    const ok =
      url.protocol === "https:" &&
      url.hostname === "www.tagesschau.de" &&
      !url.port &&
      !url.username &&
      !url.password &&
      url.pathname.startsWith("/api2u/") &&
      url.pathname.endsWith(".json") &&
      !url.pathname.includes("..");
    return ok ? `${url.origin}${url.pathname}` : null;
  } catch {
    return null;
  }
}

function linkTarget(href: string | null): Pick<NewsSpan, "articleUrl" | "webUrl"> | null {
  if (!href) return null;
  const articleUrl = normalizeArticleUrl(href);
  if (articleUrl) return { articleUrl };
  return /^https?:\/\//i.test(href) ? { webUrl: href } : null;
}

function sameStyle(a: NewsSpan, b: NewsSpan) {
  return a.bold === b.bold && a.italic === b.italic && a.articleUrl === b.articleUrl && a.webUrl === b.webUrl;
}

/** Turns the inline HTML of a paragraph (only strong, em, br and a show up) into styled spans. */
export function parseInline(html: string): NewsSpan[] {
  const spans: NewsSpan[] = [];
  let bold = 0;
  let italic = 0;
  let link: Pick<NewsSpan, "articleUrl" | "webUrl"> | null = null;

  const push = (text: string) => {
    if (!text) return;
    const span: NewsSpan = { text, ...(bold > 0 ? { bold: true as const } : {}), ...(italic > 0 ? { italic: true as const } : {}), ...(link ?? {}) };
    const last = spans[spans.length - 1];
    if (last && sameStyle(last, span)) last.text += text;
    else spans.push(span);
  };

  for (const part of html.split(/(<[^>]*>)/)) {
    if (!part) continue;

    if (part.startsWith("<")) {
      const tag = part.match(/^<\s*(\/?)\s*([a-z0-9]+)/i);
      if (!tag) continue;
      const closing = tag[1] === "/";
      const name = tag[2].toLowerCase();

      if (name === "strong" || name === "b") bold = Math.max(0, bold + (closing ? -1 : 1));
      else if (name === "em" || name === "i") italic = Math.max(0, italic + (closing ? -1 : 1));
      else if (name === "br") push("\n");
      else if (name === "a") link = closing ? null : linkTarget(attribute(part, "href"));
      continue;
    }

    push(decodeEntities(part).replace(/[ \t\r\n]+/g, " "));
  }

  // Trim like a browser would: no space at the edges or around line breaks.
  for (const span of spans) span.text = span.text.replace(/ *\n */g, "\n");
  if (spans.length) {
    spans[0].text = spans[0].text.replace(/^\s+/, "");
    spans[spans.length - 1].text = spans[spans.length - 1].text.replace(/\s+$/, "");
  }

  return spans.filter((span) => span.text.length > 0);
}

function imageUrl(image: TagesschauImage | undefined, sizes: string[]) {
  const variants = image?.imageVariants ?? {};
  for (const size of sizes) {
    if (variants[size]) return variants[size];
  }
  return null;
}

const WIDE_SIZES = ["16x9-960", "16x9-640", "16x9-512", "1x1-640"];
const THUMB_SIZES = ["1x1-256", "1x1-432", "16x9-384"];

function toBlocks(content: TagesschauContent): NewsBlock[] {
  switch (content.type) {
    case "text": {
      const spans = parseInline(content.value ?? "");
      return spans.length ? [{ lead: false, spans, type: "paragraph" }] : [];
    }
    case "headline": {
      const text = plainText(content.value);
      return text ? [{ text, type: "heading" }] : [];
    }
    case "quotation": {
      const raw = content.quotation?.text?.trim() ?? "";
      if (!raw) return [];
      // The speaker comes after the last line break: "\"Zitat\"\nName, Rolle".
      const split = raw.lastIndexOf("\n");
      const text = clean(split > 0 ? raw.slice(0, split) : raw);
      const author = split > 0 ? clean(raw.slice(split + 1)) : null;
      return text ? [{ author, text, type: "quote" }] : [];
    }
    case "image_gallery":
      return (content.gallery ?? []).flatMap((image): NewsBlock[] => {
        const url = imageUrl(image, WIDE_SIZES);
        return url ? [{ caption: clean(image.title), copyright: clean(image.copyright), type: "image", url }] : [];
      });
    case "box": {
      const box = content.box;
      const title = clean(box?.title);
      if (!box || !title) return [];

      const target = linkTarget(box.link ? attribute(box.link, "href") : null);
      if (target) {
        return [
          {
            articleUrl: target.articleUrl ?? null,
            imageUrl: imageUrl(box.image, THUMB_SIZES),
            text: plainText(box.text),
            title,
            topline: clean(box.subtitle),
            type: "teaser",
            webUrl: target.webUrl ?? null
          }
        ];
      }

      // SWR puts an ad for its Google news settings into every regional article.
      if (/google/i.test(title)) return [];
      const spans = parseInline(box.text ?? "");
      return spans.length ? [{ spans, title, type: "info" }] : [];
    }
    default:
      // audio, video, related (handled separately) and embeds the app does not show.
      return [];
  }
}

export function parseArticle(raw: TagesschauArticle, url: string): NewsArticle {
  const content = Array.isArray(raw.content) ? raw.content : [];
  const blocks = content.flatMap(toBlocks);

  // The first paragraph is usually all bold: that is the intro, shown bigger instead of bold.
  const first = blocks[0];
  if (first?.type === "paragraph" && first.spans.every((span) => span.bold || !span.text.trim())) {
    first.lead = true;
    first.spans = first.spans.map(({ bold: _bold, ...span }) => span);
  }

  const seen = new Set<string>([url]);
  const related: NewsRelated[] = [];
  for (const item of content.filter((entry) => entry.type === "related").flatMap((entry) => entry.related ?? [])) {
    const articleUrl = normalizeArticleUrl(item.details);
    const title = clean(item.title);
    if (!articleUrl || !title || seen.has(articleUrl)) continue;
    seen.add(articleUrl);
    related.push({
      articleUrl,
      id: clean(item.sophoraId) ?? articleUrl,
      imageUrl: imageUrl(item.teaserImage, THUMB_SIZES),
      publishedAt: clean(item.date),
      title,
      topline: clean(item.topline),
      webUrl: clean(item.detailsweb)
    });
  }

  return {
    blocks,
    fetchedAt: new Date().toISOString(),
    hasMedia: content.some((entry) => entry.type === "audio" || entry.type === "video"),
    imageCopyright: clean(raw.teaserImage?.copyright),
    imageUrl: imageUrl(raw.teaserImage, WIDE_SIZES),
    publishedAt: clean(raw.date),
    related,
    ressort: clean(raw.ressort),
    title: clean(raw.title) ?? "",
    topline: clean(raw.topline),
    url,
    webUrl: clean(raw.shareURL) ?? clean(raw.detailsweb) ?? url
  };
}
