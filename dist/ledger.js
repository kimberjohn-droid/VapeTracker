"use strict";

const Ledger = (() => {
  const dateFormat = new Intl.DateTimeFormat("en-PH", {
    timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit"
  });
  const displayFormat = new Intl.DateTimeFormat("en-PH", {
    timeZone: "UTC", month: "short", day: "numeric", year: "numeric"
  });
  const shortFormat = new Intl.DateTimeFormat("en-PH", {
    timeZone: "UTC", month: "short", day: "numeric"
  });
  const pesos = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });
  const percentFormat = new Intl.NumberFormat("en-PH", {
    style: "percent", maximumFractionDigits: 1
  });
  const dayLength = 86_400_000;
  const expenseCategories = Object.freeze({
    rent: "Rent",
    utilities: "Utilities",
    delivery: "Delivery",
    supplies: "Supplies and packaging",
    fees: "Service fees",
    marketing: "Marketing",
    other: "Other",
    uncategorized: "Uncategorized"
  });

  function expenseCategory(record) {
    return Object.hasOwn(expenseCategories, record.category) ? record.category : "uncategorized";
  }

  function quantitiesSold(records, excludeId) {
    const quantities = new Map();
    for (const record of records) {
      if (record.type === "sale" && record.productId && record.id !== excludeId) {
        quantities.set(record.productId, (quantities.get(record.productId) ?? 0) + record.quantity);
      }
    }
    return quantities;
  }

  function stockOnHand(product, quantities) {
    return product.stockReceived - (quantities.get(product.id) ?? 0);
  }

  function today() {
    const parts = Object.fromEntries(dateFormat.formatToParts(new Date()).map(({ type, value }) => [type, value]));
    return `${parts.year}-${parts.month}-${parts.day}`;
  }

  function dateObject(day) {
    return new Date(`${day}T00:00:00Z`);
  }

  function offsetDay(day, step) {
    return new Date(dateObject(day).getTime() + step * dayLength).toISOString().slice(0, 10);
  }

  function prettyDate(day, short = false) {
    return (short ? shortFormat : displayFormat).format(dateObject(day));
  }

  function money(cents) {
    return pesos.format(cents === 0 ? 0 : cents / 100);
  }

  function percent(ratio) {
    return ratio === null ? "—" : percentFormat.format(ratio);
  }

  function parseCents(value, fallback = NaN) {
    const text = String(value).trim();
    if (!text) return fallback;
    if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(text)) return NaN;
    const [whole, fraction = ""] = text.split(".");
    const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
    return cents <= 100_000_000 ? cents : NaN;
  }

  function saleAmounts(quantity, unitPrice, unitCost, fees) {
    const income = quantity * unitPrice;
    const productCost = quantity * unitCost;
    const net = income - productCost - fees;
    return { income, productCost, expenses: fees, net, margin: income ? net / income : null };
  }

  function recordAmounts(record) {
    if (record.type === "sale") {
      return saleAmounts(record.quantity, record.unitPrice, record.unitCost, record.fees);
    }
    return { income: 0, productCost: 0, expenses: record.amount, net: -record.amount };
  }

  function totals(records) {
    const result = { income: 0, productCost: 0, expenses: 0, net: 0, sales: 0, units: 0, margin: null };
    for (const record of records) {
      const amounts = recordAmounts(record);
      result.income += amounts.income;
      result.productCost += amounts.productCost;
      result.expenses += amounts.expenses;
      result.net += amounts.net;
      if (record.type === "sale") {
        result.sales += 1;
        result.units += record.quantity;
      }
    }
    if (result.income) result.margin = result.net / result.income;
    return result;
  }

  function bounds(range, records, end = today()) {
    const startOfMonth = `${end.slice(0, 7)}-01`;
    if (range === "all") {
      const start = records.reduce((earliest, record) => record.date < earliest ? record.date : earliest, end);
      return { start, end };
    }
    if (range === "month") return { start: startOfMonth, end };
    if (range === "last-month") {
      const previousMonth = offsetDay(startOfMonth, -1);
      return { start: `${previousMonth.slice(0, 7)}-01`, end: previousMonth };
    }
    return { start: offsetDay(end, range === "30" ? -29 : -6), end };
  }

  function inRange(records, { start, end }) {
    return records.filter(({ date }) => date >= start && date <= end);
  }

  function buckets(records, { start, end }, limit) {
    const startTime = dateObject(start).getTime();
    const span = Math.round((dateObject(end).getTime() - startTime) / dayLength) + 1;
    const width = Math.ceil(span / limit);
    const series = Array.from({ length: Math.ceil(span / width) }, (_, index) => ({
      start: offsetDay(start, index * width),
      end: offsetDay(start, Math.min(span - 1, (index + 1) * width - 1)),
      income: 0,
      costs: 0
    }));
    for (const record of records) {
      const day = Math.round((dateObject(record.date).getTime() - startTime) / dayLength);
      const group = series[Math.floor(day / width)];
      const amounts = recordAmounts(record);
      group.income += amounts.income;
      group.costs += amounts.productCost + amounts.expenses;
    }
    return series;
  }

  function sampleRecords(end = today()) {
    const categories = { "Packaging supplies": "supplies", "Local delivery": "delivery", "Shop utilities": "utilities" };
    const sample = [
      [6, "Pod starter kit", 3, 590, 330, 45],
      [5, "Refill pack", 5, 250, 135, 0],
      [5, "Packaging supplies", 390],
      [4, "Replacement coils", 8, 260, 130, 0],
      [3, "Pod starter kit", 4, 620, 350, 40],
      [3, "Local delivery", 180],
      [2, "Disposable device", 8, 490, 275, 75],
      [2, "Refill pack", 4, 285, 160, 0],
      [1, "Replacement coils", 6, 295, 140, 0],
      [1, "Shop utilities", 560],
      [0, "Disposable device", 6, 520, 290, 70],
      [0, "Refill pack", 5, 260, 145, 0]
    ];
    return sample.map(([offset, name, quantity, price, cost, fees], index) => {
      const details = { id: `sample-${index}`, date: offsetDay(end, -offset), name };
      if (price === undefined) return { ...details, type: "expense", amount: quantity * 100, category: categories[name] };
      return { ...details, type: "sale", quantity, unitPrice: price * 100, unitCost: cost * 100, fees: fees * 100 };
    });
  }

  function csv(records) {
    const quote = value => `"${String(value).replaceAll('"', '""')}"`;
    const decimal = cents => (cents / 100).toFixed(2);
    const headings = ["Date", "Type", "Description", "Quantity", "Income (PHP)", "Product cost (PHP)", "Expenses (PHP)", "Net profit (PHP)"];
    const rows = records.map(record => {
      const { income, productCost, expenses, net } = recordAmounts(record);
      const name = /^[\s\uFEFF]*[=+\-@]/.test(record.name) ? `'${record.name}` : record.name;
      return [record.date, record.type, name, record.quantity ?? "", ...[income, productCost, expenses, net].map(decimal)];
    });
    return [headings, ...rows].map(row => row.map(quote).join(",")).join("\r\n");
  }

  return {
    today, offsetDay, prettyDate, money, percent, parseCents, saleAmounts, recordAmounts, totals,
    bounds, inRange, buckets, sampleRecords, csv, expenseCategories, expenseCategory, quantitiesSold, stockOnHand
  };
})();
