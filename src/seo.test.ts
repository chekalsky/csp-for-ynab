import { expect, test } from "vitest";
import { homeTitle, pageMetadata, routeInfo, signedOutDestination } from "./seo";
import { origin, toolIds, tools } from "./tools";

test.each(toolIds)("dashboard bookmarks return signed-out users to the %s guide", id => {
  const guide = "/" + id;
  expect(signedOutDestination("/app" + guide)).toBe(guide);
  expect(signedOutDestination(guide)).toBeNull();
  expect(routeInfo(guide).guide).toBe(id);
  expect(routeInfo("/app" + guide)).toMatchObject({ app: true, tool: id });
  const page = pageMetadata(guide);
  expect(page.title).toContain(tools[id].title);
  expect(page.meta["og:url"]).toBe(origin + guide);
  expect(page.canonical).toBe(page.meta["og:url"]);
  expect(page.markdown).toBe(guide + ".md");
  expect(page.meta.robots).toBe("index, follow");
  for (const prefix of ["/demo", "/app"]) {
    const shell = pageMetadata(prefix + guide);
    expect(shell.meta.robots).toBe("noindex, follow");
    expect(shell.schema).toBeNull();
    expect(shell.markdown).toBeNull();
  }
});

test("generic dashboard and public pages have distinct destinations", () => {
  expect(signedOutDestination("/app")).toBe("/");
  expect(pageMetadata("/").title).toBe(homeTitle);
  expect(pageMetadata("/").markdown).toBe("/index.md");
  expect(pageMetadata("/privacy").markdown).toBe("/privacy.md");
});

test.each(["/404", "/unavailable", "/app/unknown", "/app/csp/extra", "/demo/constructor"])(
  "unrecognized path %s cannot advertise the homepage", path => {
    expect(signedOutDestination(path)).toBeNull();
    expect(routeInfo(path).missing).toBe(true);
    const page = pageMetadata(path);
    expect(page.canonical).toBeNull();
    expect(page.meta.robots).toContain("noindex");
    expect(page.schema).toBeNull();
  },
);
