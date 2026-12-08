import { normalizeArticleUrl, parseArticle, parseInline } from "./news.article";

const ARTICLE = "https://www.tagesschau.de/api2u/inland/beispiel-100.json";

describe("normalizeArticleUrl", () => {
  it("accepts tagesschau api2u json and drops the query", () => {
    expect(normalizeArticleUrl(`${ARTICLE}?x=1`)).toBe(ARTICLE);
  });

  it.each([
    "http://www.tagesschau.de/api2u/inland/a.json",
    "https://evil.example/api2u/inland/a.json",
    "https://www.tagesschau.de:8443/api2u/a.json",
    "https://user:pw@www.tagesschau.de/api2u/a.json",
    "https://www.tagesschau.de/inland/a.html",
    "not a url",
    null
  ])("rejects %s so the backend cannot be pointed anywhere else", (value) => {
    expect(normalizeArticleUrl(value)).toBeNull();
  });
});

describe("parseInline", () => {
  it("turns bold, italic, links and breaks into spans", () => {
    expect(parseInline(` <strong>Wichtig:</strong> das ist <em>neu</em><br/><a href="${ARTICLE}">mehr</a> `)).toEqual([
      { bold: true, text: "Wichtig:" },
      { text: " das ist " },
      { italic: true, text: "neu" },
      { text: "\n" },
      { articleUrl: ARTICLE, text: "mehr" }
    ]);
  });

  it("decodes entities and keeps external links as web links", () => {
    expect(parseInline('Tom &amp; Jerry <a href="https://example.com">hier</a>')).toEqual([
      { text: "Tom & Jerry " },
      { text: "hier", webUrl: "https://example.com" }
    ]);
  });
});

describe("parseArticle", () => {
  it("builds blocks, a lead paragraph and unique related articles", () => {
    const article = parseArticle(
      {
        content: [
          { type: "text", value: "<strong>Der Einstieg.</strong>" },
          { type: "headline", value: "<h2>Zwischentitel</h2>" },
          { quotation: { text: "\"Ein Zitat\"\nMax Muster, Sprecher" }, type: "quotation" },
          { type: "video" },
          {
            related: [
              { details: ARTICLE, title: "Selbst" },
              { details: "https://www.tagesschau.de/api2u/other-1.json", sophoraId: "other-1", title: "Anderes" },
              { details: "https://www.tagesschau.de/api2u/other-1.json", title: "Doppelt" }
            ],
            type: "related"
          }
        ],
        title: " Titel ",
        topline: "Topline"
      },
      ARTICLE
    );

    expect(article.blocks).toEqual([
      { lead: true, spans: [{ text: "Der Einstieg." }], type: "paragraph" },
      { text: "Zwischentitel", type: "heading" },
      { author: "Max Muster, Sprecher", text: "\"Ein Zitat\"", type: "quote" }
    ]);
    expect(article.related.map((item) => item.id)).toEqual(["other-1"]);
    expect(article).toMatchObject({ hasMedia: true, title: "Titel", topline: "Topline", webUrl: ARTICLE });
  });
});
