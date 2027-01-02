import { displayRecords } from "./data";
import { renameTitle } from "../PlanNames";
import { downloadPNG } from "./download";
import { formatCompactMoney, formatMoney } from "../format";
import { flowNodes, ribbonPath } from "./flow";
import { spendingSVG } from "./png";
import { spendingCSV } from "./csv";
import { privateLabel } from "./privacy";
import { restoreView } from "./view";
import { chartSeries, annualItems, categoryShare, changesBetween, formatRate, spendingChange } from "./comparison";

export function mountDashboard(host, DATA, preferences = {}) {
  const lifecycle = new AbortController();
  let observer;
  let resizeFrame;
  let exportTask = 0;
  let comparisonFrom = preferences.view?.comparison?.from;
  let comparisonTo = preferences.view?.comparison?.to;
  const document = {
    getElementById: (id) => host.querySelector("#" + id),
    querySelectorAll: (selector) => host.querySelectorAll(selector),
    createElement: (tag) => window.document.createElement(tag),
    body: window.document.body,
    addEventListener: (type, handler) =>
      window.document.addEventListener(type, handler, {
        signal: lifecycle.signal,
      }),
  };

  ("use strict");

  const years = DATA.years;
  const rows = names => displayRecords(DATA.records, names).map((r, i) => ({
    ...r,
    sourceId: r.id || String(i),
    id: i,
  }));
  let records = rows(preferences.names);
  let groupNames = [...new Set(records.map((r) => r.group))];
  const palette = [
    "#007f86",
    "#b46b00",
    "#c3475c",
    "#6b56c5",
    "#397b42",
    "#1e73be",
    "#a44f86",
    "#77851c",
    "#007cb4",
    "#be6022",
    "#52677e",
    "#8e6643",
    "#7c6f95",
  ];
  const originalGroups = [...new Set(DATA.records.map(r => r.group))];
  const groupColors = originalGroups.map((g, i) => preferences.groupColors?.get(g) ?? palette[i % palette.length]);
  const colorMap = () => Object.fromEntries(groupNames.map((g, i) => [g, groupColors[i]]));
  let colors = colorMap();
  const $ = (id) => document.getElementById(id),
    esc = (s) =>
      String(s).replace(
        /[&<>"']/g,
        (c) =>
          ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;",
          })[c],
      );
  const { currency } = DATA;
  const separator = currency.decimal_separator;
  const money = (v) => formatMoney(v, currency);
  const compact = (v) => formatCompactMoney(v, currency);
  const delta = (cur, prev, present, previousPresent) =>
    spendingChange(cur, prev, present, previousPresent, separator);
  const clean = (s) => privateLabel(s, state.display === "percent");
  const chevron =
    '<svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><path d="m6 3 5 5-5 5"/></svg>';
  const months = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];
  const restored = restoreView(
    preferences.view,
    records.map((r) => r.sourceId),
    years,
  );
  let state = {
    level: restored.level,
    sortBySize: restored.sortBySize,
    display: restored.display,
    selected: new Set(
      records
        .filter((r) => restored.selectedIds.includes(r.sourceId))
        .map((r) => r.id),
    ),
    shownYears: new Set(restored.years),
  };
  const persist = () =>
    preferences.save?.({
      level: state.level,
      sortBySize: state.sortBySize,
      display: state.display,
      selectedIds: records
        .filter((r) => state.selected.has(r.id))
        .map((r) => r.sourceId),
      allCategories: state.selected.size === records.length,
      years: visibleYears(),
      availableYears: years,
      comparison: comparisonFrom && comparisonTo ? {
        from: comparisonFrom,
        to: comparisonTo,
      } : undefined,
    });
  function visibleYears() {
    return years.filter((y) => state.shownYears.has(y));
  }
  function displayItems() {
    const indices = visibleYears().map((y) => years.indexOf(y));
    return model().filter((r) => indices.some((i) => r.present[i]));
  }
  function bounds() {
    return [0, 11];
  }
  function baselineIndex() {
    return years.indexOf(
      visibleYears().find((year) => !DATA.partialYears.includes(year)),
    );
  }
  function indexedValue(item, i) {
    const base = baselineIndex();
    return base >= 0 &&
      item.present[i] &&
      item.present[base] &&
      item.values[base] > 0
      ? (item.values[i] / item.values[base]) * 100
      : null;
  }
  function totalText(item, i, small = false) {
    if (!item.present[i]) return "—";
    if (state.display === "percent") {
      const value = indexedValue(item, i);
      return value === null ? "—" : formatRate(value, separator) + "%";
    }
    return small ? compact(item.values[i]) : money(item.values[i]);
  }
  function categoryText(item, i, totals, small = false) {
    if (!item.present[i]) return "—";
    if (state.display === "percent") {
      const share = categoryShare(item, i, totals);
      return share === null ? "—" : formatRate(share, separator) + "%";
    }
    return small ? compact(item.values[i]) : money(item.values[i]);
  }
  function model() {
    return annualItems(records, years, state.selected, state.level);
  }

  function renameButton(kind, index) {
    return `<button class="rename" title="${renameTitle(kind)}" data-rename="${kind}" data-row="${index}"></button>`;
  }
  function buildFilters() {
    const query = $("search").value.toLocaleLowerCase();
    $("filters").innerHTML = groupNames
      .map((g) => {
        const children = records.filter((r) => r.group === g),
          matches = children.filter((r) =>
            (g + " " + r.name).toLocaleLowerCase().includes(query),
          );
        if (!matches.length) return "";
        const count = children.filter((r) => state.selected.has(r.id)).length;
        const gi = groupNames.indexOf(g);
        return `<div class="filter-group"><div class="group-heading"><label><input type="checkbox" data-group="${gi}" ${count === children.length ? "checked" : ""}><span class="swatch" style="background:${colors[g]}"></span><span class="group-name">${esc(clean(g))}</span><span class="group-count" data-count="${gi}">${count}/${children.length}</span></label>${renameButton("group", children[0].id)}<button class="expand" aria-label="Show or hide categories in ${esc(clean(g))}" aria-expanded="${query ? "true" : "false"}" data-expand="${gi}">${chevron}</button></div><div class="children" id="children-${gi}" ${query ? "" : "hidden"}>${matches.map((r) => `<div class="filter-row"><label class="child"><input type="checkbox" data-category="${r.id}" ${state.selected.has(r.id) ? "checked" : ""}><span>${esc(clean(r.name))}</span></label>${renameButton("category", r.id)}</div>`).join("")}</div></div>`;
      })
      .join("");
    syncFilters();
  }
  function syncFilters() {
    document.querySelectorAll("[data-category]").forEach((e) => {
      e.checked = state.selected.has(+e.dataset.category);
      if (e.nextElementSibling)
        e.nextElementSibling.textContent = clean(
          records[+e.dataset.category].name,
        );
    });
    document.querySelectorAll("[data-group]").forEach((e) => {
      const rs = records.filter(
          (r) => r.group === groupNames[+e.dataset.group],
        ),
        n = rs.filter((r) => state.selected.has(r.id)).length;
      e.checked = n === rs.length;
      e.indeterminate = n > 0 && n < rs.length;
      const name = clean(groupNames[+e.dataset.group]),
        heading = e.closest(".group-heading");
      heading.querySelector(".group-name").textContent = name;
      heading
        .querySelector("[data-expand]")
        .setAttribute("aria-label", `Show or hide categories in ${name}`);
      e.setAttribute(
        "aria-label",
        `${name}: ${n} of ${rs.length} categories selected`,
      );
    });
    document.querySelectorAll("[data-count]").forEach((e) => {
      const rs = records.filter(
        (r) => r.group === groupNames[+e.dataset.count],
      );
      e.textContent =
        rs.filter((r) => state.selected.has(r.id)).length + "/" + rs.length;
    });
    document.querySelectorAll("[data-rename]").forEach(button => {
      const row = records[+button.dataset.row];
      const kind = button.dataset.rename;
      button.setAttribute("aria-label", renameTitle(kind) + " " + clean(kind === "group" ? row.group : row.name));
    });
    $("selection-count").textContent =
      state.selected.size + "/" + records.length;
  }
  function controls() {
    $("sort-by-size").checked = state.sortBySize;
    for (const display of ["amounts", "percent"]) {
      $(display).classList.toggle("active", state.display === display);
      $(display).setAttribute("aria-pressed", state.display === display);
    }
    for (const level of ["groups", "categories"]) {
      $(level).classList.toggle("active", state.level === level);
      $(level).setAttribute("aria-pressed", state.level === level);
    }
    document
      .querySelectorAll("[data-year]")
      .forEach((e) => (e.checked = state.shownYears.has(+e.dataset.year)));
  }
  function render(changed = false) {
    exportTask++;
    $("export-png").textContent = "Export PNG";
    controls();
    syncFilters();
    const items = displayItems();
    const series = chartSeries(items, years, visibleYears());
    const { shown, totals } = series;
    const [a, b] = bounds(),
      periodLabel = months[a] + "–" + months[b],
      width = $("chart-scroll").clientWidth || 1120,
      maxColumns = Math.max(1, Math.floor(width / 112)),
      rows = Math.max(1, Math.ceil(years.length / maxColumns)),
      columns = Math.max(1, Math.ceil(years.length / rows)),
      compactTotals = width / columns < 200;
    $("cards").style.gridTemplateColumns = `repeat(${columns}, minmax(0,1fr))`;
    const total = { values: totals, present: years.map(() => true) };
    for (const [i, year] of years.entries()) {
      const card = $("cards").children[i],
        amount = card.querySelector(".amount"),
        change = card.querySelector(".delta"),
        j = shown.indexOf(year),
        previous = shown[j - 1];
      card.style.gridColumn = i === years.length - 1 && years.length % columns === 1 ? "1 / -1" : "";
      amount.textContent = j < 0 ? "—" : totalText(total, i, compactTotals);
      amount.title = j < 0 ? "" : totalText(total, i);
      if (j > 0) {
        const d = delta(totals[i], totals[years.indexOf(previous)]);
        change.innerHTML = `<span class="${d.cls}">${esc(d.text)}</span><span>vs ${previous}${year - previous > 1 ? " (" + (year - previous) + " years)" : ""}</span>`;
      } else {
        change.textContent = j < 0 ? "Excluded" : state.display === "percent" && i === baselineIndex() && totals[i] > 0 ? "Baseline" : "First selected year";
      }
    }
    const partial = shown.filter(y => DATA.partialYears.includes(y));
    const selected = shown.length === 1 ? "1 year" : shown.length + " years";
    $("selected-years").textContent = (shown.length ? selected : "No years selected") +
      (partial.length ? " · " + partial.join(", ") + " partial" : "");
    $("notice").hidden = !shown.length;
    $("notice").textContent = shown.some((y) => DATA.partialYears.includes(y))
      ? "The current year is partial. January–December is used without extrapolation."
      : `Comparing ${periodLabel} in each selected year.`;
    const base = baselineIndex();
    $("baseline-note").hidden = state.display !== "percent";
    $("baseline-note").textContent =
      base < 0 ? "Select a complete year to use as the 100% baseline."
        : totals[base] > 0 ? `Year totals: ${years[base]} = 100%`
        : "The first complete year needs positive net spending to serve as a baseline.";
    const collapsed = !$("cards").offsetHeight;
    renderChart(series, !collapsed && columns === years.length && shown.length === years.length, collapsed);
    renderComparison(items, totals);
    $("download").disabled = !shown.length;
    $("export-png").disabled = !$("chart").querySelector("svg");
    if (changed) persist();
  }

  function renderComparison(items, totals) {
    const shown = visibleYears();
    const ready = shown.length >= 2 && items.length > 0;
    $("comparison-content").hidden = !ready;
    $("comparison-empty").hidden = ready;
    $("comparison-empty").textContent = shown.length < 2
      ? "Select at least two years to compare spending."
      : "Select categories to compare spending.";
    for (const id of ["comparison-from", "comparison-to"])
      $(id).disabled = !ready;
    if (!ready) {
      for (const id of ["comparison-rows", "comparison-totals", "comparison-caption"])
        $(id).textContent = "";
      return;
    }
    if (!shown.includes(comparisonFrom) || !shown.includes(comparisonTo) || comparisonFrom >= comparisonTo) {
      comparisonFrom = shown.at(-2);
      comparisonTo = shown.at(-1);
    }
    const option = (year, selected) => `<option value="${year}" ${year === selected ? "selected" : ""}>${year}${DATA.partialYears.includes(year) ? " (partial)" : ""}</option>`;
    $("comparison-from").innerHTML = shown.slice(0, -1).map((year) => option(year, comparisonFrom)).join("");
    $("comparison-to").innerHTML = shown.filter((year) => year > comparisonFrom).map((year) => option(year, comparisonTo)).join("");
    const previous = years.indexOf(comparisonFrom), current = years.indexOf(comparisonTo);
    const percent = state.display === "percent";
    const changes = changesBetween(items, totals, previous, current, separator);
    const value = (change) => percent ? change.shareDifference : change.difference;
    const ranked = [...changes].sort((a, b) => {
      const av = value(a), bv = value(b);
      return av === null ? (bv === null ? 0 : 1) : bv === null ? -1 : Math.abs(bv) - Math.abs(av);
    });
    const signed = (amount) => {
      if (amount === null) return "—";
      if (!percent) return `${amount > 0 ? "+" : ""}${money(amount)}`;
      const rounded = Math.round(amount * 10) / 10;
      return `${rounded > 0 ? "+" : ""}${formatRate(rounded, separator)} pp`;
    };
    const direction = (amount) => amount > 0 ? "rise" : amount < 0 ? "fall" : "";
    const name = (item) => `${esc(clean(item.name))}${state.level === "categories" ? `<span class="row-group">${esc(clean(item.group))}</span>` : ""}`;
    const overall = delta(totals[current], totals[previous]);
    const period = `${comparisonTo} vs ${comparisonFrom}${comparisonTo - comparisonFrom > 1 ? ` (${comparisonTo - comparisonFrom} years)` : ""}`;
    $("comparison-caption").textContent = `${state.level === "groups" ? "Category groups" : "Categories"}, ${period}. ${percent ? "Shares of selected spending; changes in percentage points." : `Net spending in ${currency.iso_code}.`}`;
    $("comparison-name-heading").textContent = state.level === "groups" ? "Group" : "Category";
    $("comparison-from-heading").textContent = String(comparisonFrom);
    $("comparison-to-heading").textContent = String(comparisonTo);
    $("comparison-change-heading").textContent = percent ? "Share change" : "Spending change";
    const changeLabel = percent ? "Share change" : "Spending change";
    $("comparison-rows").innerHTML = ranked.map((change) => `<tr role="row"><th scope="row">${name(change.item)}</th><td role="cell" data-label="${comparisonFrom}">${esc(categoryText(change.item, previous, totals))}</td><td role="cell" data-label="${comparisonTo}">${esc(categoryText(change.item, current, totals))}</td><td role="cell" data-label="${changeLabel}" class="${direction(value(change))}">${esc(signed(value(change)))}${percent ? "" : `<span class="change-amount">${esc(change.text)}</span>`}</td></tr>`).join("");
    const total = { values: totals, present: years.map(() => true) };
    $("comparison-totals").innerHTML = `<tr role="row"><th scope="row">${percent ? "Year total" : "Selected spending"}</th><td role="cell" data-label="${comparisonFrom}">${esc(totalText(total, previous))}</td><td role="cell" data-label="${comparisonTo}">${esc(totalText(total, current))}</td><td role="cell" data-label="${percent ? "Total growth" : changeLabel}" class="${overall.cls}">${esc(percent ? overall.text : signed(overall.difference))}<span class="change-amount">${percent ? "Total growth" : esc(overall.text)}</span></td></tr>`;
  }

  function renderChart({ shown, indices, active, totals }, alignedYears, collapsed) {
    $("chart-panel").classList.remove("has-hover");
    hideTooltip();
    if (!shown.length || !active.length) {
      $("chart-workspace").style.minWidth = "0";
      $("chart").style.minWidth = "0";
      $("chart").innerHTML =
        `<div class="empty">${!shown.length ? "Select at least one year above to display spending." : "No net spending to display. Choose categories in the filters."}</div>`;
      return;
    }
    const W = Math.max($("chart-scroll").clientWidth || 1120, shown.length * 84),
      column = W / shown.length,
      dense = column < 170,
      tight = column < 95,
      textOffset = tight ? 9 : dense ? 13 : 21,
      pad = tight ? 6 : dense ? 12 : 28,
      H = Math.max(400, active.length * 50 + 46),
      top = alignedYears ? 20 : collapsed && state.display === "amounts" ? 51 : 38,
      gap = 4,
      labelSpacing = 34,
      nodeWidth = tight ? 4 : 6,
      xs = shown.map((_, i) => pad + i * column);
    $("chart-workspace").style.minWidth = "0";
    $("chart").style.minWidth = "0";
    $("chart").classList.toggle("chart-dense", dense);
    $("chart").classList.toggle("chart-tight", tight);
    $("chart").classList.toggle("chart-ranked", state.sortBySize);
    const nodes = flowNodes(
      active, indices, top + labelSpacing / 2, labelSpacing + gap,
      H - top - 32 - labelSpacing * active.length - gap * (active.length - 1),
      state.sortBySize,
    );

    let svg = `<svg style="min-width:${shown.length * 84}px" viewBox="0 0 ${W} ${H}" role="img" aria-label="Sankey comparison of selected ${state.level === "groups" ? "category groups" : "categories"} across ${shown.join(", ")}. ${state.sortBySize ? "Sorted by spending within each year. " : ""}${state.display === "percent" ? "Category values are percentages of each year’s selected total." : `Amounts in ${esc(currency.iso_code)}.`}">`;
    if (!alignedYears)
      shown.forEach((y, k) => {
        svg += `<text class="year-heading" x="${xs[k]}" y="17">${y}</text>`;
        if (collapsed && state.display === "amounts") {
          svg += `<text class="year-total" x="${xs[k]}" y="35">${esc(compact(totals[indices[k]]))}</text>`;
        }
      });
    for (let k = 0; k < shown.length - 1; k++)
      active.forEach((r, j) => {
        const a = nodes[k][j],
          b = nodes[k + 1][j],
          x1 = xs[k] + nodeWidth,
          x2 = xs[k + 1];
        if (!a.h && !b.h) return;
        svg += `<path class="ribbon" data-item="${j}" fill="${colors[r.group]}" d="${ribbonPath(a, b, x1, x2)}"/>`;
      });
    shown.forEach((year, k) => {
      // Follow the visible order for keyboard focus while preserving data-item IDs.
      const order = active.map((_, j) => j);
      if (state.sortBySize) order.sort((a, b) => nodes[k][a].y - nodes[k][b].y);
      const showName = k === 0 || state.sortBySize;
      order.forEach((j) => {
        const r = active[j],
          i = indices[k],
          n = nodes[k][j],
          x = xs[k],
          name = clean(r.name),
          limit = Math.max(
            3,
            Math.min(
              30,
              Math.floor((column - textOffset - 8) / (tight ? 5.3 : dense ? 5.9 : 6.7)),
            ),
          ),
          letters = [
            ...new Intl.Segmenter("en", { granularity: "grapheme" }).segment(
              name,
            ),
          ].map((s) => s.segment),
          short =
            letters.length > limit
              ? letters.slice(0, limit - 1).join("") + "…"
              : name,
          amount = categoryText(r, i, totals),
          labelAmount = categoryText(r, i, totals, tight);
        svg += `<g class="node" tabindex="0" data-item="${j}" role="img" aria-label="${esc(clean(r.name))}, ${year}: ${esc(amount)}"><title>${esc(clean(r.name))} — ${year}: ${esc(amount)}</title>${n.h ? `<rect x="${x}" y="${n.y}" width="${nodeWidth}" height="${n.h}" rx="1" fill="${colors[r.group]}"/>` : ""}${showName ? `<text class="category-name" x="${x + textOffset}" y="${n.center - 1}">${esc(short)}</text>` : ""}<text class="value" x="${x + textOffset}" y="${n.center + (showName ? 13 : 4)}">${esc(labelAmount)}</text></g>`;
      });
    });
    svg += "</svg>";
    $("chart").innerHTML = svg;
    const highlight = (j, event) => {
      const r = active[j];
      $("chart-panel").classList.add("has-hover");
      $("chart")
        .querySelectorAll("[data-item]")
        .forEach((e) =>
          e.classList.toggle("highlight", e.dataset.item === String(j)),
        );
      $("tooltip").innerHTML =
        `<strong>${esc(clean(r.name))}</strong>${state.level === "categories" ? `<small>${esc(clean(r.group))}</small>` : ""}<table><thead><tr><th>Year</th><th>${state.display === "percent" ? "% of year total" : "Net spending"}</th><th>Change</th></tr></thead><tbody>${shown
          .map((y, k) => {
            const i = indices[k],
              p = indices[k - 1];
            return `<tr><td>${y}</td><td>${esc(categoryText(r, i, totals))}</td><td class="tooltip-change">${k ? esc(delta(r.values[i], r.values[p], r.present[i], r.present[p]).text) : "—"}</td></tr>`;
          })
          .join("")}</tbody></table>`;
      $("tooltip").style.display = "block";
      positionTooltip(event);
    };
    $("chart")
      .querySelectorAll("[data-item]")
      .forEach((e) => {
        e.addEventListener("pointerenter", (ev) =>
          highlight(+e.dataset.item, ev),
        );
        e.addEventListener("pointermove", positionTooltip);
        e.addEventListener("pointerleave", hideHighlight);
        if (e.classList.contains("node")) {
          e.addEventListener("focus", (ev) => {
            e.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
            highlight(+e.dataset.item, ev);
          });
          e.addEventListener("blur", hideHighlight);
        }
      });
  }

  function positionTooltip(ev) {
    const box = ev.currentTarget?.getBoundingClientRect(),
      t = $("tooltip"),
      x = ev.clientX || box?.left || 20,
      y = ev.clientY || box?.top || 20;
    t.style.left =
      Math.max(8, Math.min(x + 15, innerWidth - t.offsetWidth - 12)) + "px";
    t.style.top =
      Math.max(8, Math.min(y + 15, innerHeight - t.offsetHeight - 12)) + "px";
  }
  function hideTooltip() {
    $("tooltip").style.display = "none";
    $("tooltip").innerHTML = "";
  }
  function hideHighlight() {
    $("chart-panel").classList.remove("has-hover");
    hideTooltip();
  }
  function pngSVG() {
    const { shown, indices, active, totals } = chartSeries(displayItems(), years, visibleYears());
    if (!active.length) return null;
    const total = { values: totals, present: years.map(() => true) };
    return spendingSVG({
      level: state.level,
      sortBySize: state.sortBySize,
      decimalSeparator: separator,
      currency: state.display === "amounts" ? currency.iso_code : null,
      columns: shown.map((year, k) => ({
        year,
        index: indices[k],
        partial: DATA.partialYears.includes(year),
        total: totals[indices[k]],
        label: totalText(total, indices[k]),
      })),
      items: active,
      colors,
      format: (item, i) => categoryText(item, i, totals),
    });
  }
  async function exportPNG() {
    const task = ++exportTask;
    const button = $("export-png"),
      status = $("export-status"),
      shown = visibleYears(),
      [a, b] = bounds(),
      filename = `spending-${state.level}-${state.display}-${months[a]}-${months[b]}-${shown.join("-")}.png`;
    button.disabled = true;
    button.textContent = "Exporting…";
    status.hidden = true;
    try {
      const svg = pngSVG();
      if (!svg) return;
      await downloadPNG(svg, filename, () => lifecycle.signal.aborted || task !== exportTask);
    } catch (error) {
      if (lifecycle.signal.aborted || task !== exportTask) return;
      status.textContent = error.message;
      status.hidden = false;
    } finally {
      if (!lifecycle.signal.aborted && task === exportTask) {
        button.textContent = "Export PNG";
        button.disabled = !$("chart").querySelector("svg");
      }
    }
  }
  function exportCSV() {
    const shown = visibleYears();
    if (!shown.length) return;
    const [a, b] = bounds();
    const items = displayItems();
    const csv = spendingCSV({
      years, shown, items, partialYears: DATA.partialYears,
      totals: chartSeries(items, years, visibleYears()).totals, percent: state.display === "percent",
      currency, comparisonFrom, comparisonTo,
    });
    const url = URL.createObjectURL(
        new Blob([csv], { type: "text/csv;charset=utf-8" }),
      ),
      aTag = document.createElement("a");
    aTag.href = url;
    aTag.download =
      "spending-" +
      state.level +
      "-" +
      state.display +
      "-" +
      months[a] +
      "-" +
      months[b] +
      "-" +
      shown.join("-") +
      ".csv";
    aTag.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  $("filters").addEventListener("change", (ev) => {
    const e = ev.target;
    if (e.dataset.category !== undefined) {
      const id = +e.dataset.category;
      e.checked ? state.selected.add(id) : state.selected.delete(id);
    }
    if (e.dataset.group !== undefined)
      records
        .filter((r) => r.group === groupNames[+e.dataset.group])
        .forEach((r) =>
          e.checked ? state.selected.add(r.id) : state.selected.delete(r.id),
        );
    render(true);
  });
  $("clear-names").onclick = preferences.clear;
  $("clear-names").hidden = !Object.keys(preferences.names).length;
  $("filters").addEventListener("click", (ev) => {
    const button = ev.target.closest("[data-rename]");
    if (button) {
      const row = records[+button.dataset.row];
      const original = DATA.records[row.id];
      const kind = button.dataset.rename;
      const group = kind === "group";
      const id = group ? original.groupId || original.group : original.id;
      const source = group ? original.originalGroup ?? original.group : original.name;
      preferences.edit({ kind, id, original: clean(source), name: clean(preferences.names[kind + ":" + id] || source) });
      return;
    }
    const b = ev.target.closest("[data-expand]");
    if (!b) return;
    const d = $("children-" + b.dataset.expand);
    d.hidden = !d.hidden;
    b.setAttribute("aria-expanded", !d.hidden);
    b.innerHTML = chevron;
  });
  $("search").addEventListener("input", buildFilters);
  for (const l of ["groups", "categories"])
    $(l).onclick = () => {
      state.level = l;
      render(true);
    };
  $("sort-by-size").onchange = (event) => {
    state.sortBySize = event.target.checked;
    render(true);
  };
  $("all").onclick = () => {
    state.selected = new Set(records.map((r) => r.id));
    render(true);
  };
  $("none").onclick = () => {
    state.selected.clear();
    render(true);
  };
  $("reset").onclick = () => {
    comparisonFrom = comparisonTo = undefined;
    state = {
      level: "groups",
      sortBySize: false,
      display: state.display,
      selected: new Set(records.map((r) => r.id)),
      shownYears: new Set(years),
    };
    $("search").value = "";
    buildFilters();
    render(true);
  };
  const exportToggle = $("export-toggle");
  function closeExports(restoreFocus = false) {
    if (exportToggle.getAttribute("aria-expanded") !== "true") return;
    exportToggle.setAttribute("aria-expanded", "false");
    if (restoreFocus) exportToggle.focus();
  }
  exportToggle.onclick = () => {
    exportToggle.setAttribute("aria-expanded", String(exportToggle.getAttribute("aria-expanded") !== "true"));
  };
  document.addEventListener("click", event => {
    if (!exportToggle.parentElement.contains(event.target)) closeExports();
  });
  document.addEventListener("focusin", event => {
    if (!exportToggle.parentElement.contains(event.target)) closeExports();
  });
  $("download").onclick = () => { closeExports(true); exportCSV(); };
  $("export-png").onclick = () => { closeExports(true); exportPNG(); };
  $("year-toggle").onclick = () => {
    const open = $("year-toggle").getAttribute("aria-expanded") !== "true";
    $("year-toggle").setAttribute("aria-expanded", String(open));
    $("edit-years").textContent = open ? "Done" : "Edit years";
    render();
  };
  $("comparison-from").onchange = (event) => {
    comparisonFrom = Number(event.target.value);
    if (comparisonFrom >= comparisonTo)
      comparisonTo = visibleYears().find((year) => year > comparisonFrom);
    render(true);
  };
  $("comparison-to").onchange = (event) => {
    comparisonTo = Number(event.target.value);
    render(true);
  };
  for (const display of ["amounts", "percent"])
    $(display).onclick = () => {
      state.display = display;
      render(true);
    };
  $("chart").addEventListener("scroll", hideHighlight);
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") { hideHighlight(); closeExports(true); }
  });
  $("cards").innerHTML = years
    .map(
      (y) =>
        `<label class="year-card"><span class="card-year"><input type="checkbox" data-year="${y}" aria-label="Display ${y}" aria-describedby="year-total-${y} year-change-${y}${DATA.partialYears.includes(y) ? " year-partial-" + y : ""}"><span>${y}</span>${DATA.partialYears.includes(y) ? `<span class="partial" id="year-partial-${y}" title="Current year. Partial data is used.">Partial</span>` : ""}</span><span class="amount" id="year-total-${y}"></span><span class="delta" id="year-change-${y}"></span></label>`,
    )
    .join("");
  $("cards").addEventListener("change", (ev) => {
    const e = ev.target;
    if (e.dataset.year === undefined) return;
    const y = +e.dataset.year;
    e.checked ? state.shownYears.add(y) : state.shownYears.delete(y);
    $("chart").scrollLeft = 0;
    render(true);
  });

  $("mobile-filters").onclick = () => {
    const open = host.classList.toggle("filters-open");
    $("mobile-filters").setAttribute("aria-expanded", String(open));
  };
  if (typeof ResizeObserver !== "undefined") {
    let lastWidth = Math.round($("chart-scroll").clientWidth);
    observer = new ResizeObserver((entries) => {
      const width = Math.round(entries[0].contentRect.width);
      if (width !== lastWidth) {
        lastWidth = width;
        cancelAnimationFrame(resizeFrame);
        resizeFrame = requestAnimationFrame(() => render());
      }
    });
    observer.observe($("chart-scroll"));
  }
  try {
    buildFilters();
    render();
  } catch (error) {
    lifecycle.abort();
    observer?.disconnect();
    cancelAnimationFrame(resizeFrame);
    throw error;
  }

  return {
    setNames(names) {
      if (preferences.names === names) return;
      preferences.names = names;
      records = rows(names);
      groupNames = [...new Set(records.map(r => r.group))];
      colors = colorMap();
      $("clear-names").hidden = !Object.keys(names).length;
      // Preserve expanded groups, selection, scroll and comparison controls.
      if ($("search").value) buildFilters();
      render();
    },
    destroy() {
      lifecycle.abort();
      observer?.disconnect();
      cancelAnimationFrame(resizeFrame);
      host.innerHTML = "";
    },
  };
}
