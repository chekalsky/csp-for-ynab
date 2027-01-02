// Render public copy from the React pages. No user session, credentials or API requests.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createElement as h, Fragment } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

const server = await createServer({
  configFile: false, appType: "custom", optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, hmr: false, watch: null },
});
try {
  const { product, origin, tools, homeToolIds } = await server.ssrLoadModule("/src/tools.ts");
  const { homeDescription, pageMetadata } = await server.ssrLoadModule("/src/seo.ts");
  const { ConnectPage, PrivacyPage, NotFoundPage, topics, privacyIntro, privacyDate } =
    await server.ssrLoadModule("/src/pages.tsx");
  const { parseConfig } = await server.ssrLoadModule("/src/config.ts");
  const template = readFileSync("dist/index.html", "utf8");
  const links = [];
  const landing = id => h(ConnectPage, {
    landing: id, config: parseConfig({ ynabClientId: "prerender" }),
    signedIn: false, storageBlocked: false, error: null, clear() {},
  });

  function page(path, body, doc) {
    const { title, meta, canonical, markdown, schema } = pageMetadata(path);
    const tags = [
      h("title", null, title),
      ...Object.entries(meta).map(([key, content]) =>
        h("meta", { [key.startsWith("og:") ? "property" : "name"]: key, content })),
      canonical && h("link", { rel: "canonical", href: canonical }),
      markdown && h("link", { rel: "alternate", type: "text/markdown", href: markdown }),
    ].filter(Boolean).map(tag => renderToStaticMarkup(tag));
    if (schema) {
      tags.push('<script type="application/ld+json">' + JSON.stringify(schema).replaceAll("<", "\\u003c") + "</script>");
      links.push(canonical);
      writeFileSync("dist" + markdown, doc.join("\n"));
    }
    let html = template.replace(/<title>.*?<\/title>/, () => tags.join("\n  "))
      .replace('<div id="root"></div>', () => `<div id="root">${body ? renderToStaticMarkup(body) : ""}</div>`);
    // Serve missing paths as a standalone page, even under nested URLs.
    if (!canonical) html = html.replace(/<script type="module"[^>]*><\/script>|<link rel="modulepreload"[^>]*>|<noscript>.*?<\/noscript>/g, "");
    writeFileSync("dist" + (path === "/" ? "/index" : path) + ".html", html);
  }

  // Render the policy's existing JSX so retention rules and links stay in sync.
  function policyText(node) {
    if (Array.isArray(node)) return node.map(policyText).join("");
    if (typeof node === "string") return node;
    const { type, props } = node;
    const text = policyText(props.children);
    if (type === Fragment) return text;
    if (props.href) return `[${text}](${new URL(props.href, origin)})`;
    switch (type) {
      case "strong": return "**" + text + "**";
      case "code": return "`" + text + "`";
      case "p": case "caption": return text + "\n\n";
      case "li": return "- " + text + "\n";
      case "ul": case "table": return text + "\n";
      case "thead": return text + "| --- | --- |\n";
      case "tbody": return text;
      case "tr": return "|" + text + "\n";
      case "td": case "th": return " " + text + " |";
      default: throw Error("Add Markdown support for privacy element " + String(type));
    }
  }

  mkdirSync("dist/demo", { recursive: true });
  mkdirSync("dist/app", { recursive: true });
  const directory = ["# " + product, "", "> " + homeDescription, "",
    "Demos use fictional data. Personal reports use read-only YNAB access and run in your browser. Financial data stays on your device. All tools check category notes for CSP markers and discard the notes. Monthly assignments and spending can be reused for up to two days. Income Breakdown requests Ready to Assign transactions by default to show income by payee. CSP settings and custom names stay until you clear them or disconnect. All tools share custom names for the same plan.", "",
    "## Choose a tool", ""];
  const home = ["# " + product, "", homeDescription, "", "## Choose a tool", ""];
  page("/privacy", h(PrivacyPage), [
    "# Privacy", "", privacyIntro, "", "Last updated " + privacyDate, "",
    ...topics.flatMap(t => ["## " + t.title, "", policyText(t.body).trim(), ""]),
    `[Privacy policy](${origin}/privacy)`, "",
  ]);
  page("/404", h(NotFoundPage));
  page("/app");
  for (const [id, info] of Object.entries(tools)) {
    const path = "/" + id;
    const url = origin + path;
    const guide = `[${info.title}](${url})`;
    const demo = `[Interactive demo](${origin}/demo${path})`;
    directory.push(`- [${info.title}](${url}.md) — ${info.useFor}`);
    if (homeToolIds.includes(id)) home.push("### " + info.title, "", info.summary, "", info.useFor, "", guide + " · " + demo, "");
    page(path, landing(id), ["# " + info.title, "", info.summary, "", "## " + info.heading, "",
      ...info.sections.flatMap(([title, text]) => ["### " + title, "", text, ""]),
      "## What this tool reads from YNAB", "", info.access, "",
      "## Common questions", "", ...info.questions.flatMap(([title, text]) => ["### " + title, "", text, ""]),
      "## Links", "", "- " + guide, "- " + demo,
      `- [Privacy](${origin}/privacy)`, `- [${product}](${origin}/)`, ""]);
    page("/app" + path);
    page("/demo" + path);
  }
  page("/", landing(), [...home, "## Privacy", "", privacyIntro, "",
    "Your browser reuses YNAB data and Sankey views for up to two days. CSP settings and custom names stay until you clear them or disconnect. All tools share custom names for the same plan.", "",
    `[Privacy policy](${origin}/privacy) · [All tools](${origin}/)`, ""]);
  directory.push("", "## About", "",
    `- [All tools](${origin}/index.md) — Guides and interactive demos by Ilya Chekalsky.`,
    `- [Privacy](${origin}/privacy.md) — Read-only access, browser storage, retention and deletion.`, "");
  writeFileSync("dist/llms.txt", directory.join("\n"));
  const sitemap = ['<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...links.sort().map(url => "  <url><loc>" + url + "</loc></url>"), "</urlset>", ""].join("\n");
  writeFileSync("dist/sitemap.xml", sitemap);
} finally {
  await server.close();
}
