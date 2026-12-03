"use strict";

(() => {
  const icons = {
    logo: '<path d="M4 14h4l3-8 4 12 2-5h3"/><path d="M4 20h16" opacity=".55"/>',
    dashboard: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    arrows: '<path d="M4 7h16m-5-4 5 4-5 4M20 17H4m5-4-5 4 5 4"/>',
    calculator: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 11h1m6 0h1m-8 4h1m6 0h1m-8 3h1m6 0h1"/>',
    report: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8m-8 4h8"/>',
    store: '<path d="M4 10v10h16V10M3 10l2-6h14l2 6a2 2 0 0 1-4 0 2 2 0 0 1-4 0 2 2 0 0 1-4 0 2 2 0 0 1-4 0 2 2 0 0 1-2 0Zm7 10v-5h4v5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',
    lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    sale: '<path d="M4 7h16l-1.5 8h-12L4 7Zm0 0L3 4H1m7 15h.01m9 0h.01"/><circle cx="8" cy="19" r="1"/><circle cx="17" cy="19" r="1"/>',
    package: '<path d="m3 6 9-4 9 4v12l-9 4-9-4V6Zm0 0 9 4 9-4m-9 4v12M7.5 4l9 4"/>',
    expense: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Zm3 5h6m-6 4h6"/>',
    profit: '<path d="M3 4v16h18M7 15l4-5 4 3 5-6m-5 0h5v5"/>',
    search: '<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 4 4"/>',
    edit: '<path d="m14 5 5 5M4 20l5-1L20 8a2 2 0 0 0-5-5L4 14l-1 6Z"/>',
    delete: '<path d="M3 6h18M9 6V3h6v3m4 0-1 14H6L5 6m5 4v6m4-6v6"/>',
    download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>'
  };

  const pages = {
    dashboard: ["Dashboard", "See how your shop is doing at a glance."],
    transactions: ["Transactions", "Record and manage your sales and expenses."],
    calculator: ["Profit Calculator", "Check what you’ll earn on a sale before you record it."],
    summary: ["Income Summary", "Review what came in, what went out, and what you earned."]
  };
  const periods = { 7: "Last 7 days", 30: "Last 30 days", month: "This month", "last-month": "Last month", all: "All time" };
  const storageKey = "vape-tracker-ledger-v1";
  const quantityLimit = 10_000;
  const moneyLimit = 1_000_000;
  const byId = id => document.getElementById(id);
  const { money, percent } = Ledger;
  const content = byId("page-content");
  const saleDialog = byId("transaction-dialog");
  const saleForm = byId("transaction-form");
  const confirmDialog = byId("delete-dialog");
  const calculator = { quantity: "1", unitPrice: "", unitCost: "", fees: "" };

  let page = "dashboard";
  let range = "7";
  let query = "";
  let typeFilter = "all";
  let ledger;
  let draft;
  let deleteId;
  let chartObserver;
  let toastTimer;
  let storing = false;

  function escape(value) {
    return String(value).replace(/[&<>"']/g, character => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[character]);
  }

  function hydrateIcons(scope) {
    scope.querySelectorAll("[data-icon]").forEach(element => {
      const icon = icons[element.dataset.icon];
      if (icon && !element.firstElementChild) {
        element.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${icon}</svg>`;
      }
    });
  }

  function icon(name) {
    return `<span data-icon="${name}"></span>`;
  }

  function readLedger() {
    const value = JSON.parse(localStorage.getItem(storageKey));
    if (value !== null && !Array.isArray(value.records)) throw new Error("Invalid ledger");
    return value;
  }

  function loadLedger() {
    const banner = byId("storage-banner");
    try {
      ledger = readLedger();
      banner.hidden = true;
    } catch {
      banner.textContent = "Saved records couldn’t be read. Check that this browser allows local storage.";
      banner.hidden = false;
    }
  }

  async function updateRecords(change) {
    const update = () => {
      const latest = readLedger();
      const next = { records: change(latest?.records ?? []) };
      localStorage.setItem(storageKey, JSON.stringify(next));
      ledger = next;
      byId("storage-banner").hidden = true;
    };
    if (navigator.locks) {
      await navigator.locks.request(storageKey, update);
    } else {
      update();
    }
  }

  function flash(message) {
    const toast = byId("toast");
    toast.textContent = message;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.hidden = true; }, 4200);
  }

  function records() {
    return ledger === null ? Ledger.sampleRecords() : ledger?.records ?? [];
  }

  function selectedPeriod() {
    const all = records();
    const dates = Ledger.bounds(range, all);
    return { dates, entries: Ledger.inRange(all, dates) };
  }

  function displayRange({ start, end }) {
    if (start === end) return Ledger.prettyDate(end);
    return `${Ledger.prettyDate(start, start.slice(0, 4) === end.slice(0, 4))} – ${Ledger.prettyDate(end)}`;
  }

  function rangeSelector() {
    const options = ["7", "30", "month", "last-month", "all"].map(key =>
      `<option value="${key}" ${key === range ? "selected" : ""}>${periods[key]}</option>`
    ).join("");
    return `<label class="range-control">${icon("calendar")}<select aria-label="Date range" id="range-select">${options}</select></label>`;
  }

  function action(label, name, graphic, style = "secondary") {
    return `<button type="button" class="button ${style}" data-action="${name}">${icon(graphic)}${label}</button>`;
  }

  function tone(value) {
    if (value > 0) return "positive";
    if (value < 0) return "negative";
    return "";
  }

  function metric(name, value, graphic, note, style = "") {
    return `<article class="metric ${style}">
      <span class="metric-icon">${icon(graphic)}</span>
      <p class="metric-label">${name}</p><p class="metric-value">${value}</p>
      <p class="metric-note">${note}</p>
    </article>`;
  }

  function saleCount(count) {
    return `${count} ${count === 1 ? "sale" : "sales"}`;
  }

  function metrics(total) {
    return `<section class="metrics" aria-label="Financial totals">
      ${metric("Sales income", money(total.income), "sale", saleCount(total.sales))}
      ${metric("Product costs", money(total.productCost), "package", "Cost of items sold", "blue")}
      ${metric("Expenses", money(total.expenses), "expense", "Operating expenses and sale fees", "amber")}
      ${metric("Net profit", money(total.net), "profit", total.margin === null ? "After costs and expenses" : `${percent(total.margin)} net margin`, "featured")}
    </section>`;
  }

  function line(label, value, style = "", valueStyle = "") {
    return `<div class="${style}"><dt>${label}</dt><dd class="${valueStyle}">${value}</dd></div>`;
  }

  function breakdown(total, detail = false) {
    return `<dl class="breakdown">
      ${line("Sales income", money(total.income))}
      ${line("Product costs", money(-total.productCost))}
      ${detail ? line("Gross profit", money(total.income - total.productCost), "total") : ""}
      ${line("Expenses", money(-total.expenses))}
      ${line("Net profit", money(total.net), "total", tone(total.net))}
    </dl>
    <div class="margin-note">
      <span>Net profit margin <strong>${percent(total.margin)}</strong></span>
      <span class="margin-track" aria-hidden="true"><span class="margin-fill" style="width:${Math.max(0, Math.min(1, total.margin ?? 0)) * 100}%"></span></span>
    </div>`;
  }

  function sorted(entries) {
    return entries.slice().reverse().sort((first, second) => second.date.localeCompare(first.date));
  }

  function emptyTable(filtered) {
    if (filtered) return '<div class="empty"><strong>No matching transactions</strong><p>Try another search, type, or date range.</p></div>';
    return `<div class="empty"><strong>No transactions in this period</strong><p>Choose a different date range or record a sale or expense.</p>${action("New sale", "sale", "plus", "primary")}</div>`;
  }

  function transactionTable(entries, full = false) {
    if (!entries.length) return emptyTable(full && (query !== "" || typeFilter !== "all"));
    const showActions = full && ledger !== null;
    const rows = entries.map(record => {
      const expense = record.type === "expense";
      const label = expense ? "Expense" : "Sale";
      const amounts = Ledger.recordAmounts(record);
      const cash = expense ? -record.amount : amounts.income;
      return `<tr>
        <td><div class="name-cell">
          <span class="transaction-icon ${record.type}">${icon(record.type)}</span>
          <div><strong title="${escape(record.name)}">${escape(record.name)}</strong>
          ${expense ? "" : `<small>${record.quantity} ${record.quantity === 1 ? "unit" : "units"}</small>`}</div>
        </div></td>
        <td>${Ledger.prettyDate(record.date)}</td>
        <td><span class="pill ${record.type}">${label}</span></td>
        <td class="number">${money(cash)}</td>
        <td class="number ${tone(amounts.net)}">${money(amounts.net)}</td>
        ${showActions ? `<td class="row-actions">
          <button type="button" class="icon-button" data-action="edit" data-id="${escape(record.id)}" aria-label="Edit ${escape(record.name)}" title="Edit">${icon("edit")}</button>
          <button type="button" class="icon-button delete" data-action="delete" data-id="${escape(record.id)}" aria-label="Delete ${escape(record.name)}" title="Delete">${icon("delete")}</button>
        </td>` : ""}
      </tr>`;
    }).join("");
    return `<div class="table-scroll" role="region" aria-label="Transaction table" tabindex="0"><table>
      <thead><tr><th scope="col">Description</th><th scope="col">Date</th><th scope="col">Type</th><th scope="col" class="number">Amount</th><th scope="col" class="number">Profit impact</th>${showActions ? '<th scope="col" class="number">Actions</th>' : ""}</tr></thead>
      <tbody>${rows}</tbody>
    </table></div>`;
  }

  function dashboard(period) {
    const total = Ledger.totals(period.entries);
    content.innerHTML = `${metrics(total)}
      <div class="dashboard-grid">
        <section class="panel">
          <div class="panel-header chart-heading">
            <div><h2>Income and costs</h2><p>${displayRange(period.dates)}</p></div>
            <div class="chart-legend"><span><i class="key"></i>Income</span><span><i class="key costs"></i>Costs</span></div>
          </div>
          <div class="chart">${period.entries.length
            ? '<canvas id="income-chart" role="img"></canvas>'
            : '<div class="chart-empty">Record a transaction to see your income and costs here.</div>'}</div>
        </section>
        <section class="panel">
          <div class="panel-header"><div><h2>Profit breakdown</h2><p>Income after costs and expenses</p></div></div>
          <div class="panel-content">${breakdown(total)}</div>
        </section>
      </div>
      <section class="panel">
        <div class="panel-header"><div><h2>Recent transactions</h2><p>Latest activity in the selected period</p></div><a class="button secondary small" href="#transactions">View all</a></div>
        ${transactionTable(sorted(period.entries).slice(0, 5))}
      </section>`;
    const chart = byId("income-chart");
    if (chart) {
      const resize = () => drawChart(chart, period);
      resize();
      chartObserver = new ResizeObserver(resize);
      chartObserver.observe(chart);
    }
  }

  function drawChart(chart, period) {
    const width = chart.clientWidth;
    const height = chart.clientHeight;
    if (!width || !height) return;
    const density = window.devicePixelRatio || 1;
    chart.width = Math.round(width * density);
    chart.height = Math.round(height * density);
    const context = chart.getContext("2d");
    if (!context) return;
    context.scale(density, density);
    const groups = Ledger.buckets(period.entries, period.dates, width < 340 ? 5 : 7);
    chart.setAttribute("aria-label", groups.map(group =>
      `${displayRange(group)}: income ${money(group.income)}, costs ${money(group.costs)}`
    ).join(". "));
    const peak = Math.max(100, ...groups.map(group => Math.max(group.income, group.costs))) / 100;
    const step = Math.pow(10, Math.floor(Math.log10(peak / 4)));
    const tick = Math.ceil(peak / (4 * step)) * step;
    const compact = new Intl.NumberFormat("en-PH", { notation: "compact", maximumFractionDigits: 1 });
    const base = height - 25;
    const top = 10;
    const chartHeight = base - top;
    const left = 48;
    const right = width - 7;
    const slot = (right - left) / groups.length;
    const barWidth = Math.max(3, Math.min(28, (slot - 9) / 3));
    context.font = '12px "Segoe UI", sans-serif';
    context.textBaseline = "middle";
    for (let level = 0; level <= 4; level += 1) {
      const y = Math.round(base - level * chartHeight / 4) + 0.5;
      context.strokeStyle = "#2c2f40";
      context.beginPath();
      context.moveTo(left, y);
      context.lineTo(right, y);
      context.stroke();
      context.fillStyle = "#a7a9bd";
      context.fillText(`₱${compact.format(level * tick)}`, 0, y);
    }
    const gradient = context.createLinearGradient(0, top, 0, base);
    gradient.addColorStop(0, "#b597ff");
    gradient.addColorStop(1, "#7759eb");
    function bar(x, amount, color) {
      if (!amount) return;
      const size = Math.max(2, amount / (tick * 400) * chartHeight);
      context.fillStyle = color;
      context.beginPath();
      context.roundRect(x, base - size, barWidth, size, [3, 3, 0, 0]);
      context.fill();
    }
    context.textAlign = "center";
    groups.forEach((group, index) => {
      const center = left + slot * (index + 0.5);
      bar(center - barWidth - 2, group.income, gradient);
      bar(center + 2, group.costs, "#545d86");
      context.fillStyle = "#a7a9bd";
      context.fillText(Ledger.prettyDate(group.start, true), center, height - 9, slot - 2);
    });
  }

  function renderTransactionResults() {
    const search = query.trim().toLowerCase();
    const matches = selectedPeriod().entries.filter(record =>
      (typeFilter === "all" || record.type === typeFilter) && record.name.toLowerCase().includes(search)
    );
    const results = byId("transaction-results");
    results.innerHTML = transactionTable(sorted(matches), true);
    hydrateIcons(results);
    byId("transaction-count").textContent = `${matches.length} ${matches.length === 1 ? "transaction" : "transactions"}`;
  }

  function transactions() {
    content.innerHTML = `<section class="panel">
      <div class="panel-header"><div><h2>Transaction history</h2><p id="transaction-count" aria-live="polite"></p></div></div>
      <div class="transaction-tools">
        <label class="search-control">${icon("search")}<input id="search" type="search" aria-label="Search transactions" placeholder="Search by description" value="${escape(query)}"></label>
        <select id="transaction-type" aria-label="Transaction type">
          <option value="all">All types</option><option value="sale">Sales</option><option value="expense">Expenses</option>
        </select>
      </div>
      <div id="transaction-results"></div>
    </section>`;
    byId("transaction-type").value = typeFilter;
    renderTransactionResults();
  }

  function summary(period) {
    const total = Ledger.totals(period.entries);
    const recordedFees = period.entries.reduce((sum, item) => sum + (item.type === "sale" ? item.fees : 0), 0);
    content.innerHTML = `${metrics(total)}
      <div class="summary-grid">
        <section class="panel">
          <div class="panel-header"><div><h2>Income and profit statement</h2><p>${displayRange(period.dates)}</p></div></div>
          <div class="panel-content">${breakdown(total, true)}</div>
        </section>
        <section class="panel">
          <div class="panel-header"><div><h2>Sales and expenses</h2><p>Activity in the selected period</p></div></div>
          <div class="panel-content"><dl class="breakdown">
            ${line("Sales recorded", total.sales)}
            ${line("Units sold", total.units)}
            ${line("Average sale", total.sales ? money(Math.round(total.income / total.sales)) : "—")}
            ${line("Operating expenses", money(total.expenses - recordedFees), "total")}
            ${line("Sale fees", money(recordedFees))}
          </dl></div>
        </section>
      </div>`;
  }

  function field(name, label, attributes, value = "", wide = false) {
    return `<label class="field ${wide ? "wide" : ""}">${label}<input name="${name}" ${attributes} value="${escape(value)}"></label>`;
  }

  function amountField(name, label, value, required = true) {
    return field(name, label, `type="number" inputmode="decimal" min="0" max="${moneyLimit}" step="0.01" placeholder="0.00" ${required ? "required" : ""}`, value);
  }

  function saleFields(values) {
    return `${field("quantity", "Quantity", `type="number" inputmode="numeric" min="1" max="${quantityLimit}" step="1" required`, values.quantity)}
      ${amountField("unitPrice", "Selling price per unit (PHP)", values.unitPrice)}
      ${amountField("unitCost", "Purchase cost per unit (PHP)", values.unitCost)}
      ${amountField("fees", "Other sale costs (PHP)", values.fees, false)}`;
  }

  function saleValues(form) {
    const data = new FormData(form);
    const quantity = Number(data.get("quantity"));
    const unitPrice = Ledger.parseCents(data.get("unitPrice"));
    const unitCost = Ledger.parseCents(data.get("unitCost"));
    const fees = Ledger.parseCents(data.get("fees"), 0);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > quantityLimit) return null;
    if (![unitPrice, unitCost, fees].every(Number.isSafeInteger)) return null;
    return { quantity, unitPrice, unitCost, fees };
  }

  function calculatorView() {
    content.innerHTML = `<div class="calculator-grid">
      <section class="panel">
        <div class="panel-header"><div><h2>Sale details</h2><p>Enter the price and cost for one unit, then add any fees for the full sale.</p></div></div>
        <form class="panel-content" id="calc-form"><div class="form-fields">${saleFields(calculator)}</div></form>
      </section>
      <section class="panel calculator-result">
        <div class="panel-header"><div><h2>Estimated profit</h2><p>Updates as you enter your amounts</p></div></div>
        <div class="panel-content"><dl class="breakdown" id="calc-results" aria-live="polite"></dl>
          ${action("Record this sale", "record-calculation", "plus", "primary")}
        </div>
      </section>
    </div>`;
    calculate();
  }

  function calculate() {
    const form = byId("calc-form");
    for (const name of Object.keys(calculator)) calculator[name] = form.elements.namedItem(name).value;
    const values = saleValues(form);
    const total = values ? Ledger.saleAmounts(values.quantity, values.unitPrice, values.unitCost, values.fees) : null;
    byId("calc-results").innerHTML = [
      line("Sales income", total ? money(total.income) : "—"),
      line("Product costs", total ? money(total.productCost) : "—"),
      line("Other sale costs", total ? money(total.expenses) : "—"),
      line("Profit per unit", total ? money(Math.round(total.net / values.quantity)) : "—"),
      line("Profit margin", total ? percent(total.margin) : "—"),
      line("Net profit", total ? money(total.net) : "—", "total", total ? tone(total.net) : "")
    ].join("");
  }

  function render(restore = "") {
    chartObserver?.disconnect();
    const [title, description] = pages[page];
    byId("page-title").textContent = title;
    byId("page-description").textContent = description;
    document.title = `${title} · Vape Tracker`;
    for (const link of document.querySelectorAll("[data-page]")) {
      if (link.dataset.page === page) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
    byId("demo-banner").hidden = ledger !== null || page === "calculator";
    const actions = page === "calculator" ? "" : rangeSelector();
    const extra = { dashboard: action("Add expense", "expense", "expense"), transactions: action("Add expense", "expense", "expense"), summary: action("Export CSV", "export", "download") };
    byId("page-actions").innerHTML = actions + (extra[page] ?? "");
    if (page === "dashboard") dashboard(selectedPeriod());
    if (page === "transactions") transactions();
    if (page === "calculator") calculatorView();
    if (page === "summary") summary(selectedPeriod());
    hydrateIcons(document);
    if (restore) byId(restore)?.focus({ preventScroll: true });
  }

  function getPage() {
    const name = location.hash.slice(1);
    return Object.hasOwn(pages, name) ? name : "dashboard";
  }

  function openTransaction(type, existing, preset = {}) {
    draft = { type, id: existing?.id };
    const isSale = type === "sale";
    const kind = isSale ? "sale" : "expense";
    const date = Ledger.today();
    const details = existing
      ? { quantity: existing.quantity, unitPrice: existing.unitPrice / 100, unitCost: existing.unitCost / 100, fees: existing.fees / 100 }
      : { quantity: "1", ...preset };
    byId("transaction-title").textContent = existing ? `Edit ${kind}` : isSale ? "New sale" : "Add expense";
    byId("transaction-description").textContent = isSale
      ? "Enter what you sold, the price, and what it cost you."
      : "Record a shop expense such as delivery, packaging, or rent.";
    byId("transaction-submit").textContent = existing ? "Save changes" : `Save ${kind}`;
    byId("transaction-fields").innerHTML = `${field("name", isSale ? "Product name" : "Expense description",
      `type="text" maxlength="100" required placeholder="${isSale ? "e.g. Pod starter kit" : "e.g. Local delivery"}"`, existing?.name, true)}
      ${field("date", "Date", `type="date" required max="${date}"`, existing?.date ?? date, isSale)}
      ${isSale ? saleFields(details) : amountField("amount", "Expense amount (PHP)", existing ? existing.amount / 100 : "")}`;
    byId("transaction-error").hidden = true;
    salePreview();
    saleDialog.showModal();
    saleForm.elements.namedItem("name").focus();
  }

  function salePreview() {
    const preview = byId("transaction-preview");
    const values = draft.type === "sale" ? saleValues(saleForm) : null;
    preview.hidden = values === null;
    if (!values) return;
    const { income, net } = Ledger.saleAmounts(values.quantity, values.unitPrice, values.unitCost, values.fees);
    preview.innerHTML = `<span>Sale income <strong>${money(income)}</strong></span><span>Net profit <strong class="${tone(net)}">${money(net)}</strong></span>`;
  }

  function formError(message) {
    const error = byId("transaction-error");
    error.textContent = message;
    error.hidden = false;
  }

  saleForm.addEventListener("submit", async event => {
    event.preventDefault();
    if (storing) return;
    const data = new FormData(saleForm);
    const name = data.get("name").trim();
    const date = data.get("date");
    const { type, id } = draft;
    if (!name) return formError("Enter a description.");
    if (date > Ledger.today()) return formError("Choose today or an earlier date.");
    const details = type === "sale" ? saleValues(saleForm) : { amount: Ledger.parseCents(data.get("amount")) };
    if (!details || (type === "expense" && !(details.amount > 0))) {
      return formError(type === "expense" ? "Enter an expense amount greater than zero." : "Check the quantity and enter valid amounts.");
    }
    const entry = { id: id ?? (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`), type, name, date, ...details };
    storing = true;
    try {
      await updateRecords(existing => {
        if (id && !existing.some(record => record.id === id)) throw new Error("missing-record");
        return id ? existing.map(record => record.id === id ? entry : record) : [...existing, entry];
      });
      saleDialog.close();
      render();
      const outside = !Ledger.inRange([entry], selectedPeriod().dates).length;
      const message = type === "sale" ? "Sale saved." : "Expense saved.";
      flash(outside && page !== "calculator" ? `${message} Its date is outside the selected period.` : message);
    } catch (error) {
      const alreadyDeleted = error.message === "missing-record";
      formError(alreadyDeleted ? "This transaction was deleted in another tab." : "Couldn’t save the transaction. Check this browser’s storage settings.");
    } finally {
      storing = false;
    }
  });

  byId("delete-form").addEventListener("submit", async event => {
    event.preventDefault();
    if (storing) return;
    const id = deleteId;
    storing = true;
    try {
      await updateRecords(existing => existing.filter(record => record.id !== id));
      confirmDialog.close();
      render();
      flash("Transaction deleted.");
    } catch {
      confirmDialog.close();
      flash("Couldn’t delete the transaction. Check this browser’s storage settings.");
    } finally {
      storing = false;
    }
  });

  async function startTracking() {
    if (storing) return;
    storing = true;
    try {
      await updateRecords(existing => existing);
      render();
      flash("Ready for your first sale or expense.");
    } catch {
      flash("Couldn’t start tracking. Check this browser’s storage settings.");
    } finally {
      storing = false;
    }
  }

  function downloadCsv() {
    const entries = sorted(selectedPeriod().entries);
    if (!entries.length) return flash("There are no transactions to export in this period.");
    const prefix = ledger === null ? "vape-tracker-sample" : "vape-tracker";
    const file = new Blob(["\uFEFF", Ledger.csv(entries)], { type: "text/csv;charset=utf-8" });
    const href = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = href;
    link.download = `${prefix}-${range}-${Ledger.today()}.csv`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
    flash("CSV exported.");
  }

  document.addEventListener("click", event => {
    if (event.target.closest(".skip")) {
      event.preventDefault();
      byId("main").focus();
      return;
    }
    const button = event.target.closest("[data-action]");
    if (!button) return;
    const { action: command, id } = button.dataset;
    if (command === "sale" || command === "expense") openTransaction(command);
    if (command === "close") button.closest("dialog").close();
    if (command === "start") startTracking();
    if (command === "export") downloadCsv();
    if (command === "record-calculation") {
      const form = byId("calc-form");
      if (form.reportValidity() && saleValues(form)) openTransaction("sale", undefined, calculator);
    }
    if (command === "edit" || command === "delete") {
      const found = ledger?.records.find(record => record.id === id);
      if (!found) return;
      if (command === "edit") openTransaction(found.type, found);
      if (command === "delete") {
        deleteId = found.id;
        byId("delete-description").textContent = `“${found.name}” will be removed from your totals.`;
        confirmDialog.showModal();
      }
    }
  });

  document.addEventListener("change", event => {
    if (event.target.id === "range-select") {
      range = event.target.value;
      render("range-select");
    }
    if (event.target.id === "transaction-type") {
      typeFilter = event.target.value;
      renderTransactionResults();
    }
  });

  document.addEventListener("input", event => {
    if (event.target.id === "search") {
      query = event.target.value;
      renderTransactionResults();
    }
    if (event.target.form === saleForm) salePreview();
    if (event.target.form?.id === "calc-form") calculate();
  });

  window.addEventListener("hashchange", () => {
    page = getPage();
    render();
    byId("main").focus();
    window.scrollTo(0, 0);
  });

  window.addEventListener("storage", event => {
    if (event.key === storageKey || event.key === null) {
      loadLedger();
      render();
    }
  });

  byId("today").textContent = Ledger.prettyDate(Ledger.today());
  loadLedger();
  page = getPage();
  render();
})();
