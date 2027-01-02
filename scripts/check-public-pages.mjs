import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { createServer } from "vite";

const server = await createServer({
  configFile: false, appType: "custom", optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, hmr: false, watch: null },
});
const { tools, toolIds, homeToolIds, origin, product } = await server.ssrLoadModule("/src/tools.ts")
  .finally(() => server.close());
const read = file => readFileSync("dist/" + file, "utf8");
const escape = text => text.replaceAll("&", "&amp;").replaceAll('"', "&quot;")
  .replaceAll("'", "&#x27;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

for (const file of readdirSync("dist", { recursive: true })) {
  if (file === "_headers" || /\.(html|js)$/.test(file)) {
    assert.doesNotMatch(read(file), /simpleanalytics/i, file + " includes Simple Analytics");
  }
}

const home = read("index.html");
const directory = read("llms.txt");
const sitemap = read("sitemap.xml");
const routes = ["index", "privacy", ...toolIds];
const urlFor = id => origin + "/" + (id === "index" ? "" : id);
assert.ok(directory.startsWith("# " + product + "\n\n> "));
assert.equal(JSON.parse(read("manifest.webmanifest")).name, product);
assert.ok(home.includes(`property="og:site_name" content="${product}"`));
assert.ok(home.includes(`aria-label="${product}"`));
assert.match(directory, /read-only YNAB access/);
assert.match(home, /<title>Free Tools for YNAB – Spending Analysis &amp; Sankey Charts<\/title>/);
assert.match(read("_headers"), /\/\*\.md\s+Content-Type: text\/markdown; charset=utf-8\s+X-Robots-Tag: noindex/);
assert.ok(read("robots.txt").includes("Sitemap: " + origin + "/sitemap.xml"));
assert.deepEqual([...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(m => m[1]).sort(), routes.map(urlFor).sort());
assert.deepEqual([...directory.matchAll(/\]\(([^)]+)\)/g)].map(m => m[1]).sort(),
  routes.map(id => origin + "/" + id + ".md").sort());

const titles = new Set();
const descriptions = new Set();
for (const id of routes) {
  const page = read(id + ".html");
  const url = urlFor(id);
  const title = page.match(/<title>(.+?)<\/title>/)?.[1];
  const schema = JSON.parse(page.match(/application\/ld\+json">(.+?)<\/script>/)?.[1] ?? "null");
  assert.ok(title && !titles.has(title), "Missing or duplicate title for " + url);
  assert.doesNotMatch(title, /YNAB Tools/i);
  titles.add(title);
  const footer = page.match(/<footer>(.*?)<\/footer>/s)?.[1]?.replace(/<[^>]*>/g, "").replace(/\s+/g, " ");
  assert.ok(footer?.includes("We are not affiliated, associated, or in any way officially connected with YNAB or any of its subsidiaries or affiliates. The official YNAB website can be found at https://www.ynab.com."), url);
  assert.ok(footer.includes("The names YNAB and You Need A Budget, as well as related names, tradenames, marks, trademarks, emblems, and images are registered trademarks of YNAB."), url);
  assert.ok(schema?.description && !descriptions.has(schema.description), "Missing or duplicate description for " + url);
  descriptions.add(schema.description);
  assert.equal(schema.url, url);
  if (id === "index") {
    assert.equal(schema["@type"], "WebSite");
    assert.deepEqual(schema.hasPart.map(part => part.url).sort(), homeToolIds.map(urlFor).sort());
  }
  if (id === "privacy") assert.equal(schema["@type"], "WebPage");
  assert.equal(page.match(/<h1[ >]/g)?.length, 1, url);
  for (const tag of [
    'name="robots" content="index, follow"', `rel="canonical" href="${url}"`,
    `property="og:url" content="${url}"`, 'rel="describedby" href="/llms.txt"',
    `rel="alternate" type="text/markdown" href="/${id}.md"`,
    `property="og:title" content="${title}"`, `name="twitter:title" content="${title}"`,
    ...['name="description"', 'property="og:description"', 'name="twitter:description"']
      .map(key => key + ' content="' + escape(schema.description) + '"'),
  ]) assert.ok(page.includes(tag), url + " missing " + tag);
  const image = "og" + (tools[id] ? "-" + id : "") + ".png";
  for (const key of ['property="og:image"', 'name="twitter:image"'])
    assert.ok(page.includes(`${key} content="${origin}/${image}"`), url);
  const png = readFileSync("dist/" + image);
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630], image);
  const doc = read(id + ".md");
  assert.ok(doc.startsWith("# " + schema.name + "\n"), id);
  assert.ok(doc.includes("](" + url + ")"), id);
  if (!tools[id]) continue;
  const tool = tools[id];
  assert.equal(schema["@type"], "WebApplication");
  const listed = homeToolIds.includes(id);
  assert.equal(home.includes(`href="/${id}"`), listed, id);
  assert.equal(home.includes(`href="/demo/${id}"`), listed, id);
  assert.ok(page.includes(`href="/demo/${id}"`) && page.includes('id="data-access"'), id);
  assert.ok(read("privacy.md").includes(url + "#data-access"), id);
  assert.equal(read("index.md").includes(url + ")"), listed, id);
  assert.ok(directory.includes(tool.useFor), id);
  assert.deepEqual(schema.featureList, tool.sections.map(([heading]) => heading));
  for (const text of [tool.summary, tool.access, ...tool.sections.flat(), ...tool.questions.flat()]) {
    assert.ok(doc.includes(text) && page.includes(escape(text)), "Guide mismatch for " + id + " — " + text);
  }
}

for (const id of ["404", "app", ...toolIds.flatMap(id => ["app/" + id, "demo/" + id])]) {
  const shell = read(id + ".html");
  assert.ok(shell.includes('name="robots" content="noindex, follow"'), id);
  assert.ok(!shell.includes("application/ld+json"), id);
}
assert.match(read("404.html"), /Page not found/);
assert.doesNotMatch(read("404.html"), /<script|rel="canonical"/);
assert.match(read("privacy.md"), /\| Current month \| 15 minutes \|/);
assert.match(read("privacy.md"), /Disconnect and clear data/);
for (const file of ["privacy.html", "privacy.md"]) {
  const policy = read(file);
  for (const phrase of ["discard the note text", "access token to keep saved data separate",
    "Ready to Assign", "network failure reports", "mailto:ilya@chekalsky.com",
    "two-day limit applies to reuse", ...Object.values(tools).map(tool => tool.purpose)]) {
    assert.ok(policy.includes(phrase), file + " lacks " + phrase);
  }
}
console.log(`Verified ${routes.length} public pages, Markdown guides, discovery links, 404 and noindex routes.`);
