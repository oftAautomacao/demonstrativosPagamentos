window.annualSheet = (() => {
  const ui = Object.fromEntries([
    "year", "months", "reload", "file", "message", "title", "grid",
  ].map((id) => [id, document.getElementById(`sheet-${id}`)]));
  const currency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
  const decimals = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const percentFormats = [0, 1, 2, 3].map((digits) => new Intl.NumberFormat("pt-BR", {
    style: "percent", minimumFractionDigits: digits, maximumFractionDigits: digits,
  }));
  const gutter = 36;
  let book;
  let selection;
  let busy = false;

  function status(message, tone = "") {
    ui.message.textContent = message;
    ui.message.dataset.tone = tone;
    ui.message.classList.toggle("hidden", !message);
  }

  function columnLetter(index) {
    return index < 26 ? String.fromCharCode(65 + index)
      : columnLetter(Math.floor(index / 26) - 1) + columnLetter(index % 26);
  }

  function display(value, kind, style) {
    if (value === null) return "";
    if (typeof value !== "number") return String(value);
    if (style.percentage != null || kind === "percent") {
      return percentFormats[Math.min(3, style.percentage ?? 2)].format(value);
    }
    if (style.currency || kind === "money") {
      return value === 0 && style.accountingZero ? "R$ –" : currency.format(value);
    }
    return style.accountingZero ? decimals.format(value) : String(value);
  }

  function cssColor(value) {
    return /^#[0-9a-f]{6}$/i.test(value) ? value : "";
  }

  function size(value, fallback, min, max) {
    return Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
  }

  function cellCss(style, offset, height) {
    const css = [`--sheet-cell-height:${height}px`];
    if (offset !== null) css.push(`--sheet-sticky-offset:${offset}px`);
    if (cssColor(style.background)) css.push(`--sheet-cell-fill:${style.background}`);
    if (cssColor(style.color)) css.push(`color:${style.color}`);
    if (style.bold) css.push("font-weight:700");
    if (style.italic) css.push("font-style:italic");
    if (style.underline || style.strike) {
      const decoration = [style.underline && "underline", style.strike && "line-through"].filter(Boolean);
      css.push(`text-decoration:${decoration.join(" ")}`);
    }
    if (style.size) css.push(`font-size:${size(style.size, 13, 11, 17)}px`);
    if (["left", "center", "right"].includes(style.align)) css.push(`text-align:${style.align}`);
    if (["top", "center", "bottom"].includes(style.vertical)) css.push(`vertical-align:${style.vertical === "center" ? "middle" : style.vertical}`);
    if (style.wrap) css.push("white-space:pre-wrap");
    for (const edge of ["top", "bottom", "left", "right"]) {
      const side = style.border?.[edge];
      if (side && cssColor(side.color)) css.push(`border-${edge}:${side.weight === 2 ? 2 : 1}px solid ${side.color}`);
    }
    return css.join(";");
  }

  function renderGrid() {
    const { columns, rows, styles, headerRow } = book.grid;
    const widths = columns.map((column) => size(column.width, 112, column.kind === "percent" ? 64 : 86, 242));
    const plan = columns.findIndex((column) => column.key === "plan");
    const fixed = plan >= 0 && plan < 3 ? plan : -1;
    let left = gutter;
    const offsets = widths.map((width, index) => {
      const offset = index <= fixed ? left : null;
      left += width;
      return offset;
    });

    function rowHtml(row, isHeader = false) {
      const tag = isHeader ? "th" : "td";
      const height = size(row.height, 24, isHeader ? 44 : 22, isHeader ? 92 : 80);
      return `<tr class="sheet-row-${row.kind}">
        <th scope="${isHeader ? "col" : "row"}" class="sheet-row-number" style="--sheet-cell-height:${height}px">${row.row}</th>
        ${row.cells.map((cell, index) => {
          const style = styles[cell.style] || {};
          const column = columns[index];
          const value = isHeader ? (column.label || columnLetter(index)) : display(cell.value, column.kind, style);
          const label = escapeHtml(value);
          const classes = [
            offsets[index] !== null ? "is-sheet-pinned" : "",
            ["money", "percent"].includes(column.kind) ? "sheet-numeric" : "",
            column.key === "notes" ? "sheet-notes" : "",
          ].filter(Boolean).join(" ");
          return `<${tag} ${isHeader ? 'scope="col"' : ""} class="${classes}" title="${label}"
            style="${cellCss(style, offsets[index], height)}">${label}</${tag}>`;
        }).join("")}
      </tr>`;
    }

    const header = rows.find((row) => row.row === headerRow);
    ui.grid.innerHTML = `
      <table class="annual-sheet-table" data-no-sort style="width:${left}px">
        <colgroup><col style="width:${gutter}px" />${widths.map((width) => `<col style="width:${width}px" />`).join("")}</colgroup>
        <thead>${rowHtml(header, true)}</thead>
        <tbody>${rows.filter((row) => row !== header).map((row) => rowHtml(row)).join("")}</tbody>
      </table>`;
  }

  function renderSelectors() {
    const years = [...new Set([...book.years, book.year])].sort((left, right) => right - left);
    ui.year.innerHTML = years.map((year) => `<option value="${year}">${year}</option>`).join("");
    ui.year.value = String(book.year);
    ui.months.innerHTML = book.months.map(({ month, name }) => `
      <button type="button" data-sheet-month="${month}" ${month === book.month ? 'aria-current="true"' : ""}>${escapeHtml(name)}</button>
    `).join("");
    ui.months.classList.toggle("hidden", !book.months.length);
  }

  async function load(period = selection, focusMonth = false) {
    if (busy) return;
    const sameMonth = !!book && book.year === Number(period.year) && book.month === Number(period.month);
    const scroll = sameMonth ? [ui.grid.scrollLeft, ui.grid.scrollTop] : [0, 0];
    busy = true;
    selection = period;
    ui.year.disabled = true;
    ui.reload.disabled = true;
    ui.months.setAttribute("aria-busy", "true");
    ui.grid.classList.add("hidden");
    status("Lendo planilha anual…");
    try {
      const query = new URLSearchParams({ year: period.year, month: period.month });
      const response = await fetch(`/api/annual-sheet?${query}`, { cache: "no-store" });
      book = await readApiResponse(response);
      renderSelectors();
      ui.file.textContent = book.fileName || "Demonstrativos de pagamento";
      ui.title.textContent = `${book.sheet || monthNames[book.month]} de ${book.year}`;
      if (!book.grid) {
        status(!book.fileName ? `A planilha de ${book.year} ainda não está disponível.`
          : !book.sheet ? "O arquivo não tem uma aba para este mês."
            : "Não foi possível identificar o cabeçalho desta aba.");
        return;
      }
      if (!book.grid.styles) throw new Error("O servidor do painel está desatualizado. Reinicie o painel para carregar a visualização.");
      renderGrid();
      ui.grid.classList.remove("hidden");
      [ui.grid.scrollLeft, ui.grid.scrollTop] = scroll;
      status("");
      const current = ui.months.querySelector('[aria-current="true"]');
      if (focusMonth) current?.focus();
      else current?.scrollIntoView({ block: "nearest", inline: "nearest" });
    } catch (error) {
      status(`Não foi possível ler a planilha. ${friendlyApiError(error)}`, "error");
    } finally {
      busy = false;
      ui.year.disabled = !ui.year.options.length;
      ui.reload.disabled = false;
      ui.months.removeAttribute("aria-busy");
    }
  }

  ui.year.addEventListener("change", () => load({ ...selection, year: ui.year.value }));
  ui.months.addEventListener("click", (event) => {
    const button = event.target.closest("[data-sheet-month]");
    if (!button || button.dataset.sheetMonth === String(selection.month)) return;
    load({ ...selection, month: button.dataset.sheetMonth }, event.detail === 0);
  });
  ui.reload.addEventListener("click", () => {
    window.annualDashboard.invalidate();
    load();
  });

  return { open: (period) => { if (!book && !busy) load(selection || period); } };
})();
