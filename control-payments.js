const fs = require("node:fs");
const { canonicalPlanName, normalizedPlanKey } = require("./plan-name");

function splitRow(line) {
  return line.split("|").slice(1, -1).map((cell) => cell.trim());
}

function normalizeHeader(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function paymentColumns(line) {
  if (!line.trim().startsWith("|")) return null;
  const headers = splitRow(line).map(normalizeHeader);
  const explicitStatus = headers.indexOf("status");
  const columns = {
    agreement: headers.findIndex((header) => header === "convenios" || header === "convenio"),
    hadPayment: headers.findIndex((header) => header.includes("houve") && header.includes("pagamento")),
    paymentDate: headers.findIndex((header) => header.includes("data") && header.includes("pagamento")),
    imported: headers.findIndex((header) => header === "importacao"),
    notImported: headers.findIndex((header) => header.includes("linhas") && header.includes("nao importadas")),
    treasuryValue: headers.findIndex((header) => (
      header === "valor na tesouraria" || header === "lavor na teouraria"
    )),
    status: explicitStatus >= 0
      ? explicitStatus
      : headers.findIndex((header) => header.startsWith("status download")),
  };
  return Object.values(columns).slice(0, 5).every((index) => index >= 0) ? columns : null;
}

function readControlPayments(filePath) {
  const text = fs.readFileSync(filePath, "utf8");
  const lines = text.split(/\r?\n/);
  const headerIndex = lines.findIndex((line) => paymentColumns(line));
  if (headerIndex < 0) {
    throw new Error("A tabela PAGAMENTOS E IMPORTACAOS nao foi encontrada no Relatorio Controle.txt.");
  }
  const columns = paymentColumns(lines[headerIndex]);

  const rows = [];
  for (let index = headerIndex + 1; index < lines.length; index += 1) {
    const line = lines[index].trim();
    if (!line) break;
    if (!line.startsWith("|") || /^\|[-|]+\|$/.test(line)) continue;
    const cells = splitRow(line);
    const row = Object.fromEntries(Object.entries(columns).map(([field, position]) => (
      [field, position >= 0 ? cells[position] || "" : ""]
    )));
    if (Object.values(row).every((cell) => !cell)) continue;
    rows.push(row);
  }

  return { rows, count: rows.length };
}

function paymentsForPeriod({ month, year, controlRows = [], reports = [], treasuryPayments = [] }) {
  const period = `${String(month).padStart(2, "0")}/${year}`;
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const isPeriodDate = (date) => /^\d{2}\/\d{2}\/\d{4}$/.test(date)
    && date.slice(3) === period && Number(date.slice(0, 2)) >= 1 && Number(date.slice(0, 2)) <= days;
  const keyFor = (agreement, date) => `${normalizedPlanKey(agreement)}|${date}`;
  const rows = new Map();
  const fromSource = (agreement, paymentDate, status) => ({
    agreement: canonicalPlanName(agreement), paymentDate, status,
    hadPayment: "", imported: "", notImported: "", treasuryValue: "",
  });

  for (const row of controlRows) {
    const statusDates = row.status?.match(/\b\d{2}\/\d{2}\/\d{4}\b/g) || [];
    const belongsToPeriod = row.paymentDate ? isPeriodDate(row.paymentDate)
      : statusDates.length > 0 && statusDates.every(isPeriodDate);
    if (!belongsToPeriod) continue;
    rows.set(keyFor(row.agreement, row.paymentDate), { ...row, agreement: canonicalPlanName(row.agreement) });
  }

  for (const report of reports) {
    if (report.periodMonth !== month || report.periodYear !== year) continue;
    for (const paymentDate of report.paymentDates || []) {
      if (!isPeriodDate(paymentDate)) continue;
      const key = keyFor(report.agreement, paymentDate);
      if (!rows.has(key)) rows.set(key, fromSource(report.agreement, paymentDate, "Data informada no demonstrativo"));
    }
  }

  const credits = new Map();
  for (const payment of treasuryPayments) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(payment.paymentDate)) continue;
    const paymentDate = payment.paymentDate.split("-").reverse().join("/");
    if (!isPeriodDate(paymentDate) || !Number.isFinite(payment.paymentAmount)) continue;
    const key = keyFor(payment.planName, paymentDate);
    const row = rows.get(key) || fromSource(payment.planName, paymentDate, "Confirmado no extrato");
    rows.set(key, { ...row, hadPayment: "Sim" });
    credits.set(key, (credits.get(key) || 0) + Math.round(payment.paymentAmount * 100));
  }
  const currency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
  for (const [key, cents] of credits) rows.get(key).treasuryValue = currency.format(cents / 100);

  return [...rows.values()].sort((a, b) => (
    a.agreement.localeCompare(b.agreement, "pt-BR") || a.paymentDate.localeCompare(b.paymentDate)
  ));
}

module.exports = { readControlPayments, paymentsForPeriod };
