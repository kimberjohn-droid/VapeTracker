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
    expenses: ["Expenses", "Track what the shop spends and see where the money goes."],
    inventory: ["Inventory", "Check stock, restock products, and record sales from inventory."],
    calculator: ["Profit Calculator", "Check what you’ll earn on a sale before you record it."],
    summary: ["Income Summary", "Review what came in, what went out, and what you earned."]
  };
  const periods = { 7: "Last 7 days", 30: "Last 30 days", month: "This month", "last-month": "Last month", all: "All time" };
  const storageKey = "vape-tracker-ledger-v1";
  const quantityLimit = 10_000;
  const stockLimit = 1_000_000;
  const moneyLimit = 1_000_000;
  const byId = id => document.getElementById(id);
  const { money, percent, expenseCategories, expenseCategory } = Ledger;
  const content = byId("page-content");
  const saleDialog = byId("transaction-dialog");
  const saleForm = byId("transaction-form");
  const inventoryDialog = byId("inventory-dialog");
  const inventoryForm = byId("inventory-form");
  const confirmDialog = byId("delete-dialog");
  const calculator = { quantity: "1", unitPrice: "", unitCost: "", fees: "" };
  const expenseFilter = { query: "", category: "all" };
  const inventoryFilter = { query: "", status: "all" };
  const stockLabels = { in: "In stock", low: "Low stock", out: "Out of stock" };

  let page = "dashboard";
  let range = "7";
  let query = "";
  let typeFilter = "all";
  let ledger;
  let draft;
  let inventoryDraft;
  let deleteId;
  let chartObserver;
  let toastTimer;
  let storing = false;

  class LedgerChangeError extends Error {}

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
    if (value === null) return null;
    if (!Array.isArray(value.records) || (value.products !== undefined && !Array.isArray(value.products))) {
      throw new Error("Invalid ledger");
    }
    return { ...value, products: value.products ?? [] };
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

  async function updateLedger(change) {
    const update = () => {
      const latest = readLedger() ?? { records: [], products: [] };
      const next = { ...latest, ...change(latest) };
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

  function stockItems(excludeSaleId) {
    const sold = Ledger.quantitiesSold(ledger?.records ?? [], excludeSaleId);
    return (ledger?.products ?? [])
      .map(product => ({ ...product, onHand: Ledger.stockOnHand(product, sold) }))
      .sort((first, second) => first.name.localeCompare(second.name));
  }

  function newId() {
    return crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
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

  function options(choices, selected) {
    return Object.entries(choices).map(([value, label]) =>
      `<option value="${escape(value)}"${value === selected ? " selected" : ""}>${escape(label)}</option>`
    ).join("");
  }

  function searchBox(id, label, placeholder, value) {
    return `<label class="search-control">${icon("search")}<input id="${id}" type="search" aria-label="${label}" placeholder="${placeholder}" value="${escape(value)}"></label>`;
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

  function transactionActions(record) {
    const id = escape(record.id);
    const name = escape(record.name);
    return `<td class="row-actions">
      <button type="button" class="icon-button" data-action="edit" data-id="${id}" aria-label="Edit ${name}" title="Edit">${icon("edit")}</button>
      <button type="button" class="icon-button delete" data-action="delete" data-id="${id}" aria-label="Delete ${name}" title="Delete">${icon("delete")}</button>
    </td>`;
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
          <small>${expense ? expenseCategories[expenseCategory(record)] : `${record.quantity} ${record.quantity === 1 ? "unit" : "units"}`}</small></div>
        </div></td>
        <td>${Ledger.prettyDate(record.date)}</td>
        <td><span class="pill ${record.type}">${label}</span></td>
        <td class="number">${money(cash)}</td>
        <td class="number ${tone(amounts.net)}">${money(amounts.net)}</td>
        ${showActions ? transactionActions(record) : ""}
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
        ${searchBox("search", "Search transactions", "Search by description", query)}
        <select id="transaction-type" aria-label="Transaction type">
          <option value="all">All types</option><option value="sale">Sales</option><option value="expense">Expenses</option>
        </select>
      </div>
      <div id="transaction-results"></div>
    </section>`;
    byId("transaction-type").value = typeFilter;
    renderTransactionResults();
  }

  function renderExpenseResults() {
    const search = expenseFilter.query.trim().toLowerCase();
    const matches = sorted(selectedPeriod().entries.filter(record =>
      record.type === "expense" && record.name.toLowerCase().includes(search)
      && (expenseFilter.category === "all" || expenseCategory(record) === expenseFilter.category)
    ));
    const results = byId("expense-results");
    const showActions = ledger !== null;
    if (matches.length) {
      const rows = matches.map(record => `<tr>
        <td><div class="name-cell"><span class="transaction-icon expense">${icon("expense")}</span><strong title="${escape(record.name)}">${escape(record.name)}</strong></div></td>
        <td data-label="Category">${expenseCategories[expenseCategory(record)]}</td>
        <td data-label="Date">${Ledger.prettyDate(record.date)}</td>
        <td class="number" data-label="Amount">${money(record.amount)}</td>
        ${showActions ? transactionActions(record) : ""}
      </tr>`).join("");
      results.innerHTML = `<div class="table-scroll" role="region" aria-label="Expense table" tabindex="0"><table>
        <thead><tr><th scope="col">Description</th><th scope="col">Category</th><th scope="col">Date</th><th scope="col" class="number">Amount</th>${showActions ? '<th scope="col" class="number">Actions</th>' : ""}</tr></thead>
        <tbody>${rows}</tbody>
      </table></div>`;
    } else {
      results.innerHTML = '<div class="empty"><strong>No matching expenses</strong><p>Change your filters or add an expense.</p></div>';
    }
    byId("expense-count").textContent = `${matches.length} ${matches.length === 1 ? "expense" : "expenses"}`;
    hydrateIcons(results);
  }

  function expenses(period) {
    const categories = new Map();
    let operating = 0;
    let fees = 0;
    for (const record of period.entries) {
      if (record.type === "expense") {
        const category = expenseCategory(record);
        categories.set(category, (categories.get(category) ?? 0) + record.amount);
        operating += record.amount;
      } else {
        fees += record.fees;
      }
    }
    const categoryRows = [...categories.entries()].sort((first, second) => second[1] - first[1])
      .map(([category, amount]) => line(expenseCategories[category], money(amount))).join("");
    content.innerHTML = `<section class="metrics three" aria-label="Expense totals">
      ${metric("Total expenses", money(operating + fees), "expense", "Operating expenses and sale fees", "featured")}
      ${metric("Operating expenses", money(operating), "store", "Expenses you recorded", "blue")}
      ${metric("Sale fees", money(fees), "sale", "Other costs recorded with sales", "amber")}
    </section>
    <div class="dashboard-grid expenses-grid">
      <section class="panel standalone-table">
        <div class="panel-header"><div><h2>Expense history</h2><p id="expense-count" aria-live="polite"></p></div></div>
        <div class="transaction-tools">
          ${searchBox("expense-search", "Search expenses", "Search expenses", expenseFilter.query)}
          <select id="expense-category" aria-label="Filter by expense category">${options({ all: "All categories", ...expenseCategories }, expenseFilter.category)}</select>
        </div>
        <div id="expense-results"></div>
      </section>
      <section class="panel">
        <div class="panel-header"><div><h2>Expenses by category</h2><p>${displayRange(period.dates)}</p></div></div>
        <div class="panel-content">${categoryRows ? `<dl class="breakdown">${categoryRows}</dl>` : '<p class="store-summary">No operating expenses in this period.</p>'}</div>
      </section>
    </div>`;
    renderExpenseResults();
  }

  function stockStatus(product) {
    if (product.onHand === 0) return "out";
    return product.onHand <= product.reorderLevel ? "low" : "in";
  }

  function renderInventoryResults(items = stockItems()) {
    const search = inventoryFilter.query.trim().toLowerCase();
    const matches = items.filter(product =>
      product.name.toLowerCase().includes(search)
      && (inventoryFilter.status === "all" || stockStatus(product) === inventoryFilter.status)
    );
    const results = byId("inventory-results");
    if (!matches.length) {
      results.innerHTML = items.length
        ? '<div class="empty"><strong>No matching products</strong><p>Try another search or stock status.</p></div>'
        : `<div class="empty"><strong>No products yet</strong><p>Add a product to track stock and record sales from it.</p>${action("Add product", "new-product", "plus", "primary")}</div>`;
    } else {
      const rows = matches.map(product => {
        const id = escape(product.id);
        const name = escape(product.name);
        const status = stockStatus(product);
        return `<tr>
          <td><div class="name-cell"><span class="transaction-icon">${icon("package")}</span><div>
            <strong title="${name}">${name}</strong>
            <small>Low at ${product.reorderLevel.toLocaleString("en-PH")} or fewer</small>
          </div></div></td>
          <td class="number" data-label="Units on hand"><strong>${product.onHand.toLocaleString("en-PH")}</strong></td>
          <td data-label="Status"><span class="pill ${status === "low" ? "expense" : status}">${stockLabels[status]}</span></td>
          <td class="number" data-label="Unit cost">${money(product.unitCost)}</td>
          <td class="number" data-label="Selling price">${money(product.unitPrice)}</td>
          <td class="row-actions">
            <button type="button" class="button secondary small" data-action="adjust-stock" data-id="${id}" aria-label="Update stock for ${name}">Update stock</button>
            <button type="button" class="button small" data-action="sell-product" data-id="${id}" aria-label="Sell ${name}" ${status === "out" ? "disabled" : ""}>Sell</button>
            <button type="button" class="icon-button" data-action="edit-product" data-id="${id}" aria-label="Edit ${name}" title="Edit product">${icon("edit")}</button>
          </td>
        </tr>`;
      }).join("");
      results.innerHTML = `<div class="table-scroll" role="region" aria-label="Inventory table" tabindex="0"><table>
        <thead><tr><th scope="col">Product</th><th scope="col" class="number">In stock</th><th scope="col">Status</th><th scope="col" class="number">Unit cost</th><th scope="col" class="number">Selling price</th><th scope="col" class="number">Actions</th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div>`;
    }
    byId("inventory-count").textContent = `${matches.length} ${matches.length === 1 ? "product" : "products"}`;
    hydrateIcons(results);
  }

  function inventory() {
    const items = stockItems();
    const units = items.reduce((sum, product) => sum + product.onHand, 0);
    const out = items.filter(product => stockStatus(product) === "out").length;
    const low = items.filter(product => stockStatus(product) === "low").length;
    content.innerHTML = `<section class="metrics three" aria-label="Inventory totals">
      ${metric("Products", items.length.toLocaleString("en-PH"), "package", "Tracked products", "blue")}
      ${metric("Units on hand", units.toLocaleString("en-PH"), "store", "Across all products")}
      ${metric("Need restocking", (out + low).toLocaleString("en-PH"), "info", `${out} out of stock · ${low} low`, "amber")}
    </section>
    <section class="panel standalone-table">
      <div class="panel-header"><div><h2>Product inventory</h2><p id="inventory-count" aria-live="polite"></p></div></div>
      <div class="transaction-tools">
        ${searchBox("inventory-search", "Search products", "Search products", inventoryFilter.query)}
        <select id="inventory-status" aria-label="Filter by stock status">${options({ all: "All stock levels", ...stockLabels }, inventoryFilter.status)}</select>
      </div>
      <div id="inventory-results"></div>
    </section>`;
    renderInventoryResults(items);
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

  function selectField(name, label, choices, value, wide = false) {
    return `<label class="field ${wide ? "wide" : ""}">${label}<select name="${name}">${options(choices, value)}</select></label>`;
  }

  function stockField(name, label, value, wide = false) {
    return field(name, label, `type="number" inputmode="numeric" min="0" max="${stockLimit}" step="1" required`, value, wide);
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
    const hasPeriod = page !== "calculator" && page !== "inventory";
    byId("demo-banner").hidden = ledger !== null || !hasPeriod;
    const actions = hasPeriod ? rangeSelector() : "";
    const addExpense = action("Add expense", "expense", "expense");
    const extra = {
      dashboard: addExpense,
      transactions: addExpense,
      expenses: action("Add expense", "expense", "plus", "primary"),
      inventory: action("Add product", "new-product", "plus", "primary"),
      summary: action("Export CSV", "export", "download")
    };
    byId("page-actions").innerHTML = actions + (extra[page] ?? "");
    if (page === "dashboard") dashboard(selectedPeriod());
    if (page === "transactions") transactions();
    if (page === "expenses") expenses(selectedPeriod());
    if (page === "inventory") inventory();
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
    draft = { type, id: existing?.id, fromCalculator: preset.unitPrice !== undefined };
    const isSale = type === "sale";
    const kind = isSale ? "sale" : "expense";
    const date = Ledger.today();
    const products = isSale ? stockItems(existing?.id) : [];
    const selected = products.find(product => product.id === (existing?.productId ?? preset.productId));
    const choices = Object.fromEntries([
      ["", "Manual sale"], ...products.map(product => [product.id, product.name])
    ]);
    const details = existing
      ? { quantity: existing.quantity, unitPrice: existing.unitPrice / 100, unitCost: existing.unitCost / 100, fees: existing.fees / 100 }
      : { quantity: "1", unitPrice: selected ? selected.unitPrice / 100 : "", unitCost: selected ? selected.unitCost / 100 : "", ...preset };
    byId("transaction-title").textContent = existing ? `Edit ${kind}` : isSale ? "New sale" : "Add expense";
    byId("transaction-description").textContent = isSale
      ? "Enter what you sold, the price, and what it cost you."
      : "Record a shop expense such as delivery, packaging, or rent.";
    byId("transaction-submit").textContent = existing ? "Save changes" : `Save ${kind}`;
    byId("transaction-fields").innerHTML = `
      ${products.length ? selectField("productId", "Inventory product", choices, selected?.id ?? "", true) : ""}
      ${field("name", isSale ? "Product name" : "Expense description",
        `type="text" maxlength="100" required ${selected ? "readonly" : ""} placeholder="${isSale ? "e.g. Pod starter kit" : "e.g. Local delivery"}"`,
        existing?.name ?? selected?.name, true)}
      ${field("date", "Date", `type="date" required max="${date}"`, existing?.date ?? date, isSale)}
      ${isSale ? saleFields(details) : `
        ${amountField("amount", "Expense amount (PHP)", existing ? existing.amount / 100 : "")}
        ${selectField("category", "Category", expenseCategories, expenseCategory(existing ?? {}), true)}`}`;
    byId("transaction-error").hidden = true;
    salePreview();
    saleDialog.showModal();
    saleForm.elements.namedItem(selected ? "quantity" : "name").focus();
  }

  function selectSaleProduct() {
    const fields = saleForm.elements;
    const selected = stockItems(draft.id).find(product => product.id === fields.namedItem("productId").value);
    const name = fields.namedItem("name");
    name.readOnly = Boolean(selected);
    if (selected) {
      name.value = selected.name;
      if (!draft.fromCalculator) {
        fields.namedItem("unitPrice").value = selected.unitPrice / 100;
        fields.namedItem("unitCost").value = selected.unitCost / 100;
      }
    }
    byId("transaction-error").hidden = true;
    salePreview();
  }

  function salePreview() {
    const preview = byId("transaction-preview");
    const values = draft.type === "sale" ? saleValues(saleForm) : null;
    const productId = saleForm.elements.namedItem("productId")?.value;
    const selected = productId && stockItems(draft.id).find(product => product.id === productId);
    preview.hidden = !values && !selected;
    const total = values && Ledger.saleAmounts(values.quantity, values.unitPrice, values.unitCost, values.fees);
    preview.innerHTML = `
      ${selected ? `<span class="${values?.quantity > selected.onHand ? "negative" : ""}"><strong>${selected.onHand.toLocaleString("en-PH")}</strong> available for this sale</span>` : ""}
      ${total ? `<span>Sale income <strong>${money(total.income)}</strong></span><span>Net profit <strong class="${tone(total.net)}">${money(total.net)}</strong></span>` : ""}`;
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
    const productId = data.get("productId");
    const details = type === "sale" ? saleValues(saleForm) : {
      amount: Ledger.parseCents(data.get("amount")),
      category: expenseCategory({ category: data.get("category") })
    };
    if (!details || (type === "expense" && !(details.amount > 0))) {
      return formError(type === "expense" ? "Enter an expense amount greater than zero." : "Check the quantity and enter valid amounts.");
    }
    const entry = { id: id ?? newId(), type, name, date, ...details };
    if (productId) entry.productId = productId;
    storing = true;
    try {
      await updateLedger(latest => {
        if (id && !latest.records.some(record => record.id === id)) {
          throw new LedgerChangeError("This transaction was deleted in another tab.");
        }
        if (productId) {
          const product = latest.products.find(item => item.id === productId);
          if (!product) throw new LedgerChangeError("This product is no longer in inventory.");
          const available = Ledger.stockOnHand(product, Ledger.quantitiesSold(latest.records, id));
          if (entry.quantity > available) {
            throw new LedgerChangeError(`Only ${available.toLocaleString("en-PH")} units are available for this sale.`);
          }
        }
        const records = id ? latest.records.map(record => record.id === id ? entry : record) : [...latest.records, entry];
        return { records };
      });
      saleDialog.close();
      render();
      const outside = !Ledger.inRange([entry], selectedPeriod().dates).length;
      const message = type === "sale" ? "Sale saved." : "Expense saved.";
      flash(outside && page !== "calculator" && page !== "inventory" ? `${message} Its date is outside the selected period.` : message);
    } catch (error) {
      formError(error instanceof LedgerChangeError ? error.message : "Couldn’t save the transaction. Check this browser’s storage settings.");
    } finally {
      storing = false;
    }
  });

  function openInventoryForm(mode, product) {
    inventoryDraft = { mode, id: product?.id, initialOnHand: product?.onHand };
    const adjust = mode === "stock";
    byId("inventory-title").textContent = adjust ? "Update stock" : product ? "Edit product" : "Add product";
    byId("inventory-description").textContent = adjust
      ? `${product.name} · ${product.onHand.toLocaleString("en-PH")} units on hand`
      : "Set the product’s default prices and low-stock threshold.";
    byId("inventory-submit").textContent = adjust ? "Save stock" : "Save product";
    byId("inventory-fields").innerHTML = adjust ? `
      ${selectField("mode", "Update type", { add: "Add received units", count: "Set stock count" }, "add", true)}
      ${stockField("stock", "Units", "", true)}`
      : `${field("name", "Product name", 'type="text" maxlength="100" required placeholder="e.g. Pod starter kit"', product?.name, true)}
        ${amountField("unitCost", "Default unit cost (PHP)", product ? product.unitCost / 100 : "")}
        ${amountField("unitPrice", "Default selling price (PHP)", product ? product.unitPrice / 100 : "")}
        ${product ? "" : stockField("stock", "Opening stock", 0)}
        ${stockField("reorderLevel", "Low-stock threshold", product?.reorderLevel ?? 3)}`;
    byId("inventory-error").hidden = true;
    inventoryDialog.showModal();
    inventoryForm.elements.namedItem(adjust ? "stock" : "name").focus();
  }

  function inventoryFormError(message) {
    const error = byId("inventory-error");
    error.textContent = message;
    error.hidden = false;
  }

  function stockInput(data, fieldName) {
    const value = data.get(fieldName);
    if (!value?.trim()) return NaN;
    const quantity = Number(value);
    return Number.isInteger(quantity) && quantity >= 0 && quantity <= stockLimit ? quantity : NaN;
  }

  function nextStock(product, records, data, initialOnHand) {
    const sold = Ledger.quantitiesSold(records);
    const onHand = Ledger.stockOnHand(product, sold);
    const quantity = stockInput(data, "stock");
    const counting = data.get("mode") === "count";
    if (!Number.isFinite(quantity) || (!counting && quantity === 0)) {
      throw new LedgerChangeError(counting ? "Enter the number of units you counted." : "Enter the number of units received.");
    }
    if (counting && onHand !== initialOnHand) {
      throw new LedgerChangeError("Stock changed while this form was open. Close it and check the current count before updating.");
    }
    const next = counting ? quantity : onHand + quantity;
    if (next > stockLimit) {
      throw new LedgerChangeError(`Stock can have up to ${stockLimit.toLocaleString("en-PH")} units.`);
    }
    return { ...product, stockReceived: next + (sold.get(product.id) ?? 0) };
  }

  inventoryForm.addEventListener("submit", async event => {
    event.preventDefault();
    if (storing) return;
    const data = new FormData(inventoryForm);
    const { mode, id, initialOnHand } = inventoryDraft;
    const adjust = mode === "stock";
    let details;
    if (!adjust) {
      const name = data.get("name").trim();
      const unitCost = Ledger.parseCents(data.get("unitCost"));
      const unitPrice = Ledger.parseCents(data.get("unitPrice"));
      const reorderLevel = stockInput(data, "reorderLevel");
      const opening = id ? 0 : stockInput(data, "stock");
      if (!name) return inventoryFormError("Enter a product name.");
      if (![unitCost, unitPrice, reorderLevel, opening].every(Number.isSafeInteger)) {
        return inventoryFormError("Check the prices and enter whole numbers for stock quantities.");
      }
      details = { name, unitCost, unitPrice, reorderLevel, stockReceived: opening };
    }
    storing = true;
    try {
      await updateLedger(latest => {
        if (!id) return { products: [...latest.products, { ...details, id: newId() }] };
        const item = latest.products.find(product => product.id === id);
        if (!item) throw new LedgerChangeError("This product is no longer in inventory.");
        const next = adjust ? nextStock(item, latest.records, data, initialOnHand)
          : { ...item, ...details, stockReceived: item.stockReceived };
        return { products: latest.products.map(product => product.id === id ? next : product) };
      });
      inventoryDialog.close();
      render();
      flash(adjust ? "Stock updated." : "Product saved.");
    } catch (error) {
      inventoryFormError(error instanceof LedgerChangeError ? error.message : "Couldn’t save inventory. Check this browser’s storage settings.");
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
      await updateLedger(latest => ({ records: latest.records.filter(record => record.id !== id) }));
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
      await updateLedger(() => ({}));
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
    if (command === "new-product") openInventoryForm("new");
    if (["edit-product", "adjust-stock", "sell-product"].includes(command)) {
      const product = stockItems().find(item => item.id === id);
      if (!product) return;
      if (command === "edit-product") openInventoryForm("edit", product);
      if (command === "adjust-stock") openInventoryForm("stock", product);
      if (command === "sell-product") openTransaction("sale", undefined, { productId: id });
    }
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
        const stockMessage = found.productId ? " The sold units will return to inventory." : "";
        byId("delete-description").textContent = `“${found.name}” will be removed from your totals.${stockMessage}`;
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
    if (event.target.id === "expense-category") {
      expenseFilter.category = event.target.value;
      renderExpenseResults();
    }
    if (event.target.id === "inventory-status") {
      inventoryFilter.status = event.target.value;
      renderInventoryResults();
    }
    if (event.target.form === saleForm && event.target.name === "productId") selectSaleProduct();
  });

  document.addEventListener("input", event => {
    if (event.target.id === "search") {
      query = event.target.value;
      renderTransactionResults();
    }
    if (event.target.id === "expense-search") {
      expenseFilter.query = event.target.value;
      renderExpenseResults();
    }
    if (event.target.id === "inventory-search") {
      inventoryFilter.query = event.target.value;
      renderInventoryResults();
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
      if (saleDialog.open) salePreview();
    }
  });

  byId("today").textContent = Ledger.prettyDate(Ledger.today());
  loadLedger();
  page = getPage();
  render();
})();
