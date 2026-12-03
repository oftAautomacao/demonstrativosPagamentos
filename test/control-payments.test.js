const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { readControlPayments, paymentsForPeriod } = require("../control-payments");

test("le a tabela de pagamentos e importacoes sem alterar o arquivo", () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "control-payments-"));
  const filePath = path.join(folder, "Relatorio Controle.txt");
  const sample = [
    "PAGAMENTOS E IMPORTACAOS",
    "_____________________________________________________________________________________________",
    "|  Convenios       | Houve pagamento? | Data Pagamento | Importacao | Linhas Nao Importadas |",
    "|------------------|------------------|----------------|------------|-----------------------|",
    "|  Intermedica     | Sim              | 20/09/2026     |            |                       |",
    "|------------------|------------------|----------------|------------|-----------------------|",
    "|  Sulamerica      | Sim              | 10/09/2026     |    Sim     |        Nao            |",
    "|------------------|------------------|----------------|------------|-----------------------|",
    "",
  ].join("\n");
  fs.writeFileSync(filePath, sample, "utf8");
  const before = fs.readFileSync(filePath);

  assert.deepEqual(readControlPayments(filePath), {
    rows: [
      { agreement: "Intermedica", hadPayment: "Sim", paymentDate: "20/09/2026", imported: "", notImported: "", treasuryValue: "", status: "" },
      { agreement: "Sulamerica", hadPayment: "Sim", paymentDate: "10/09/2026", imported: "Sim", notImported: "Nao", treasuryValue: "", status: "" },
    ],
    count: 2,
  });
  assert.deepEqual(fs.readFileSync(filePath), before);
});

test("mostra os pagamentos da Data Desejada com o valor do extrato e o status do controle", () => {
  const rows = paymentsForPeriod({
    month: 11,
    year: 2026,
    controlRows: [
      { agreement: "Allianz", paymentDate: "26/11/2026", status: "Download concluído", imported: "Sim" },
      { agreement: "Sulamerica", paymentDate: "10/09/2026", imported: "Sim" },
      { agreement: "Caberj", paymentDate: "", status: "Falha no download em 20/11/2026" },
    ],
    reports: [
      { agreement: "Allianz", periodMonth: 11, periodYear: 2026, paymentDates: ["26/11/2026"] },
      { agreement: "Fio Saúde", periodMonth: 11, periodYear: 2026, paymentDates: ["19/11/2026", "00/00/0000"] },
      { agreement: "Itaú", periodMonth: 10, periodYear: 2026, paymentDates: ["16/11/2026"] },
    ],
    treasuryPayments: [
      { planName: "Allianz", paymentDate: "2026-11-26", paymentAmount: 48.17 },
      { planName: "Porto Seguro", paymentDate: "2026-11-16", paymentAmount: 7115.41 },
      { planName: "Sulamerica", paymentDate: "2026-09-10", paymentAmount: 150 },
    ],
  });

  assert.deepEqual(rows.map((row) => row.agreement), ["Allianz", "Caberj", "Fio Saúde", "Porto Seguro"]);
  assert.equal(rows[0].imported, "Sim");
  assert.equal(rows[0].status, "Download concluído");
  assert.equal(rows[0].hadPayment, "Sim");
  assert.match(rows[0].treasuryValue, /48,17$/);
  assert.equal(rows[2].hadPayment, "");
  assert.equal(rows[2].status, "Data informada no demonstrativo");
  assert.equal(rows[3].status, "Confirmado no extrato");
});

test("le o status mesmo quando as demais colunas nao estao preenchidas", () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "control-payments-status-"));
  const filePath = path.join(folder, "Relatorio Controle.txt");
  const sample = [
    "PAGAMENTOS E IMPORTACAOS",
    "| Convenios | Houve pagamento? | Data Pagamento | Importacao | Linhas Nao Importadas | Status                         |",
    "|-----------|-------------------|----------------|------------|------------------------|--------------------------------|",
    "|           |                   |                |            |                        | Erro ao processar o pagamento |",
    "",
  ].join("\n");
  fs.writeFileSync(filePath, sample, "utf8");

  assert.deepEqual(readControlPayments(filePath), {
    rows: [{
      agreement: "",
      hadPayment: "",
      paymentDate: "",
      imported: "",
      notImported: "",
      treasuryValue: "",
      status: "Erro ao processar o pagamento",
    }],
    count: 1,
  });
});

test("usa Status Download como status sem deslocar as colunas seguintes", () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "control-payments-download-status-"));
  const filePath = path.join(folder, "Relatorio Controle.txt");
  const sample = [
    "PAGAMENTOS E IMPORTACAOS",
    "| Convenios  | Houve pagamento? | Data Pagamento | Status Download                               | Importacao | Linhas Nao Importadas | Valor na Tesouraria |",
    "|------------|-------------------|----------------|-----------------------------------------------|------------|-----------------------|---------------------|",
    "| Intermedica|                   |                | NAO EXECUTOU - PC ausente em 20/11/2026 05:00 |            |                       | Nao                 |",
    "",
  ].join("\n");
  fs.writeFileSync(filePath, sample, "utf8");

  assert.deepEqual(readControlPayments(filePath), {
    rows: [{
      agreement: "Intermedica",
      hadPayment: "",
      paymentDate: "",
      imported: "",
      notImported: "",
      treasuryValue: "Nao",
      status: "NAO EXECUTOU - PC ausente em 20/11/2026 05:00",
    }],
    count: 1,
  });
});
