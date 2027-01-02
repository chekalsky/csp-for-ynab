// Run manually after a brand change. The PNG files ship with the static site.
import { readFileSync } from "node:fs";
import sharp from "sharp";
const mark = readFileSync("public/favicon.svg", "utf8").replace("<svg ", '<svg x="76" y="68" height="70" width="70" ');
const donut = `<g transform="translate(935 321) rotate(-90)" fill="none" stroke-width="54">
  <circle r="142" stroke="#294c60" stroke-dasharray="470 900"/>
  <circle r="142" stroke="#17755e" stroke-dasharray="172 900" stroke-dashoffset="-480"/>
  <circle r="142" stroke="#628655" stroke-dasharray="121 900" stroke-dashoffset="-662"/>
  <circle r="142" stroke="#c24e1f" stroke-dasharray="89 900" stroke-dashoffset="-793"/>
</g>`;
const ribbons = ["#294c60", "#17755e", "#c24e1f"].map((color, i) => {
  const y = [184, 293, 425][i], target = [193, 391, 318][i];
  return `<path fill="none" d="M732 ${y} C832 ${y} 827 ${target} 918 ${target} S1032 ${y+15} 1122 ${y+15}" stroke="${color}" opacity=".36" stroke-width="58"/>
    <path d="M732 ${y-29}v58 M918 ${target-29}v58 M1122 ${y-14}v58" stroke="${color}" stroke-width="15"/>`;
}).join("");
const income = ["#294c60", "#c24e1f", "#8171ad", "#17755e"].map((color, i) => {
  const y = 229 + i * 58, end = 178 + i * 92;
  return `<path fill="none" d="M804 ${y} C940 ${y} 969 ${end} 1110 ${end}" stroke="${color}" opacity=".36" stroke-width="58"/>
    <path d="M804 ${y-29}v58 M1110 ${end-29}v58" stroke="${color}" stroke-width="15"/>`;
}).join("");
for (const [file, first, last, caption, art] of [
  ["og", "See where your", "money goes.", "Spending plans, cash flow and annual comparisons.", donut],
  ["og-income-breakdown", "Income", "Breakdown Sankey", "Follow a year of income and expenses in YNAB.", income],
  ["og-csp", "Conscious", "Spending Plan", "See your YNAB plan in four spending buckets.", donut],
  ["og-sankey-yoy", "Sankey", "Year over Year", "Compare YNAB category spending across years.", ribbons],
]) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
    <rect width="1200" height="630" fill="#eaf6f0"/>${mark}
    <g font-family="Arial, sans-serif" fill="#162f2b">
      <text x="164" y="112" font-size="32" font-weight="bold">Tools for YNAB <tspan fill="#405953" font-weight="normal">by Chekalsky</tspan></text>
      <g font-size="79" font-weight="bold" letter-spacing="-3">
        <text x="72" y="288">${first}</text><text x="72" y="377">${last}</text>
      </g>
      <text x="76" y="466" font-size="${file === "og" ? 25 : 28}" fill="#405953">${caption}</text>
      <text x="76" y="562" font-size="23" fill="#096851">tools-for-ynab.chekalsky.com</text>
    </g>${art}</svg>`;
  await sharp(Buffer.from(svg)).png().toFile("public/" + file + ".png");
}
