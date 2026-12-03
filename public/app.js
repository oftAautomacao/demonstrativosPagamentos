window.__painelCarregado = true;

const sidebarTabByHash = {
  "#tesouraria": "treasury",
  "#inicio": "home",
  "#demonstrativo": "overview",
  "#configuracao": "config",
  "#pagamentos": "payments",
  "#convenios": "plans",
  "#ajuste-tuss": "plans",
  "#login-senha": "plans",
  "#guias": "guides",
  "#conta-medica": "medical",
  "#importacao": "import",
};

const state = {
  data: null,
  activeId: null,
  activeTab: sidebarTabByHash[window.location.hash] || "home",
  reportLoadStatus: "loading",
  planView: window.location.hash === "#login-senha" ? "credentials" : "tuss",
  selectedPlanName: "",
  reportInnerView: "summary",
  importInnerView: "summary",
  tussCache: new Map(),
  tussApplied: new Set(),
  tussLoadingFor: null,
  tussRequestToken: 0,
  tussTables: [],
  tussTablesLoaded: false,
  tussTablesLoading: false,
  tussTableDirty: new Set(),
  tussTableRevisions: new Map(),
  tussTableSaving: new Set(),
  planCredentials: [],
  planCredentialsLoaded: false,
  planCredentialsLoading: false,
  planCredentialDirty: new Set(),
  planCredentialRevisions: new Map(),
  planCredentialSaving: new Set(),
  desiredDateSaveTimer: null,
  desiredMonth: 0,
  desiredYear: 0,
  selectedMonth: 0,
  selectedYear: 0,
  importConfig: [],
  importConfigLoaded: false,
  importConfigDirty: false,
  importConfigSaveTimer: null,
  configDownloadSaveTimers: new Map(),
  configDownloadTimeSaveTimers: new Map(),
  controlPayments: [],
  controlPaymentsPeriod: null,
  controlPaymentsRequest: null,
  treasuryView: "records",
  treasuryLoad: null,
  treasuryRows: [],
  treasuryPeriods: new Map(),
  treasuryYear: 0,
  treasuryMonth: 0,
  treasuryPlanSaving: false,
  treasuryAsaSaving: new Set(),
  readonlyDocuments: { medical: [], import: [] },
  readonlyLoaded: { medical: false, import: false },
  readonlySelection: {
    medical: { planName: "", documentId: "" },
    import: { planName: "", documentId: "" },
  },
};

const ids = [
  "loading-state", "empty-state",
  "error-state", "error-message", "error-retry", "report-view", "period-previous", "period-label", "period-next",
  "plan-select", "agreement",
  "report-document-title", "report-payment-date", "report-generated-date", "report-processed-period", "report-project-folder",
  "description-payment-columns", "description-payment-head", "description-payment-body", "description-payment-foot",
  "raw-report-text", "toast", "tuss-refresh", "tuss-loading", "tuss-unavailable",
  "tuss-unavailable-title", "tuss-unavailable-message", "tuss-content", "tuss-file-count",
  "tuss-match-count", "tuss-status-summary", "tuss-status-text", "tuss-files", "tuss-apply", "tuss-result",
  "tuss-table-editor-view", "tuss-analysis-view",
  "tuss-table-loading", "tuss-table-message", "tuss-table-list",
  "desired-date-panel", "desired-date-select", "config-tab", "plans-tab", "plan-inner-tabs", "plan-settings-select", "report-internal-menu", "report-inner-tabs",
  "header-period-filter", "header-plan-filter", "report-subtitle", "demonstrative-summary", "embedded-full-report",
  "statement-home", "treasury-inner-tabs", "treasury-import-tab", "treasury-records-tab", "treasury-import-view", "treasury-records-view",
  "statement-drop-zone", "statement-file-input", "statement-progress", "statement-progress-file",
  "statement-message", "statement-results", "statement-result-title", "statement-result-count",
  "statement-save-status", "statement-plan-list",
  "treasury-year", "treasury-month",
  "guide-groups", "guides-tab", "medical-tab", "import-tab",
  "config-panel", "config-add", "config-loading", "config-message", "config-content",
  "config-rows",
  "control-payments-tab", "demonstrative-tab", "control-payments-loading", "control-payments-message",
  "control-payments-content", "control-payments-rows", "control-payments-period",
  "control-payments-previous", "control-payments-next",
  "plan-tuss-view", "plan-credentials-view", "plan-credentials-loading",
  "plan-credentials-message", "plan-credentials-list",
  "medical-plan-select", "medical-file-select", "medical-loading", "medical-message", "medical-content",
  "medical-file-name", "medical-file-meta", "medical-row-count", "medical-table",
  "import-plan-select", "import-file-select", "import-loading", "import-message", "import-content",
  "import-file-name", "import-file-meta", "import-inner-tabs", "import-summary-view", "import-full-view",
  "import-not-imported-table", "import-invalid-patients-table", "import-raw-report",
  "app-dialog", "app-dialog-title", "app-dialog-message", "app-dialog-cancel", "app-dialog-confirm",
];
const elements = Object.fromEntries(ids.map((id) => [id, document.getElementById(id)]));
const monthNames = ["", "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

function escapeHtml(value = "") {
  const node = document.createElement("div");
  node.textContent = value;
  return node.innerHTML.replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

function showOnly(target) {
  [elements["loading-state"], elements["empty-state"], elements["error-state"], elements["report-view"]]
    .forEach((element) => element.classList.toggle("hidden", element !== target));
}

function updatePanelVisibility() {
  if (["overview", "guides"].includes(state.activeTab)) {
    if (state.reportLoadStatus !== "ready") return showOnly(elements[`${state.reportLoadStatus}-state`]);
    if (!state.data.reports.length) return showOnly(elements["empty-state"]);
  }
  showOnly(elements["report-view"]);
}

function activeReport() {
  return state.data?.reports.find((report) => report.id === state.activeId) || null;
}

function newestReport(reports) {
  return [...reports].sort((a, b) => {
    const periodA = (a.periodYear || 0) * 100 + (a.periodMonth || 0);
    const periodB = (b.periodYear || 0) * 100 + (b.periodMonth || 0);
    return periodB - periodA || String(b.generatedAt).localeCompare(String(a.generatedAt));
  })[0];
}

function reportsForPeriod(month, year) {
  return state.data.reports.filter((report) => report.periodMonth === month && report.periodYear === year);
}

function plansForPeriod(month, year) {
  return reportsForPeriod(month, year).sort((a, b) => (
    a.agreement.localeCompare(b.agreement, "pt-BR", { sensitivity: "base" })
    || reportPaymentSortKey(a).localeCompare(reportPaymentSortKey(b))
    || a.fileName.localeCompare(b.fileName, "pt-BR", { sensitivity: "base" })
  ));
}

function reportPaymentSortKey(report) {
  const dates = report.paymentDates?.length
    ? report.paymentDates
    : String(report.paymentDateText || "").split(/\s*[·|]\s*/);
  const sortableDates = dates.map((value) => {
    const match = String(value).match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    return match ? `${match[3]}-${match[2]}-${match[1]}` : "";
  }).filter(Boolean);
  return sortableDates.sort()[0] || "9999-99-99";
}

function reportOptionLabel(report, repeatedAgreements) {
  const agreement = report.agreement || "Plano não identificado";
  const repeated = repeatedAgreements.get(normalizedText(agreement)) > 1;
  if (!repeated) return agreement;
  const dates = report.paymentDateText || report.paymentDates?.join(" · ");
  return dates ? `${agreement} — ${dates}` : `${agreement} — ${report.fileName}`;
}

function availablePeriods() {
  const periods = new Map();
  for (const report of state.data?.reports || []) {
    if (!report.periodMonth || !report.periodYear) continue;
    periods.set(`${report.periodYear}-${report.periodMonth}`, {
      month: report.periodMonth,
      year: report.periodYear,
    });
  }
  return [...periods.values()].sort((a, b) => (a.year * 100 + a.month) - (b.year * 100 + b.month));
}

function renderPlanSelect(reports) {
  const repeatedAgreements = reports.reduce((counts, report) => {
    const key = normalizedText(report.agreement);
    counts.set(key, (counts.get(key) || 0) + 1);
    return counts;
  }, new Map());
  elements["plan-select"].innerHTML = reports.length
    ? reports.map((report) => `<option value="${escapeHtml(report.id)}">${escapeHtml(reportOptionLabel(report, repeatedAgreements))}</option>`).join("")
    : '<option value="">Nenhum plano disponível</option>';
  elements["plan-select"].value = state.activeId || "";
  elements["plan-select"].disabled = reports.length === 0;
}

function renderNavigation({ selectedMonth: forcedMonth = 0, selectedYear: forcedYear = 0 } = {}) {
  const current = activeReport() || newestReport(state.data.reports);
  const periods = availablePeriods();
  let selectedIndex = periods.findIndex((period) => period.month === forcedMonth && period.year === forcedYear);
  if (selectedIndex < 0) {
    selectedIndex = periods.findIndex((period) => period.month === current?.periodMonth && period.year === current?.periodYear);
  }
  if (selectedIndex < 0) selectedIndex = periods.length - 1;

  const selectedPeriod = periods[selectedIndex];
  const selectedMonth = selectedPeriod?.month || 0;
  const selectedYear = selectedPeriod?.year || 0;
  state.selectedMonth = selectedMonth;
  state.selectedYear = selectedYear;
  elements["period-label"].textContent = selectedPeriod
    ? `${monthNames[selectedMonth]} ${selectedYear}`
    : "Não identificado";
  elements["period-previous"].disabled = selectedIndex <= 0;
  elements["period-next"].disabled = selectedIndex < 0 || selectedIndex >= periods.length - 1;

  const available = selectedPeriod ? plansForPeriod(selectedMonth, selectedYear) : state.data.reports;
  if (!available.some((report) => report.id === state.activeId)) state.activeId = available[0]?.id || null;
  renderPlanSelect(available);
}

function movePeriod(direction) {
  const periods = availablePeriods();
  const currentIndex = periods.findIndex((period) => (
    period.month === state.selectedMonth && period.year === state.selectedYear
  ));
  const target = periods[currentIndex + direction];
  if (!target) return;
  renderNavigation({ selectedMonth: target.month, selectedYear: target.year });
  renderActiveReport();
}

function normalizedText(value = "") {
  return String(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");
}

function canonicalPlanDisplayName(value = "") {
  const name = String(value).trim().replace(/\s+/g, " ");
  const compact = normalizedText(name).replace(/\s+/g, "");
  if (compact === "caberjintegral") return "Caberj Integral";
  if (compact === "fiosaude") return "Fio Saúde";
  if (compact === "itau") return "Itaú";
  if (compact === "portoseguro") return "Porto Seguro";
  return name;
}

function descriptionCellClass(column) {
  const normalized = normalizedText(column);
  const classes = [];
  if (/valor|glosa|falta|pcc|irrf|iss|inss/.test(normalized)) classes.push("number");
  if (normalized.includes("glosa")) classes.push("glosa");
  if (/data|previsao/.test(normalized)) classes.push("date-cell");
  if (/numero|processo|lote|guia|codigo/.test(normalized)) classes.push("identifier-cell");
  if (/download|arquivo/.test(normalized)) classes.push("download-cell");
  if (/nome|beneficiario|descricao|observacao|paciente/.test(normalized)) classes.push("text-cell");
  if (normalized === "valor producao") classes.push("value-production");
  if (normalized.includes("previsao pagamento")) classes.push("payment-forecast");
  return classes.join(" ");
}

function descriptionColumnWeight(column, index, description) {
  const normalized = normalizedText(column);
  const rows = [...(description.rows || []), ...(description.total?.length ? [description.total] : [])];
  const longestValue = rows.reduce((length, row) => Math.max(length, String(row[index] || "").trim().length), 0);
  const longestWord = String(column).trim().split(/\s+/).reduce((length, word) => Math.max(length, word.length), 0);
  if (/^pcc|^irrf|^iss|^inss/.test(normalized)) return Math.max(7, Math.min(longestValue, 10));
  if (/data|previsao/.test(normalized)) return Math.max(10, Math.min(longestValue, 12));
  if (/valor|glosa|falta/.test(normalized)) return Math.max(8, Math.min(longestValue, 12));
  if (/numero|codigo|guia|lote|processo|tuss|documento/.test(normalized)) return Math.max(7, Math.min(longestValue, 13));
  if (/nome|beneficiario|descricao|observacao|paciente|download|arquivo|status/.test(normalized)) {
    return Math.max(12, Math.min(Math.max(longestValue, longestWord), 18));
  }
  return Math.max(7, Math.min(Math.max(longestValue, longestWord), 16));
}

function descriptionColumnWidths(description) {
  const weights = description.columns.map((column, index) => descriptionColumnWeight(column, index, description));
  const total = weights.reduce((sum, weight) => sum + weight, 0) || 1;
  return weights.map((weight) => (weight / total) * 100);
}

function tableColumnGroup(description) {
  return descriptionColumnWidths(description)
    .map((width) => `<col style="width:${width.toFixed(2)}%">`)
    .join("");
}

function renderDescriptionColumnWidths(description) {
  elements["description-payment-columns"].innerHTML = tableColumnGroup(description);
}

function descriptionColumnLabel(column) {
  const normalized = normalizedText(column);
  if (normalized === "numero processo") return "Processo";
  if (normalized === "numero lote") return "Lote";
  if (normalized === "valor producao") return "Valor<br>Produção";
  if (normalized === "valor pagamento") return "Valor<br>Pagamento";
  if (normalized.includes("previsao pagamento")) return "Previsão<br>Pagamento";
  if (normalized.includes("pcc")) return '<span title="PIS/COFINS/CSLL">PCC</span>';
  return escapeHtml(column);
}

function renderPaymentDescription(report) {
  elements["report-document-title"].textContent = report.title || "Relatório de demonstrativos de pagamento";
  elements["report-payment-date"].textContent = report.paymentDateText || report.paymentDates?.join(" · ") || "Não informado";
  elements["report-generated-date"].textContent = report.generatedAt || "Não informado";
  elements["report-processed-period"].textContent = report.processedPeriod || (report.periodMonthName && report.periodYear ? `${report.periodMonthName.toLocaleUpperCase("pt-BR")}/${report.periodYear}` : "Não informado");
  const projectFolder = String(report.filePath || "").replace(/[\\/][^\\/]+$/, "");
  elements["report-project-folder"].disabled = !report.id;
  elements["report-project-folder"].title = projectFolder
    ? `Abrir ${projectFolder}`
    : "Abrir a pasta desta competência no Explorador de Arquivos";

  const description = report.paymentDescription || { columns: [], rows: [], total: [] };
  const descriptionTable = document.querySelector(".description-payment-table");
  const tableScroll = descriptionTable.closest(".table-scroll");
  descriptionTable.classList.remove("fit-screen", "extra-wide");
  tableScroll.classList.remove("fit-screen-scroll");
  renderDescriptionColumnWidths(description);
  elements["description-payment-head"].innerHTML = description.columns.length
    ? `<tr>${description.columns.map((column) => `<th class="${descriptionCellClass(column)}">${descriptionColumnLabel(column)}</th>`).join("")}</tr>`
    : "";
  elements["description-payment-body"].innerHTML = description.rows.length
    ? description.rows.map((row) => `<tr>${description.columns.map((column, index) => `<td class="${descriptionCellClass(column)}">${escapeHtml(row[index] || "—")}</td>`).join("")}</tr>`).join("")
    : '<tr><td class="table-empty">A tabela DESCRIÇÃO PAGAMENTO não foi encontrada neste relatório.</td></tr>';
  elements["description-payment-foot"].innerHTML = description.total?.length
    ? `<tr>${description.columns.map((column, index) => `<td class="${descriptionCellClass(column)}">${escapeHtml(description.total[index] || "")}</td>`).join("")}</tr>`
    : "";
  const fitScreen = description.columns.length > 6 || descriptionTable.scrollWidth > tableScroll.clientWidth + 1;
  descriptionTable.classList.toggle("fit-screen", fitScreen);
  descriptionTable.classList.toggle("extra-wide", fitScreen && description.columns.length > 10);
  tableScroll.classList.toggle("fit-screen-scroll", fitScreen);
}

function renderGuideInformation(report) {
  const groups = report.guideInformation || [];
  const { namedPatients, unnamedRows } = report.guidePatientSummary;
  const patientSummary = namedPatients
    ? `${namedPatients.toLocaleString("pt-BR")} ${namedPatients === 1 ? "paciente identificado" : "pacientes identificados"} por nome`
    : "O relatório não informa os nomes dos pacientes.";
  const missingNames = namedPatients && unnamedRows
    ? ` · ${unnamedRows.toLocaleString("pt-BR")} ${unnamedRows === 1 ? "linha sem nome" : "linhas sem nome"}`
    : "";
  elements["guide-groups"].innerHTML = groups.length
    ? `<div class="config-message">${patientSummary}${missingNames}</div>` + groups.map((group) => `
      <article class="guide-group">
        <header class="guide-group-heading">
          <span><small>Data de pagamento</small><strong>${escapeHtml(group.paymentDate || "Não informada")}</strong></span>
          <span class="guide-count">${group.guideCount.toLocaleString("pt-BR")} ${group.guideCount === 1 ? "guia" : "guias"}</span>
        </header>
        <div class="table-scroll">
          <table class="guide-table${group.columns.length > 10 ? " extra-wide" : ""}">
            <colgroup>${tableColumnGroup(group)}</colgroup>
            <thead><tr>${group.columns.map((column) => `<th class="${descriptionCellClass(column)}">${escapeHtml(column)}</th>`).join("")}</tr></thead>
            <tbody>${group.rows.map((row) => `<tr>${group.columns.map((column, index) => `<td class="${descriptionCellClass(column)}">${escapeHtml(row[index] || "—")}</td>`).join("")}</tr>`).join("")}</tbody>
            ${group.total?.length ? `<tfoot><tr>${group.columns.map((column, index) => `<td class="${descriptionCellClass(column)}">${escapeHtml(group.total[index] || "")}</td>`).join("")}</tr></tfoot>` : ""}
          </table>
        </div>
      </article>
    `).join("")
    : '<div class="config-message">Nenhuma tabela de guias foi encontrada neste relatório.</div>';
}

function renderFullReport(report) {
  elements["raw-report-text"].textContent = report.rawText || "";
}

function formatCount(value) {
  return Number(value || 0).toLocaleString("pt-BR");
}

function showTussState(stateName) {
  elements["tuss-loading"].classList.toggle("hidden", stateName !== "loading");
  elements["tuss-unavailable"].classList.toggle("hidden", stateName !== "unavailable");
  elements["tuss-content"].classList.toggle("hidden", stateName !== "content");
}

function renderTussUnavailable(title, message) {
  elements["tuss-unavailable-title"].textContent = title;
  elements["tuss-unavailable-message"].textContent = message;
  elements["tuss-apply"].disabled = true;
  showTussState("unavailable");
}

function tussStatus(file) {
  if (file.correctionStatus === "corrected") return { icon: "✓", label: "Corrigido" };
  if (file.correctionStatus === "pending") return { icon: "!", label: `Pendente · ${formatCount(file.totalMatches)} correção(ões)` };
  if (file.correctionStatus === "not_needed") return { icon: "✓", label: "Sem ajuste necessário" };
  if (file.status === "no_tuss_column") return { icon: "!", label: "Coluna TUSS não encontrada" };
  if (file.status === "protected") return { icon: "!", label: "Arquivo protegido" };
  return { icon: "!", label: file.error || "Falha na análise" };
}

function renderTussAnalysis(analysis) {
  elements["tuss-result"].classList.add("hidden");
  elements["tuss-result"].innerHTML = "";
  if (!analysis.ready) {
    const title = !analysis.mapping?.found
      ? "Tabela de ajuste não encontrada"
      : analysis.totalFiles === 0
        ? "Demonstrativos não encontrados"
        : "A análise TUSS precisa de atenção";
    renderTussUnavailable(title, (analysis.messages || []).join(" ") || "Não foi possível preparar a comparação desta competência.");
    return;
  }

  elements["tuss-file-count"].textContent = formatCount(analysis.totalFiles);
  elements["tuss-match-count"].textContent = formatCount(analysis.totalMatches);
  elements["tuss-status-text"].textContent = analysis.allCorrected
    ? "Tudo corrigido"
    : `${formatCount(analysis.totalPendingFiles)} pendente(s)`;
  elements["tuss-status-summary"].classList.toggle("is-corrected", analysis.allCorrected);
  elements["tuss-status-summary"].classList.toggle("is-pending", !analysis.allCorrected);
  elements["tuss-files"].innerHTML = analysis.files.map((file) => {
    const correction = tussStatus(file);
    return `
    <article class="tuss-file ${file.status} ${file.correctionStatus || "unavailable"}">
      <div class="tuss-file-main">
        <span class="tuss-file-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24"><path d="M6 3h9l3 3v15H6zM9 11h6M9 15h6M9 7h3" /></svg>
        </span>
        <span><strong>${escapeHtml(file.fileName)}</strong><small>${escapeHtml(file.relativePath)}</small></span>
      </div>
      <span class="tuss-format">${escapeHtml(file.format)}</span>
      <span class="tuss-file-status"><span class="tuss-status-icon" aria-hidden="true">${correction.icon}</span>${escapeHtml(correction.label)}</span>
      ${file.replacements?.length ? `<div class="tuss-change-list">${file.replacements.map((change) => `
        <span><code>${escapeHtml(change.current)}</code><b>→</b><code>${escapeHtml(change.new)}</code><strong>${formatCount(change.count)}×</strong></span>
      `).join("")}</div>` : ""}
    </article>`;
  }).join("");

  const alreadyApplied = state.tussApplied.has(state.activeId);
  elements["tuss-apply"].disabled = analysis.totalPendingMatches === 0 || alreadyApplied;
  elements["tuss-apply"].textContent = "Gerar";
  showTussState("content");
}

async function loadTussAnalysis({ force = false } = {}) {
  const report = activeReport();
  if (!report) return;
  if (!force && state.tussCache.has(report.id)) {
    renderTussAnalysis(state.tussCache.get(report.id));
    return;
  }
  if (!force && state.tussLoadingFor === report.id) return;
  if (force) {
    state.tussCache.delete(report.id);
    state.tussApplied.delete(report.id);
  }
  const requestToken = ++state.tussRequestToken;
  state.tussLoadingFor = report.id;
  elements["tuss-apply"].disabled = true;
  showTussState("loading");
  elements["tuss-result"].classList.add("hidden");
  try {
    const response = await fetch(`/api/tuss-analysis?reportId=${encodeURIComponent(report.id)}`, { cache: "no-store" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.detail || data.error || "Erro desconhecido");
    state.tussCache.set(report.id, data);
    if (requestToken === state.tussRequestToken && state.activeId === report.id) renderTussAnalysis(data);
  } catch (error) {
    if (requestToken === state.tussRequestToken && state.activeId === report.id) renderTussUnavailable("Não foi possível analisar os códigos TUSS", error.message);
  } finally {
    if (state.tussLoadingFor === report.id) state.tussLoadingFor = null;
  }
}

function tussCellDisplay(value, columnLabel) {
  if (value === null || value === undefined) return "";
  if (typeof value === "number" && normalizedText(columnLabel) === "valor") {
    return value.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  return String(value);
}

function showTussTableMessage(message, isError = false) {
  elements["tuss-table-message"].textContent = message;
  elements["tuss-table-message"].classList.toggle("hidden", !message);
  elements["tuss-table-message"].classList.toggle("is-error", isError);
}

function availablePlanSettingsNames() {
  const names = new Set();
  for (const report of state.data?.reports || []) names.add(canonicalPlanDisplayName(report.agreement));
  for (const table of state.tussTables) names.add(canonicalPlanDisplayName(table.planName));
  for (const plan of state.planCredentials) names.add(canonicalPlanDisplayName(plan.planName));
  return [...names].filter(Boolean).sort((left, right) => left.localeCompare(right, "pt-BR"));
}

function updatePlanHeading() {
  if (state.activeTab !== "plans") return;
  const sectionTitle = state.planView === "tuss" ? "Ajuste TUSS" : "Login e senha";
  const planName = state.selectedPlanName || "Convênios";
  elements.agreement.innerHTML = `${escapeHtml(sectionTitle)} <span class="plan-heading-name">- ${escapeHtml(planName)}</span>`;
  elements["report-subtitle"].textContent = "";
  elements["report-subtitle"].classList.add("hidden");
}

function renderPlanSettingsSelect() {
  const plans = availablePlanSettingsNames();
  state.selectedPlanName = canonicalPlanDisplayName(state.selectedPlanName);
  if (!plans.includes(state.selectedPlanName)) {
    const activePlanName = canonicalPlanDisplayName(activeReport()?.agreement);
    state.selectedPlanName = activePlanName && plans.includes(activePlanName)
      ? activePlanName
      : plans[0] || "";
  }
  elements["plan-settings-select"].innerHTML = plans.length
    ? plans.map((planName) => `<option value="${escapeHtml(planName)}">${escapeHtml(planName)}</option>`).join("")
    : '<option value="">Nenhum convênio disponível</option>';
  elements["plan-settings-select"].value = state.selectedPlanName;
  elements["plan-settings-select"].disabled = plans.length === 0;
  updatePlanHeading();
}

function renderTussTables() {
  renderPlanSettingsSelect();
  const tables = state.tussTables.filter((table) => canonicalPlanDisplayName(table.planName) === state.selectedPlanName);
  if (!state.tussTables.length) {
    elements["tuss-table-list"].innerHTML = "";
    elements["tuss-table-list"].classList.add("hidden");
    showTussTableMessage("Nenhuma tabela Ajuste Codigo TUSS.xlsx foi encontrada nos convênios.");
    return;
  }
  if (!tables.length) {
    elements["tuss-table-list"].innerHTML = "";
    elements["tuss-table-list"].classList.add("hidden");
    showTussTableMessage(`Nenhuma tabela Ajuste Codigo TUSS.xlsx foi encontrada para ${state.selectedPlanName}.`);
    return;
  }

  showTussTableMessage("");
  elements["tuss-table-list"].innerHTML = tables.map((table) => `
    <article class="tuss-table-card" data-table-id="${escapeHtml(table.id)}">
      <header class="tuss-table-card-header">
        <span class="tuss-table-plan"><span class="config-row-dot" aria-hidden="true"></span><span><strong>${escapeHtml(canonicalPlanDisplayName(table.planName))}</strong><small>${escapeHtml(table.fileName)} · ${escapeHtml(table.sheetName)}</small></span></span>
        <span class="tuss-table-card-actions">
          <button class="tuss-table-add-row" type="button" data-tuss-add title="Adicionar linha à tabela">
            <span aria-hidden="true">+</span> Adicionar linha
          </button>
          <button class="tuss-table-save-button" type="button" data-tuss-save ${state.tussTableDirty.has(table.id) ? "" : "disabled"}>Salvar</button>
        </span>
      </header>
      <div class="table-scroll">
        <table class="tuss-edit-table${table.columns.length > 8 ? " extra-wide" : ""}">
          <thead><tr>${table.columns.map((column) => `<th>${escapeHtml(column.label)}</th>`).join("")}<th class="tuss-row-action-heading"><span class="visually-hidden">Ações</span></th></tr></thead>
          <tbody>
            ${table.rows.length ? table.rows.map((row, rowIndex) => `
              <tr>
                ${table.columns.map((column, columnIndex) => `<td><input type="text" value="${escapeHtml(tussCellDisplay(row.values[columnIndex], column.label))}" data-tuss-row="${rowIndex}" data-tuss-column="${columnIndex}" aria-label="${escapeHtml(column.label)} da linha ${rowIndex + 1}" /></td>`).join("")}
                <td class="tuss-row-action">
                  <button type="button" data-tuss-remove="${rowIndex}" title="Excluir linha" aria-label="Excluir linha ${rowIndex + 1}">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 11v5M14 11v5" /></svg>
                  </button>
                </td>
              </tr>
            `).join("") : `<tr class="tuss-empty-table"><td colspan="${table.columns.length + 1}">A tabela está vazia.</td></tr>`}
          </tbody>
        </table>
      </div>
    </article>
  `).join("");
  elements["tuss-table-list"].classList.remove("hidden");
}

async function loadTussTables({ force = false, quiet = false } = {}) {
  if (state.tussTablesLoaded && !force) {
    renderTussTables();
    return;
  }
  if (state.tussTablesLoading) return;
  state.tussTablesLoading = true;
  if (!quiet) {
    elements["tuss-table-loading"].classList.remove("hidden");
    elements["tuss-table-list"].classList.add("hidden");
    showTussTableMessage("");
  }
  try {
    const response = await fetch("/api/tuss-tables", { cache: "no-store" });
    const data = await readApiResponse(response);
    state.tussTables = data.tables || [];
    state.tussTablesLoaded = true;
    state.tussTableDirty.clear();
    state.tussTableRevisions.clear();
    renderTussTables();
    if (data.errors?.length) {
      showToast(`${data.errors.length} tabela(s) TUSS precisam de atenção`);
    }
  } catch (error) {
    state.tussTablesLoaded = false;
    if (quiet) showToast(error.message);
    else showTussTableMessage(error.message, true);
  } finally {
    state.tussTablesLoading = false;
    if (!quiet) elements["tuss-table-loading"].classList.add("hidden");
  }
}

function canAutoRefreshPlanSettings() {
  const activeElement = document.activeElement;
  if (state.activeTab !== "plans" || document.visibilityState !== "visible") return false;
  if (state.planView === "credentials") {
    return state.planCredentialDirty.size === 0
      && state.planCredentialSaving.size === 0
      && !activeElement?.closest?.("#plan-credentials-list");
  }
  return state.planView === "tuss"
    && document.visibilityState === "visible"
    && state.tussTableDirty.size === 0
    && state.tussTableSaving.size === 0
    && !activeElement?.closest?.("#tuss-table-list");
}

function autoRefreshPlanSettings() {
  if (!canAutoRefreshPlanSettings()) return;
  if (state.planView === "credentials") loadPlanCredentials({ force: true, quiet: true });
  else loadTussTables({ force: true, quiet: true });
}

function tussTableById(tableId) {
  return state.tussTables.find((table) => table.id === tableId);
}

function updateTussSaveButton(tableId, saving = false) {
  const button = elements["tuss-table-list"].querySelector(`[data-table-id="${tableId}"] [data-tuss-save]`);
  if (!button) return;
  button.disabled = saving || !state.tussTableDirty.has(tableId);
  button.textContent = saving ? "Salvando..." : "Salvar";
}

function markTussTableDirty(tableId) {
  state.tussTableDirty.add(tableId);
  updateTussSaveButton(tableId);
}

async function saveTussTable(tableId) {
  const table = tussTableById(tableId);
  if (!table || !state.tussTableDirty.has(tableId) || state.tussTableSaving.has(tableId)) return;

  state.tussTableSaving.add(tableId);
  updateTussSaveButton(tableId, true);
  const revision = state.tussTableRevisions.get(tableId) || 0;
  const rows = table.rows.map((row) => ({ values: [...row.values] }));
  try {
    const response = await fetch("/api/tuss-tables", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tableId, version: table.version, rows }),
    });
    const data = await readApiResponse(response);
    const currentRevision = state.tussTableRevisions.get(tableId) || 0;
    if (currentRevision === revision) {
      const index = state.tussTables.findIndex((item) => item.id === tableId);
      if (index >= 0) state.tussTables[index] = data.table;
      state.tussTableDirty.delete(tableId);
      showToast("Tabela TUSS salva no arquivo Excel");
    } else {
      table.version = data.table.version;
      state.tussTableDirty.add(tableId);
    }
  } catch (error) {
    showToast(error.message);
  } finally {
    state.tussTableSaving.delete(tableId);
    updateTussSaveButton(tableId);
  }
}

function showPlanCredentialsMessage(message, isError = false) {
  elements["plan-credentials-message"].textContent = message;
  elements["plan-credentials-message"].classList.toggle("hidden", !message);
  elements["plan-credentials-message"].classList.toggle("is-error", isError);
}

function renderPlanCredentials() {
  renderPlanSettingsSelect();
  const plans = state.planCredentials.filter((plan) => canonicalPlanDisplayName(plan.planName) === state.selectedPlanName);
  if (!state.planCredentials.length) {
    elements["plan-credentials-list"].innerHTML = "";
    elements["plan-credentials-list"].classList.add("hidden");
    showPlanCredentialsMessage("Nenhum arquivo LoginSenha.txt foi encontrado nos convênios.");
    return;
  }
  if (!plans.length) {
    elements["plan-credentials-list"].innerHTML = "";
    elements["plan-credentials-list"].classList.add("hidden");
    showPlanCredentialsMessage(`Nenhum arquivo LoginSenha.txt foi encontrado para ${state.selectedPlanName}.`);
    return;
  }

  showPlanCredentialsMessage("");
  elements["plan-credentials-list"].innerHTML = plans.map((plan) => `
    <article class="credential-card" data-credential-id="${escapeHtml(plan.id)}">
      <header class="tuss-table-card-header">
        <span class="tuss-table-plan"><span class="config-row-dot" aria-hidden="true"></span><span><strong>${escapeHtml(canonicalPlanDisplayName(plan.planName))}</strong><small>${escapeHtml(plan.fileName)}</small></span></span>
        <button class="tuss-table-save-button credential-save-button ${state.planCredentialDirty.has(plan.id) ? "" : "hidden"}" type="button" data-credential-save>Salvar</button>
      </header>
      <div class="credential-fields">
        ${plan.fields.map((field) => `
          <label class="credential-field">
            <span>${escapeHtml(field.label)}</span>
            <span class="credential-input-wrap">
              <input type="${field.sensitive ? "password" : "text"}" value="${escapeHtml(field.value)}" data-credential-field="${escapeHtml(field.id)}" autocomplete="off" spellcheck="false" />
              ${field.sensitive ? `<button type="button" data-credential-reveal="${escapeHtml(field.id)}" title="Mostrar senha" aria-label="Mostrar ${escapeHtml(field.label)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="3"/></svg></button>` : ""}
            </span>
          </label>
        `).join("")}
      </div>
    </article>
  `).join("");
  elements["plan-credentials-list"].classList.remove("hidden");
}

async function loadPlanCredentials({ force = false, quiet = false } = {}) {
  if (state.planCredentialsLoaded && !force) {
    renderPlanCredentials();
    return;
  }
  if (state.planCredentialsLoading) return;
  state.planCredentialsLoading = true;
  if (!quiet) {
    elements["plan-credentials-loading"].classList.remove("hidden");
    elements["plan-credentials-list"].classList.add("hidden");
    showPlanCredentialsMessage("");
  }
  try {
    const response = await fetch("/api/plan-credentials", { cache: "no-store" });
    const data = await readApiResponse(response);
    state.planCredentials = data.plans || [];
    state.planCredentialsLoaded = true;
    state.planCredentialDirty.clear();
    state.planCredentialRevisions.clear();
    renderPlanCredentials();
    if (data.errors?.length) showToast(`${data.errors.length} arquivo(s) de acesso precisam de atenção`);
  } catch (error) {
    state.planCredentialsLoaded = false;
    if (quiet) showToast(error.message);
    else showPlanCredentialsMessage(error.message, true);
  } finally {
    state.planCredentialsLoading = false;
    if (!quiet) elements["plan-credentials-loading"].classList.add("hidden");
  }
}

function planCredentialById(planId) {
  return state.planCredentials.find((plan) => plan.id === planId);
}

function updatePlanCredentialSaveButton(planId, saving = false) {
  const button = elements["plan-credentials-list"].querySelector(`[data-credential-id="${planId}"] [data-credential-save]`);
  if (!button) return;
  button.classList.toggle("hidden", !saving && !state.planCredentialDirty.has(planId));
  button.disabled = saving;
  button.textContent = saving ? "Salvando..." : "Salvar";
}

function markPlanCredentialDirty(planId) {
  state.planCredentialDirty.add(planId);
  updatePlanCredentialSaveButton(planId);
}

async function savePlanCredentials(planId) {
  const plan = planCredentialById(planId);
  if (!plan || !state.planCredentialDirty.has(planId) || state.planCredentialSaving.has(planId)) return;
  state.planCredentialSaving.add(planId);
  updatePlanCredentialSaveButton(planId, true);
  const revision = state.planCredentialRevisions.get(planId) || 0;
  const fields = plan.fields.map((field) => ({ id: field.id, value: field.value }));
  try {
    const response = await fetch("/api/plan-credentials", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ planId, version: plan.version, fields }),
    });
    const data = await readApiResponse(response);
    const currentRevision = state.planCredentialRevisions.get(planId) || 0;
    if (currentRevision === revision) {
      const index = state.planCredentials.findIndex((item) => item.id === planId);
      if (index >= 0) state.planCredentials[index] = data.plan;
      state.planCredentialDirty.delete(planId);
      showToast("Login e senha salvos no arquivo");
    } else {
      plan.version = data.plan.version;
      state.planCredentialDirty.add(planId);
    }
  } catch (error) {
    showToast(error.message);
  } finally {
    state.planCredentialSaving.delete(planId);
    updatePlanCredentialSaveButton(planId);
  }
}

const readonlyReportLabels = {
  medical: {
    title: "Conta Médica",
    empty: "Nenhum relatório de conta médica foi encontrado.",
  },
  import: {
    title: "Importação na plataforma ASA",
    empty: "Nenhum relatório de importação foi encontrado.",
  },
};

function readonlyElement(type, suffix) {
  return elements[`${type}-${suffix}`];
}

function showReadonlyMessage(type, message, isError = false) {
  const messageElement = readonlyElement(type, "message");
  messageElement.textContent = message;
  messageElement.classList.toggle("hidden", !message);
  messageElement.classList.toggle("is-error", isError);
}

function medicalTableWithGlosa(sourceTable) {
  const table = sourceTable || { columns: [], rows: [], total: [] };
  const normalizedColumns = table.columns.map(normalizedText);
  if (normalizedColumns.includes("glosa")) return table;
  const valueIndex = normalizedColumns.findIndex((column) => column === "valor");
  const informedIndex = normalizedColumns.findIndex((column) => column === "valor informado");
  if (valueIndex < 0 || informedIndex < 0) return table;

  const parseMoney = (value) => {
    const normalized = String(value || "").replace(/R\$/gi, "").replace(/\s/g, "").replace(/\./g, "").replace(",", ".");
    const number = Number.parseFloat(normalized);
    return Number.isFinite(number) ? number : null;
  };
  const addGlosa = (values) => {
    const row = [...values];
    const value = parseMoney(values[valueIndex]);
    const informed = parseMoney(values[informedIndex]);
    const glosa = value === null || informed === null
      ? ""
      : new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(informed - value).replace(/\s/g, " ");
    row.splice(informedIndex + 1, 0, glosa);
    return row;
  };
  const columns = [...table.columns];
  columns.splice(informedIndex + 1, 0, "Glosa");
  return {
    columns,
    rows: table.rows.map(addGlosa),
    total: table.total?.length ? addGlosa(table.total) : [],
  };
}

function renderMedicalTable(document) {
  const table = medicalTableWithGlosa(document.medicalTable);
  elements["medical-row-count"].textContent = `${table.rows.length.toLocaleString("pt-BR")} linha(s)`;
  elements["medical-table"].innerHTML = table.columns.length
    ? `<div class="table-scroll">
        <table class="guide-table medical-guide-table${table.columns.length > 10 ? " extra-wide" : ""}">
          <colgroup>${tableColumnGroup(table)}</colgroup>
          <thead><tr>${table.columns.map((column) => `<th class="${descriptionCellClass(column)}">${escapeHtml(column)}</th>`).join("")}</tr></thead>
          <tbody>${table.rows.map((row) => `<tr>${table.columns.map((column, index) => `<td class="${descriptionCellClass(column)}">${escapeHtml(row[index] || "—")}</td>`).join("")}</tr>`).join("")}</tbody>
          ${table.total?.length ? `<tfoot><tr>${table.columns.map((column, index) => `<td class="${descriptionCellClass(column)}">${escapeHtml(table.total[index] || "")}</td>`).join("")}</tr></tfoot>` : ""}
        </table>
      </div>`
    : '<div class="medical-table-empty">Não foi possível identificar a tabela neste relatório.</div>';
}

function splitImportPipeRow(line) {
  const values = String(line).split("|").map((value) => value.trim().replace(/\s+/g, " "));
  if (!values[0]) values.shift();
  if (!values.at(-1)) values.pop();
  return values;
}

function parseImportTablesFromText(rawText = "") {
  const lines = String(rawText).replace(/\r\n?/g, "\n").split("\n");
  const notImported = { columns: [], rows: [], total: [] };
  const invalidPatients = { columns: [], rows: [], total: [] };

  const notImportedHeader = lines.findIndex((line) => line.includes("|") && normalizedText(line).includes("numero guia"));
  if (notImportedHeader >= 0) {
    notImported.columns = splitImportPipeRow(lines[notImportedHeader]);
    for (let index = notImportedHeader + 1; index < lines.length; index += 1) {
      const line = lines[index];
      if (/^\s*_{5,}\s*$/.test(line) && notImported.rows.length) break;
      if (!line.includes("|")) continue;
      const values = splitImportPipeRow(line);
      if (values.every((value) => !value || /^-+$/.test(value))) continue;
      while (values.length < notImported.columns.length) values.push("");
      if (values.slice(0, -1).every((value) => !value) && values.at(-1) && notImported.rows.length) {
        const previous = notImported.rows.at(-1);
        previous[notImported.columns.length - 1] = `${previous.at(-1)} ${values.at(-1)}`.trim();
      } else {
        notImported.rows.push(values.slice(0, notImported.columns.length));
      }
    }
    const totalMatch = lines.find((line) => normalizedText(line).startsWith("soma das"))?.match(/Soma das\s+(\d+)\s+linhas\s*:\s*(R\$\s*[\d.]+,\d{2})/i);
    if (totalMatch) {
      notImported.total = Array.from({ length: notImported.columns.length }, () => "");
      notImported.total[0] = `TOTAL (${totalMatch[1]} linhas)`;
      const valueIndex = notImported.columns.findIndex((column) => normalizedText(column).includes("valor recebido"));
      if (valueIndex >= 0) notImported.total[valueIndex] = totalMatch[2].trim();
    }
  }

  const invalidHeader = lines.findIndex((line) => normalizedText(line).startsWith("guia") && normalizedText(line).includes("nome do beneficiario") && normalizedText(line).includes("valor informado"));
  if (invalidHeader >= 0) {
    invalidPatients.columns = ["Guia", "Nome do Beneficiário", "Valor Informado", "Valor Liberado", "Falta", "Status"];
    const rowPattern = /^\s*(\S+)\s{2,}(.+?)\s{2,}([\d.]+,\d{2})\s+([\d.]+,\d{2})\s+([\d.]+,\d{2})\s+(.+?)\s*$/;
    for (let index = invalidHeader + 1; index < lines.length; index += 1) {
      const line = lines[index];
      if (/^\s*-{5,}\s*$/.test(line) && invalidPatients.rows.length) break;
      const match = line.match(rowPattern);
      if (match) invalidPatients.rows.push(match.slice(1).map((value) => value.trim().replace(/\s+/g, " ")));
    }
    const totalMatch = lines.find((line) => normalizedText(line).startsWith("total em aberto"))?.match(/Total em aberto\s*:\s*(R\$\s*[\d.]+,\d{2})/i);
    if (totalMatch) {
      invalidPatients.total = Array.from({ length: invalidPatients.columns.length }, () => "");
      invalidPatients.total[0] = "TOTAL EM ABERTO";
      invalidPatients.total[4] = totalMatch[1].trim();
    }
  }

  return { notImported, invalidPatients };
}

function importColumnLabel(column) {
  const normalized = normalizedText(column);
  const labels = {
    "referencia tuss": "Referência<br>TUSS",
    "valor recebido": "Valor<br>Recebido",
    "valor informado": "Valor<br>Informado",
    "valor liberado": "Valor<br>Liberado",
  };
  return labels[normalized] || escapeHtml(column);
}

function importTableMarkup(title, table, emptyMessage) {
  const safeTable = table || { columns: [], rows: [], total: [] };
  return `<article class="guide-group import-table-group">
    <header class="guide-group-heading">
      <span><strong>${escapeHtml(title)}</strong></span>
      <span class="guide-count">${safeTable.rows.length.toLocaleString("pt-BR")} linha(s)</span>
    </header>
    ${safeTable.columns.length
      ? `<div class="table-scroll">
          <table class="guide-table import-result-table${safeTable.columns.length > 10 ? " extra-wide" : ""}">
            <colgroup>${tableColumnGroup(safeTable)}</colgroup>
            <thead><tr>${safeTable.columns.map((column) => `<th class="${descriptionCellClass(column)}">${importColumnLabel(column)}</th>`).join("")}</tr></thead>
            <tbody>${safeTable.rows.map((row) => `<tr>${safeTable.columns.map((column, index) => `<td class="${descriptionCellClass(column)}">${escapeHtml(row[index] || "—")}</td>`).join("")}</tr>`).join("")}</tbody>
            ${safeTable.total?.length ? `<tfoot><tr>${safeTable.columns.map((column, index) => `<td class="${descriptionCellClass(column)}">${escapeHtml(safeTable.total[index] || "")}</td>`).join("")}</tr></tfoot>` : ""}
          </table>
        </div>`
      : `<div class="import-table-empty">${escapeHtml(emptyMessage)}</div>`}
  </article>`;
}

function setImportView(view) {
  state.importInnerView = view === "full" ? "full" : "summary";
  elements["import-summary-view"].classList.toggle("hidden", state.importInnerView !== "summary");
  elements["import-full-view"].classList.toggle("hidden", state.importInnerView !== "full");
  elements["import-inner-tabs"].querySelectorAll("[data-import-view]").forEach((button) => {
    button.classList.toggle("active", button.dataset.importView === state.importInnerView);
  });
}

function renderImportReport(document) {
  const parsedTables = parseImportTablesFromText(document.rawText || "");
  const sourceTables = document.importTables || {};
  const tableWithFallback = (parsedTable, sourceTable) => (
    parsedTable?.columns?.length || parsedTable?.rows?.length
      ? parsedTable
      : (sourceTable || parsedTable || { columns: [], rows: [], total: [] })
  );
  const tables = {
    notImported: tableWithFallback(parsedTables.notImported, sourceTables.notImported),
    invalidPatients: tableWithFallback(parsedTables.invalidPatients, sourceTables.invalidPatients),
  };
  elements["import-not-imported-table"].innerHTML = importTableMarkup(
    "LINHAS NÃO IMPORTADAS",
    tables.notImported,
    "Nenhuma linha não importada foi registrada neste relatório.",
  );
  elements["import-invalid-patients-table"].innerHTML = importTableMarkup(
    "PACIENTES INEXISTENTE OU VALOR INCORRETO",
    tables.invalidPatients,
    "Nenhum paciente inexistente ou com valor incorreto foi registrado neste relatório.",
  );
  elements["import-raw-report"].textContent = document.rawText || "";
  setImportView(state.importInnerView);
}

function renderReadonlyReports(type) {
  const documents = state.readonlyDocuments[type] || [];
  const selection = state.readonlySelection[type];
  const planSelect = readonlyElement(type, "plan-select");
  const fileSelect = readonlyElement(type, "file-select");
  const content = readonlyElement(type, "content");
  const plans = [...new Set(documents.map((document) => document.planName))]
    .sort((left, right) => left.localeCompare(right, "pt-BR"));

  if (!plans.length) {
    selection.planName = "";
    selection.documentId = "";
    planSelect.innerHTML = '<option value="">Nenhum convênio disponível</option>';
    fileSelect.innerHTML = '<option value="">Nenhum relatório disponível</option>';
    planSelect.disabled = true;
    fileSelect.disabled = true;
    content.classList.add("hidden");
    showReadonlyMessage(type, readonlyReportLabels[type].empty);
    return;
  }

  if (!plans.includes(selection.planName)) selection.planName = plans[0];
  planSelect.innerHTML = plans
    .map((planName) => `<option value="${escapeHtml(planName)}">${escapeHtml(planName)}</option>`)
    .join("");
  planSelect.value = selection.planName;
  planSelect.disabled = false;

  const available = documents.filter((document) => document.planName === selection.planName);
  if (!available.some((document) => document.id === selection.documentId)) {
    selection.documentId = available[0]?.id || "";
  }
  fileSelect.innerHTML = available
    .map((document) => `<option value="${escapeHtml(document.id)}">${escapeHtml(`${document.reportDate} · ${document.periodLabel}`)}</option>`)
    .join("");
  fileSelect.value = selection.documentId;
  fileSelect.disabled = available.length === 0;

  const document = available.find((item) => item.id === selection.documentId);
  if (!document) {
    content.classList.add("hidden");
    showReadonlyMessage(type, readonlyReportLabels[type].empty);
    return;
  }

  readonlyElement(type, "file-name").textContent = document.fileName;
  readonlyElement(type, "file-meta").textContent = `${document.planName} · ${document.periodLabel} · ${document.relativePath}`;
  if (type === "medical") renderMedicalTable(document);
  else renderImportReport(document);
  content.classList.remove("hidden");
  showReadonlyMessage(type, "");

  if (state.activeTab === type) {
    elements.agreement.textContent = document.planName;
    elements["report-subtitle"].textContent = readonlyReportLabels[type].title;
    elements["report-subtitle"].classList.remove("hidden");
  }
}

async function loadReadonlyReports(type, { force = false } = {}) {
  if (state.readonlyLoaded[type] && !force) {
    renderReadonlyReports(type);
    return;
  }

  const loading = readonlyElement(type, "loading");
  loading.classList.remove("hidden");
  readonlyElement(type, "content").classList.add("hidden");
  showReadonlyMessage(type, "");
  try {
    const response = await fetch(`/api/readonly-reports?type=${encodeURIComponent(type)}`, { cache: "no-store" });
    const data = await readApiResponse(response);
    state.readonlyDocuments[type] = data.documents || [];
    state.readonlyLoaded[type] = true;
    renderReadonlyReports(type);
  } catch (error) {
    state.readonlyLoaded[type] = false;
    showReadonlyMessage(type, error.message, true);
  } finally {
    loading.classList.add("hidden");
  }
}

function updateReportSelectionVisibility() {
  const visible = ["overview", "guides"].includes(state.activeTab);
  elements["report-internal-menu"].classList.toggle("hidden", !visible);
  elements["header-period-filter"].classList.toggle("hidden", !visible);
  elements["header-plan-filter"].classList.toggle("hidden", !visible);
  elements["report-inner-tabs"].classList.toggle("hidden", state.activeTab !== "overview");
}

function setPlanView(view) {
  state.planView = view === "credentials" ? "credentials" : "tuss";
  elements["plan-tuss-view"].classList.toggle("hidden", state.planView !== "tuss");
  elements["plan-credentials-view"].classList.toggle("hidden", state.planView !== "credentials");
  elements["plan-inner-tabs"].querySelectorAll("[data-plan-view]").forEach((button) => {
    button.classList.toggle("active", button.dataset.planView === state.planView);
  });
  updateReportSelectionVisibility();
  if (state.activeTab !== "plans") return;
  renderPlanSettingsSelect();
  updatePlanHeading();
  history.replaceState(null, "", state.planView === "credentials" ? "#login-senha" : "#ajuste-tuss");
  if (state.planView === "tuss") loadTussTables();
  else loadPlanCredentials();
}

function renderActiveReport() {
  const report = activeReport();
  if (!report) return;

  if (["overview", "guides"].includes(state.activeTab)) elements.agreement.textContent = report.agreement;

  renderPaymentDescription(report);
  renderGuideInformation(report);
  renderFullReport(report);
}

function setReportInnerView(view) {
  state.reportInnerView = view === "full" ? "full" : "summary";
  elements["demonstrative-summary"].classList.toggle("hidden", state.reportInnerView !== "summary");
  elements["embedded-full-report"].classList.toggle("hidden", state.reportInnerView !== "full");
  elements["report-inner-tabs"].querySelectorAll("[data-report-view]").forEach((button) => {
    button.classList.toggle("active", button.dataset.reportView === state.reportInnerView);
  });
}

function setTreasuryView(view, { load = true } = {}) {
  state.treasuryView = view === "records" ? "records" : "import";
  elements["treasury-import-view"].classList.toggle("hidden", state.treasuryView !== "import");
  elements["treasury-records-view"].classList.toggle("hidden", state.treasuryView !== "records");
  for (const button of [elements["treasury-import-tab"], elements["treasury-records-tab"]]) {
    const active = button.dataset.treasuryView === state.treasuryView;
    button.classList.toggle("active", active);
    button.setAttribute("aria-selected", String(active));
  }
  if (state.treasuryView === "records" && load) loadTreasuryPayments();
}

function setActiveTab(tab) {
  state.activeTab = tab;
  const titleGroup = document.querySelector(".report-title-group");
  titleGroup.classList.toggle("compact-title", ["home", "treasury", "config", "plans", "payments", "medical", "import"].includes(tab));
  titleGroup.classList.toggle("plan-heading", tab === "plans");
  elements.agreement.classList.toggle("plan-page-title", tab === "plans");
  document.querySelectorAll(".sidebar-nav-tab").forEach((button) => {
    const active = button.dataset.sidebarTab === tab;
    button.classList.toggle("active", active);
    if (active) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  document.querySelectorAll(".primary-panel").forEach((panel) => panel.classList.add("hidden"));
  document.getElementById(`${tab}-panel`).classList.remove("hidden");
  elements["plan-inner-tabs"].classList.toggle("hidden", tab !== "plans");
  elements["treasury-inner-tabs"].classList.toggle("hidden", tab !== "treasury");
  updateReportSelectionVisibility();
  updatePanelVisibility();
  if (tab === "home") {
    elements.agreement.textContent = "Início";
    elements["report-subtitle"].classList.add("hidden");
    window.annualDashboard.open();
  } else if (tab === "treasury") {
    elements.agreement.textContent = "Tesouraria";
    elements["report-subtitle"].textContent = "Pagamentos identificados no extrato";
    elements["report-subtitle"].classList.remove("hidden");
    setTreasuryView(state.treasuryView, { load: false });
  } else if (tab === "config") {
    elements.agreement.textContent = "Configuração de importação";
    elements["report-subtitle"].textContent = "";
    elements["report-subtitle"].classList.add("hidden");
  } else if (tab === "payments") {
    elements.agreement.textContent = "Pagamentos e importações";
    elements["report-subtitle"].textContent = "";
    elements["report-subtitle"].classList.add("hidden");
  } else if (tab === "plans") {
    renderPlanSettingsSelect();
    updatePlanHeading();
  } else if (tab === "guides") {
    elements.agreement.textContent = activeReport()?.agreement || "Guias";
    elements["report-subtitle"].textContent = "Valor total recebido por Guia";
    elements["report-subtitle"].classList.remove("hidden");
  } else if (tab === "medical" || tab === "import") {
    const selection = state.readonlySelection[tab];
    elements.agreement.textContent = selection.planName || readonlyReportLabels[tab].title;
    elements["report-subtitle"].textContent = readonlyReportLabels[tab].title;
    elements["report-subtitle"].classList.remove("hidden");
  } else {
    elements.agreement.textContent = activeReport()?.agreement || "Intermedica";
    elements["report-subtitle"].textContent = "Demonstrativo de pagamento";
    elements["report-subtitle"].classList.remove("hidden");
  }
  if (tab !== "plans") {
    const hashes = {
      home: "#inicio",
      overview: "#demonstrativo",
      treasury: "#tesouraria",
      config: "#configuracao",
      payments: "#pagamentos",
      guides: "#guias",
      medical: "#conta-medica",
      import: "#importacao",
    };
    const hash = hashes[tab] || window.location.pathname;
    history.replaceState(null, "", hash);
  }
  if (tab === "overview") setReportInnerView("summary");
  if (tab === "treasury") loadTreasuryPayments();
  if (tab === "config") loadImportConfig();
  if (tab === "payments") loadControlPayments();
  if (tab === "plans") setPlanView(state.planView);
  if (tab === "medical" || tab === "import") loadReadonlyReports(tab);
}

function showToast(message) {
  elements.toast.textContent = message;
  elements.toast.classList.add("visible");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => elements.toast.classList.remove("visible"), 2200);
}

let appDialogResolve = null;

function closeAppDialog(confirmed = false) {
  elements["app-dialog"].classList.add("hidden");
  elements["app-dialog"].setAttribute("aria-hidden", "true");
  document.body.classList.remove("dialog-open");
  const resolve = appDialogResolve;
  appDialogResolve = null;
  resolve?.(confirmed);
}

function confirmInApp({ title, message, confirmLabel = "Confirmar" }) {
  if (appDialogResolve) closeAppDialog(false);
  elements["app-dialog-title"].textContent = title;
  elements["app-dialog-message"].textContent = message;
  elements["app-dialog-confirm"].textContent = confirmLabel;
  elements["app-dialog"].classList.remove("hidden");
  elements["app-dialog"].setAttribute("aria-hidden", "false");
  document.body.classList.add("dialog-open");
  window.setTimeout(() => elements["app-dialog-cancel"].focus(), 0);
  return new Promise((resolve) => {
    appDialogResolve = resolve;
  });
}

async function readApiResponse(response) {
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(response.ok ? "O servidor retornou uma resposta inválida." : text || "Falha na comunicação com o servidor.");
  }
  if (!response.ok) throw new Error(data.detail || data.error || "Erro desconhecido");
  return data;
}

function friendlyApiError(error) {
  const message = String(error?.message || error || "Erro desconhecido");
  return /failed to fetch|fetch failed|networkerror|erro de rede/i.test(message)
    ? "O servidor do painel não está ativo. Abra o arquivo Iniciar Painel.bat e mantenha a janela do servidor aberta."
    : message;
}

function showStatementMessage(message = "") {
  elements["statement-message"].textContent = message;
  elements["statement-message"].classList.toggle("hidden", !message);
}

function fileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => resolve(String(reader.result).split(",", 2)[1] || ""));
    reader.addEventListener("error", () => reject(new Error("Não foi possível abrir o arquivo selecionado.")));
    reader.readAsDataURL(file);
  });
}

const treasuryBankSymbols = {
  Bradesco: {
    src: "/image/bradesco-logo.jpg",
    className: "is-bradesco",
  },
  "Banco do Brasil": {
    src: "/image/banco_do_brasil_logo.jpg",
    className: "is-banco-brasil",
  },
};

function treasuryCreditedCell(sourceBank = "") {
  const bank = String(sourceBank || "Banco não identificado");
  const symbol = treasuryBankSymbols[bank];
  if (!symbol) {
    return `<span class="treasury-credit"><span class="treasury-bank-symbol is-unknown" aria-hidden="true">¤</span><strong>${escapeHtml(bank)}</strong></span>`;
  }
  return `<span class="treasury-credit"><span class="treasury-bank-symbol ${symbol.className}" aria-hidden="true"><img src="${symbol.src}" alt="" loading="lazy" /></span><strong>${escapeHtml(bank)}</strong></span>`;
}

function isEditableTreasuryPlan(row = {}) {
  return Boolean(String(row.originalPlanName || row.planName || "").trim())
    && /^valorExtrato\d*$/.test(row.paymentKey || "");
}

function treasuryPlanCell(row, index) {
  const editButton = isEditableTreasuryPlan(row)
    ? `<button class="treasury-plan-edit" type="button" data-treasury-edit="${index}" title="Editar nome deste plano" aria-label="Editar nome do plano">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 16-.8 4 4-.8L18.5 7.9l-3.2-3.2L4 16Zm9.9-9.9 3.2 3.2M14.8 5.2l1.4-1.4a1.6 1.6 0 0 1 2.3 0l1.7 1.7a1.6 1.6 0 0 1 0 2.3l-1.4 1.4" /></svg>
      </button>`
    : "";
  return `<span class="treasury-plan"><span class="statement-plan-check" aria-hidden="true">✓</span><span class="treasury-plan-label"><strong>${escapeHtml(row.planName)}</strong>${editButton}</span></span>`;
}

function treasuryPlanEditor(row, index) {
  return `<div class="treasury-plan-editor">
    <input type="text" maxlength="80" value="${escapeHtml(row.planName)}" data-treasury-plan-input aria-label="Novo nome do plano" />
    <button class="is-save" type="button" data-treasury-save="${index}" title="Salvar nome" aria-label="Salvar nome do plano">✓</button>
    <button type="button" data-treasury-cancel="${index}" title="Cancelar" aria-label="Cancelar edição">×</button>
  </div>`;
}

function treasuryAsaCheckbox(row, index, field) {
  const demonstrated = row.demonstradoASA === true;
  const settled = demonstrated && row.quitadoASA === true;
  const isDemonstrated = field === "demonstradoASA";
  const checked = isDemonstrated ? demonstrated : settled;
  const disabled = state.treasuryAsaSaving.has(index) || (!isDemonstrated && !demonstrated);
  const label = isDemonstrated ? "Demonstrado ASA" : "Quitado ASA";
  return `<label class="treasury-asa-check" title="${label}">
    <input type="checkbox" data-treasury-asa="${field}" data-treasury-row-index="${index}" ${checked ? "checked" : ""} ${disabled ? "disabled" : ""} aria-label="${label} para ${escapeHtml(row.planName)}, pagamento de ${escapeHtml(row.paymentDate || "data não informada")}" />
    <span aria-hidden="true"></span>
  </label>`;
}

function applyTreasuryAsaRowState(index, { saving = false } = {}) {
  const row = state.treasuryRows[index];
  const tableRow = elements["statement-plan-list"].querySelector(`[data-treasury-row="${index}"]`);
  if (!row || !tableRow) return;
  row.demonstradoASA = row.demonstradoASA === true;
  row.quitadoASA = row.demonstradoASA && row.quitadoASA === true;
  tableRow.classList.toggle("is-asa-demonstrated", row.demonstradoASA && !row.quitadoASA);
  tableRow.classList.toggle("is-asa-settled", row.quitadoASA);
  const demonstratedInput = tableRow.querySelector('[data-treasury-asa="demonstradoASA"]');
  const settledInput = tableRow.querySelector('[data-treasury-asa="quitadoASA"]');
  if (demonstratedInput) {
    demonstratedInput.checked = row.demonstradoASA;
    demonstratedInput.disabled = saving;
  }
  if (settledInput) {
    settledInput.checked = row.quitadoASA;
    settledInput.disabled = saving || !row.demonstradoASA;
  }
  tableRow.classList.toggle("is-asa-saving", saving);
}

async function saveTreasuryAsaStatus(index, field, checked) {
  if (state.treasuryAsaSaving.has(index)) return;
  const row = state.treasuryRows[index];
  if (!row || !["demonstradoASA", "quitadoASA"].includes(field)) return;
  const previous = {
    demonstradoASA: row.demonstradoASA === true,
    quitadoASA: row.demonstradoASA === true && row.quitadoASA === true,
  };
  if (field === "demonstradoASA") {
    row.demonstradoASA = checked;
    if (!checked) row.quitadoASA = false;
  } else {
    if (checked && !row.demonstradoASA) {
      showToast("Demonstre o pagamento no ASA antes de quitá-lo.");
      applyTreasuryAsaRowState(index);
      return;
    }
    row.quitadoASA = checked;
  }

  state.treasuryAsaSaving.add(index);
  applyTreasuryAsaRowState(index, { saving: true });
  try {
    const response = await fetch("/api/treasury/asa-status", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        originalPlanName: row.originalPlanName || row.planName,
        paymentDate: row.paymentDate,
        sourceBank: row.sourceBank,
        paymentKey: row.paymentKey,
        demonstradoASA: row.demonstradoASA,
        quitadoASA: row.quitadoASA,
      }),
    });
    await readApiResponse(response);
    const stage = row.quitadoASA ? "Quitado ASA" : row.demonstradoASA ? "Demonstrado ASA" : "Controle ASA removido";
    elements["statement-save-status"].textContent = `${stage} salvo no Firebase de teste`;
    elements["statement-save-status"].classList.remove("is-error");
  } catch (error) {
    row.demonstradoASA = previous.demonstradoASA;
    row.quitadoASA = previous.quitadoASA;
    elements["statement-save-status"].textContent = error.message;
    elements["statement-save-status"].classList.add("is-error");
  } finally {
    state.treasuryAsaSaving.delete(index);
    applyTreasuryAsaRowState(index);
  }
}

function treasuryPaymentPeriod(date) {
  const match = String(date || "").match(/^\d{2}\/(0[1-9]|1[0-2])\/(\d{4})$/);
  return match ? `${match[2]}-${match[1]}` : "";
}

function treasuryPeriodKey(year, month) {
  return month ? `${year}-${String(month).padStart(2, "0")}` : "";
}

function treasuryCurrentPeriod() {
  const date = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo", year: "numeric", month: "numeric",
  }).formatToParts(new Date());
  return treasuryPeriodKey(
    Number(date.find((part) => part.type === "year").value),
    Number(date.find((part) => part.type === "month").value),
  );
}

function renderTreasuryMonth() {
  const { treasuryYear: year, treasuryMonth: month, treasuryPeriods: periods } = state;
  const label = month ? `${monthNames[month]} de ${year}` : "Pagamentos sem data";
  const indices = periods.get(treasuryPeriodKey(year, month)) || [];
  elements["treasury-month"].value = String(month);
  elements["statement-result-title"].textContent = label;
  elements["statement-result-count"].textContent = indices.length.toLocaleString("pt-BR");
  elements["statement-plan-list"].innerHTML = indices.length
    ? `<div class="table-scroll treasury-table-scroll">
        <table class="treasury-table">
          <thead><tr><th aria-sort="ascending">Plano</th><th>Data de pagamento</th><th>Valor pago</th><th>Creditado</th><th class="treasury-asa-heading"><span>ASA</span><strong>Demonstrado</strong></th><th class="treasury-asa-heading"><span>ASA</span><strong>Quitado</strong></th></tr></thead>
          <tbody>${indices.map((index) => {
            const row = state.treasuryRows[index];
            const stage = row.quitadoASA ? "is-asa-settled" : row.demonstradoASA ? "is-asa-demonstrated" : "";
            return `<tr data-treasury-row="${index}" class="${stage}${state.treasuryAsaSaving.has(index) ? " is-asa-saving" : ""}" title="${escapeHtml(row.evidence || "")}">
              <td data-treasury-plan-cell="${index}">${treasuryPlanCell(row, index)}</td>
              <td>${escapeHtml(row.paymentDate || "—")}</td>
              <td class="number">${escapeHtml(row.paymentAmount ? `R$ ${row.paymentAmount}` : "—")}</td>
              <td>${treasuryCreditedCell(row.sourceBank)}</td>
              <td class="treasury-asa-cell">${treasuryAsaCheckbox(row, index, "demonstradoASA")}</td>
              <td class="treasury-asa-cell">${treasuryAsaCheckbox(row, index, "quitadoASA")}</td>
            </tr>`;
          }).join("")}</tbody>
        </table>
      </div>`
    : '<div class="statement-empty-result">Nenhum pagamento importado neste mês.</div>';
}

function renderStatementResult(data) {
  const dateKey = (value) => String(value || "").split("/").reverse().join("");
  state.treasuryRows = data.matches.flatMap((match) => (match.occurrences || []).map((occurrence) => ({
    planName: match.planName,
    ...occurrence,
    sourceBank: occurrence.sourceBank || "Banco não identificado",
  }))).sort((a, b) => a.planName.localeCompare(b.planName, "pt-BR", { sensitivity: "base" })
    || dateKey(a.paymentDate).localeCompare(dateKey(b.paymentDate)));

  const periods = new Map();
  state.treasuryRows.forEach((row, index) => {
    const key = treasuryPaymentPeriod(row.paymentDate);
    if (!periods.has(key)) periods.set(key, []);
    periods.get(key).push(index);
  });
  state.treasuryPeriods = periods;
  const keys = [...periods.keys()].filter(Boolean).sort();
  const current = treasuryCurrentPeriod();
  const years = [...new Set([current, ...keys].map((key) => Number(key.slice(0, 4))))].sort((a, b) => b - a);
  const preferred = periods.has(data.preferredPeriod) && data.preferredPeriod;
  if (preferred || !years.includes(state.treasuryYear)) {
    const initial = preferred || (periods.has(current) ? current : keys.at(-1) || current);
    [state.treasuryYear, state.treasuryMonth] = initial.split("-").map(Number);
    if (!keys.length && periods.has("")) state.treasuryMonth = 0;
  } else if (!state.treasuryMonth && !periods.has("")) {
    state.treasuryMonth = Number(current.slice(5));
  }
  elements["treasury-year"].innerHTML = years.map((year) => `<option value="${year}">${year}</option>`).join("");
  elements["treasury-year"].value = String(state.treasuryYear);
  elements["treasury-month"].innerHTML = monthNames.slice(1)
    .map((name, index) => `<option value="${index + 1}">${name}</option>`).join("")
    + (periods.has("") ? '<option value="0">Sem data</option>' : "");
  elements["statement-save-status"].textContent = data.statusText || "Dados carregados do Firebase de teste";
  elements["statement-save-status"].classList.toggle("is-error", data.statusIsError === true);
  renderTreasuryMonth();
  elements["statement-results"].classList.remove("hidden");
}

function savedPaymentsAsMatches(payments = []) {
  const matches = new Map();
  for (const payment of payments) {
    if (!matches.has(payment.planName)) matches.set(payment.planName, []);
    const isoParts = String(payment.paymentDate || "").split("-");
    const paymentDate = isoParts.length === 3 ? isoParts.reverse().join("/") : payment.paymentDate;
    const paymentAmount = Number(payment.paymentAmount).toLocaleString("pt-BR", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    matches.get(payment.planName).push({
      paymentDate,
      paymentAmount,
      sourceBank: payment.sourceBank,
      originalPlanName: payment.originalPlanName,
      paymentKey: payment.paymentKey,
      demonstradoASA: payment.demonstradoASA === true,
      quitadoASA: payment.demonstradoASA === true && payment.quitadoASA === true,
      evidence: `Origem: ${payment.sourceBank || "Banco não identificado"}`,
    });
  }
  return [...matches].map(([planName, occurrences]) => ({ planName, occurrences }));
}

function loadTreasuryPayments({ statusText = "", preferredPeriod = "" } = {}) {
  if (state.treasuryLoad) {
    return statusText
      ? state.treasuryLoad.then(() => loadTreasuryPayments({ statusText, preferredPeriod }))
      : state.treasuryLoad;
  }
  state.treasuryLoad = fetch("/api/treasury/payments", { cache: "no-store" })
    .then(readApiResponse)
    .then((data) => renderStatementResult({
      matches: savedPaymentsAsMatches(data.payments),
      preferredPeriod,
      statusText: data.asaControlError
        ? `Pagamentos carregados, mas o controle ASA não pôde ser consultado: ${data.asaControlError}`
        : statusText,
      statusIsError: Boolean(data.asaControlError),
    }))
    .catch((error) => {
      const oldServer = /arquivo não encontrado|404/i.test(error.message);
      showStatementMessage(oldServer
        ? "O painel aberto está usando uma versão antiga do servidor. Feche a janela do painel, abra novamente pelo arquivo Iniciar Painel.bat e atualize esta página."
        : error.message);
    })
    .finally(() => { state.treasuryLoad = null; });
  return state.treasuryLoad;
}

function restoreTreasuryPlanCell(index) {
  const row = state.treasuryRows[index];
  const cell = elements["statement-plan-list"].querySelector(`[data-treasury-plan-cell="${index}"]`);
  if (row && cell) cell.innerHTML = treasuryPlanCell(row, index);
}

async function saveTreasuryPlanName(index) {
  if (state.treasuryPlanSaving) return;
  const row = state.treasuryRows[index];
  const cell = elements["statement-plan-list"].querySelector(`[data-treasury-plan-cell="${index}"]`);
  const input = cell?.querySelector("[data-treasury-plan-input]");
  const newPlanName = String(input?.value || "").trim().replace(/\s+/g, " ");
  if (!row || !isEditableTreasuryPlan(row) || !cell) return;
  if (!newPlanName) {
    input?.focus();
    elements["statement-save-status"].textContent = "Informe o nome do plano.";
    elements["statement-save-status"].classList.add("is-error");
    return;
  }
  if (newPlanName === row.planName) {
    restoreTreasuryPlanCell(index);
    return;
  }
  const confirmed = await confirmInApp({
    title: "Alterar nome do plano?",
    message: `O pagamento identificado como ${row.originalPlanName} será exibido como ${newPlanName}. Data, banco e valor serão preservados.`,
    confirmLabel: "Salvar nome",
  });
  if (!confirmed) {
    restoreTreasuryPlanCell(index);
    return;
  }

  state.treasuryPlanSaving = true;
  cell.querySelectorAll("button, input").forEach((element) => { element.disabled = true; });
  try {
    const response = await fetch("/api/treasury/payment-plan", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        currentPlanName: row.originalPlanName,
        newPlanName,
        paymentDate: row.paymentDate,
        sourceBank: row.sourceBank,
        paymentKey: row.paymentKey,
      }),
    });
    await readApiResponse(response);
    await loadTreasuryPayments({ statusText: `Plano alterado para ${newPlanName} no Firebase de teste` });
  } catch (error) {
    restoreTreasuryPlanCell(index);
    const message = friendlyApiError(error);
    elements["statement-save-status"].textContent = message;
    elements["statement-save-status"].classList.add("is-error");
    showToast(message);
  } finally {
    state.treasuryPlanSaving = false;
  }
}

function statementFileError(file) {
  if (!file) return "Arquivo inválido.";
  const extension = file.name.toLocaleLowerCase("pt-BR").match(/\.[^.]+$/)?.[0] || "";
  if (![".pdf", ".csv", ".ofx", ".txt"].includes(extension)) {
    return "Formato não aceito. Use PDF, CSV, OFX ou TXT.";
  }
  if (file.size > 12 * 1024 * 1024) return "O arquivo excede o limite de 12 MB.";
  return "";
}

async function analyzeStatementFiles(fileList) {
  const files = [...(fileList || [])];
  const input = elements["statement-file-input"];
  if (!files.length || input.disabled) return;
  setTreasuryView("import", { load: false });
  showStatementMessage("");
  const invalidFiles = files
    .map((file) => ({ file, error: statementFileError(file) }))
    .filter((item) => item.error);
  if (invalidFiles.length) {
    showStatementMessage(invalidFiles.map((item) => `${item.file.name}: ${item.error}`).join(" "));
    input.value = "";
    return;
  }

  input.disabled = true;
  elements["treasury-import-tab"].disabled = true;
  elements["statement-progress"].classList.remove("hidden");
  let importedFiles = 0;
  let importedPayments = 0;
  let archivedFiles = 0;
  let importedPeriod = "";
  const failures = [];
  try {
    for (let index = 0; index < files.length; index += 1) {
      const file = files[index];
      elements["statement-progress-file"].textContent = `${index + 1} de ${files.length} · ${file.name}`;
      try {
        const base64 = await fileAsBase64(file);
        const response = await fetch("/api/payment-statement/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fileName: file.name,
            base64,
            archiveMonth: state.selectedMonth,
            archiveYear: state.selectedYear,
          }),
        });
        const data = await readApiResponse(response);
        if (!data.persistence?.saved) {
          throw new Error(data.persistence?.error || "o arquivo foi analisado, mas não pôde ser salvo");
        }
        importedFiles += 1;
        importedPayments += Number(data.persistence.count || 0);
        if (data.archive?.saved) archivedFiles += 1;
        for (const match of data.matches || []) {
          for (const payment of match.occurrences || []) {
            const period = treasuryPaymentPeriod(payment.paymentDate);
            if (period > importedPeriod) importedPeriod = period;
          }
        }
      } catch (error) {
        failures.push(`${file.name}: ${error.message}`);
      }
    }

    if (importedFiles) {
      await loadTreasuryPayments({
        statusText: `${importedFiles.toLocaleString("pt-BR")} extrato(s) importado(s) · ${archivedFiles.toLocaleString("pt-BR")} PDF(s) arquivado(s) · ${importedPayments.toLocaleString("pt-BR")} pagamento(s) atualizado(s)`,
        preferredPeriod: importedPeriod,
      });
      setTreasuryView("records", { load: false });
    }
    if (failures.length) showStatementMessage(`Alguns arquivos não foram importados: ${failures.join(" ")}`);
  } finally {
    elements["statement-progress"].classList.add("hidden");
    input.disabled = false;
    input.value = "";
    elements["treasury-import-tab"].disabled = false;
  }
}

function isSystemConfigRow(row) {
  return row?.systemRow === true;
}

function sortImportConfigRows() {
  state.importConfig.sort(compareConfigRowsByDownload);
}

function renderImportConfig() {
  const rows = state.importConfig;
  elements["config-rows"].innerHTML = rows.length
    ? rows.map((row, index) => `
      <tr data-index="${index}" class="${isSystemConfigRow(row) ? "config-system-row" : ""}">
        <td>
          <div class="config-name-cell">
            <span class="config-row-dot" aria-hidden="true"></span>
            ${isSystemConfigRow(row)
              ? `<span class="config-system-name"><strong>${escapeHtml(row.agreement)}</strong>${row.subtitle ? `<small>${escapeHtml(row.subtitle)}</small>` : ""}</span>`
              : `<input type="text" maxlength="16" data-field="agreement" value="${escapeHtml(row.agreement)}" aria-label="Convênio da linha ${index + 1}" />`}
          </div>
        </td>
        <td>
          ${isSystemConfigRow(row)
            ? ""
            : `<select data-field="execute" aria-label="Executar importação da linha ${index + 1}">
                <option value="Sim" ${row.execute === "Sim" ? "selected" : ""}>Sim</option>
                <option value="Nao" ${row.execute === "Nao" ? "selected" : ""}>Não</option>
              </select>`}
        </td>
        <td><input class="config-download-date" type="date" data-field="downloadDate" value="${escapeHtml(row.downloadDate || "")}" aria-label="Data download demonstrativo da linha ${index + 1}" aria-readonly="true" readonly /></td>
        <td><input class="config-download-time" type="time" data-field="downloadTime" value="${escapeHtml(row.downloadTime || "")}" aria-label="Hora download demonstrativo da linha ${index + 1}" aria-readonly="true" readonly /></td>
        <td>
          ${isSystemConfigRow(row)
            ? ""
            : `<span class="config-schedule-wrap">
                <input class="config-schedule" type="text" inputmode="numeric" maxlength="10" placeholder="DD/MM/AAAA" data-field="schedule" value="${escapeHtml(row.schedule)}" aria-label="Agendamento da importação da linha ${index + 1}" aria-readonly="true" readonly />
                <button class="config-schedule-edit" type="button" data-edit-schedule="${index}" title="Editar agendamento da importação" aria-label="Editar agendamento da importação da linha ${index + 1}">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 16-.8 4 4-.8L18.5 7.9l-3.2-3.2L4 16Zm9.9-9.9 3.2 3.2M14.8 5.2l1.4-1.4a1.6 1.6 0 0 1 2.3 0l1.7 1.7a1.6 1.6 0 0 1 0 2.3l-1.4 1.4" /></svg>
                </button>
              </span>`}
        </td>
        <td>
          ${isSystemConfigRow(row)
            ? '<span class="visually-hidden">Linha operacional fixa</span>'
            : `<button class="config-remove-button" type="button" data-remove="${index}" title="Remover convênio" aria-label="Remover convênio da linha ${index + 1}">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 11v5M14 11v5" /></svg>
              </button>`}
        </td>
      </tr>
    `).join("")
    : '<tr class="config-empty-row"><td colspan="6">Nenhum convênio configurado. Clique em Adicionar para criar uma linha.</td></tr>';
}

function showConfigError(message) {
  elements["config-message"].textContent = message;
  elements["config-message"].classList.toggle("hidden", !message);
}

async function loadImportConfig({ force = false } = {}) {
  if (state.importConfigLoaded && !force) return;
  elements["config-loading"].classList.remove("hidden");
  elements["config-content"].classList.add("hidden");
  showConfigError("");
  try {
    const response = await fetch("/api/import-config", { cache: "no-store" });
    const data = await readApiResponse(response);
    state.importConfig = data.rows || [];
    const automaticRows = applyAutomaticDownloadDates();
    const automaticTimeRows = applyAutomaticDownloadTimes();
    state.importConfigLoaded = true;
    state.importConfigDirty = false;
    if (automaticRows.length) {
      scheduleImportConfigSave();
      automaticRows.forEach((index) => scheduleConfigDownloadDateSave(index, { silent: true }));
    }
    automaticTimeRows.forEach((index) => scheduleConfigDownloadTimeSave(index, { silent: true }));
    sortImportConfigRows();
    renderImportConfig();
    elements["config-content"].classList.remove("hidden");
    if (data.draftError) {
      showConfigError(`As configurações do TXT foram carregadas, mas parte dos dados do Firebase não pôde ser lida: ${data.draftError}`);
    }
  } catch (error) {
    state.importConfigLoaded = false;
    showConfigError(error.message);
  } finally {
    elements["config-loading"].classList.add("hidden");
  }
}

function importConfigIsComplete() {
  const names = new Set();
  return state.importConfig.filter((row) => !isSystemConfigRow(row)).every((row) => {
    const agreement = String(row.agreement || "").trim();
    const schedule = String(row.schedule || "").trim();
    const key = agreement.toLocaleLowerCase("pt-BR");
    if (!agreement || agreement.length > 16 || names.has(key) || !/^\d{2}\/\d{2}\/\d{4}$/.test(schedule)) return false;
    names.add(key);
    const [day, month, year] = schedule.split("/").map(Number);
    const date = new Date(year, month - 1, day);
    return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
  });
}

function scheduleImportConfigSave() {
  clearTimeout(state.importConfigSaveTimer);
  state.importConfigDirty = true;
  if (!importConfigIsComplete()) {
    return;
  }
  state.importConfigSaveTimer = setTimeout(saveImportConfig, 600);
}

async function saveImportConfig() {
  const rowsToSave = state.importConfig.filter((row) => !isSystemConfigRow(row)).map((row) => ({
    agreement: row.agreement,
    execute: row.execute,
    schedule: row.schedule,
  }));
  const serializedRows = JSON.stringify(rowsToSave);
  showConfigError("");
  try {
    const response = await fetch("/api/import-config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rows: rowsToSave }),
    });
    const data = await readApiResponse(response);
    state.importConfigLoaded = true;
    const currentRowsForText = state.importConfig.filter((row) => !isSystemConfigRow(row)).map((row) => ({
      agreement: row.agreement,
      execute: row.execute,
      schedule: row.schedule,
    }));
    if (JSON.stringify(currentRowsForText) === serializedRows) {
      const rowDetails = new Map(state.importConfig.map((row) => [row.agreement, {
        downloadDate: row.downloadDate || "",
        downloadTime: row.downloadTime || "",
      }]));
      const systemRows = state.importConfig.filter((row) => isSystemConfigRow(row));
      state.importConfig = [...systemRows, ...(data.rows || []).map((row) => ({
        ...row,
        downloadDate: rowDetails.get(row.agreement)?.downloadDate || "",
        downloadTime: rowDetails.get(row.agreement)?.downloadTime || "",
      }))];
      sortImportConfigRows();
      state.importConfigDirty = false;
    } else {
      scheduleImportConfigSave();
    }
  } catch (error) {
    state.importConfigDirty = true;
    showConfigError(error.message);
  }
}

function scheduleConfigDownloadDateSave(index, { silent = false } = {}) {
  const row = state.importConfig[index];
  if (!row) return;
  const agreement = String(row.agreement || "").trim();
  const downloadDate = String(row.downloadDate || "").trim();
  const timerKey = String(index);
  clearTimeout(state.configDownloadSaveTimers.get(timerKey));
  if (!agreement) {
    showConfigError("Informe o convênio antes da data de download do demonstrativo.");
    return;
  }

  state.configDownloadSaveTimers.set(timerKey, setTimeout(async () => {
    try {
      const response = await fetch("/api/config-download-date", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agreement, downloadDate }),
      });
      const data = await readApiResponse(response);
      showConfigError("");
      if (!silent) {
        showToast(data.downloadDate
          ? `Data de download de ${agreement} salva no Firebase de teste`
          : `Data de download de ${agreement} removida do Firebase de teste`);
      }
    } catch (error) {
      showConfigError(error.message);
    } finally {
      state.configDownloadSaveTimers.delete(timerKey);
    }
  }, 500));
}

function scheduleConfigDownloadTimeSave(index, { silent = false } = {}) {
  const row = state.importConfig[index];
  if (!row) return;
  const agreement = String(row.agreement || "").trim();
  const downloadTime = String(row.downloadTime || "").trim();
  const timerKey = `${agreement || index}:time`;
  clearTimeout(state.configDownloadTimeSaveTimers.get(timerKey));
  if (!agreement) {
    showConfigError("Informe o convênio antes do horário de download do demonstrativo.");
    return;
  }

  state.configDownloadTimeSaveTimers.set(timerKey, setTimeout(async () => {
    try {
      const response = await fetch("/api/config-download-time", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agreement, downloadTime }),
      });
      const data = await readApiResponse(response);
      showConfigError("");
      if (!silent) {
        showToast(data.downloadTime
          ? `Horário de download de ${agreement} salvo no Firebase de teste`
          : `Horário de download de ${agreement} removido do Firebase de teste`);
      }
    } catch (error) {
      showConfigError(error.message);
    } finally {
      state.configDownloadTimeSaveTimers.delete(timerKey);
    }
  }, 500));
}

function applyAutomaticDownloadDates({ onlyEmpty = false, indexes = null } = {}) {
  const allowedIndexes = indexes ? new Set(indexes) : null;
  const changed = [];
  state.importConfig.forEach((row, index) => {
    if (allowedIndexes && !allowedIndexes.has(index)) return;
    if (onlyEmpty && row.downloadDate) return;
    const downloadDate = automaticDownloadDate(row.agreement, state.desiredMonth, state.desiredYear);
    if (!downloadDate || downloadDate === row.downloadDate) return;
    row.downloadDate = downloadDate;
    const schedule = nextImportSchedule(downloadDate);
    if (schedule) row.schedule = schedule;
    changed.push(index);
  });
  return changed;
}

function applyAutomaticDownloadTimes({ onlyEmpty = false, indexes = null } = {}) {
  const allowedIndexes = indexes ? new Set(indexes) : null;
  const changed = [];
  state.importConfig.forEach((row, index) => {
    if (allowedIndexes && !allowedIndexes.has(index)) return;
    if (onlyEmpty && row.downloadTime) return;
    const downloadTime = automaticDownloadTime(row.agreement);
    if (!downloadTime || downloadTime === row.downloadTime) return;
    row.downloadTime = downloadTime;
    changed.push(index);
  });
  return changed;
}

function updateScheduleFromDownloadDate(index) {
  const row = state.importConfig[index];
  if (!row) return;
  const nextSchedule = nextImportSchedule(row.downloadDate);
  if (!nextSchedule) return;
  row.schedule = nextSchedule;
  const scheduleInput = elements["config-rows"].querySelector(
    `tr[data-index="${index}"] [data-field="schedule"]`,
  );
  if (scheduleInput) scheduleInput.value = nextSchedule;
  scheduleImportConfigSave();
}

function controlValue(value) {
  const normalized = String(value || "").trim().toLocaleLowerCase("pt-BR");
  const className = normalized === "sim" ? "is-yes" : normalized === "nao" || normalized === "não" ? "is-no" : normalized ? "" : "is-empty";
  return `<span class="control-read-value ${className}">${escapeHtml(value || "—")}</span>`;
}

function controlStatusValue(value) {
  const displayValue = escapeHtml(value || "—").replace(/\s+-\s+/, "<br>");
  const className = String(value || "").trim() ? "" : "is-empty";
  return `<span class="control-read-value control-status-value ${className}">${displayValue}</span>`;
}

function renderControlPayments() {
  const rows = state.controlPayments;
  elements["control-payments-rows"].innerHTML = rows.length
    ? rows.map((row) => `
      <tr>
        <td><span class="control-payments-name"><span class="config-row-dot" aria-hidden="true"></span><strong>${escapeHtml(canonicalPlanDisplayName(row.agreement))}</strong></span></td>
        <td>${controlValue(row.hadPayment)}</td>
        <td>${controlValue(row.paymentDate)}</td>
        <td>${controlValue(row.imported)}</td>
        <td>${controlValue(row.notImported)}</td>
        <td>${controlValue(row.treasuryValue)}</td>
        <td>${controlStatusValue(row.status)}</td>
      </tr>
    `).join("")
    : '<tr class="config-empty-row"><td colspan="7">Nenhum pagamento encontrado para a competência selecionada.</td></tr>';
}

function showControlPaymentsPeriod(period) {
  state.controlPaymentsPeriod = period;
  elements["control-payments-period"].textContent = period.value;
  elements["control-payments-previous"].disabled = period.year === 1900 && period.month === 1;
  elements["control-payments-next"].disabled = period.year === 9999 && period.month === 12;
}

function moveControlPaymentsPeriod(offset) {
  const current = state.controlPaymentsPeriod;
  if (!current) return;
  const next = new Date(Date.UTC(current.year, current.month - 1 + offset, 1));
  const month = next.getUTCMonth() + 1;
  const year = next.getUTCFullYear();
  if (year < 1900 || year > 9999) return;
  loadControlPayments({ month, year, value: `${monthNames[month]} ${year}` });
}

async function loadControlPayments(period) {
  state.controlPaymentsRequest?.abort();
  const request = new AbortController();
  state.controlPaymentsRequest = request;
  const tableBody = elements["control-payments-rows"];
  tableBody.setAttribute("aria-busy", "true");
  elements["control-payments-loading"].classList.toggle("hidden", Boolean(period));
  elements["control-payments-message"].classList.add("hidden");
  if (period) {
    showControlPaymentsPeriod(period);
    tableBody.innerHTML = '<tr class="config-empty-row"><td colspan="7">Lendo pagamentos...</td></tr>';
  } else {
    state.controlPaymentsPeriod = null;
    elements["control-payments-content"].classList.add("hidden");
  }
  const query = period ? `?period=${period.year}-${String(period.month).padStart(2, "0")}` : "";
  try {
    const response = await fetch(`/api/control-payments${query}`, { cache: "no-store", signal: request.signal });
    const data = await readApiResponse(response);
    if (request.signal.aborted) return;
    state.controlPayments = data.rows || [];
    if (!period) showControlPaymentsPeriod(data.period);
    renderControlPayments();
    elements["control-payments-content"].classList.remove("hidden");
    if (data.treasuryError) {
      elements["control-payments-message"].textContent = "Os dados da Tesouraria estão indisponíveis. A tabela exibe os dados do controle e dos demonstrativos.";
      elements["control-payments-message"].classList.remove("hidden");
    }
  } catch (error) {
    if (request.signal.aborted) return;
    tableBody.replaceChildren();
    elements["control-payments-message"].textContent = error.message;
    elements["control-payments-message"].classList.remove("hidden");
  } finally {
    if (state.controlPaymentsRequest === request) {
      state.controlPaymentsRequest = null;
      tableBody.removeAttribute("aria-busy");
      elements["control-payments-loading"].classList.add("hidden");
    }
  }
}

function fillDesiredDates(selectedMonth, selectedYear) {
  state.desiredMonth = Number(selectedMonth);
  state.desiredYear = Number(selectedYear);
  const dates = Array.from({ length: 5 }, (_, index) => {
    const date = new Date(selectedYear, selectedMonth - 1 + index - 2, 1);
    return { month: date.getMonth() + 1, year: date.getFullYear() };
  });
  elements["desired-date-select"].innerHTML = dates.map(({ month, year }) => {
    const value = `${year}-${String(month).padStart(2, "0")}`;
    return `<option value="${value}">${escapeHtml(`${monthNames[month]} ${year}`)}</option>`;
  }).join("");
  elements["desired-date-select"].value = `${selectedYear}-${String(selectedMonth).padStart(2, "0")}`;
}

async function loadDesiredDate() {
  try {
    const response = await fetch("/api/control-date", { cache: "no-store" });
    const data = await readApiResponse(response);
    fillDesiredDates(data.month, data.year);
  } catch (error) {
    fillDesiredDates(new Date().getMonth() + 1, new Date().getFullYear());
    showToast(error.message);
  }
}

async function saveDesiredDate() {
  const panel = elements["desired-date-panel"];
  const [year, month] = elements["desired-date-select"].value.split("-").map(Number);
  panel.classList.add("saving");
  try {
    const response = await fetch("/api/control-date", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        month,
        year,
      }),
    });
    const data = await readApiResponse(response);
    fillDesiredDates(data.month, data.year);
    if (state.activeTab === "payments") loadControlPayments();
    const automaticRows = applyAutomaticDownloadDates();
    if (automaticRows.length) {
      scheduleImportConfigSave();
      automaticRows.forEach((index) => scheduleConfigDownloadDateSave(index, { silent: true }));
      sortImportConfigRows();
      renderImportConfig();
    }
    showToast(automaticRows.length
      ? `Data Desejada: ${data.value} · datas de download atualizadas`
      : `Data Desejada: ${data.value}`);
  } catch (error) {
    showToast(error.message);
  } finally {
    panel.classList.remove("saving");
  }
}

function scheduleDesiredDateSave() {
  clearTimeout(state.desiredDateSaveTimer);
  state.desiredDateSaveTimer = setTimeout(saveDesiredDate, 300);
}

async function loadReports({ quiet = false } = {}) {
  if (!quiet) {
    state.reportLoadStatus = "loading";
    updatePanelVisibility();
  }
  try {
    const response = await fetch("/api/reports", { cache: "no-store" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.detail || data.error || "Erro desconhecido");
    state.data = data;
    state.tussCache.clear();
    state.tussApplied.clear();
    if (data.reports.length && !data.reports.some((report) => report.id === state.activeId)) state.activeId = newestReport(data.reports).id;
    renderNavigation();
    renderActiveReport();
    state.reportLoadStatus = "ready";
    updatePanelVisibility();
    if (quiet) showToast("Relatórios atualizados");
  } catch (error) {
    elements["error-message"].textContent = error.message;
    state.reportLoadStatus = "error";
    updatePanelVisibility();
  }
}
elements["error-retry"].addEventListener("click", () => loadReports());

const sidebarToggle = document.getElementById("sidebar-toggle");
const appShell = document.querySelector(".app-shell");
const sidebarPreference = "painel-menu-recolhido";

function setSidebarCollapsed(collapsed) {
  appShell.classList.toggle("is-sidebar-collapsed", collapsed);
  const label = collapsed ? "Expandir menu lateral" : "Recolher menu lateral";
  sidebarToggle.setAttribute("aria-expanded", String(!collapsed));
  sidebarToggle.setAttribute("aria-label", label);
  sidebarToggle.title = label;
}

let savedSidebar;
try { savedSidebar = localStorage.getItem(sidebarPreference); } catch {}
setSidebarCollapsed(savedSidebar == null ? matchMedia("(max-width: 760px)").matches : savedSidebar === "true");
document.querySelectorAll(".sidebar-nav-tab").forEach((button) => { button.title = button.textContent.trim(); });
sidebarToggle.addEventListener("click", () => {
  const collapsed = !appShell.classList.contains("is-sidebar-collapsed");
  setSidebarCollapsed(collapsed);
  try { localStorage.setItem(sidebarPreference, String(collapsed)); } catch {}
});

document.querySelector(".sidebar-navigation").addEventListener("click", (event) => {
  const button = event.target.closest("[data-sidebar-tab]");
  if (button) setActiveTab(button.dataset.sidebarTab);
});
elements["report-inner-tabs"].addEventListener("click", (event) => {
  const button = event.target.closest("[data-report-view]");
  if (button) setReportInnerView(button.dataset.reportView);
});
elements["import-inner-tabs"].addEventListener("click", (event) => {
  const button = event.target.closest("[data-import-view]");
  if (button) setImportView(button.dataset.importView);
});
elements["plan-inner-tabs"].addEventListener("click", (event) => {
  const button = event.target.closest("[data-plan-view]");
  if (button) setPlanView(button.dataset.planView);
});
elements["tuss-table-list"].addEventListener("input", (event) => {
  const input = event.target.closest("[data-tuss-row][data-tuss-column]");
  const card = event.target.closest("[data-table-id]");
  if (!input || !card) return;
  const table = tussTableById(card.dataset.tableId);
  const row = Number(input.dataset.tussRow);
  const column = Number(input.dataset.tussColumn);
  if (!table?.rows[row]) return;
  table.rows[row].values[column] = input.value;
  state.tussTableRevisions.set(table.id, (state.tussTableRevisions.get(table.id) || 0) + 1);
  markTussTableDirty(table.id);
});
elements["tuss-table-list"].addEventListener("click", async (event) => {
  const card = event.target.closest("[data-table-id]");
  if (!card) return;
  const table = tussTableById(card.dataset.tableId);
  if (!table) return;

  const saveButton = event.target.closest("[data-tuss-save]");
  if (saveButton) {
    saveTussTable(table.id);
    return;
  }

  const addButton = event.target.closest("[data-tuss-add]");
  if (addButton) {
    const rowIndex = table.rows.length;
    table.rows.push({ values: table.columns.map(() => "") });
    state.tussTableRevisions.set(table.id, (state.tussTableRevisions.get(table.id) || 0) + 1);
    state.tussTableDirty.add(table.id);
    renderTussTables();
    const addedInput = elements["tuss-table-list"].querySelector(
      `[data-table-id="${table.id}"] [data-tuss-row="${rowIndex}"][data-tuss-column="0"]`,
    );
    addedInput?.focus();
    return;
  }

  const removeButton = event.target.closest("[data-tuss-remove]");
  if (!removeButton) return;
  const row = Number(removeButton.dataset.tussRemove);
  if (!table.rows[row]) return;
  const confirmed = await confirmInApp({
    title: "Excluir linha da tabela TUSS?",
    message: `A linha será removida de ${table.planName}. Clique em Salvar para gravar a exclusão no arquivo Excel.`,
    confirmLabel: "Excluir",
  });
  if (!confirmed || !table.rows[row]) return;
  table.rows.splice(row, 1);
  state.tussTableRevisions.set(table.id, (state.tussTableRevisions.get(table.id) || 0) + 1);
  state.tussTableDirty.add(table.id);
  renderTussTables();
});
elements["plan-credentials-list"].addEventListener("input", (event) => {
  const input = event.target.closest("[data-credential-field]");
  const card = event.target.closest("[data-credential-id]");
  if (!input || !card) return;
  const plan = planCredentialById(card.dataset.credentialId);
  const field = plan?.fields.find((item) => item.id === input.dataset.credentialField);
  if (!field) return;
  field.value = input.value;
  state.planCredentialRevisions.set(plan.id, (state.planCredentialRevisions.get(plan.id) || 0) + 1);
  markPlanCredentialDirty(plan.id);
});
elements["plan-credentials-list"].addEventListener("click", (event) => {
  const card = event.target.closest("[data-credential-id]");
  if (!card) return;
  const plan = planCredentialById(card.dataset.credentialId);
  if (!plan) return;
  const saveButton = event.target.closest("[data-credential-save]");
  if (saveButton) {
    savePlanCredentials(plan.id);
    return;
  }
  const button = event.target.closest("[data-credential-reveal]");
  if (!button) return;
  const input = card.querySelector(`[data-credential-field="${button.dataset.credentialReveal}"]`);
  if (!input) return;
  const revealing = input.type === "password";
  input.type = revealing ? "text" : "password";
  button.classList.toggle("active", revealing);
  button.title = revealing ? "Ocultar senha" : "Mostrar senha";
  button.setAttribute("aria-label", button.title);
});
elements["config-add"].addEventListener("click", () => {
  state.importConfig.push({ agreement: "", execute: "Nao", schedule: "", downloadDate: "", downloadTime: "" });
  state.importConfigDirty = true;
  renderImportConfig();
  const lastInput = elements["config-rows"].querySelector("tr:last-child input");
  lastInput?.focus();
});
elements["config-rows"].addEventListener("input", (event) => {
  const field = event.target.dataset.field;
  const row = event.target.closest("tr[data-index]");
  if (!field || !row) return;
  const index = Number(row.dataset.index);
  if (isSystemConfigRow(state.importConfig[index])) return;
  state.importConfig[index][field] = event.target.value;
  if (field === "downloadDate") {
    updateScheduleFromDownloadDate(index);
    scheduleConfigDownloadDateSave(index);
    return;
  }
  scheduleImportConfigSave();
});
elements["config-rows"].addEventListener("change", (event) => {
  const field = event.target.dataset.field;
  const row = event.target.closest("tr[data-index]");
  if (!field || !row) return;
  const index = Number(row.dataset.index);
  if (isSystemConfigRow(state.importConfig[index])) return;
  state.importConfig[index][field] = event.target.value;
  if (field === "downloadDate") {
    updateScheduleFromDownloadDate(index);
    scheduleConfigDownloadDateSave(index);
    return;
  }
  if (field === "agreement") {
    const automaticRows = applyAutomaticDownloadDates({ indexes: [index] });
    const automaticTimeRows = applyAutomaticDownloadTimes({ indexes: [index] });
    if (automaticRows.length) {
      renderImportConfig();
      scheduleConfigDownloadDateSave(index, { silent: true });
    }
    if (automaticTimeRows.length) scheduleConfigDownloadTimeSave(index, { silent: true });
  }
  scheduleImportConfigSave();
});
elements["config-rows"].addEventListener("keydown", (event) => {
  if (event.target.dataset.field !== "schedule" || event.target.readOnly || event.key !== "Enter") return;
  event.preventDefault();
  event.target.blur();
});
elements["config-rows"].addEventListener("focusout", (event) => {
  if (event.target.dataset.field !== "schedule" || event.target.readOnly) return;
  event.target.readOnly = true;
  event.target.setAttribute("aria-readonly", "true");
  event.target.closest(".config-schedule-wrap")?.classList.remove("is-editing");
});
elements["config-rows"].addEventListener("click", (event) => {
  const editButton = event.target.closest("[data-edit-schedule]");
  if (editButton) {
    const input = editButton.closest(".config-schedule-wrap")?.querySelector('[data-field="schedule"]');
    if (!input) return;
    input.readOnly = false;
    input.setAttribute("aria-readonly", "false");
    input.closest(".config-schedule-wrap")?.classList.add("is-editing");
    input.focus();
    input.select();
    return;
  }
  const button = event.target.closest("[data-remove]");
  if (!button) return;
  const index = Number(button.dataset.remove);
  if (isSystemConfigRow(state.importConfig[index])) return;
  state.importConfig.splice(index, 1);
  renderImportConfig();
  scheduleImportConfigSave();
});
elements["desired-date-select"].addEventListener("change", scheduleDesiredDateSave);
elements["desired-date-panel"].addEventListener("submit", (event) => {
  event.preventDefault();
  scheduleDesiredDateSave();
});
elements["plan-select"].addEventListener("change", (event) => {
  state.activeId = event.target.value;
  renderActiveReport();
});
elements["report-project-folder"].addEventListener("click", async () => {
  const report = activeReport();
  if (!report) return;
  const relativeFolder = String(report.relativePath || "").replace(/[\\/][^\\/]+$/, "");
  const button = elements["report-project-folder"];
  button.disabled = true;
  try {
    const response = await fetch("/api/project-folder/open", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reportId: report.id, relativeFolder }),
    });
    await readApiResponse(response);
    showToast("Pasta do projeto aberta");
  } catch (error) {
    showToast(error.message);
  } finally {
    button.disabled = false;
  }
});
elements["plan-settings-select"].addEventListener("change", (event) => {
  state.selectedPlanName = event.target.value;
  updatePlanHeading();
  if (state.planView === "tuss") renderTussTables();
  else renderPlanCredentials();
});
for (const type of ["medical", "import"]) {
  readonlyElement(type, "plan-select").addEventListener("change", (event) => {
    state.readonlySelection[type].planName = event.target.value;
    state.readonlySelection[type].documentId = "";
    renderReadonlyReports(type);
  });
  readonlyElement(type, "file-select").addEventListener("change", (event) => {
    state.readonlySelection[type].documentId = event.target.value;
    renderReadonlyReports(type);
  });
}
elements["period-previous"].addEventListener("click", () => movePeriod(-1));
elements["period-next"].addEventListener("click", () => movePeriod(1));
elements["control-payments-previous"].addEventListener("click", () => moveControlPaymentsPeriod(-1));
elements["control-payments-next"].addEventListener("click", () => moveControlPaymentsPeriod(1));
elements["tuss-refresh"].addEventListener("click", () => loadTussAnalysis({ force: true }));
elements["tuss-apply"].addEventListener("click", async () => {
  const report = activeReport();
  const analysis = report ? state.tussCache.get(report.id) : null;
  if (!report || !analysis || analysis.totalPendingMatches === 0) return;

  const button = elements["tuss-apply"];
  button.disabled = true;
  button.textContent = "Gerando...";
  try {
    const response = await fetch("/api/tuss-corrections", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reportId: report.id, confirmed: true }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.detail || data.error || "Erro desconhecido");
    await loadTussAnalysis({ force: true });
    elements["tuss-result"].innerHTML = data.applied
      ? `<strong>${formatCount(data.totalReplacements)} correção(ões) concluída(s)</strong><span>Arquivos criados em <code>${escapeHtml(data.outputFolder)}</code>.</span><ul>${data.outputs.map((item) => `<li>${escapeHtml(item.output)} — ${formatCount(item.replacements)} alteração(ões)</li>`).join("")}</ul>`
      : `<strong>Nenhuma correção necessária</strong><span>${escapeHtml(data.message || "Os códigos já estão atualizados.")}</span>`;
    elements["tuss-result"].classList.remove("hidden");
    button.textContent = "Gerar";
    showToast("Correções TUSS concluídas");
  } catch (error) {
    button.disabled = false;
    button.textContent = "Gerar";
    elements["tuss-result"].innerHTML = `<strong>Falha ao gerar os arquivos</strong><span>${escapeHtml(error.message)}</span>`;
    elements["tuss-result"].classList.remove("hidden");
  }
});
elements["statement-file-input"].addEventListener("change", (event) => {
  analyzeStatementFiles(event.target.files);
});
elements["statement-plan-list"].addEventListener("click", (event) => {
  const editButton = event.target.closest("[data-treasury-edit]");
  if (editButton) {
    const index = Number(editButton.dataset.treasuryEdit);
    const row = state.treasuryRows[index];
    const cell = editButton.closest("[data-treasury-plan-cell]");
    if (!row || !cell || !isEditableTreasuryPlan(row)) return;
    cell.innerHTML = treasuryPlanEditor(row, index);
    const input = cell.querySelector("[data-treasury-plan-input]");
    input?.focus();
    input?.select();
    return;
  }
  const cancelButton = event.target.closest("[data-treasury-cancel]");
  if (cancelButton) {
    restoreTreasuryPlanCell(Number(cancelButton.dataset.treasuryCancel));
    return;
  }
  const saveButton = event.target.closest("[data-treasury-save]");
  if (saveButton) saveTreasuryPlanName(Number(saveButton.dataset.treasurySave));
});
elements["statement-plan-list"].addEventListener("keydown", (event) => {
  const input = event.target.closest("[data-treasury-plan-input]");
  if (!input) return;
  const cell = input.closest("[data-treasury-plan-cell]");
  const index = Number(cell?.dataset.treasuryPlanCell);
  if (event.key === "Enter") {
    event.preventDefault();
    saveTreasuryPlanName(index);
  } else if (event.key === "Escape") {
    event.preventDefault();
    restoreTreasuryPlanCell(index);
  }
});
elements["statement-plan-list"].addEventListener("change", (event) => {
  const input = event.target.closest("[data-treasury-asa][data-treasury-row-index]");
  if (!input) return;
  saveTreasuryAsaStatus(
    Number(input.dataset.treasuryRowIndex),
    input.dataset.treasuryAsa,
    input.checked,
  );
});
elements["treasury-import-tab"].addEventListener("click", () => {
  elements["statement-file-input"].click();
});
elements["treasury-records-tab"].addEventListener("click", () => setTreasuryView("records"));
elements["treasury-year"].addEventListener("change", (event) => {
  state.treasuryYear = Number(event.target.value);
  const latest = [...state.treasuryPeriods.keys()].filter((key) => key.startsWith(`${state.treasuryYear}-`)).sort().at(-1);
  state.treasuryMonth = Number((latest || treasuryCurrentPeriod()).slice(5));
  renderTreasuryMonth();
});
elements["treasury-month"].addEventListener("change", (event) => {
  state.treasuryMonth = Number(event.target.value);
  renderTreasuryMonth();
});
for (const eventName of ["dragenter", "dragover"]) {
  elements["statement-drop-zone"].addEventListener(eventName, (event) => {
    event.preventDefault();
    elements["statement-drop-zone"].classList.add("is-dragging");
  });
}
for (const eventName of ["dragleave", "drop"]) {
  elements["statement-drop-zone"].addEventListener(eventName, (event) => {
    event.preventDefault();
    elements["statement-drop-zone"].classList.remove("is-dragging");
  });
}
elements["statement-drop-zone"].addEventListener("drop", (event) => {
  analyzeStatementFiles(event.dataTransfer?.files);
});
window.addEventListener("focus", autoRefreshPlanSettings);
document.addEventListener("visibilitychange", autoRefreshPlanSettings);
setInterval(autoRefreshPlanSettings, 30_000);
elements["app-dialog-cancel"].addEventListener("click", () => closeAppDialog(false));
elements["app-dialog-confirm"].addEventListener("click", () => closeAppDialog(true));
elements["app-dialog"].addEventListener("click", (event) => {
  if (event.target === elements["app-dialog"]) closeAppDialog(false);
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !elements["app-dialog"].classList.contains("hidden")) closeAppDialog(false);
});
async function initializePanel() {
  if (state.activeTab === "home") setActiveTab("home");
  await loadDesiredDate();
  if (state.activeTab !== "home") setActiveTab(state.activeTab);
  await loadReports();
}

initializePanel();
