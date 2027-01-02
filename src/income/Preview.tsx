import { ribbonPath } from "../sankey/flow";

const sources = [
  ["Northwind", "€32,000", 96, "#17755e"],
  ["Elm & Co", "€16,000", 48, "#57916d"],
  ["Withholding", "€12,000", 36, "#287a96"],
] as const;
const uses = [
  ["Living costs", "€30,000", 90, "#294c60"],
  ["Taxes", "€12,000", 36, "#bf6329"],
  ["Investments", "€8,000", 24, "#8171ad"],
  ["Net gain", "€10,000", 30, "#17755e"],
] as const;

export function IncomePreview() {
  const box = (y: number, h: number) => ({ y, h, center: y + h / 2 });
  function side(input: boolean) {
    let y = input ? 16 : 0, middle = 36;
    return (input ? sources : uses).map(([name, value, h, color]) => {
      const row = box(y, h), hub = box(middle, h);
      y += h + (input ? 20 : 24);
      middle += h;
      const x = input ? 113 : 308;
      return <g key={name}>
        <path fill={color} opacity=".32" d={input ? ribbonPath(row, hub, x, 200) : ribbonPath(hub, row, 200, x)} />
        <rect x={x - 3} y={row.y} width="6" height={h} fill={color} />
        <g textAnchor={input ? "end" : "start"} fontSize="13">
          <text x={input ? 102 : 319} y={row.center - 2}>{name}</text>
          <text x={input ? 102 : 319} y={row.center + 15} fontWeight="600">{value}</text>
        </g>
      </g>;
    });
  }
  return <section className="bucket-preview" aria-label="Fictional annual cash flow">
    <svg viewBox="0 -6 410 270" width="100%" fill="currentColor">
      {side(true)}{side(false)}
      <rect x="196" y="36" width="8" height="180" fill="#294c60" />
      <text x="200" y="22" textAnchor="middle" fontSize="14" fontWeight="600">Income · €60,000</text>
    </svg>
  </section>;
}
