const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { loadReports } = require("./report-parser");
const { readAnnualPayments, readAnnualSheet } = require("./annual-payments");
const { analyzeTuss, applyTussCorrections } = require("./tuss-service");
const { listTussTables, saveTussTable } = require("./tuss-table-service");
const { MONTH_NAMES, readControlDate, writeControlDate } = require("./control-date");
const { readImportConfig, writeImportConfig } = require("./control-import");
const { readControlPayments, paymentsForPeriod } = require("./control-payments");
const { readPlanCredentials, writePlanCredentials } = require("./plan-credentials");
const { readReadonlyReports } = require("./readonly-reports");
const { openProjectFolder, openRelativeProjectFolder } = require("./project-folder");
const { canonicalPlanName, normalizedPlanKey } = require("./plan-name");
const { analyzeUploadedStatement, buildPlanCandidates } = require("./statement-analyzer");
const { archiveStatementPdf } = require("./statement-archive");
const {
  checkTreasuryFirebase,
  loadTreasuryPayments,
  saveTreasuryPayments,
  updateTreasuryPaymentPlan,
} = require("./treasury-firebase");
const {
  loadConfigDownloadDates,
  loadConfigDownloadTimes,
  saveConfigDownloadDate,
  saveConfigDownloadTime,
} = require("./config-draft-firebase");
const {
  loadTreasuryAsaStatuses,
  mergeTreasuryAsaStatuses,
  saveTreasuryAsaStatus,
} = require("./treasury-asa-firebase");

const PORT = Number(process.env.PORT) || 4173;
const HOST = process.env.HOST || "127.0.0.1";
const PUBLIC_DIR = path.join(__dirname, "public");
const LOCAL_REPORTS_CONFIG = path.join(__dirname, ".reports-root");
const REPORTS_ROOT = getReportsRoot();
const CONTROL_REPORT_PATH = path.join(REPORTS_ROOT, "Relatorio Controle.txt");
const SHOULD_OPEN = process.argv.includes("--open");
const OPERATIONAL_CONFIG_ROWS = [
  {
    agreement: "Varredura Anterior",
    subtitle: "Verificar pagamentos após data de download",
    execute: "Nao",
    schedule: "",
    systemRow: true,
    systemOrder: 0,
  },
  {
    agreement: "Tesouraria",
    execute: "Nao",
    schedule: "",
    systemRow: true,
    systemOrder: 1,
  },
];

function configWithDiscoveredPlans(config) {
  const rows = (config.rows || []).map((row) => ({
    ...row,
    agreement: canonicalPlanName(row.agreement),
  }));
  const existing = new Set(rows.map((row) => normalizedPlanKey(row.agreement)));
  const payments = readControlPayments(CONTROL_REPORT_PATH).rows || [];
  const reports = loadReports(REPORTS_ROOT).reports || [];
  for (const report of reports) {
    const agreement = canonicalPlanName(report.agreement);
    const key = normalizedPlanKey(agreement);
    if (!agreement || existing.has(key)) continue;
    const payment = payments.find((row) => (
      normalizedPlanKey(row.agreement) === key
      && /^\d{2}\/\d{2}\/\d{4}$/.test(String(row.paymentDate || ""))
    ));
    if (!payment) continue;
    rows.push({
      agreement,
      execute: "Nao",
      schedule: payment.paymentDate,
    });
    existing.add(key);
  }
  rows.sort((left, right) => left.agreement.localeCompare(right.agreement, "pt-BR", { sensitivity: "base" }));
  return {
    ...config,
    rows: [...OPERATIONAL_CONFIG_ROWS.map((row) => ({ ...row })), ...rows],
  };
}

function configDraftValue(values, agreement) {
  const key = normalizedPlanKey(agreement);
  const match = Object.entries(values || {}).find(([name]) => normalizedPlanKey(name) === key);
  return match?.[1] || "";
}

function getReportsRoot() {
  if (process.env.REPORTS_ROOT?.trim()) {
    return process.env.REPORTS_ROOT.trim();
  }

  if (fs.existsSync(LOCAL_REPORTS_CONFIG)) {
    const configuredPath = fs.readFileSync(LOCAL_REPORTS_CONFIG, "utf8").trim();
    if (configuredPath) return configuredPath;
  }

  return path.join(__dirname, "relatorios");
}

const contentTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

function sendJson(response, status, body) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  response.end(JSON.stringify(body));
}

function findReport(reportId) {
  if (!reportId || !/^[a-f0-9]{12}$/.test(reportId)) return null;
  return loadReports(REPORTS_ROOT).reports.find((report) => report.id === reportId) || null;
}

function readJsonBody(request, maxBytes = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let body = "";
    request.setEncoding("utf8");
    request.on("data", (chunk) => {
      body += chunk;
      if (Buffer.byteLength(body, "utf8") > maxBytes) {
        reject(new Error("A solicitação excedeu o limite permitido."));
        request.destroy();
      }
    });
    request.on("end", () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        reject(new Error("A solicitação contém JSON inválido."));
      }
    });
    request.on("error", reject);
  });
}

function serveStatic(request, response) {
  const requestPath = request.url === "/" ? "/index.html" : request.url.split("?")[0];
  const safePath = path.normalize(requestPath).replace(/^(\.\.[/\\])+/, "");
  const filePath = path.join(PUBLIC_DIR, safePath);

  if (!filePath.startsWith(PUBLIC_DIR) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Arquivo não encontrado");
    return;
  }

  response.writeHead(200, {
    "Content-Type": contentTypes[path.extname(filePath)] || "application/octet-stream",
    "Cache-Control": "no-store",
  });
  fs.createReadStream(filePath).pipe(response);
}

function openBrowser(url) {
  if (!SHOULD_OPEN) return;
  const commands = {
    win32: ["cmd.exe", ["/c", "start", "", url]],
    darwin: ["open", [url]],
    linux: ["xdg-open", [url]],
  };
  const command = commands[process.platform];
  if (!command) return;
  const child = spawn(command[0], command[1], { detached: true, stdio: "ignore" });
  child.unref();
}

const server = http.createServer(async (request, response) => {
  const requestUrl = new URL(request.url, `http://${request.headers.host || HOST}`);
  if (requestUrl.pathname === "/api/annual-sheet") {
    if (request.method !== "GET") {
      response.setHeader("Allow", "GET");
      sendJson(response, 405, { error: "A planilha está disponível somente para consulta." });
      return;
    }
    const localHost = ["127.0.0.1", "localhost", "[::1]"].includes(requestUrl.hostname);
    const localClient = ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(request.socket.remoteAddress);
    if (!localHost || !localClient) {
      sendJson(response, 403, { error: "A planilha só está disponível no próprio computador do painel." });
      return;
    }
    const year = requestUrl.searchParams.get("year");
    const month = requestUrl.searchParams.get("month");
    if (!/^\d{4}$/.test(year) || !/^(?:[1-9]|1[0-2])$/.test(month)) {
      sendJson(response, 400, { error: "Selecione um ano e um mês válidos." });
      return;
    }
    try {
      sendJson(response, 200, await readAnnualSheet(REPORTS_ROOT, Number(year), Number(month)));
    } catch (error) {
      sendJson(response, 500, { error: "Não foi possível ler a planilha.", detail: error.message });
    }
    return;
  }
  if (request.method === "GET" && requestUrl.pathname === "/api/annual-payments") {
    const year = requestUrl.searchParams.get("year");
    if (year !== null && !/^\d{4}$/.test(year)) {
      sendJson(response, 400, { error: "Ano inválido." });
      return;
    }
    try {
      sendJson(response, 200, await readAnnualPayments(REPORTS_ROOT, year === null ? undefined : Number(year)));
    } catch (error) {
      sendJson(response, 500, { error: "Não foi possível ler a planilha anual.", detail: error.message });
    }
    return;
  }
  if (request.method === "GET" && request.url.startsWith("/api/reports")) {
    try {
      sendJson(response, 200, loadReports(REPORTS_ROOT));
    } catch (error) {
      sendJson(response, 500, {
        error: "Não foi possível ler os relatórios.",
        detail: error.message,
        rootPath: REPORTS_ROOT,
      });
    }
    return;
  }

  if (request.method === "POST" && requestUrl.pathname === "/api/project-folder/open") {
    try {
      const body = await readJsonBody(request);
      if (body.relativeFolder) {
        sendJson(response, 200, await openRelativeProjectFolder(body.relativeFolder, REPORTS_ROOT));
      } else {
        // Compatibilidade com páginas antigas ainda abertas no navegador.
        const report = findReport(body.reportId);
        if (!report) throw new Error("O demonstrativo selecionado não foi encontrado.");
        sendJson(response, 200, await openProjectFolder(report, REPORTS_ROOT));
      }
    } catch (error) {
      sendJson(response, 400, {
        error: "Não foi possível abrir o local do projeto.",
        detail: error.message,
      });
    }
    return;
  }

  if (request.method === "POST" && requestUrl.pathname === "/api/payment-statement/analyze") {
    try {
      const body = await readJsonBody(request, 17 * 1024 * 1024);
      const reportData = loadReports(REPORTS_ROOT);
      let configuredNames = [];
      try {
        configuredNames = readImportConfig(CONTROL_REPORT_PATH).rows.map((row) => row.agreement);
      } catch {
        // Os relatórios continuam sendo uma fonte suficiente quando o controle não existe.
      }
      const candidates = buildPlanCandidates(reportData.reports, configuredNames);
      if (!candidates.length) {
        throw new Error("Nenhum convênio cadastrado foi encontrado para realizar a comparação.");
      }
      const analysis = await analyzeUploadedStatement({
        fileName: body.fileName,
        base64: body.base64,
        candidates,
      });
      analysis.archive = archiveStatementPdf({
        fileName: body.fileName,
        base64: body.base64,
        matches: analysis.matches,
        fallbackMonth: body.archiveMonth,
        fallbackYear: body.archiveYear,
      });
      try {
        analysis.persistence = await saveTreasuryPayments(analysis.matches, { sourceBank: analysis.sourceBank });
      } catch (persistenceError) {
        analysis.persistence = {
          saved: false,
          count: 0,
          error: persistenceError.message,
        };
      }
      sendJson(response, 200, analysis);
    } catch (error) {
      sendJson(response, 400, {
        error: "Não foi possível analisar o extrato de pagamento.",
        detail: error.message,
      });
    }
    return;
  }

  if (request.method === "GET" && requestUrl.pathname === "/api/treasury/payments") {
    try {
      const result = await loadTreasuryPayments();
      try {
        const asaControl = await loadTreasuryAsaStatuses();
        result.payments = mergeTreasuryAsaStatuses(result.payments, asaControl.statuses);
        result.asaControl = {
          count: asaControl.count,
          environment: asaControl.environment,
          path: asaControl.path,
        };
      } catch (asaControlError) {
        result.payments = mergeTreasuryAsaStatuses(result.payments, []);
        result.asaControlError = asaControlError.message;
      }
      sendJson(response, 200, result);
    } catch (error) {
      sendJson(response, 503, {
        error: "Não foi possível carregar os pagamentos salvos na Tesouraria.",
        detail: error.message,
      });
    }
    return;
  }

  if (["POST", "PUT"].includes(request.method) && requestUrl.pathname === "/api/treasury/asa-status") {
    try {
      const body = await readJsonBody(request);
      sendJson(response, 200, await saveTreasuryAsaStatus(body));
    } catch (error) {
      sendJson(response, 400, {
        error: "Não foi possível salvar o controle ASA deste pagamento.",
        detail: error.message,
      });
    }
    return;
  }

  if (["POST", "PUT"].includes(request.method) && requestUrl.pathname === "/api/treasury/payment-plan") {
    try {
      const body = await readJsonBody(request);
      sendJson(response, 200, await updateTreasuryPaymentPlan(body));
    } catch (error) {
      sendJson(response, 400, {
        error: "Não foi possível alterar o nome do plano.",
        detail: error.message,
      });
    }
    return;
  }

  if (request.method === "GET" && requestUrl.pathname === "/api/treasury/firebase-status") {
    try {
      sendJson(response, 200, await checkTreasuryFirebase());
    } catch (error) {
      sendJson(response, 503, {
        connected: false,
        environment: "teste",
        error: error.message,
      });
    }
    return;
  }

  if (request.method === "GET" && requestUrl.pathname === "/api/control-date") {
    try {
      sendJson(response, 200, readControlDate(CONTROL_REPORT_PATH));
    } catch (error) {
      sendJson(response, 500, {
        error: "Não foi possível ler a Data Desejada.",
        detail: error.message,
      });
    }
    return;
  }

  if (["POST", "PUT"].includes(request.method) && requestUrl.pathname === "/api/control-date") {
    try {
      const body = await readJsonBody(request);
      sendJson(response, 200, writeControlDate(CONTROL_REPORT_PATH, body.month, body.year));
    } catch (error) {
      sendJson(response, 400, {
        error: "Não foi possível salvar a Data Desejada.",
        detail: error.message,
      });
    }
    return;
  }

  if (request.method === "GET" && requestUrl.pathname === "/api/import-config") {
    try {
      const config = configWithDiscoveredPlans(readImportConfig(CONTROL_REPORT_PATH));
      const draftErrors = [];
      try {
        const draft = await loadConfigDownloadDates();
        config.rows = config.rows.map((row) => ({
          ...row,
          downloadDate: configDraftValue(draft.dates, row.agreement),
        }));
        config.dateDraft = {
          environment: draft.environment,
          path: draft.path,
          count: draft.count,
        };
      } catch (draftError) {
        config.rows = config.rows.map((row) => ({ ...row, downloadDate: "" }));
        draftErrors.push(`datas: ${draftError.message}`);
      }
      try {
        const timeDraft = await loadConfigDownloadTimes();
        config.rows = config.rows.map((row) => ({
          ...row,
          downloadTime: configDraftValue(timeDraft.times, row.agreement),
        }));
        config.timeDraft = {
          environment: timeDraft.environment,
          path: timeDraft.path,
          count: timeDraft.count,
        };
      } catch (draftError) {
        config.rows = config.rows.map((row) => ({ ...row, downloadTime: "" }));
        draftErrors.push(`horários: ${draftError.message}`);
      }
      if (draftErrors.length) config.draftError = draftErrors.join(" | ");
      sendJson(response, 200, config);
    } catch (error) {
      sendJson(response, 500, {
        error: "Nao foi possivel ler a configuracao de importacao.",
        detail: error.message,
      });
    }
    return;
  }

  if (["POST", "PUT"].includes(request.method) && requestUrl.pathname === "/api/config-download-date") {
    try {
      const body = await readJsonBody(request);
      sendJson(response, 200, await saveConfigDownloadDate(body.agreement, body.downloadDate));
    } catch (error) {
      sendJson(response, 400, {
        error: "Não foi possível salvar a data de download do demonstrativo.",
        detail: error.message,
      });
    }
    return;
  }

  if (["POST", "PUT"].includes(request.method) && requestUrl.pathname === "/api/config-download-time") {
    try {
      const body = await readJsonBody(request);
      sendJson(response, 200, await saveConfigDownloadTime(body.agreement, body.downloadTime));
    } catch (error) {
      sendJson(response, 400, {
        error: "Não foi possível salvar o horário de download do demonstrativo.",
        detail: error.message,
      });
    }
    return;
  }

  if (["POST", "PUT"].includes(request.method) && requestUrl.pathname === "/api/import-config") {
    try {
      const body = await readJsonBody(request);
      sendJson(response, 200, writeImportConfig(CONTROL_REPORT_PATH, body.rows));
    } catch (error) {
      sendJson(response, 400, {
        error: "Nao foi possivel salvar a configuracao de importacao.",
        detail: error.message,
      });
    }
    return;
  }

  if (request.method === "GET" && requestUrl.pathname === "/api/control-payments") {
    const selectedPeriod = requestUrl.searchParams.get("period");
    const match = selectedPeriod?.match(/^(\d{4})-(0[1-9]|1[0-2])$/);
    if (selectedPeriod !== null && (!match || Number(match[1]) < 1900)) {
      sendJson(response, 400, { error: "Selecione um ano e um mês válidos." });
      return;
    }
    try {
      const period = match
        ? { year: Number(match[1]), month: Number(match[2]), value: `${MONTH_NAMES[Number(match[2])]} ${match[1]}` }
        : readControlDate(CONTROL_REPORT_PATH);
      const control = readControlPayments(CONTROL_REPORT_PATH);
      const { reports } = loadReports(REPORTS_ROOT);
      let treasuryPayments = [];
      let treasuryError = false;
      try {
        ({ payments: treasuryPayments } = await loadTreasuryPayments());
      } catch {
        treasuryError = true;
      }
      const rows = paymentsForPeriod({ ...period, controlRows: control.rows, reports, treasuryPayments });
      sendJson(response, 200, { rows, count: rows.length, period, treasuryError });
    } catch (error) {
      sendJson(response, 500, {
        error: "Nao foi possivel ler os pagamentos e importacoes.",
        detail: error.message,
      });
    }
    return;
  }

  if (request.method === "GET" && requestUrl.pathname === "/api/readonly-reports") {
    try {
      sendJson(response, 200, readReadonlyReports(REPORTS_ROOT, requestUrl.searchParams.get("type")));
    } catch (error) {
      sendJson(response, 400, {
        error: "Não foi possível ler os relatórios solicitados.",
        detail: error.message,
      });
    }
    return;
  }

  if (request.method === "GET" && requestUrl.pathname === "/api/tuss-tables") {
    try {
      sendJson(response, 200, await listTussTables(REPORTS_ROOT));
    } catch (error) {
      sendJson(response, 500, {
        error: "Não foi possível ler as tabelas de ajuste TUSS.",
        detail: error.message,
      });
    }
    return;
  }

  if (request.method === "GET" && requestUrl.pathname === "/api/plan-credentials") {
    try {
      sendJson(response, 200, readPlanCredentials(REPORTS_ROOT));
    } catch (error) {
      sendJson(response, 500, {
        error: "Não foi possível ler os arquivos LoginSenha.txt.",
        detail: error.message,
      });
    }
    return;
  }

  if (["POST", "PUT"].includes(request.method) && requestUrl.pathname === "/api/plan-credentials") {
    try {
      const body = await readJsonBody(request);
      sendJson(response, 200, {
        plan: writePlanCredentials(REPORTS_ROOT, body.planId, body.version, body.fields),
      });
    } catch (error) {
      sendJson(response, 400, {
        error: "Não foi possível salvar o arquivo LoginSenha.txt.",
        detail: error.message,
      });
    }
    return;
  }

  if (["POST", "PUT"].includes(request.method) && requestUrl.pathname === "/api/tuss-tables") {
    try {
      const body = await readJsonBody(request, 5 * 1024 * 1024);
      sendJson(response, 200, await saveTussTable(REPORTS_ROOT, body));
    } catch (error) {
      sendJson(response, 400, {
        error: "Não foi possível salvar a tabela de ajuste TUSS.",
        detail: error.message,
      });
    }
    return;
  }

  if (request.method === "GET" && requestUrl.pathname === "/api/tuss-analysis") {
    const report = findReport(requestUrl.searchParams.get("reportId"));
    if (!report) {
      sendJson(response, 404, { error: "Relatório não encontrado para a análise TUSS." });
      return;
    }
    try {
      sendJson(response, 200, await analyzeTuss(REPORTS_ROOT, report.filePath));
    } catch (error) {
      sendJson(response, 500, { error: "Não foi possível analisar os códigos TUSS.", detail: error.message });
    }
    return;
  }

  if (request.method === "POST" && requestUrl.pathname === "/api/tuss-corrections") {
    try {
      const body = await readJsonBody(request);
      if (body.confirmed !== true) {
        sendJson(response, 400, { error: "A confirmação é obrigatória para gerar os arquivos corrigidos." });
        return;
      }
      const report = findReport(body.reportId);
      if (!report) {
        sendJson(response, 404, { error: "Relatório não encontrado para a correção TUSS." });
        return;
      }
      sendJson(response, 200, await applyTussCorrections(REPORTS_ROOT, report.filePath));
    } catch (error) {
      sendJson(response, 500, { error: "Não foi possível gerar os arquivos corrigidos.", detail: error.message });
    }
    return;
  }

  if (request.method === "GET") {
    serveStatic(request, response);
    return;
  }

  response.writeHead(405, { "Content-Type": "text/plain; charset=utf-8" });
  response.end("Método não permitido");
});

server.listen(PORT, HOST, () => {
  const url = `http://${HOST}:${PORT}`;
  console.log(`Painel disponível em ${url}`);
  console.log(`Lendo relatórios de: ${REPORTS_ROOT}`);
  if (SHOULD_OPEN) {
    console.log("Abrindo o painel no navegador...");
    openBrowser(url);
  }
  checkTreasuryFirebase()
    .then((status) => console.log(`Firebase ${status.environment}: conectado em ${status.path}`))
    .catch((error) => console.error(`Firebase teste: não foi possível validar a gravação: ${error.message}`));
});

server.on("error", (error) => {
  if (error.code === "EADDRINUSE") {
    console.error(`A porta ${PORT} já está em uso. Feche o painel que já está aberto e tente novamente.`);
  } else {
    console.error("Não foi possível iniciar o painel:", error.message);
  }
  process.exitCode = 1;
});
