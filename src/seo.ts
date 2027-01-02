import { isTool, origin, product, homeToolIds, tools } from "./tools";

export const homeTitle = "Free Tools for YNAB – Spending Analysis & Sankey Charts";
export const homeDescription = "Explore your YNAB plan with " +
  new Intl.ListFormat("en").format(homeToolIds.map(id => tools[id].name)) +
  ". Try the free demos or connect once with read-only access.";

export function routeInfo(path: string) {
  const match = /^\/(?:(app|demo)\/)?([^/]+)$/.exec(path);
  const tool = match && isTool(match[2]) ? match[2] : undefined;
  const app = path === "/app" || (!!tool && match?.[1] === "app");
  const demo = !!tool && match?.[1] === "demo";
  const guide = !app && !demo ? tool : undefined;
  const missing = !app && !tool && path !== "/" && path !== "/privacy";
  return { app, demo, guide, tool, missing };
}

// A dashboard link should lead back to the requested tool after sign-in.
export function signedOutDestination(path: string) {
  const { app, tool } = routeInfo(path);
  return app ? (tool ? "/" + tool : "/") : null;
}

export function pageMetadata(path: string) {
  const { demo, guide, tool, missing } = routeInfo(path);
  const info = tool && tools[tool];
  const home = path === "/";
  const privacy = path === "/privacy";
  const indexable = home || privacy || !!guide;
  const url = origin + path;
  const name = home ? product : privacy ? "Privacy" : missing ? "Page not found"
    : guide ? tools[guide].title : info ? info.name + (demo ? " demo" : "") : "Dashboard";
  const title = home ? homeTitle : name + " · " + (guide ? "Chekalsky" : product);
  const description = home ? homeDescription
    : privacy ? "How the tools use YNAB data, how long browser caches last and how to disconnect and clear saved data."
    : missing ? "Find a spending tool or return to the homepage."
    : demo && info ? "Try " + info.title + " with fictional data, without connecting to YNAB."
    : info ? info.description : "Connect to open your YNAB plan.";
  const image = origin + "/og" + (tool ? "-" + tool : "") + ".png";
  const markdown = indexable ? (home ? "/index.md" : path + ".md") : null;
  const schema = !indexable ? null : {
    "@context": "https://schema.org", name, description, url,
    author: { "@type": "Person", name: "Ilya Chekalsky", url: "https://chekalsky.com" },
    ...(home ? {
      "@type": "WebSite",
      hasPart: homeToolIds.map(id => ({ "@type": "WebApplication", name: tools[id].title, url: origin + "/" + id })),
    } : guide ? {
      "@type": "WebApplication", applicationCategory: "FinanceApplication", operatingSystem: "Web",
      isAccessibleForFree: true, offers: { "@type": "Offer", price: "0", priceCurrency: "EUR" },
      isPartOf: { "@type": "WebSite", name: product, url: origin + "/" },
      featureList: tools[guide].sections.map(([heading]) => heading),
    } : { "@type": "WebPage" }),
  };
  return {
    title, canonical: missing ? null : url, markdown, schema,
    meta: {
      description, robots: indexable ? "index, follow" : "noindex, follow",
      "og:title": title, "og:description": description, "og:image": image, "og:image:alt": name,
      ...(missing ? {} : { "og:url": url }),
      "twitter:title": title, "twitter:description": description, "twitter:image": image,
    },
  };
}
