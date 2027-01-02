import type { Tool } from "./oauth";
export const product = "Tools for YNAB by Chekalsky";

export const origin = "https://tools-for-ynab.chekalsky.com";
const sharedAccess = "Your browser checks your YNAB user ID and plan list to match saved data to your account. It reads the selected plan’s currency settings, category groups, categories, monthly income, assigned amounts and activity. The shared cache saves these amounts for up to 48 hours and checks category names and notes for CSP bucket markers, then discards the notes. Custom names are shared across tools and years for the same plan in this browser until you restore them, clear saved data or disconnect.";
export const tools = {
  csp: {
    name: "Conscious Spending Plan",
    purpose: "groups categories into spending buckets and compares monthly assignments or spending.",
    useFor: "For a monthly breakdown by bucket, compare assigned money or net spending and include optional adjustments. Savings and investments use assigned amounts by default.",
    title: "Conscious Spending Plan for YNAB",
    description: "Map YNAB categories to Ramit Sethi’s four spending buckets. Compare fixed costs, investments, savings and guilt-free spending over time.",
    summary: "See how much of your YNAB plan goes to fixed costs, investments, savings and guilt-free spending. Follow Ramit Sethi’s Conscious Spending Plan using your existing categories.",
    access: sharedAccess + " CSP uses assigned amounts or spending activity to calculate bucket totals. It never requests your transaction register.",
    heading: "How to build a Conscious Spending Plan from YNAB",
    sections: [
      ["Map your categories", "Choose a YNAB plan and review its category groups. Assign a whole group to a bucket or move individual categories. For example, put rent in Fixed Costs and dining out in Guilt-free spending. Bucket choices only affect this tool. Use the pencil in Map categories to change a display name across tools. Automatic mapping still uses the original YNAB names."],
      ["Choose assigned or spent amounts", "Fixed costs and guilt-free spending use money spent by default. Investments and savings use money assigned. If you set aside €200 for a trip and spend nothing this month, that €200 still counts toward savings. Changing a bucket’s calculation resets overrides for the categories shown in that bucket. You can then change individual categories."],
      ["Compare months", "Start with the last 12 months, choose a year or set a custom range. Review each bucket’s amount and share of the total. Monthly adjustments can account for items outside your plan, such as a pension contribution deducted from your paycheck."],
    ],
    questions: [
      ["Can I use this as a Conscious Spending Plan calculator?", "Yes. Map your categories to the four buckets in the Conscious Spending Plan to calculate your actual split. The percentages use the total you include in the report. They can differ from a split based on take-home pay."],
      ["Do I have to rename my YNAB categories?", "No. Map categories in the dashboard or use optional markers such as [CSP-Fixed] in a category name or note. Manual mappings take priority over markers. Ignore hidden skips hidden categories even if you mapped them. Turn it off to use those mappings again. Nothing is written back to YNAB."],
      ["What counts before I map a category?", "Each month, Needs a bucket counts the larger of the amount assigned and net spending, with a minimum of zero. Map the category to choose Assigned or Spent. Include ignored in totals applies the same rule to ignored categories. Exclude investments removes that bucket and its adjustments from totals."],
      ["How do refunds affect the charts?", "Refunds reduce Spent. If any bucket is negative, bars replace the donut so you can see both spending and refunds. Shares use the net total and can exceed 100%. They’re unavailable when the total is zero or negative."],
      ["Where are my bucket choices saved?", "CSP keeps your mappings, manual adjustments and other settings in this browser until you disconnect or clear saved data. The demo keeps changes in memory only."],
      ["Why can the total differ from Sankey Year over Year?", "CSP can include assigned amounts and adjustments. Sankey Year over Year uses net spending, including hidden categories. For a closer comparison, choose the same months and categories and use Spent without adjustments. The reports include older categories found in those months and exclude credit card payment bookkeeping."],
    ],
  },
  "sankey-yoy": {
    name: "Sankey Year over Year",
    purpose: "compares category spending across calendar years.",
    useFor: "For an annual comparison, follow categories across years using net spending after refunds. This report includes hidden categories and excludes CSP adjustments. Export the chart as PNG or the data as CSV.",
    title: "Sankey Year over Year for YNAB",
    description: "Compare YNAB spending by category year over year in a Sankey chart. Filter groups, compare amounts or percentages and export a PNG or CSV.",
    summary: "Follow your YNAB categories across years in a Sankey chart. Compare amounts and export the results as PNG or CSV to share.",
    access: sharedAccess + " Sankey Year over Year uses monthly activity to compare spending across years. It never requests your transaction register.",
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
      ["How are refunds and renamed categories handled?", "Refunds reduce spending. A net refund gets a negative amount and no ribbon width. Shares require a positive yearly total. Use the pencil in the filters to rename a category or group across tools. The chart follows YNAB category IDs across name changes and keeps groups with matching names separate. It includes hidden categories with past spending and excludes credit card payment bookkeeping."],
      ["Does this chart show income flowing into expenses?", "This chart follows the same spending categories from one year to another. For a single year of income and expenses, open Income Breakdown Sankey."],
    ],
  },
  "income-breakdown": {
    name: "Income Breakdown Sankey",
    purpose: "compares annual income by payee with spending by category group or category.",
    title: "Income Breakdown Sankey for YNAB",
    description: "Make a year-end cash flow Sankey from YNAB. Follow income by payee into spending by category, payroll taxes and net gain. Export a PNG.",
    summary: "See where your income went this year. This report groups Ready to Assign transactions by payee and shows spending by category and net gain. Add paycheck deductions to show gross pay.",
    useFor: "For a year in review, turn YNAB income and expenses into a cash flow diagram. Filter categories, add income or expenses outside your plan and export a PNG with amounts or percentages.",
    access: sharedAccess + " This report reads monthly income totals. By default, your browser also requests Ready to Assign transactions for the selected period. It groups amounts by payee, then discards the transactions. Your browser saves monthly income, payee names, totals by payee and reconciliation amounts in IndexedDB for up to 48 hours. These survive page reloads. Disconnect or clear saved data to remove them sooner. Turn off Show payees to skip the transaction request on subsequent loads.",
    heading: "How to make a year-end cash flow Sankey",
    sections: [
      ["Choose a calendar year", "Start with the latest complete year or pick any year with data. The current year runs through this month. Partial years show the number of available months. YNAB income combines all inflows categorized as Ready to Assign, which can include starting balances."],
      ["Follow the money", "Read from left to right. Wider ribbons carry more money. Start with Groups for an overview. Switch to Categories to follow each group into individual expenses. Spending uses activity after refunds. Money assigned to a category only counts when you spend it."],
      ["Choose which expenses count", "Clear a category or a whole group to leave it out. Hidden categories with past activity count by default. The report skips internal categories and credit card payments. It includes purchases in their spending categories."],
      ["Add income and paycheck deductions", "Use annual totals. If you recorded €48,000 of take-home pay and had €12,000 withheld, add a payroll deduction for €12,000. Income rises to €60,000 and taxes appear as an expense. Add retirement contributions or health premiums the same way. Use separate income or expense entries for amounts missing on just one side."],
      ["Share your year in review", "Use the pencil beside a payee, category or group to change its name in the chart, table and PNG. Choose Percentages to show each flow as a share of income. Export a PNG directly from your browser. Check payees, category names and custom labels for personal details before sharing. Percentages still show names."],
    ],
    questions: [
      ["What does net gain mean?", "Net gain is income left after the expenses you included. It can cover savings or future spending. It differs from a change in net worth. A net loss shows how much spending exceeded income. Excluding an expense increases the amount left over."],
      ["How do refunds work?", "Refunds reduce spending in their category. If refunds exceed purchases for the year, the excess flows in from the left and reduces net expenses. A negative Ready to Assign total flows out on the right. Percentages require positive income."],
      ["Can I see each payee?", "Yes. Annual totals by payee appear on the left by default. Each payee’s refunds and reversals reduce its total. Negative totals appear on the right. If the income feed contains only the outgoing side of transfers, we exclude those outflows when that exactly matches YNAB’s monthly income. The annual breakdown explains any excluded transfers or remaining differences. Turn off Show payees to combine YNAB income into one flow."],
      ["Where are my changes saved?", "Your browser remembers the selected year and display options for this plan for up to 48 hours. It keeps exclusions and custom labels and amounts separately for each year for up to 48 hours. Payee, category and group renames apply across tools and years for this plan and stay in local storage until you restore them, clear saved data or disconnect. The demo keeps changes in memory. Nothing is written to YNAB."],
    ],
  },
} satisfies Record<Tool, { name: string; purpose: string; useFor: string; title: string; description: string; summary: string; access: string; heading: string; sections: string[][]; questions: string[][] }>;


export const toolIds = Object.keys(tools) as Tool[];
export const homeToolIds = toolIds.filter(id => id !== "income-breakdown");

export function isTool(value: unknown): value is Tool {
  return typeof value === "string" && Object.hasOwn(tools, value);
}
