// Provision only the unified Pages project. Leave the standalone apps in place.
const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token } = process.env;
if (!account || !token) throw new Error("Missing Cloudflare deployment settings.");
const project = "tools-for-ynab";
const zone = "chekalsky.com";
const domain = project + "." + zone;
const projects = "/accounts/" + account + "/pages/projects";
const base = projects + "/" + project;

async function api(path, body, allowMissing = false) {
  const response = await fetch("https://api.cloudflare.com/client/v4" + path, {
    method: body ? "POST" : "GET",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  });
  if (allowMissing && response.status === 404) return null;
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error("Cloudflare request failed (" + response.status + "): " +
      (data.errors ?? []).map(error => error.code).join(", "));
  }
  return data.result;
}

const site = await api(base, undefined, true) ??
  await api(projects, { name: project, production_branch: "main" });
if (site.name !== project || site.production_branch !== "main" || site.source?.type ||
    !/^tools-for-ynab(-[a-z0-9]+)?\.pages\.dev$/.test(site.subdomain)) {
  throw new Error("Verify the unified Direct Upload project and production branch.");
}
const domains = await api(base + "/domains");
if (domains.some(item => item.name !== domain)) {
  throw new Error("Unexpected custom domain on the unified project. Check bindings before deploying.");
}
console.log("Unified project ready at " + site.subdomain);
if (process.argv[2] === "domain") {
  const binding = domains.find(item => item.name === domain) ??
    await api(base + "/domains", { name: domain });
  console.log("Custom domain " + domain + " status: " + binding.status);
  if (binding.status !== "active") {
    const zones = await api("/zones?name=" + zone).catch(() => []);
    if (zones.length !== 1 || zones[0].name !== zone) {
      console.log("::warning::Verify the proxied CNAME for " + domain + " points to " + site.subdomain + " in Cloudflare DNS.");
    } else {
      const records = "/zones/" + zones[0].id + "/dns_records";
      const existing = await api(records + "?name=" + domain);
      if (!existing.length) {
        await api(records, { type: "CNAME", name: domain, content: site.subdomain, proxied: true, ttl: 1 });
        console.log("Created a proxied CNAME for " + domain);
      } else if (!existing.some(row => row.type === "CNAME" && row.content === site.subdomain)) {
        throw new Error("Unexpected DNS record at " + domain + ". No DNS records were changed.");
      }
    }
  }
}
