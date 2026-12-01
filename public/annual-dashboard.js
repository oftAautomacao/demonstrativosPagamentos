window.annualDashboard = (() => {
  const byId = (id) => document.getElementById(`annual-${id}`);
  const ui = Object.fromEntries([
    "source", "year", "refresh", "message", "content", "month", "plan", "reset", "metrics",
    "metric", "chart", "chart-note", "ranking", "table", "ledger-scope", "status",
    "previous", "next", "page-count",
  ].map((id) => [id, byId(id)]));
  const currency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
  const compact = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });
  const percent = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 2 });
  const calendar = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo", month: "numeric", year: "numeric",
  });
  const monthShort = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
  const pageSize = 18;
  let source;
  let loading = false;
  let page = 0;
  let view = "sheet";
  let dataVersion = 0;
  let loadedVersion = -1;
  const viewTabs = [...document.querySelectorAll("[data-annual-view]")];
  const toolbar = byId("toolbar");
  const toolbarSections = document.querySelectorAll("[data-annual-toolbar-view]");

  function money(value) {
    return typeof value === "number" ? currency.format(Math.abs(value) < .005 ? 0 : value) : "—";
  }

  function planKey(value) {
    return value ? normalizedText(value).trim().replace(/[^a-z0-9]+/g, "") || value : "~sem-plano";
  }

  function planLabel(row) {
    return row.plan || "Sem plano no Excel";
  }

  function statusOf(row) {
    if (row.grouped || ["grouped", "breakdown"].includes(row.kind)) return "grouped";
    if (row.paidAsText) return "text";
    return row.paid === null ? "missing" : "recorded";
  }

  function aggregate(rows) {
    const totals = { paid: null, gross: null, tax: null, recorded: 0, text: 0 };
    for (const row of rows) {
      if (row.kind === "breakdown") continue;
      if (typeof row.paid === "number") {
        totals.paid = (totals.paid ?? 0) + row.paid;
        totals.recorded += 1;
      } else if (row.paidAsText) totals.text += 1;
      if (typeof row.gross === "number") totals.gross = (totals.gross ?? 0) + row.gross;
      if (typeof row.values.tax === "number" && (row.gross !== null || row.paid !== null)) {
        totals.tax = (totals.tax ?? 0) + row.values.tax;
      }
    }
    return totals;
  }

  function option(value, label) {
    return `<option value="${escapeHtml(String(value))}">${escapeHtml(label)}</option>`;
  }

  function currentPeriod() {
    const parts = calendar.formatToParts(new Date());
    return {
      year: parts.find(({ type }) => type === "year").value,
      month: String(Number(parts.find(({ type }) => type === "month").value)),
    };
  }

  function renderFilters(selectedMonth) {
    const selectedPlan = ui.plan.value;
    const plans = new Map();
    for (const month of source.months) {
      for (const row of month.rows) plans.set(planKey(row.plan), planLabel(row));
    }
    const months = new Map(source.months.map((month) => [month.month, month.sheet]));
    if (selectedMonth && !months.has(Number(selectedMonth))) {
      months.set(Number(selectedMonth), `${monthNames[Number(selectedMonth)]} (sem aba)`);
    }
    ui.month.innerHTML = option("", "Ano inteiro") + [...months]
      .sort(([left], [right]) => left - right)
      .map(([month, name]) => option(month, name)).join("");
    ui.plan.innerHTML = option("", "Todos os planos") + [...plans]
      .sort((left, right) => left[1].localeCompare(right[1], "pt-BR", { sensitivity: "base" }))
      .map(([key, name]) => option(key, name)).join("");
    ui.month.value = selectedMonth;
    ui.plan.value = plans.has(selectedPlan) ? selectedPlan : "";
  }

  function renderMetrics(totals) {
    const paidCaption = totals.text
      ? `${totals.recorded} valores somados · ${totals.text} em texto`
      : `${totals.recorded} com valor registrado`;
    const metrics = [
      ["Recebido", money(totals.paid), paidCaption],
      ["Valor bruto", money(totals.gross), totals.gross === null ? "Sem valor bruto no recorte" : "No demonstrativo"],
      ["Impostos", money(totals.tax), totals.tax === null ? "Sem cálculo no recorte" : "Total informado pela planilha"],
    ];
    ui.metrics.innerHTML = metrics.map(([label, value, caption]) => `
      <article class="annual-kpi"><span>${label}</span><strong>${value}</strong><small>${caption}</small></article>
    `).join("");
  }

  function renderChart(rowsByMonth) {
    const metric = ui.metric.value;
    const values = Array.from({ length: 12 }, (_, index) => aggregate(rowsByMonth.get(index + 1) || [])[metric]);
    const low = Math.min(0, ...values);
    const high = Math.max(0, ...values);
    const span = high - low || 1;
    const baseline = 100 * (-low) / span;
    const chartLabels = high || low ? [high, (high + low) / 2, low] : [];
    ui.chart.innerHTML = `
      <div class="annual-plot">
        <div class="annual-axis" aria-hidden="true">${chartLabels.map((value) => `<span>${compact.format(value)}</span>`).join("")}</div>
        <div class="annual-bars" style="--annual-zero:${baseline}%">
        ${values.map((value, index) => {
          const month = index + 1;
          const label = `${monthNames[month]}: ${value === null ? "sem valor informado" : money(value)}`;
          const height = value === null ? 0 : Math.abs(value) / span * 100;
          const start = value < 0 ? baseline - height : baseline;
          return `<button class="annual-bar${value === null ? " is-missing" : ""}${value < 0 ? " is-negative" : ""}" data-annual-month="${month}" type="button"
            aria-pressed="${Number(ui.month.value) === month}" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}" ${rowsByMonth.has(month) ? "" : "disabled"}>
            <span class="annual-bar-space"><span class="annual-bar-fill" style="--bar-height:${height}%;--bar-bottom:${start}%"></span></span>
            <span class="annual-bar-label">${monthShort[index]}</span>
          </button>`;
        }).join("")}
        </div>
      </div>`;
    const selectedMonth = Number(ui.month.value);
    const selected = selectedMonth ? values[selectedMonth - 1] : null;
    ui["chart-note"].textContent = selectedMonth
      ? `${monthNames[selectedMonth]} · ${selected === null ? "Sem valor informado" : money(selected)} · clique no mês para voltar ao ano`
      : "Selecione um mês no gráfico para ver os lançamentos.";
  }

  function renderRanking(periods, month) {
    const totals = new Map();
    for (const period of periods) {
      if (month && Number(month) !== period.month) continue;
      for (const row of period.rows) {
        if (row.kind === "breakdown" || typeof row.paid !== "number") continue;
        const key = planKey(row.plan);
        const entry = totals.get(key) || { key, label: planLabel(row), paid: 0 };
        entry.paid += row.paid;
        totals.set(key, entry);
      }
    }
    const ranked = [...totals.values()].sort((a, b) => b.paid - a.paid).slice(0, 5);
    if (!ranked.length) {
      ui.ranking.innerHTML = '<p class="annual-empty">Sem valores recebidos neste período.</p>';
      return;
    }
    const max = Math.max(1, ...ranked.map((entry) => Math.abs(entry.paid)));
    ui.ranking.innerHTML = ranked.map((entry) => `
      <button type="button" class="annual-rank" data-annual-plan="${escapeHtml(entry.key)}" aria-pressed="${ui.plan.value === entry.key}">
        <span><strong>${escapeHtml(entry.label)}</strong><span>${money(entry.paid)}</span></span>
        <span class="annual-rank-track" aria-hidden="true"><i style="width:${Math.abs(entry.paid) / max * 100}%"></i></span>
      </button>
    `).join("");
  }

  function detailValue(value, column) {
    if (value === undefined || value === null) return "—";
    if (typeof value === "number" && column.kind === "money") return money(value);
    if (typeof value === "number" && column.kind === "percent") return percent.format(value);
    return escapeHtml(String(value));
  }

  function renderFields(values, columns) {
    return `<dl class="annual-fields">${columns.map((column) => `
      <div><dt>${escapeHtml(column.label)}</dt><dd>${detailValue(values[column.key], column)}</dd></div>
    `).join("")}</dl>`;
  }

  function renderTable(rows) {
    const filtered = rows.filter((row) => !ui.status.value || ui.status.value === statusOf(row));
    const count = filtered.length;
    page = Math.min(page, Math.max(0, Math.ceil(count / pageSize) - 1));
    const start = page * pageSize;
    const visible = filtered.slice(start, start + pageSize);
    ui["page-count"].textContent = count ? `${start + 1}–${start + visible.length} de ${count}` : "0 lançamentos";
    ui.previous.disabled = page === 0;
    ui.next.disabled = start + pageSize >= count;
    if (!count) {
      ui.table.innerHTML = '<p class="annual-empty">Nenhum lançamento para os filtros selecionados.</p>';
      return;
    }
    ui.table.innerHTML = `
      <div class="annual-table-scroll">
        <table class="annual-table" data-no-sort>
          <thead><tr><th>Plano</th><th>Mês</th><th>Data do pagamento</th><th>Valor bruto</th><th>Recebido</th><th>Detalhes</th></tr></thead>
          <tbody>${visible.map((row) => {
            const id = `annual-line-${row.period.month}-${row.row}`;
            const date = row.values.cashDate;
            const received = row.paidAsText ? escapeHtml(String(row.values.received ?? row.values.historicPaid)) : money(row.paid);
            return `<tr>
              <th scope="row">${escapeHtml(planLabel(row))}</th>
              <td>${monthShort[row.period.month - 1]}</td>
              <td>${date ? escapeHtml(String(date)) : "—"}</td>
              <td>${money(row.gross)}</td><td>${received}</td>
              <td><button class="annual-detail-button" type="button" data-annual-detail="${id}" aria-controls="${id}" aria-expanded="false">Ver</button></td>
            </tr><tr id="${id}" class="annual-detail-row hidden"><td colspan="6">
              <p>Excel · ${escapeHtml(row.period.sheet)} · linha ${row.row}</p>
              ${renderFields(row.values, row.period.columns)}
            </td></tr>`;
          }).join("")}</tbody>
        </table>
      </div>`;
  }

  function render() {
    if (!source?.months.length) return;
    const plan = ui.plan.value;
    const month = Number(ui.month.value);
    const periodLabel = month ? `${monthNames[month]} de ${source.year}` : String(source.year);
    ui["ledger-scope"].textContent = plan ? `${periodLabel} · ${ui.plan.selectedOptions[0].textContent}` : periodLabel;
    ui.reset.disabled = !ui.month.value && !plan && !ui.status.value;
    const rowsByMonth = new Map(source.months.map((period) => [
      period.month,
      period.rows.filter((row) => !plan || planKey(row.plan) === plan).map((row) => ({ ...row, period })),
    ]));
    const rows = month ? (rowsByMonth.get(month) || []) : [...rowsByMonth.values()].flat();
    renderMetrics(aggregate(rows));
    renderChart(rowsByMonth);
    renderRanking(source.months, month);
    renderTable(rows);
  }

  function showMessage(message) {
    ui.message.textContent = message;
    ui.message.classList.toggle("hidden", !message);
  }

  async function load(year = ui.year.value, month = ui.month.options.length ? ui.month.value : null) {
    if (loading) return;
    const version = dataVersion;
    if (!year || month === null) {
      const current = currentPeriod();
      year ||= current.year;
      month ??= current.month;
    }
    loading = true;
    ui.refresh.disabled = true;
    ui.year.disabled = true;
    ui.content.classList.add("hidden");
    showMessage("Lendo planilha anual…");
    try {
      const response = await fetch(`/api/annual-payments?year=${encodeURIComponent(year)}`, { cache: "no-store" });
      if (response.status === 404) {
        throw new Error("O servidor em execução está desatualizado. Reinicie o painel pelo arquivo Iniciar Painel.bat.");
      }
      if (!response.headers.get("content-type")?.includes("application/json")) {
        throw new Error(`O servidor retornou uma resposta inválida (HTTP ${response.status}).`);
      }
      source = await readApiResponse(response);
      loadedVersion = version;
      const years = [...new Set([...source.years, source.year])].sort((left, right) => right - left);
      ui.year.innerHTML = years.map((available) => option(available, String(available))).join("");
      ui.year.value = String(source.year);
      ui.source.textContent = source.fileName ? `${source.fileName} · Somente leitura` : "Planilhas de pagamento";
      if (!source.fileName) {
        showMessage(`A planilha de ${source.year} ainda não está disponível na pasta configurada.`);
        return;
      }
      const unsupported = source.unsupported.length ? `Abas com cabeçalho não reconhecido: ${source.unsupported.join(", ")}.` : "";
      if (!source.months.length) {
        showMessage(unsupported || "O arquivo não tem abas mensais de pagamento.");
        return;
      }
      showMessage(unsupported);
      ui.content.classList.remove("hidden");
      page = 0;
      renderFilters(month);
      render();
    } catch (error) {
      showMessage(`Não foi possível carregar o demonstrativo. ${friendlyApiError(error)}`);
    } finally {
      loading = false;
      ui.year.disabled = !ui.year.options.length;
      ui.refresh.disabled = false;
      if (view === "overview" && version !== dataVersion) load();
    }
  }

  function filterChanged() {
    page = 0;
    render();
  }

  ui.year.addEventListener("change", () => load(ui.year.value));
  ui.refresh.addEventListener("click", () => load(ui.year.value));
  for (const filter of [ui.month, ui.plan, ui.status]) filter.addEventListener("change", filterChanged);
  ui.metric.addEventListener("change", render);
  ui.reset.addEventListener("click", () => {
    for (const filter of [ui.month, ui.plan, ui.status]) filter.value = "";
    filterChanged();
  });
  ui.previous.addEventListener("click", () => { page -= 1; render(); });
  ui.next.addEventListener("click", () => { page += 1; render(); });
  ui.chart.addEventListener("click", (event) => {
    const button = event.target.closest("[data-annual-month]");
    if (!button) return;
    const month = button.dataset.annualMonth;
    ui.month.value = ui.month.value === month ? "" : month;
    filterChanged();
    if (event.detail === 0) ui.chart.querySelector(`[data-annual-month="${month}"]`)?.focus();
  });
  ui.ranking.addEventListener("click", (event) => {
    const button = event.target.closest("[data-annual-plan]");
    if (!button) return;
    const plan = button.dataset.annualPlan;
    ui.plan.value = ui.plan.value === plan ? "" : plan;
    filterChanged();
    if (event.detail === 0) ui.plan.focus();
  });
  ui.table.addEventListener("click", (event) => {
    const button = event.target.closest("[data-annual-detail]");
    if (!button) return;
    const detail = document.getElementById(button.dataset.annualDetail);
    const hidden = detail.classList.toggle("hidden");
    button.setAttribute("aria-expanded", String(!hidden));
    button.textContent = hidden ? "Ver" : "Fechar";
  });

  function open() {
    if (view === "sheet") {
      const current = currentPeriod();
      window.annualSheet.open({ year: ui.year.value || current.year, month: ui.month.value || current.month });
    } else if (loadedVersion !== dataVersion) load();
  }

  function selectView(tab) {
    view = tab.dataset.annualView;
    toolbar.classList.toggle("annual-hero", view === "overview");
    toolbar.classList.toggle("annual-sheet-toolbar", view === "sheet");
    for (const section of toolbarSections) {
      section.classList.toggle("hidden", section.dataset.annualToolbarView !== view);
    }
    for (const button of viewTabs) {
      button.setAttribute("aria-selected", String(button === tab));
      button.tabIndex = button === tab ? 0 : -1;
      byId(`${button.dataset.annualView}-view`).classList.toggle("hidden", button !== tab);
    }
    open();
  }

  viewTabs.forEach((tab, index) => {
    tab.addEventListener("click", () => selectView(tab));
    tab.addEventListener("keydown", (event) => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      const next = viewTabs[event.key === "Home" ? 0 : event.key === "End" ? viewTabs.length - 1 : 1 - index];
      selectView(next);
      next.focus();
    });
  });

  return {
    open,
    invalidate() {
      dataVersion += 1;
      if (view === "overview") open();
    },
  };
})();
