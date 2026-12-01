const fs = require("node:fs/promises");
const path = require("node:path");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");

const run = promisify(execFile);
const workbookPattern = /^demonstrativos de pagamento (\d{4})\.xlsx$/i;
const python = process.env.PYTHON_COMMAND || (process.platform === "win32" ? "python" : "python3");

async function findAnnualWorkbook(reportsRoot, requestedYear) {
  const directory = path.resolve(reportsRoot, "demonstrativos de Pagamento anual");
  const catalog = new Map();
  try {
    for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
      const match = entry.isFile() && entry.name.match(workbookPattern);
      if (match) catalog.set(Number(match[1]), entry.name);
    }
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }

  const years = [...catalog.keys()].sort((left, right) => right - left);
  const year = requestedYear ?? years[0] ?? null;
  const fileName = catalog.get(year) ?? null;
  return { directory, years, year, fileName, filename: fileName && path.join(directory, fileName) };
}

async function runAnnualReader(filename, month) {
  const args = [path.join(__dirname, "annual-payments-reader.py"), filename];
  if (month !== undefined) args.push(String(month));
  let result;
  try {
    result = await run(python, args, {
      windowsHide: true,
      timeout: 20_000,
      maxBuffer: 8 * 1024 * 1024,
      env: { ...process.env, PYTHONUTF8: "1" },
    });
  } catch (error) {
    if (error.code === "ENOENT") throw new Error("Python não foi encontrado. Instale o Python e as dependências do projeto.");
    if (String(error.stderr || "").startsWith("Instale as dependências")) throw new Error(error.stderr.trim());
    throw new Error("Confira se a planilha anual está disponível no OneDrive e se foi salva como .xlsx.");
  }
  return JSON.parse(result.stdout);
}

async function readAnnualPayments(reportsRoot, requestedYear) {
  const { years, year, fileName, filename } = await findAnnualWorkbook(reportsRoot, requestedYear);
  if (!filename) return { years, year, fileName: null, months: [], unsupported: [] };
  const stats = await fs.stat(filename);
  return { years, year, fileName, modifiedAt: stats.mtime.toISOString(), ...await runAnnualReader(filename) };
}

async function readAnnualSheet(reportsRoot, year, month) {
  const { years, fileName, filename } = await findAnnualWorkbook(reportsRoot, year);
  const sheet = filename ? await runAnnualReader(filename, month) : { month, months: [], sheet: null, grid: null };
  return { years, year, fileName, ...sheet };
}

module.exports = { readAnnualPayments, readAnnualSheet };
