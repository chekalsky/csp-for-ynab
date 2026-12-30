import type { Tool } from "./oauth";
export const product = "Tools for YNAB from Chekalsky";

export const origin = "https://tools-for-ynab.chekalsky.com";
const sharedAccess = "Your browser checks your YNAB user ID and plan list to match saved data to your account. It reads the selected plan’s currency settings, category groups, categories and monthly assigned amounts and activity.";
export const tools = {
  csp: {
    name: "Conscious Spending Plan",
    useFor: "For a monthly breakdown by bucket, compare assigned money or net spending and include optional adjustments. Savings and investments use assigned amounts by default.",
    title: "Conscious Spending Plan for YNAB",
    description: "Map YNAB categories to Ramit Sethi’s four spending buckets. Compare fixed costs, investments, savings and guilt-free spending over time.",
    summary: "See how much of your YNAB plan goes to fixed costs, investments, savings and guilt-free spending. Follow Ramit Sethi’s Conscious Spending Plan using your existing categories.",
    access: sharedAccess + " CSP checks category names and notes for bucket markers, then discards the notes. It uses assigned amounts or spending activity to calculate bucket totals. It never requests your transaction register.",
    heading: "How to build a Conscious Spending Plan from YNAB",
    sections: [
      ["Map your categories", "Choose a YNAB plan and review its category groups. Assign a whole group to a bucket or move individual categories. For example, put rent in Fixed Costs and dining out in Guilt-free spending. These choices only affect this tool."],
      ["Choose assigned or spent amounts", "Fixed costs and guilt-free spending use money spent by default. Investments and savings use money assigned. If you set aside €200 for a trip and spend nothing this month, that €200 still counts toward savings. Changing a bucket’s calculation resets overrides for the categories shown in that bucket. You can then change individual categories."],
      ["Compare months", "Start with the last 12 months, choose a year or set a custom range. Review each bucket’s amount and share of the total. Monthly adjustments can account for items outside your plan, such as a pension contribution deducted from your paycheck."],
    ],
    questions: [
      ["Can I use this as a Ramit Sethi budget calculator?", "Yes. Map your categories to the four buckets in the Conscious Spending Plan to calculate your actual split. The percentages use the total you include in the report. They can differ from a split based on take-home pay."],
      ["Do I have to rename my YNAB categories?", "No. Map categories in the dashboard or use optional markers such as [CSP-Fixed] in a category name or note. Manual mappings take priority over markers. Ignore hidden skips hidden categories even if you mapped them. Turn it off to use those mappings again. Nothing is written back to YNAB."],
      ["What counts before I map a category?", "Each month, Needs a bucket counts the larger of the amount assigned and net spending, with a minimum of zero. Map the category to choose Assigned or Spent. Include ignored in totals applies the same rule to ignored categories. Exclude investments removes that bucket and its adjustments from totals."],
      ["How do refunds affect the charts?", "Refunds reduce Spent. If any bucket is negative, bars replace the donut so you can see both spending and refunds. Shares use the net total and can exceed 100%. They’re unavailable when the total is zero or negative."],
      ["Where are my bucket choices saved?", "CSP keeps your mappings, manual adjustments and other settings in this browser until you disconnect or clear saved data. The demo keeps changes in memory only."],
      ["Why can the total differ from Sankey Year over Year?", "CSP can include assigned amounts and adjustments. Sankey Year over Year uses net spending, including hidden categories. For a closer comparison, choose the same months and categories and use Spent without adjustments. The reports include older categories found in those months and exclude credit card payment bookkeeping."],
    ],
  },
  "sankey-yoy": {
    name: "Sankey Year over Year",
    useFor: "For an annual comparison, follow categories across years using net spending after refunds. This report includes hidden categories and excludes CSP adjustments. Export the chart as PNG or the data as CSV.",
    title: "Sankey Year over Year for YNAB",
    description: "Compare YNAB spending by category year over year in a Sankey chart. Filter groups, compare amounts or percentages and export a PNG or CSV.",
    summary: "Follow your YNAB categories across years in a Sankey chart. Compare amounts and export the results as PNG or CSV to share.",
    access: sharedAccess + " Sankey Year over Year uses monthly activity to compare spending across years. The shared cache also stores assigned amounts and checks category notes for CSP markers, then discards the notes. It never requests your transaction register.",
    heading: "How to compare YNAB spending year over year",
    sections: [
      ["Build a YNAB annual spending report", "Select the years you want to compare. Start with category groups for an overview, then select individual categories to see which expenses changed."],
      ["How to read the YNAB spending visualization", "Each column represents a year. A wider ribbon means more spending in that category. The chart follows YNAB order by default. Turn on Sort by size to rank spending separately each year and see ribbons cross as priorities change. In Percentages, each category shows its share of that year’s selected spending. Year totals use the first complete year you select as 100%, provided its net spending is positive."],
      ["Compare changes", "Open Biggest spending changes to choose a pair of years. If rent starts at 50% of spending and stays flat while total spending doubles, its share drops to 25%. That’s a change of −25 percentage points with 0% growth in rent."],
      ["Export your comparison", "PNG saves the chart. CSV includes the selected years, changes between consecutive selected years and your chosen comparison pair. It separates spending growth from changes in amounts or percentage points and flags partial years. Your browser creates both files locally. Check category labels for personal details before sharing."],
    ],
    questions: [
      ["Which years can I compare?", "Completed calendar years with all 12 months are included. The current year becomes available in December and is marked partial. You need two eligible years to compare changes."],
      ["Will the chart remember my settings?", "This browser remembers filters, selected years, sorting and the Amounts or Percentages setting together for each plan for up to 48 hours. You can reconnect to the same YNAB account and plan to pick up where you left off. Disconnect clears saved settings."],
      ["How are refunds and renamed categories handled?", "Refunds reduce spending. A net refund gets a negative amount and no ribbon width. Shares require a positive yearly total. The chart follows YNAB category IDs across name changes and keeps groups with matching names separate. It includes hidden categories with past spending and excludes credit card payment bookkeeping."],
      ["Does this chart show income flowing into expenses?", "This chart follows the same spending categories from one year to another. It does not show income sources or transfers."],
    ],
  },
} satisfies Record<Tool, { name: string; useFor: string; title: string; description: string; summary: string; access: string; heading: string; sections: string[][]; questions: string[][] }>;


export const toolIds = Object.keys(tools) as Tool[];

export function isTool(value: unknown): value is Tool {
  return typeof value === "string" && Object.hasOwn(tools, value);
}
