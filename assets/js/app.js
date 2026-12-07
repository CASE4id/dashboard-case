/* Dashboard PraKTIk — logika tampilan / rendering logic */
(function () {
  const CFG = window.DASHBOARD_CONFIG;
  const PT = window.PLANT_TYPES;
  const IND = Object.fromEntries(window.INDICATORS.map((i) => [i.key, i]));
  const NATIONAL = "indonesia";

  const COLORS = {
    navy: "#0a2f6b", blue: "#1557b0", sky: "#2fa8e0", yellow: "#f7c948", green: "#2e9e4f", gold: "#c9992f",
    grey: "#9aa5b1", good: "#1e8e4e", bad: "#c8382a",
    plant: {
      hydro: "#0b6e99", mini_hydro: "#2e9fd0", micro_hydro: "#8fd0ec", geothermal: "#c9992f",
      solar: "#f7c948", wind: "#7fc8a9", biomass: "#2e9e4f",
      steam: "#4a3b35", combined_cycle: "#8a6f62", gas: "#b0413e", gas_engine: "#e07a5f", diesel: "#9aa5b1",
    },
  };

  const state = { sector: "listrik", lang: "id", year: null, unit: NATIONAL, tab: "summary", indicator: "electrification_ratio", scope: "units", table: "t01",
    amode: "region", ind2: "", rsort: "", rdir: "", ax: "electrification_ratio", ay: "avg_sold_household", alog: "", atrend: "1", abase: "", y1: null, y2: null, params: {} };
  const SECTORS = window.SECTORS;
  const MODULES = {}; // sektor lain (gas, udara) mendaftar lewat PK.registerSector
  const sectorCfg = () => SECTORS.find((x) => x.key === state.sector) || SECTORS[0];
  const ELEC_TABS = [["summary", "tab_summary"], ["generation", "tab_generation"], ["network", "tab_network"], ["analysis", "tab_analysis"], ["data", "tab_data"]];
  let db = null;
  const charts = [];

  /* ---------- helpers ---------- */
  const $ = (s, el = document) => el.querySelector(s);
  const T = (k) => (window.I18N[state.lang][k] ?? window.I18N.id[k] ?? k);
  const L = (o) => (o == null ? "" : typeof o === "string" ? o : o[state.lang] ?? o.id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const locale = () => (state.lang === "en" ? "en-US" : "id-ID");
  function fmt(n, d = 0) {
    if (n == null || !isFinite(n)) return "–";
    return new Intl.NumberFormat(locale(), { minimumFractionDigits: d, maximumFractionDigits: d }).format(n);
  }
  function fmtAuto(n) {
    if (n == null) return "–";
    const a = Math.abs(n);
    if (Number.isInteger(n) || a >= 100) return fmt(n, 0);
    return fmt(n, a >= 10 ? 1 : 2);
  }
  /* Label sumbu ringkas dan seragam mulai 1.000: 5.000 -> "5 rb" / "5K", 2.500.000 -> "2,5 jt" / "2.5M" */
  function fmtTick(v) {
    if (Math.abs(v) >= 1000) return new Intl.NumberFormat(locale(), { notation: "compact", maximumFractionDigits: 1 }).format(v);
    return fmtAuto(v);
  }
  const unitName = (id) => (db.units.get(id) || {}).unit_name || id;
  const sum = (arr) => arr.reduce((a, b) => a + (b || 0), 0);

  function indValue(ind, unit, year) {
    if (ind.value) return ind.value(db, unit, year);
    return db.value(ind.table, ind.column, unit, year);
  }
  function prevYear(y) { const i = db.years.indexOf(y); return i > 0 ? db.years[i - 1] : null; }

  /* ---------- URL state ---------- */
  function readHash() {
    const p = new URLSearchParams(location.hash.slice(1));
    for (const k of ["sector", "lang", "unit", "tab", "indicator", "scope", "table", "amode", "ax", "ay", "alog", "atrend", "abase", "y1", "y2", "aextra", "aright", "ind2", "rsort", "rdir"]) if (p.get(k)) state[k] = p.get(k);
    if (p.get("year")) state.year = Number(p.get("year"));
    if (!SECTORS.some((x) => x.key === state.sector)) state.sector = "listrik";
    state.params = Object.fromEntries(p.entries());
    if (state.tab === "provinces") {   // tautan lama ke tab Provinsi (sekarang Analisis → Antar wilayah)
      const P = state.params;
      state.tab = "compare"; state.scope = "provinces";
      if (P.pds) state.indicator = !P.pind || P.pind === "__komposisi" ? "pk:" + P.pds : `p:${P.pds}|${P.pind}`;
    }
    if (state.tab === "compare") { state.tab = "analysis"; state.amode = "region"; }   // tautan lama ke tab Perbandingan
  }
  function writeHash() {
    if (state.sector !== "listrik") {
      const p = new URLSearchParams({ sector: state.sector, tab: state.tab, year: state.year, lang: state.lang });
      const m = MODULES[state.sector];
      if (m && m.hash) for (const [k, v] of Object.entries(m.hash(state.tab) || {})) if (v != null && v !== "") p.set(k, v);
      history.replaceState(null, "", "#" + p.toString());
      return;
    }
    const p = new URLSearchParams({ tab: state.tab, unit: state.unit, year: state.year, lang: state.lang });
    const extra = ELEC_EXTRA.find((x) => x.key === state.tab);
    if (extra && extra.hash) for (const [k, v] of Object.entries(extra.hash() || {})) if (v != null && v !== "") p.set(k, v);
    if (state.tab === "data") p.set("table", state.table);
    if (state.tab === "analysis") {
      p.set("amode", state.amode);
      if (state.amode === "region") { p.set("indicator", state.indicator); p.set("scope", state.scope); for (const k of ["ind2", "rsort", "rdir"]) if (state[k]) p.set(k, state[k]); }
      else if (state.amode === "xy") { p.set("ax", state.ax); p.set("ay", state.ay); p.set("scope", state.scope); if (state.alog) p.set("alog", state.alog); if (state.atrend === "0") p.set("atrend", "0"); if (state.abase) p.set("abase", state.abase); }
      else { p.set("indicator", state.indicator); p.set("scope", state.scope); if (state.y1) { p.set("y1", state.y1); p.set("y2", state.y2); } if (state.aextra) p.set("aextra", state.aextra); if (state.aright) p.set("aright", state.aright); }
    }
    history.replaceState(null, "", "#" + p.toString());
  }

  /* ---------- Static UI text ---------- */
  function applyStaticText() {
    document.documentElement.lang = state.lang;
    document.querySelectorAll("[data-i18n]").forEach((el) => (el.textContent = T(el.dataset.i18n)));
    document.querySelectorAll(".lang-toggle button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.lang === state.lang));
    const sc = sectorCfg();
    $("#sourceText").textContent = L(sc.source || CFG.source);
    $("#subtitle").textContent = L(sc.subtitle);
    document.querySelectorAll("#sectorNav button").forEach((b) => { b.textContent = L(SECTORS.find((x) => x.key === b.dataset.sector)); b.setAttribute("aria-pressed", b.dataset.sector === state.sector); });
    $("#contactEmail").textContent = CFG.contact.email;
    $("#contactEmail").href = "mailto:" + CFG.contact.email;
    $("#contactIg").textContent = "@" + CFG.contact.instagram;
    $("#contactIg").href = "https://www.instagram.com/" + CFG.contact.instagram;
    if (CFG.staffLinks) {
      $("#guideLink").href = CFG.staffLinks.guide;
      $("#checkerLink").href = CFG.staffLinks.checker;
    }
    const ys = sectorYears();
    $("#yearsText").textContent = ys.length ? T("years_available") + ": " + yearRange(ys) : "";
  }

  /* ---------- Filters ---------- */
  const GROUPS = [
    ["grp_national", ["national_total", "regional_total"]],
    ["grp_distribution", ["distribution_unit", "regional_unit", "subsidiary"]],
    ["grp_province", ["province"]],
    ["grp_generation", ["generation_unit", "generation_subsidiary", "generation_projects", "generation_transmission_unit"]],
    ["grp_transmission", ["transmission_dispatch_unit", "transmission_unit"]],
    ["grp_other", ["construction_unit", "project_component", "other"]],
  ];
  /* Unit yang punya data pada tahun tertentu (nama & susunan unit PLN berubah antartahun). */
  const presentCache = new Map();
  function unitsPresent(y) {
    if (!presentCache.has(y)) {
      const set = new Set();
      for (const rows of Object.values(db.tables)) rows.forEach((r) => { if (r.year === y) set.add(r.unit_id); });
      for (const [id, list] of ALIAS) if (list.some((c) => set.has(c))) set.add(id);
      presentCache.set(y, set);
    }
    return presentCache.get(y);
  }
  /* Tahun yang dapat dipilih. Di Analisis dengan Cakupan Provinsi, tahun data per provinsi (mis. target sampai 2030)
     ikut ditawarkan walaupun data PLN belum ada untuk tahun itu. */
  const provYears = () => (window.PKP && window.PKP.datasets ? window.PKP.datasets.flatMap((d) => d.years) : []);
  const extendedYears = () => state.sector === "listrik" && state.tab === "analysis" && state.scope === "provinces";
  const sectorYears = () => {
    if (state.sector !== "listrik") return MODULES[state.sector] && MODULES[state.sector].data ? MODULES[state.sector].years() : [];
    if (!db) return [];
    return extendedYears() ? [...new Set([...db.years, ...provYears()])].sort((a, b) => a - b) : db.years;
  };
  /* Tahun data PLN untuk tahun terpilih: tahun itu sendiri, atau tahun PLN terakhir sebelumnya. */
  const plnYear = (y) => (y == null || !db ? null : db.years.includes(y) ? y : db.years.filter((x) => x <= y).pop() ?? null);
  function yearRange(ys) {
    const consecutive = ys.every((y, i) => i === 0 || y === ys[i - 1] + 1);
    return consecutive && ys.length > 2 ? `${ys[0]}–${ys[ys.length - 1]}` : ys.join(", ");
  }
  function fillFilters() {
    const ys = $("#yearSelect");
    ys.innerHTML = sectorYears().slice().reverse().map((y) => `<option value="${y}">${y}</option>`).join("");
    ys.value = state.year;
    ys.disabled = false;
    const us = $("#unitSelect");
    us.closest("label").style.display = state.sector === "listrik" ? "" : "none";
    if (state.sector !== "listrik") return;
    const present = unitsPresent(plnYear(state.year) ?? state.year);
    const units = [...db.units.values()].filter((u) => (present.has(u.unit_id) && !u.hiddenBy) || u.unit_id === state.unit);
    // Indonesia first, then units sheet order
    units.sort((a, b) => (a.unit_id === NATIONAL ? -1 : b.unit_id === NATIONAL ? 1 : 0));
    us.innerHTML = GROUPS.map(([label, types]) => {
      const code = (u) => { const m = window.PKP && window.PKP.unitCodes.get(u.unit_id); return m && m.codes.length ? Math.min(...m.codes) : 999; };
      const list = units.filter((u) => types.includes(u.row_type));
      if (label === "grp_province") list.sort((a, b) => code(a) - code(b));
      const opts = list
        .map((u) => `<option value="${esc(u.unit_id)}">${esc(u.unit_name)}</option>`).join("");
      return opts ? `<optgroup label="${esc(T(label))}">${opts}</optgroup>` : "";
    }).join("");
    us.value = state.unit;
    ys.disabled = us.disabled = false;
  }

  /* ---------- Charts ---------- */
  Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
  Chart.defaults.color = "#5b6b82";
  Chart.defaults.plugins.legend.labels.usePointStyle = true;
  Chart.defaults.plugins.legend.labels.boxWidth = 8;
  Chart.defaults.maintainAspectRatio = false;
  const narrow = () => window.innerWidth < 760;
  Chart.defaults.plugins.tooltip.callbacks.label = function (ctx) {
    const v = ctx.parsed && typeof ctx.parsed === "object" ? (ctx.chart.options.indexAxis === "y" ? ctx.parsed.x : ctx.parsed.y) : ctx.parsed;
    const label = ctx.dataset.label || ctx.label || "";
    return ` ${label}: ${fmtAuto(v)}`;
  };

  function destroyCharts() { while (charts.length) charts.pop().destroy(); }
  function makeChart(canvasId, cfg) {
    const el = document.getElementById(canvasId);
    if (!el) return null;
    const c = new Chart(el, cfg);
    charts.push(c);
    return c;
  }
  const numTicks = { callback: (v) => fmtTick(v), maxRotation: 0 };
  const logTicks = { callback: (v) => (Math.log10(v) % 1 === 0 ? fmtTick(v) : null), maxRotation: 0 };

  /* Tampilkan angka di ujung batang (grafik batang horizontal) */
  /* Digambar paling akhir (afterDraw) dengan latar putih tipis, agar tidak tertimpa garis nasional. */
  const barValuePlugin = {
    id: "barValues",
    afterDraw(chart, _a, opts) {
      if (!opts || !opts.enabled) return;
      const { ctx } = chart;
      const nl = chart.options.plugins.nationalLine;
      const lineX = nl && nl.value != null && chart.scales.x ? chart.scales.x.getPixelForValue(nl.value) : null;
      ctx.save();
      ctx.font = "600 11px " + Chart.defaults.font.family;
      ctx.fillStyle = "#12213a"; ctx.textBaseline = "middle";
      chart.data.datasets.forEach((ds, i) => {
        chart.getDatasetMeta(i).data.forEach((bar, j) => {
          const v = ds.data[j];
          if (v == null) return;
          const dec = ds.valueDecimals != null ? ds.valueDecimals : opts.decimals;
          const txt = (opts.signed && v > 0 ? "+" : "") + (dec != null ? fmt(v, dec) : fmtAuto(v)) + (opts.suffix || "");
          const w = ctx.measureText(txt).width;
          let inside, x;
          if (v >= 0) {
            inside = bar.x + w + 8 > chart.chartArea.right;
            /* Jika label di luar batang akan menabrak garis nasional, pindahkan ke dalam batang. */
            if (!inside && lineX != null && lineX > bar.x && lineX < bar.x + w + 12 && bar.x - bar.base > w + 12) inside = true;
            x = inside ? bar.x - 6 : bar.x + 6;
            ctx.textAlign = inside ? "right" : "left";
          } else {
            inside = bar.x - w - 8 < chart.chartArea.left;
            if (!inside && lineX != null && lineX < bar.x && lineX > bar.x - w - 12 && bar.base - bar.x > w + 12) inside = true;
            if (inside && bar.base - bar.x < w + 12) {
              /* batang negatif terlalu pendek untuk label di dalam: tulis di kanan garis nol */
              inside = false; x = bar.base + 6; ctx.textAlign = "left";
            } else {
              x = inside ? bar.x + 6 : bar.x - 6;
              ctx.textAlign = inside ? "left" : "right";
            }
          }
          ctx.lineJoin = "round"; ctx.lineWidth = 4;
          ctx.strokeStyle = inside ? "rgba(18,33,58,0.35)" : "rgba(255,255,255,0.95)";
          ctx.strokeText(txt, x, bar.y);
          ctx.fillStyle = inside ? "#fff" : "#12213a";
          ctx.fillText(txt, x, bar.y);
        });
      });
      ctx.restore();
    },
  };
  Chart.register(barValuePlugin);
  const gridless = { grid: { display: false } };

  function card(title, sub, body, cls = "", foot = "") {
    return `<section class="card ${cls}"><h3>${esc(title)}</h3>${sub ? `<p class="sub">${esc(sub)}</p>` : ""}${body}${foot ? `<p class="foot">${esc(foot)}</p>` : ""}</section>`;
  }
  const chartBox = (id, cls = "") => `<div class="chart-box ${cls}"><canvas id="${id}"></canvas></div>`;
  const empty = (msg) => `<div class="empty">${esc(msg || T("na_unit"))}</div>`;

  /* ---------- KPI card ---------- */
  /* Nilai indikator; untuk provinsi yang tidak dirinci PLN pada indikator rasio (SAIDI, SAIFI, susut), dipakai nilai unit induknya. */
  function unitOrParent(ind, unit, y) {
    const v = indValue(ind, unit, y);
    if (v != null || !ind.parentFallback) return { v, from: null };
    const u = db.units.get(unit) || {};
    let parent = u.row_type === "province" ? u.parent_unit_id : null;
    if (u.alias) { const src = aliasSource(unit, y); parent = src && (db.units.get(src) || {}).parent_unit_id; }
    if (!parent) return { v, from: null };
    const pv = indValue(ind, parent, y);
    return pv == null ? { v, from: null } : { v: pv, from: parent };
  }
  function kpiCard(key) {
    const ind = IND[key];
    const got = unitOrParent(ind, state.unit, state.year);
    const v = got.v;
    const unit = L(ind.unit);
    const isNat = state.unit === NATIONAL;
    let cls = "", compare = "";
    if (v != null && !isNat && ind.compareNational !== false) {
      const nat = indValue(ind, NATIONAL, state.year);
      if (nat != null) {
        let badge = "";
        if (ind.better) {
          const better = ind.better === "high" ? v >= nat : v <= nat;
          cls = better ? "good" : "bad";
          badge = `<span class="badge">${esc(better ? T("better") : T("worse"))}</span>`;
        }
        compare = `<div class="compare">${esc(T("national"))}: ${fmt(nat, ind.decimals)} ${badge}</div>`;
      }
    }
    const py = prevYear(state.year);
    if (v != null && py) {
      const pv = got.from ? indValue(ind, got.from, py) : indValue(ind, state.unit, py);
      if (pv != null) {
        const d = v - pv;
        const arrow = Math.abs(d) < Math.pow(10, -ind.decimals) / 2 ? "＝" : d > 0 ? "▲" : "▼";
        compare += `<div class="compare">${arrow} ${fmt(Math.abs(d), ind.decimals)} ${esc(T("vs_prev"))} ${py}</div>`;
      }
    }
    const notes = db.notes
      .filter((n) => [state.unit, got.from, aliasSource(state.unit, state.year)].includes(n.unit_id) && n.indicator === (ind.column || ind.key) && (n.year == null || n.year === state.year))
      .map((n) => `<div class="alert">⚠ ${esc(state.lang === "en" ? n.note_en || n.note_id : n.note_id || n.note_en)}</div>`).join("");
    const valueHtml = v == null
      ? `<div class="na">${esc(T("na"))}</div>`
      : `<div class="value">${fmt(v, ind.decimals)}<span class="unit">${esc(unit)}</span></div>`;
    const fromNote = got.from ? `<div class="note parent">ⓘ ${esc(T("parent_value").replace("{unit}", unitName(got.from)))}</div>` : "";
    return `<section class="card kpi ${cls}"><div class="label">${esc(L(ind))}</div>${valueHtml}${compare}${fromNote}${notes}${ind.note ? `<div class="note">${esc(L(ind.note))}</div>` : ""}</section>`;
  }

  /* Nama unit seperti tertulis di laporan tahun itu, jika berbeda dari nama sekarang. */
  function reportedName(u, y) {
    for (const t of Object.keys(db.tables)) {
      const r = db.row(t, u, y);
      if (r && r.unit_name_reported) return r.unit_name_reported.trim() !== (r.unit_name || "").trim() ? r.unit_name_reported : "";
    }
    return "";
  }

  /* Catatan kualitas data (dari sheet kualitas_data): perubahan definisi, kesalahan sumber, dsb. */
  function qualityNotes({ tables, columns = null, yFrom, yTo, units = null }) {
    const split = (v) => String(v || "").split(";").map((x) => x.trim()).filter(Boolean);
    const colMatch = (cols) => !columns || !cols.length || cols.some((c) => columns.some((p) => new RegExp("^" + p.replace(/\*/g, ".*") + "$").test(c)));
    const list = (db.quality || []).filter((n) => {
      if (!split(n.table_id).some((t) => t === "all" || tables.includes(t))) return false;
      if (!colMatch(split(n.indicator))) return false;
      const ys = split(n.years).map(Number).filter((y) => !isNaN(y)); // "all" = semua tahun
      if (ys.length && !ys.some((y) => y >= yFrom && y <= yTo)) return false;
      const us = split(n.unit_id);
      if (units && us.length && !us.some((u) => u.startsWith("all")) && !us.some((u) => units.includes(u))) return false;
      return true;
    });
    if (!list.length) return "";
    return `<details class="quality mt"><summary>ℹ ${esc(T("quality_title"))} (${list.length})</summary><p class="sub">${esc(T("quality_sub"))}</p><ul>${list.map((n) =>
      `<li><b>${esc(String(n.years || "").replace(/;/g, ", "))}${n.table_id ? " · " + esc(String(n.table_id).replace(/;/g, ", ").toUpperCase()) : ""}</b>: ${esc(n.issue)}${n.action_taken ? ` <i>${esc(n.action_taken)}</i>` : ""}</li>`).join("")}</ul></details>`;
  }

  /* ---------- Context line ---------- */
  function contextLine() {
    const u = db.units.get(state.unit) || {};
    const bits = [];
    if (u.region) bits.push(`${T("region")}: ${u.region}`);
    if (u.parent_unit_id) bits.push(`${T("part_of")}: ${unitName(u.parent_unit_id)}`);
    if (u.alias) { const src = aliasSource(state.unit, state.year); if (src) { const pu = (db.units.get(src) || {}).parent_unit_id; bits.push(`${T("alias_source")}: ${pu ? `${unitName(pu)} (${T("prov_row")})` : unitName(src)}`); } }
    const rep = u.alias ? "" : reportedName(state.unit, state.year);
    if (rep) bits.push(`${T("name_reported").replace("{year}", state.year)}: ${rep}`);
    const localNote = ["distribution_unit", "regional_unit", "province", "subsidiary"].includes(u.row_type) && ["summary", "generation"].includes(state.tab)
      ? `<div class="banner warn">${esc(T("local_capacity_note"))}</div>` : "";
    return localNote + `<div class="context-line"><h2>${esc(unitName(state.unit))}</h2><span class="chip">${state.year}</span>${bits.length ? `<span class="meta">${esc(bits.join(" · "))}</span>` : ""}</div>`;
  }

  /* ======================= TAB: SUMMARY ======================= */
  function ownershipData(u, y) {
    const r = db.row("t21", u, y);
    if (!r) return null;
    let fossil = 0, ebt = 0;
    PT.forEach((p) => { const v = r[p.key + "_mw"] || 0; if (p.ebt) ebt += v; else fossil += v; });
    const vals = [fossil, ebt, r.leased_mw || 0, r.ipp_mw || 0];
    return sum(vals) > 0 ? vals : null;
  }

  function renderSummary() {
    const u = state.unit, y = state.year;
    const t01 = db.row("t01", u, y);
    const own = ownershipData(u, y);
    const t08 = db.row("t08", u, y);
    const t19 = db.row("t19", u, y);
    const sold = [
      ["households_kwh"], ["business_kwh"], ["industry_kwh"], ["social_kwh"], ["gov_office_kwh"], ["street_lighting_kwh"], ["others_tcl_kwh"],
    ].map(([c]) => ({ c, v: t08 ? t08[c] : null })).filter((d) => d.v);

    let html = contextLine();
    html += `<div class="grid kpis">${window.SUMMARY_CARDS.map(kpiCard).join("")}</div>`;
    html += `<div class="grid cols-2 mt">`;
    html += card(T("c_power_balance"), T("c_power_balance_sub"), t01 ? chartBox("cPower") : empty(), "", T("c_power_balance_foot"));
    html += card(T("c_ownership"), T("c_ownership_sub"), own ? chartBox("cOwn") : empty());
    html += card(T("c_avg_sold"), T("c_avg_sold_sub"), sold.length ? chartBox("cSold") : empty());
    let cust = empty();
    if (t19) {
      cust = `<ul class="stat-list">
        <li><span>${esc(T("households"))}</span><b>${fmt((t19.households_thousand ?? t19.households) * 1000, 0)}</b></li>
        <li><span>${esc(T("hh_customers"))}</span><b>${fmt(t19.household_customers, 0)}</b></li>
        <li><span>${esc(T("ratio"))}</span><b>${fmt(t19.electrification_ratio_pct, 2)}%</b></li></ul>`;
    }
    html += card(T("c_customers"), "", cust);
    html += `</div>`;
    $("#view").innerHTML = html;

    if (t01) makeChart("cPower", {
      type: "bar",
      data: {
        labels: [T("installed"), T("derated"), T("peak")],
        datasets: [{ data: [t01.installed_capacity_mw, t01.power_capacity_mw, t01.peak_load_mw], backgroundColor: [COLORS.navy, COLORS.sky, COLORS.yellow], borderRadius: 6, maxBarThickness: 90 }],
      },
      options: { plugins: { legend: { display: false } }, scales: { y: { ticks: numTicks }, x: gridless } },
    });
    if (own) makeChart("cOwn", {
      type: "doughnut",
      data: { labels: [T("own_fossil"), T("own_ebt"), T("leased"), T("ipp")], datasets: [{ data: own, backgroundColor: ["#6b4f45", COLORS.green, COLORS.yellow, COLORS.blue], borderWidth: 2 }] },
      options: {
        cutout: "62%",
        plugins: {
          legend: { position: narrow() ? "bottom" : "right" },
          tooltip: { callbacks: { label: (c) => ` ${c.label}: ${fmtAuto(c.parsed)} MW (${fmt((c.parsed / sum(own)) * 100, 1)}%)` } },
        },
      },
    });
    if (sold.length) makeChart("cSold", {
      type: "bar",
      data: { labels: sold.map((d) => db.label("t08", d.c, state.lang)), datasets: [{ data: sold.map((d) => d.v), backgroundColor: sold.map((d) => (d.c === "households_kwh" ? COLORS.yellow : COLORS.blue)), borderRadius: 4 }] },
      options: { indexAxis: "y", plugins: { legend: { display: false } }, scales: { x: { type: "logarithmic", ticks: logTicks }, y: gridless } },
    });
  }

  /* ======================= TAB: GENERATION ======================= */
  function renderGeneration() {
    const u = state.unit, y = state.year;
    const t21 = db.row("t21", u, y);
    const t23 = db.row("t23", u, y);
    const cap = t21 ? PT.map((p) => ({ p, v: t21[p.key + "_mw"] || 0 })).filter((d) => d.v > 0) : [];
    const prod = t23 ? PT.map((p) => ({ p, own: t23["own_" + p.key + "_gwh"] || 0, leased: t23["leased_" + p.key + "_gwh"] || 0 })).filter((d) => d.own + d.leased > 0) : [];
    const ownSum = t23 ? sum(PT.map((p) => t23["own_" + p.key + "_gwh"])) : 0;
    const leaseSum = t23 ? sum(PT.map((p) => t23["leased_" + p.key + "_gwh"])) : 0;
    const src = t23 ? [ownSum, leaseSum, t23.purchased_gwh || 0, t23.project_gwh || 0] : null;
    const fe = cap.length ? [sum(cap.filter((d) => !d.p.ebt).map((d) => d.v)), sum(cap.filter((d) => d.p.ebt).map((d) => d.v))] : null;

    let html = contextLine();
    html += `<div class="grid kpis">${["installed_capacity", "peak_load", "reserve_margin", "ebt_share"].map(kpiCard).join("")}</div>`;
    html += `<div class="grid cols-3 mt">`;
    html += card(T("c_capacity_type"), T("c_capacity_type_sub"), cap.length ? chartBox("cCap") : empty(T("na_generation_hint")), "span-2");
    html += card(T("c_fossil_ebt"), T("c_fossil_ebt_sub"), fe ? chartBox("cFE") : empty(T("na_generation_hint")), "", L(IND.ebt_share.note));
    html += card(T("c_production_type"), T("c_production_type_sub"), prod.length ? chartBox("cProd") : empty(T("na_generation_hint")), "span-2");
    html += card(T("c_production_source"), T("c_production_source_sub"), src && sum(src) > 0 ? chartBox("cSrc") : empty(T("na_generation_hint")));
    html += `</div>`;
    $("#view").innerHTML = html;

    const typeLabel = (p) => `${p.id}${state.lang === "en" ? " – " + p.en : ""}`;
    if (cap.length) {
      cap.sort((a, b) => b.v - a.v);
      makeChart("cCap", {
        type: "bar",
        data: { labels: cap.map((d) => typeLabel(d.p)), datasets: [{ label: "MW", data: cap.map((d) => d.v), backgroundColor: cap.map((d) => COLORS.plant[d.p.key]), borderRadius: 4 }] },
        options: { indexAxis: "y", plugins: { legend: { display: false } }, scales: { x: { ticks: numTicks }, y: gridless } },
      });
    }
    if (fe) makeChart("cFE", {
      type: "doughnut",
      data: { labels: [T("fossil"), T("ebt")], datasets: [{ data: fe, backgroundColor: ["#6b4f45", COLORS.green], borderWidth: 2 }] },
      options: { cutout: "62%", plugins: { legend: { position: "bottom" }, tooltip: { callbacks: { label: (c) => ` ${c.label}: ${fmt((c.parsed / sum(fe)) * 100, 1)}% (${fmtAuto(c.parsed)} MW)` } } } },
    });
    if (prod.length) {
      prod.sort((a, b) => b.own + b.leased - (a.own + a.leased));
      makeChart("cProd", {
        type: "bar",
        data: {
          labels: prod.map((d) => typeLabel(d.p)),
          datasets: [
            { label: T("own_production"), data: prod.map((d) => d.own), backgroundColor: prod.map((d) => COLORS.plant[d.p.key]), borderRadius: 4, stack: "s" },
            { label: T("leased_production"), data: prod.map((d) => d.leased), backgroundColor: COLORS.yellow, borderRadius: 4, stack: "s" },
          ],
        },
        options: { indexAxis: "y", plugins: { legend: { display: prod.some((d) => d.leased > 0) } }, scales: { x: { stacked: true, ticks: numTicks }, y: { stacked: true, grid: { display: false } } } },
      });
    }
    if (src && sum(src) > 0) makeChart("cSrc", {
      type: "doughnut",
      data: { labels: [T("own_production"), T("leased_production"), T("purchased"), T("project")], datasets: [{ data: src, backgroundColor: [COLORS.navy, COLORS.yellow, COLORS.sky, COLORS.gold], borderWidth: 2 }] },
      options: { cutout: "62%", plugins: { legend: { position: "bottom" }, tooltip: { callbacks: { label: (c) => ` ${c.label}: ${fmtAuto(c.parsed)} GWh (${fmt((c.parsed / sum(src)) * 100, 1)}%)` } } } },
    });
  }

  /* ======================= TAB: NETWORK ======================= */
  function renderNetwork() {
    const u = state.unit, y = state.year;
    const t02 = db.row("t02", u, y), t28 = db.row("t28", u, y), t29 = db.row("t29", u, y), t30 = db.row("t30", u, y);
    const tx = t28 ? ["kv_25_30_kms", "kv_70_kms", "kv_150_kms", "kv_275_kms", "kv_500_kms"].map((c) => ({ c, v: t28[c] })).filter((d) => d.v) : [];
    const dx = t29 ? ["mv_6_7kv_kms", "mv_10_12kv_kms", "mv_15_20kv_kms", "lv_kms"].map((c) => ({ c, v: t29[c] })).filter((d) => d.v) : [];
    const volt = ["500", "275", "150", "70", "lt30"];
    const sx = t30 ? volt.map((k) => ({ k, units: t30[`kv_${k}_units`], mva: t30[`kv_${k}_mva`] })).filter((d) => d.units || d.mva) : [];
    const losses = t02 ? [
      [T("transformer_losses"), t02.transformer_losses_pct],
      [T("transmission_losses"), t02.transmission_losses_pct],
      [T("distribution_losses"), t02.distribution_losses_pct],
    ] : [];
    const hasLoss = losses.some((l) => l[1]);

    let html = contextLine();
    html += `<div class="grid kpis">${["distribution_losses", "energy_losses", "saidi", "saifi"].map(kpiCard).join("")}</div>`;
    html += `<div class="grid cols-2 mt">`;
    html += card(T("c_losses"), T("c_losses_sub"), hasLoss ? chartBox("cLoss", "short") : empty());
    let flow = empty();
    if (t02) {
      const rows = [
        ["own_production_gwh"], ["leased_gwh"], ["purchased_gwh"], ["project_gwh"], ["received_other_unit_gwh"],
        ["net_production_gwh"], ["transfer_distribution_gwh"], ["energy_losses_gwh"], ["energy_consumption_gwh"],
      ].filter(([c]) => t02[c] != null);
      flow = `<ul class="stat-list">${rows.map(([c]) => `<li><span>${esc(db.label("t02", c, state.lang))}</span><b>${fmt(t02[c], 2)}</b></li>`).join("")}</ul>`;
    }
    html += card(T("c_energy_flow"), T("c_energy_flow_sub"), flow);
    html += card(T("c_transmission"), T("c_transmission_sub"), tx.length ? chartBox("cTx", "short") : empty(T("na_network_hint")), "", t28 && t28.total_kms ? `${T("total")}: ${fmt(t28.total_kms, 2)} kms` : "");
    html += card(T("c_distribution"), T("c_distribution_sub"), dx.length ? chartBox("cDx", "short") : empty(), "", dx.length ? `${T("total")}: ${fmt(sum(dx.map((d) => d.v)), 2)} kms` : "");
    html += card(T("c_substation"), T("c_substation_sub"), sx.length ? chartBox("cSx") : empty(T("na_network_hint")), "span-2",
      t30 && t30.kv_total_units ? `${T("total")}: ${fmt(t30.kv_total_units, 0)} ${T("units_label").toLowerCase()} · ${fmt(t30.kv_total_mva, 0)} MVA` : "");
    html += `</div>`;
    $("#view").innerHTML = html;

    if (hasLoss) makeChart("cLoss", {
      type: "bar",
      data: { labels: losses.map((l) => l[0]), datasets: [{ label: "%", data: losses.map((l) => l[1] || 0), backgroundColor: [COLORS.gold, COLORS.sky, COLORS.bad], borderRadius: 6, maxBarThickness: 70 }] },
      options: { plugins: { legend: { display: false } }, scales: { y: { ticks: numTicks }, x: gridless } },
    });
    if (tx.length) makeChart("cTx", {
      type: "bar",
      data: { labels: tx.map((d) => db.label("t28", d.c, state.lang)), datasets: [{ label: "kms", data: tx.map((d) => d.v), backgroundColor: COLORS.navy, borderRadius: 4 }] },
      options: { indexAxis: "y", plugins: { legend: { display: false } }, scales: { x: { ticks: numTicks }, y: gridless } },
    });
    if (dx.length) makeChart("cDx", {
      type: "bar",
      data: { labels: dx.map((d) => db.label("t29", d.c, state.lang)), datasets: [{ label: "kms", data: dx.map((d) => d.v), backgroundColor: dx.map((d) => (d.c === "lv_kms" ? COLORS.yellow : COLORS.green)), borderRadius: 4 }] },
      options: { indexAxis: "y", plugins: { legend: { display: false } }, scales: { x: { ticks: numTicks }, y: gridless } },
    });
    if (sx.length) makeChart("cSx", {
      type: "bar",
      data: {
        labels: sx.map((d) => (d.k === "lt30" ? "<30 kV" : d.k + " kV")),
        datasets: [
          { label: T("capacity_mva"), data: sx.map((d) => d.mva || 0), backgroundColor: COLORS.blue, borderRadius: 4, yAxisID: "y" },
          { label: T("units_label"), data: sx.map((d) => d.units || 0), backgroundColor: COLORS.yellow, borderRadius: 4, yAxisID: "y1" },
        ],
      },
      options: {
        plugins: { legend: { position: "top" } },
        scales: {
          y: { position: "left", ticks: numTicks, title: { display: true, text: "MVA" } },
          y1: { position: "right", ticks: numTicks, grid: { display: false }, title: { display: true, text: T("units_label") } },
          x: gridless,
        },
      },
    });
  }

  /* Pindah ke unit lain. Ditunda sebentar agar Chart.js selesai memproses klik sebelum grafik dihapus. */
  const goUnit = (id, tab) => setTimeout(() => {
    state.unit = id; if (tab) state.tab = tab;
    $("#unitSelect").value = id; render();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  /* ======================= WILAYAH PROVINSI ======================= */
  /* Provinsi yang dilayani satu unit PLN sendiri (mis. Aceh = UID Aceh) tidak punya baris provinsi di Statistik PLN.
     Untuk pilihan Unit PLN / Wilayah dibuat unit "alias" (area_KODE) yang membaca data unit sumbernya:
     baris provinsi PLN bila ada pada tahun itu, selain itu unit PLN yang wilayahnya sama. Unit PLN yang mencakup
     beberapa provinsi tanpa rincian (Kalimantan Timur + Kalimantan Utara) juga mendapat satu alias gabungan. */
  const ALIAS = new Map();   // area_… -> [unit sumber, urut prioritas]
  function addProvinceAliases() {
    const P = window.PKP;
    if (!P || !P.unitCodes.size || ALIAS.size) return;
    const mapped = [...P.unitCodes.entries()].filter(([u, m]) => m.codes.length && db.units.has(u));
    const hasChild = new Set([...db.units.values()].map((u) => u.parent_unit_id).filter(Boolean));
    const isProvRow = (u) => (db.units.get(u) || {}).row_type === "province";
    const groups = new Map();
    for (const [u, m] of mapped) {
      if (m.codes.length > 1 && (isProvRow(u) || hasChild.has(u))) continue;   // dirinci PLN, atau baris provinsi lama Papua
      const key = m.codes.slice().sort((a, b) => a - b).join("-");
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(u);
    }
    for (const [key, list] of groups) {
      if (list.length === 1 && isProvRow(list[0])) continue;   // baris provinsi PLN biasa, sudah ada
      list.sort((a, b) => (isProvRow(b) ? 1 : 0) - (isProvRow(a) ? 1 : 0));
      const codes = key.split("-").map(Number), src = db.units.get(list[list.length - 1]);
      const id = "area_" + key;
      ALIAS.set(id, list);
      db.units.set(id, { unit_id: id, unit_name: codes.map((c) => P.provinces.get(c) || c).join(" + "), row_type: "province", parent_unit_id: null, region: src.region, alias: list, code: codes[0] });
      P.unitCodes.set(id, { codes, note: "" });
      for (const u of list) if (isProvRow(u)) db.units.get(u).hiddenBy = id;   // mis. Jawa Barat 2014–2015: diganti alias
    }
    const row0 = db.row;
    db.row = (t, u, y) => {
      const a = ALIAS.get(u);
      if (!a) return row0(t, u, y);
      for (const c of a) { const r = row0(t, c, y); if (r) return r; }
      return null;
    };
    presentCache.clear();
  }
  const aliasSource = (u, y) => { const a = ALIAS.get(u); if (!a) return null; for (const c of a) if (unitsPresent(y).has(c)) return c; return null; };

  /* Metrik = indikator PLN (window.INDICATORS) atau indikator data per provinsi (assets/js/data-provinsi.js). */
  const PKP = () => window.PKP || { loaded: false, unitCodes: new Map(), provinces: new Map(), metric: () => null, dataset: () => null, optionsHtml: () => "", metrics: () => [] };
  const metric = (key) => IND[key] || PKP().metric(key) || null;
  const metricTable = (m) => m.table || (m.uses ? m.uses[0].split(".")[0] : null);
  const provScope = () => state.scope === "provinces";
  const metricOptions = (withKomposisi) => `<optgroup label="${esc(T("grp_pln"))}">${window.INDICATORS.map((i) => `<option value="${i.key}">${esc(L(i))}</option>`).join("")}</optgroup>${PKP().optionsHtml(withKomposisi)}`;

  const presentCacheT = new Map();
  function presentIn(t, y) {
    const k = t + "|" + y;
    if (!presentCacheT.has(k)) presentCacheT.set(k, new Set((db.tables[t] || []).filter((r) => r.year === y).map((r) => r.unit_id)));
    return presentCacheT.get(k);
  }
  /* Cakupan provinsi setiap unit PLN pada satu tabel & tahun.
     Unit yang dirinci PLN (punya baris provinsi di bawahnya) diganti rinciannya; baris yang cakupannya memuat
     baris lain yang lebih sempit (mis. Papua sebelum/sesudah pemekaran) dikurangi cakupan baris itu. */
  function coverage(t, y) {
    const map = PKP().unitCodes;
    const all = [...presentIn(t, y)].filter((u) => map.has(u) && map.get(u).codes.length);
    const hasChild = new Set(all.map((u) => (db.units.get(u) || {}).parent_unit_id).filter(Boolean));
    const leaves = all.filter((u) => !hasChild.has(u));
    const full = (u) => new Set(map.get(u).codes);
    const cov = new Map(all.map((u) => [u, full(u)])), leafSet = new Set();
    for (const u of leaves) {
      const s = full(u);
      for (const v of leaves) if (v !== u) { const o = full(v); if (o.size < s.size && [...o].every((c) => s.has(c))) o.forEach((c) => s.delete(c)); }
      if (s.size) { cov.set(u, s); leafSet.add(u); } else cov.delete(u);
    }
    return { t, y, cov, leaves: leafSet };
  }
  /* Wilayah bersama untuk beberapa pasangan [tabel, tahun]: provinsi tunggal bila semua tabel merinci,
     selain itu gabungan provinsi (mis. Kalimantan Timur + Kalimantan Utara). */
  function areasFor(pairs) {
    const mk = (codes, units) => {
      const unit = Object.values(units)[0] || null;
      const name = codes.length > 3 && unit ? `${unitName(unit)} (${codes.length} ${T("provinces_n")})` : codes.map((c) => PKP().provinces.get(c) || c).join(" + ");
      return { id: codes.join("-"), codes, units, name, unit };
    };
    if (!pairs.length) return [...PKP().provinces.keys()].sort((a, b) => a - b).map((k) => mk([k], {}));
    const covs = pairs.map(([t, y]) => coverage(t, y));
    const parent = new Map();
    const add = (c) => { if (!parent.has(c)) parent.set(c, c); };
    const find = (c) => { while (parent.get(c) !== c) c = parent.get(c); return c; };
    const union = (a, b) => { add(a); add(b); const ra = find(a), rb = find(b); if (ra !== rb) parent.set(ra, rb); };
    for (const cv of covs) for (const u of cv.leaves) { const s = [...cv.cov.get(u)]; s.forEach((c) => union(s[0], c)); }
    const comps = () => { const m = new Map(); for (const c of parent.keys()) { const r = find(c); if (!m.has(r)) m.set(r, []); m.get(r).push(c); } return [...m.values()]; };
    const eq = (set, arr) => set.size === arr.length && arr.every((c) => set.has(c));
    for (let guard = 0; guard < 20; guard++) {
      let changed = false;
      for (const comp of comps()) for (const cv of covs) {
        if ([...cv.cov.values()].some((s) => eq(s, comp))) continue;
        let best = null;
        for (const s of cv.cov.values()) if (comp.every((c) => s.has(c)) && (!best || s.size < best.size)) best = s;
        if (best) { best.forEach((c) => union(comp[0], c)); changed = true; }
      }
      if (!changed) break;
    }
    return comps().map((codes) => {
      codes.sort((a, b) => a - b);
      const units = {};
      for (const cv of covs) for (const [u, s] of cv.cov) if (eq(s, codes)) { units[cv.t + "|" + cv.y] = u; break; }
      return mk(codes, units);
    }).sort((a, b) => a.codes[0] - b.codes[0]);
  }
  /* Titik/batang yang dibandingkan: unit PLN, atau wilayah provinsi bila Cakupan = Provinsi. */
  function targets(ms, years) {
    if (!provScope()) return scopeUnits().map((u) => ({ id: u.unit_id, name: u.unit_name, unit: u.unit_id, codes: [] }));
    const pairs = [];
    for (const m of ms) if (!m.prov) for (const y of years) if (plnYear(y) != null) pairs.push([metricTable(m), plnYear(y)]);
    return areasFor(pairs);
  }
  function mval(m, tg, y) {
    if (y == null) return null;
    if (m.prov) return provScope() ? m.value(tg.codes, y) : null;
    if (!provScope()) return indValue(m, tg.unit, y);
    const u = tg.units[metricTable(m) + "|" + y];
    return u ? indValue(m, u, y) : null;
  }
  const mnat = (m, y) => (y == null ? null : m.prov ? m.national(y) : indValue(m, NATIONAL, y));
  /* Tahun data provinsi yang dipakai untuk tahun terpilih (tahun yang sama, atau tahun terakhir sebelumnya). */
  const myear = (m, y) => (m.prov ? m.yearFor(y) : plnYear(y));
  function isSelected(tg) {
    if (!provScope()) return tg.unit === state.unit;
    if (tg.unit && tg.unit === state.unit) return true;
    const sel = (PKP().unitCodes.get(state.unit) || {}).codes || [];
    return sel.length > 0 && tg.codes.every((c) => sel.includes(c));
  }
  /* Catatan di bawah grafik cakupan provinsi: tahun data provinsi, catatan wilayah, unit PLN yang belum dipetakan. */
  function provFoot(ms, tgs, years) {
    if (!provScope()) return "";
    const out = [];
    for (const m of ms) if (m.prov) for (const y of years) {
      const my = m.yearFor(y);
      const n = my == null ? T("prov_no_year").replace("{title}", L(m.group)).replace("{year}", y) : T("prov_year_note").replace("{title}", L(m.group)).replace("{y}", y).replace("{y2}", my);
      if (my !== y && !out.includes(n)) out.push(n);
    }
    for (const y of years) if (ms.some((m) => !m.prov) && plnYear(y) !== y) {
      const n = plnYear(y) == null ? T("pln_no_year").replace("{y}", y) : T("pln_year_note").replace("{y}", y).replace("{y2}", plnYear(y));
      if (!out.includes(n)) out.push(n);
    }
    const summed = ms.filter((m) => m.prov && m.sumNational).map((m) => L(m));
    if (summed.length) out.push(T("nat_sum_note").replace("{list}", [...new Set(summed)].join(", ")));
    if (ms.some((m) => !m.prov)) {
      out.push(T("prov_scope_note"));
      const map = PKP().unitCodes, notes = new Map(), unmapped = new Set();
      for (const tg of tgs) for (const u of Object.values(tg.units)) { const n = (map.get(u) || {}).note; if (n) notes.set(n, [...(notes.get(n) || []), tg.name]); }
      for (const m of ms) if (!m.prov) for (const y of years) for (const u of presentIn(metricTable(m), plnYear(y))) {
        const ut = (db.units.get(u) || {}).row_type;
        if (["distribution_unit", "regional_unit", "province", "subsidiary"].includes(ut) && !map.has(u)) unmapped.add(unitName(u));
      }
      for (const [n, names] of notes) out.push([...new Set(names)].join(", ") + ": " + n);
      if (unmapped.size) out.push(T("prov_unmapped").replace("{list}", [...unmapped].join(", ")));
    }
    return out.length ? `<ul class="foot-list">${[...new Set(out)].map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : "";
  }

  /* ---------- Unduh Excel: semua indikator per provinsi, kode & nama BPS ---------- */
  function loadScript(src) {
    return new Promise((ok, fail) => { const el = document.createElement("script"); el.src = src; el.onload = ok; el.onerror = () => fail(new Error(src)); document.head.appendChild(el); });
  }
  function provinceRows() {
    const P = PKP(), map = P.unitCodes;
    const bps = (c) => P.bpsNames.get(c) || (P.provinces.get(c) || String(c)).toUpperCase();
    const rows = [];
    const push = (y, codes, m, v, unit, note) => rows.push([y, codes.length === 1 ? codes[0] : codes.join(";"), codes.map(bps).join(" + "),
      L(m), m.en || L(m), v == null ? null : Math.round(v * 10000) / 10000, L(m.unit) || "", unit ? unitName(unit) : "-", note]);
    for (const m of window.INDICATORS) {
      const t = metricTable(m);
      for (const y of db.years) {
        const extra = new Map();
        for (const a of areasFor([[t, y]])) {
          const u = a.units[t + "|" + y];
          const v = u ? indValue(m, u, y) : null;
          const ut = (db.units.get(u) || {});
          if (v == null) {   // rincian provinsi kosong: pakai nilai unit induknya sekali
            const p = ut.parent_unit_id;
            if (p && map.has(p) && indValue(m, p, y) != null) extra.set(p, indValue(m, p, y));
            continue;
          }
          const note = a.codes.length > 1 ? T("x_combined").replace("{n}", a.codes.length)
            : ut.row_type === "province" ? T("x_breakdown").replace("{unit}", unitName(ut.parent_unit_id)) : "";
          const mapNote = (map.get(u) || {}).note;
          push(y, a.codes, m, v, ut.row_type === "province" && ut.parent_unit_id ? ut.parent_unit_id : u, [note, mapNote].filter(Boolean).join(" "));
        }
        for (const [p, v] of extra) push(y, map.get(p).codes.slice().sort((a, b) => a - b), m, v, p, T("x_parent"));
      }
    }
    for (const m of P.metrics()) {
      if (m.share) continue;
      for (const y of m.years) {
        for (const c of [...m.ds.codes(y)]) { const v = m.value([c], y); if (v != null) push(y, [c], m, v, null, m.ds.source ? `${T("source_label")}: ${m.ds.source}` : ""); }
      }
    }
    rows.sort((a, b) => a[0] - b[0] || String(a[3]).localeCompare(String(b[3])) || parseInt(a[1]) - parseInt(b[1]));
    return rows;
  }
  async function downloadProvinceXlsx(btn) {
    const old = btn.textContent;
    btn.disabled = true; btn.textContent = "…";
    try {
      if (!window.writeXlsxFile) await loadScript("assets/vendor/write-excel-file.min.js");
      const P = PKP(), H = (v) => ({ value: v, fontWeight: "bold" });
      const data = [["Tahun", "Kode BPS", "Provinsi (BPS)", "Indikator", "Indicator (EN)", "Nilai", "Satuan", "Unit PLN", "Keterangan"].map(H), ...provinceRows()];
      const ref = [["Kode BPS", "Provinsi (BPS)", "Nama"].map(H), ...[...P.provinces.keys()].sort((a, b) => a - b).map((k) => [k, P.bpsNames.get(k) || P.provinces.get(k).toUpperCase(), P.provinces.get(k)])];
      const notes = [[H("Catatan")], ...T("x_notes").map((n) => [n]), [`${T("source_label")}: ${L(CFG.source)}`], [`${T("x_made")}: ${new Date().toISOString().slice(0, 10)}`]];
      await window.writeXlsxFile([
        { data, sheet: "data", columns: [{ width: 7 }, { width: 10 }, { width: 34 }, { width: 36 }, { width: 36 }, { width: 12 }, { width: 16 }, { width: 34 }, { width: 60 }], stickyRowsCount: 1 },
        { data: ref, sheet: "provinsi", columns: [{ width: 10 }, { width: 26 }, { width: 26 }], stickyRowsCount: 1 },
        { data: notes, sheet: "catatan", columns: [{ width: 140 }] },
      ]).toFile(`praktik_data_provinsi_${Math.min(db.years[0], ...provYears())}-${Math.max(db.years[db.years.length - 1], ...provYears())}.xlsx`);
    } catch (e) { alert(T("err_generic") + " " + e.message); }
    btn.disabled = false; btn.textContent = old;
  }
  const provXlsxButton = () => (PKP().unitCodes.size ? `<button class="btn" id="provXlsx" type="button">⬇ ${esc(T("x_button"))}</button>` : "");
  const bindProvXlsx = () => { const b = $("#provXlsx"); if (b) b.onclick = () => downloadProvinceXlsx(b); };

  /* ======================= TAB: COMPARE ======================= */
  const nationalLinePlugin = {
    id: "nationalLine",
    afterDatasetsDraw(chart, _a, opts) {
      if (opts.value == null) return;
      const { ctx, chartArea, scales } = chart;
      const x = scales.x.getPixelForValue(opts.value);
      if (x < chartArea.left || x > chartArea.right) return;
      ctx.save();
      ctx.strokeStyle = COLORS.navy; ctx.setLineDash([5, 4]); ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(x, chartArea.top); ctx.lineTo(x, chartArea.bottom); ctx.stroke();
      ctx.setLineDash([]); ctx.fillStyle = COLORS.navy; ctx.font = "600 12px " + Chart.defaults.font.family;
      ctx.textAlign = x > chartArea.right - 120 ? "right" : "left";
      ctx.fillText(`${opts.label}: ${opts.signed && opts.value > 0 ? "+" : ""}${fmt(opts.value, opts.decimals)}${opts.suffix || ""}`, x + (ctx.textAlign === "left" ? 6 : -6), chartArea.top - 8);
      ctx.restore();
    },
  };

  /* ======================= ANALISIS: ANTAR WILAYAH (dulu tab Perbandingan) ======================= */
  const REGION_COLORS = [["#1557b0", COLORS.yellow], ["#c9992f", "#e8590c"]];
  function renderRegion() {
    const P = PKP();
    const kds = state.indicator.startsWith("pk:") ? P.dataset(state.indicator.slice(3)) : null;
    const ind = kds ? null : metric(state.indicator) || IND.electrification_ratio;
    if (ind) state.indicator = ind.key;
    let ind2 = !kds && state.ind2 ? metric(state.ind2) : null;
    if (ind2 && ind2.key === ind.key) ind2 = null;
    if (!kds) state.ind2 = ind2 ? ind2.key : "";
    const ms = ind ? [ind, ind2].filter(Boolean) : [];
    const dual = ms.length === 2;
    const ds = kds || (ind.prov ? ind.ds : null);
    const yrOf = (m) => myear(m, state.year);
    const yr = kds ? kds.yearFor(state.year) : yrOf(ind);
    const scopeOK = kds ? provScope() : ms.every((m) => !m.prov || provScope());
    const tgs = scopeOK && (kds || yr != null || dual) ? targets(ms, [state.year]) : [];
    let rows = kds ? [] : tgs.map((tg, i) => ({ tg, i, v: mval(ind, tg, yrOf(ind)), v2: ind2 ? mval(ind2, tg, yrOf(ind2)) : null }))
      .filter((d) => d.v != null || d.v2 != null);
    /* Urutan: nilai indikator 1 atau 2, atau kode BPS (Cakupan Provinsi) / urutan Statistik PLN (Cakupan Unit). */
    if (!["v1", "v2", "code"].includes(state.rsort) || (state.rsort === "v2" && !dual)) state.rsort = "v1";
    const sortInd = state.rsort === "v2" ? ind2 : ind;
    const autoDir = state.rsort === "code" ? "asc" : sortInd && sortInd.better === "low" ? "asc" : "desc";
    if (!["asc", "desc"].includes(state.rdir)) state.rdir = "";
    const dir = state.rdir || autoDir;
    const codeOf = (d) => (provScope() ? Math.min(...d.tg.codes) : d.i);
    const key = (d) => (state.rsort === "code" ? codeOf(d) : state.rsort === "v2" ? d.v2 : d.v);
    rows.sort((a, b) => {
      const ka = key(a), kb = key(b);
      if (ka == null || kb == null) return ka == null && kb == null ? codeOf(a) - codeOf(b) : ka == null ? 1 : -1;
      return dir === "asc" ? ka - kb : kb - ka;
    });
    const nat = ind && !dual && ind.compareNational !== false ? mnat(ind, yrOf(ind)) : null;
    const clickable = rows.some((d) => d.tg.unit);
    const sameUnit = dual && L(ind.unit) === L(ind2.unit);

    const sortOpts = [["v1", ind ? L(ind) : T("indicator")], ...(dual ? [["v2", L(ind2)]] : []), ["code", T(provScope() ? "sort_code_prov" : "sort_code_units")]];
    let html = `<section class="card"><p class="sub">${esc(T(provScope() ? "compare_sub_prov" : "compare_sub"))}</p>
      <div class="toolbar">
        <label>${esc(T("indicator"))}<select id="indSelect">${metricOptions(true)}</select></label>
        <label>${esc(T("ind2_label"))}<select id="ind2Select"${kds ? " disabled" : ""}><option value="">${esc(T("none"))}</option>${metricOptions(false)}</select></label>
        ${scopeSelectHtml()}
        ${kds ? "" : `<label>${esc(T("sort_by"))}<select id="sortSelect">${sortOpts.map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join("")}</select></label>
        <label>${esc(T("sort_dir"))}<select id="dirSelect"><option value="desc">${esc(T(state.rsort === "code" ? "sort_desc_code" : "sort_desc"))}</option><option value="asc">${esc(T(state.rsort === "code" ? "sort_asc_code" : "sort_asc"))}</option></select></label>`}
      </div>
      ${kds ? `<p class="sub">ℹ ${esc(T("ind2_komposisi_off"))}</p>` : ""}`;
    let draw = null;
    const natLine = dual ? ms.map((m) => { const v = m.compareNational === false && !m.sumNational ? null : mnat(m, yrOf(m)); return v == null ? null : `${L(m)}: ${fmt(v, m.decimals)} ${L(m.unit)}`; }).filter(Boolean) : [];
    if (!scopeOK) html += empty(T("prov_only"));
    else if (kds && yr == null) html += empty(T("prov_no_year").replace("{title}", L(ds.title)).replace("{year}", state.year));
    else if (kds) { const k = P.komposisi(kds, yr, (codes) => isSelected({ codes, unit: null }), "cRank"); html += `<div class="chart-head right">${pngBtn("cRank")}</div>` + k.html; draw = k.draw; }
    else if (rows.length) {
      if (natLine.length) html += `<p class="sub">${esc(unitName(NATIONAL))} · ${esc(natLine.join(" · "))}</p>`;
      html += `<div class="chart-head right">${pngBtn("cRank")}</div><div class="chart-box" style="height:${Math.max(320, rows.length * (dual ? 40 : 26) + (dual ? 110 : 60))}px"><canvas id="cRank"></canvas></div>`;
    } else html += empty();
    for (const m of ms) if (m.note && scopeOK) html += `<p class="foot">${dual ? `<b>${esc(L(m))}</b>: ` : ""}${esc(L(m.note))}</p>`;
    if (scopeOK) html += provFoot(ind ? ms : [{ prov: true, group: kds.title, yearFor: kds.yearFor }], tgs, [state.year]);
    if (dual && rows.length) {
      const cell = (v, m) => `<td class="num">${v == null ? "–" : fmt(v, m.decimals)}</td>`;
      html += `<details class="mt"><summary>${esc(T("table_values"))}</summary><div class="table-wrap"><table class="data"><thead><tr><th>${esc(T(provScope() ? "col_region" : "unit_name"))}</th>${provScope() ? `<th>${esc(T("col_bps"))}</th>` : ""}
        <th>${esc(L(ind))}<small>${esc(L(ind.unit))} · ${yrOf(ind) ?? "–"}</small></th><th>${esc(L(ind2))}<small>${esc(L(ind2.unit))} · ${yrOf(ind2) ?? "–"}</small></th></tr></thead><tbody>
        ${rows.map((d) => `<tr${isSelected(d.tg) ? ' class="selected"' : ""}><td>${esc(d.tg.name)}</td>${provScope() ? `<td>${esc(d.tg.codes.join(", "))}</td>` : ""}${cell(d.v, ind)}${cell(d.v2, ind2)}</tr>`).join("")}
        </tbody></table></div></details>`;
    }
    if (provScope()) html += `<div class="toolbar mt">${provXlsxButton()}</div>`;
    html += `</section>`;
    const tbl = ds && !dual && provScope() && yr != null ? P.table(ds, yr, (codes) => isSelected({ codes, unit: null })) : null;
    if (tbl) html += tbl.html;
    html += `<section class="map-placeholder mt"><h3>🗺 ${esc(T("map_title"))}</h3><p>${esc(T("map_body"))}</p></section>`;
    $("#analysisBody").innerHTML = html;
    $("#indSelect").value = state.indicator;
    $("#ind2Select").value = kds ? "" : state.ind2;
    $("#scopeSelect").value = state.scope;
    $("#indSelect").onchange = (e) => { state.indicator = e.target.value; render(); };
    $("#ind2Select").onchange = (e) => { state.ind2 = e.target.value; if (!state.ind2 && state.rsort === "v2") state.rsort = "v1"; render(); };
    $("#scopeSelect").onchange = (e) => { state.scope = e.target.value; render(); };
    if ($("#sortSelect")) {
      $("#sortSelect").value = state.rsort; $("#dirSelect").value = dir;
      $("#sortSelect").onchange = (e) => { state.rsort = e.target.value; state.rdir = ""; render(); };
      $("#dirSelect").onchange = (e) => { state.rdir = e.target.value === autoDir ? "" : e.target.value; render(); };
    }
    if (tbl) tbl.bind();
    bindProvXlsx();
    const yrTxt = dual && yrOf(ind) !== yrOf(ind2) ? `${yrOf(ind) ?? "–"} / ${yrOf(ind2) ?? "–"}` : yr ?? state.year;
    bindPng({ cRank: {
      title: `${kds ? L(kds.title) : ms.map((m) => `${L(m)}${L(m.unit) ? ` (${L(m.unit)})` : ""}`).join(" & ")}, ${yrTxt}`,
      sub: [T(provScope() ? "compare_rank_prov" : "compare_rank_units"), scopeText(), kds ? "" : `${T("sort_by")}: ${(sortOpts.find((o) => o[0] === state.rsort) || [])[1]}`, natLine.length ? `${unitName(NATIONAL)}: ${natLine.join("; ")}` : ""].filter(Boolean).join(" · "),
      notes: [...ms.filter((m) => m.note).map((m) => L(m.note)), ...[...document.querySelectorAll("#analysisBody .foot-list li")].map((li) => li.textContent.trim()), pngSources(ind ? ms : [{ prov: true, ds: kds }])],
    } });
    if (draw) return draw();
    if (!rows.length) return;
    const color = (d) => {
      if (isSelected(d.tg)) return COLORS.yellow;
      if (!ind.better || nat == null) return COLORS.blue;
      const better = ind.better === "high" ? d.v >= nat : d.v <= nat;
      return better ? COLORS.good : COLORS.bad;
    };
    const labelOf = (m) => `${L(m)}${L(m.unit) ? ` (${L(m.unit)})` : ""}`;
    const datasets = dual
      ? ms.map((m, k) => ({ label: labelOf(m), ind: m, data: rows.map((d) => (k ? d.v2 : d.v)), valueDecimals: m.decimals, xAxisID: k && !sameUnit ? "x2" : "x",
          backgroundColor: rows.map((d) => REGION_COLORS[k][isSelected(d.tg) ? 1 : 0]), borderRadius: 3, barPercentage: 0.9, categoryPercentage: 0.8 }))
      : [{ label: labelOf(ind), ind, data: rows.map((d) => d.v), backgroundColor: rows.map(color), borderRadius: 4 }];
    const scales = { x: { ticks: numTicks, title: { display: dual, text: sameUnit ? L(ind.unit) : labelOf(ind), color: REGION_COLORS[0][0] } }, y: { grid: { display: false }, ticks: { autoSkip: false } } };
    if (dual && !sameUnit) scales.x2 = { position: "top", ticks: numTicks, grid: { drawOnChartArea: false }, title: { display: true, text: labelOf(ind2), color: "#9a6f12" } };
    makeChart("cRank", {
      type: "bar",
      plugins: [nationalLinePlugin],
      data: { labels: rows.map((d) => d.tg.name), datasets },
      options: {
        indexAxis: "y",
        layout: { padding: { top: dual ? 4 : 18 } },
        plugins: {
          legend: { display: dual, position: "bottom", labels: { usePointStyle: true, generateLabels: (ch) => ch.data.datasets.map((d, i) => ({ text: d.label + (dual && !sameUnit ? ` · ${T(i ? "axis_top" : "axis_bottom")}` : ""), fillStyle: REGION_COLORS[i][0], strokeStyle: REGION_COLORS[i][0], pointStyle: "rectRounded", datasetIndex: i })) } },
          nationalLine: { value: nat, label: T("national_line"), decimals: ind.decimals },
          barValues: { enabled: true, decimals: ind.decimals },
          tooltip: { callbacks: { label: (c) => (c.raw == null ? null : ` ${c.dataset.label}: ${fmt(c.raw, c.dataset.ind.decimals)}`) } },
        },
        scales,
        onClick: (_e, els) => { if (els.length && rows[els[0].index].tg.unit) goUnit(rows[els[0].index].tg.unit, "summary"); },
        onHover: (e, els) => (e.native.target.style.cursor = clickable && els.length && rows[els[0].index].tg.unit ? "pointer" : "default"),
      },
    });
  }

  /* ======================= TAB: ANALISIS ======================= */
  const scopeUnits = () => {
    const types = state.scope === "provinces" ? ["province"] : ["distribution_unit", "regional_unit", "subsidiary"];
    return [...db.units.values()].filter((u) => types.includes(u.row_type));
  };
  const indLabel = (ind) => `${L(ind)}${L(ind.unit) ? ` (${L(ind.unit)})` : ""}`;
  const indOptions = () => metricOptions(false);
  const scopeSelectHtml = () => `<label>${esc(T("scope"))}<select id="scopeSelect"><option value="units">${esc(T("scope_units"))}</option><option value="provinces">${esc(T("scope_provinces"))}</option></select></label>`;
  /* Regresi linear sederhana + korelasi Pearson */
  function linfit(pts) {
    const n = pts.length;
    const mx = sum(pts.map((p) => p[0])) / n, my = sum(pts.map((p) => p[1])) / n;
    let sxy = 0, sxx = 0, syy = 0;
    for (const [x, y] of pts) { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; syy += (y - my) ** 2; }
    if (!sxx || !syy) return null;
    const b = sxy / sxx;
    return { a: my - b * mx, b, r: sxy / Math.sqrt(sxx * syy) };
  }

  /* Garis rujukan nasional (tegak & mendatar) pada scatter */
  const crossLinesPlugin = {
    id: "crossLines",
    beforeDatasetsDraw(chart, _a, opts) {
      const { ctx, chartArea: A, scales } = chart;
      ctx.save();
      ctx.strokeStyle = COLORS.navy; ctx.globalAlpha = 0.55; ctx.setLineDash([5, 4]); ctx.lineWidth = 1.2;
      ctx.fillStyle = COLORS.navy; ctx.font = "600 11px " + Chart.defaults.font.family;
      if (opts.x != null) {
        const x = scales.x.getPixelForValue(opts.x);
        if (x >= A.left && x <= A.right) {
          ctx.beginPath(); ctx.moveTo(x, A.top); ctx.lineTo(x, A.bottom); ctx.stroke();
          ctx.textAlign = x > A.right - 80 ? "right" : "left";
          ctx.fillText(opts.label, x + (ctx.textAlign === "left" ? 4 : -4), A.top + 10);
        }
      }
      if (opts.y != null) {
        const y = scales.y.getPixelForValue(opts.y);
        if (y >= A.top && y <= A.bottom) {
          ctx.beginPath(); ctx.moveTo(A.left, y); ctx.lineTo(A.right, y); ctx.stroke();
          ctx.textAlign = "right"; ctx.fillText(opts.label, A.right - 4, y - 5);
        }
      }
      ctx.restore();
    },
  };

  /* Panah pergerakan dari tahun pembanding ke tahun terpilih, dan nama unit terpilih */
  const trailsPlugin = {
    id: "trails",
    afterDatasetsDraw(chart, _a, opts) {
      const { ctx, scales } = chart;
      ctx.save();
      for (const t of opts.pairs || []) {
        const x0 = scales.x.getPixelForValue(t.x0), y0 = scales.y.getPixelForValue(t.y0);
        const x1 = scales.x.getPixelForValue(t.x1), y1 = scales.y.getPixelForValue(t.y1);
        const len = Math.hypot(x1 - x0, y1 - y0);
        if (len < 4) continue;
        ctx.strokeStyle = ctx.fillStyle = t.hi ? "#b88a00" : "rgba(21,87,176,0.45)";
        ctx.lineWidth = t.hi ? 2 : 1.2;
        const ang = Math.atan2(y1 - y0, x1 - x0), ex = x1 - Math.cos(ang) * 6, ey = y1 - Math.sin(ang) * 6;
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(ex, ey); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(ex, ey);
        ctx.lineTo(ex - Math.cos(ang - 0.45) * 7, ey - Math.sin(ang - 0.45) * 7);
        ctx.lineTo(ex - Math.cos(ang + 0.45) * 7, ey - Math.sin(ang + 0.45) * 7);
        ctx.closePath(); ctx.fill();
      }
      if (opts.label) {
        const x = scales.x.getPixelForValue(opts.label.x), y = scales.y.getPixelForValue(opts.label.y);
        ctx.font = "700 12px " + Chart.defaults.font.family; ctx.textBaseline = "bottom";
        ctx.textAlign = x > chart.chartArea.right - 140 ? "right" : "left";
        const tx = x + (ctx.textAlign === "left" ? 9 : -9);
        ctx.lineJoin = "round"; ctx.lineWidth = 4; ctx.strokeStyle = "rgba(255,255,255,0.95)";
        ctx.strokeText(opts.label.text, tx, y - 6);
        ctx.fillStyle = COLORS.navy; ctx.fillText(opts.label.text, tx, y - 6);
      }
      ctx.restore();
    },
  };

  /* ---------- Unduh grafik sebagai PNG (judul, keterangan, sumber ikut tergambar) ---------- */
  const pngBtn = (id) => `<button class="btn sm" type="button" data-png="${id}">⬇ ${esc(T("png_button"))}</button>`;
  const chartHead = (id, title) => `<div class="chart-head"><h3 class="mt">${esc(title)}</h3>${pngBtn(id)}</div>`;
  function pngSources(ms) {
    const out = [L(sectorCfg().source || CFG.source)];
    ms.forEach((m) => { if (m && m.prov && m.ds && m.ds.source && !out.includes(m.ds.source)) out.push(m.ds.source); });
    return `${T("source_label")}: ${out.filter(Boolean).map((x) => String(x).replace(/\.\s*$/, "")).join("; ")}.`;
  }
  function bindPng(meta) {
    document.querySelectorAll("[data-png]").forEach((b) => (b.onclick = () => exportPng(b.dataset.png, meta[b.dataset.png] || {})));
  }
  function wrapText(ctx, text, max) {
    const lines = []; let line = "";
    String(text || "").split(/\s+/).forEach((w) => {
      const t = line ? line + " " + w : w;
      if (ctx.measureText(t).width > max && line) { lines.push(line); line = w; } else line = t;
    });
    if (line) lines.push(line);
    return lines;
  }
  function exportPng(id, m) {
    const chart = Chart.getChart(document.getElementById(id));
    if (!chart) return;
    const S = 2, W = chart.width, H = chart.height, pad = 24, inner = W, font = getComputedStyle(document.body).fontFamily;
    const prev = chart.options.devicePixelRatio;
    chart.options.devicePixelRatio = S; chart.resize(); chart.update("none");
    const meas = document.createElement("canvas").getContext("2d");
    const block = (txt, size, weight) => { meas.font = `${weight} ${size}px ${font}`; return { lines: wrapText(meas, txt, inner), size, weight }; };
    const head = [block(m.title, 17, 700)];
    if (m.sub) head.push(block(m.sub, 12.5, 400));
    const foot = (m.notes || []).filter(Boolean).map((n) => block(n, 11.5, 400));
    foot.push(block(`Dashboard PraKTIk · Direktorat TKKA, Kementerian PPN/Bappenas · ${location.origin}${location.pathname} · ${new Date().toISOString().slice(0, 10)}`, 10.5, 400));
    const hgt = (bs) => bs.reduce((a, b) => a + b.lines.length * b.size * 1.35 + 4, 0);
    const hH = hgt(head), fH = hgt(foot);
    const out = document.createElement("canvas");
    out.width = (W + pad * 2) * S; out.height = (pad + hH + 10 + H + 12 + fH + pad) * S;
    const ctx = out.getContext("2d");
    ctx.scale(S, S);
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W + pad * 2, out.height / S);
    ctx.fillStyle = "#0b2e5c"; ctx.fillRect(0, 0, W + pad * 2, 4);
    ctx.textBaseline = "top";
    const draw = (bs, y, color) => { bs.forEach((b, i) => { ctx.font = `${b.weight} ${b.size}px ${font}`; ctx.fillStyle = i === 0 && bs === head ? "#0b2e5c" : color; b.lines.forEach((l) => { ctx.fillText(l, pad, y); y += b.size * 1.35; }); y += 4; }); return y; };
    let y = draw(head, pad, "#4a5868") + 10;
    ctx.drawImage(chart.canvas, pad, y, W, H);
    y += H + 12;
    ctx.strokeStyle = "#dde3ea"; ctx.beginPath(); ctx.moveTo(pad, y - 6); ctx.lineTo(pad + W, y - 6); ctx.stroke();
    draw(foot, y, "#5b6775");
    chart.options.devicePixelRatio = prev; chart.resize(); chart.update("none");
    const slug = String(m.title || id).toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 70);
    out.toBlob((blob) => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = `praktik_${slug}.png`; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }, "image/png");
  }
  const scopeText = () => { const o = $("#scopeSelect"); return o && o.selectedIndex >= 0 ? `${T("scope_label_png")}: ${o.options[o.selectedIndex].text}` : ""; };

  function renderAnalysis() {
    const multi = sectorYears().length > 1;
    if (!["region", "years", "xy"].includes(state.amode)) state.amode = "region";
    let html = `<div class="context-line"><h2>${esc(T("analysis_title"))}</h2><span class="chip">${state.amode === "years" ? esc(T("mode_years")) : state.year}</span></div>`;
    html += `<div class="seg" role="group" aria-label="${esc(T("analysis_title"))}">
      ${[["region", "mode_region"], ["years", "mode_years"], ["xy", "mode_xy"]].map(([k, l]) => `<button type="button" data-mode="${k}" aria-pressed="${state.amode === k}">${esc(T(l))}</button>`).join("")}
    </div>`;
    html += `<div id="analysisBody"></div>`;
    $("#view").innerHTML = html;
    document.querySelectorAll(".seg button").forEach((b) => (b.onclick = () => { state.amode = b.dataset.mode; render(); }));
    if (state.amode === "region") renderRegion();
    else if (state.amode === "xy") renderScatter(multi);
    else renderYears();
  }

  function renderScatter(multi) {
    const ix = metric(state.ax) || IND.electrification_ratio, iy = metric(state.ay) || IND.avg_sold_household;
    state.ax = ix.key; state.ay = iy.key;
    const baseYears = sectorYears().filter((y) => y < state.year);
    const base = baseYears.includes(Number(state.abase)) ? Number(state.abase) : null;
    const scopeOK = provScope() || (!ix.prov && !iy.prov);
    const yx = myear(ix, state.year), yy = myear(iy, state.year);
    const by = (m) => (base ? myear(m, base) : null);
    const tgs = scopeOK ? targets([ix, iy], [state.year].concat(base ? [base] : [])) : [];
    const pts = tgs.map((tg) => ({ u: { unit_id: tg.unit, unit_name: tg.name }, tg, x: mval(ix, tg, yx), y: mval(iy, tg, yy) }))
      .filter((p) => p.x != null && p.y != null);
    const canLogX = pts.length && pts.every((p) => p.x > 0), canLogY = pts.length && pts.every((p) => p.y > 0);
    const logX = canLogX && state.alog.includes("x"), logY = canLogY && state.alog.includes("y");
    const showTrend = state.atrend !== "0";

    const check = (id, on, label, enabled = true) =>
      `<label class="check${enabled ? "" : " off"}"><input type="checkbox" id="${id}"${on ? " checked" : ""}${enabled ? "" : " disabled"}> ${esc(label)}</label>`;
    let body = `<section class="card"><p class="sub">${esc(T(provScope() ? "xy_sub_prov" : "xy_sub"))}</p>
      <div class="toolbar">
        <label>${esc(T("axis_x"))}<select id="axSelect">${indOptions()}</select></label>
        <label>${esc(T("axis_y"))}<select id="aySelect">${indOptions()}</select></label>
        ${scopeSelectHtml()}
        ${multi ? `<label>${esc(T("movement_from"))}<select id="baseSelect"><option value="">${esc(T("none"))}</option>${baseYears.slice().reverse().map((y) => `<option value="${y}">${y}</option>`).join("")}</select></label>` : ""}
      </div>
      <div class="toolbar checks">
        ${check("trendChk", showTrend, T("trend_line"))}
        ${check("logxChk", logX, T("log_x"), canLogX)}
        ${check("logyChk", logY, T("log_y"), canLogY)}
      </div>`;

    let fit = null;
    if (pts.length >= 3) {
      const tx = (v) => (logX ? Math.log10(v) : v), ty = (v) => (logY ? Math.log10(v) : v);
      fit = linfit(pts.map((p) => [tx(p.x), ty(p.y)]));
      body += `<div class="chart-head right">${pngBtn("cXY")}</div><div class="chart-box xy"><canvas id="cXY"></canvas></div>`;
      if (fit) {
        const r = fit.r, a = Math.abs(r);
        const strength = T(a < 0.3 ? "corr_weak" : a < 0.6 ? "corr_moderate" : "corr_strong");
        const dir = T(r >= 0 ? "corr_pos" : "corr_neg");
        body += `<p class="stat"><b>${esc(T("corr_label"))} (r) = ${fmt(r, 2)}</b> · ${esc(strength)}, ${esc(dir)} · ${pts.length} ${esc(T("points"))}${logX || logY ? ` · ${esc(T("corr_log"))}` : ""}</p>`;
      }
      body += `<p class="foot">${esc(T("corr_caution"))}${base ? " " + esc(T("movement_note").replace("{y0}", base).replace("{y1}", state.year)) : ""}</p>`;
    } else body += empty(T(scopeOK ? "too_few" : "prov_only"));
    if (scopeOK) body += provFoot([ix, iy], tgs, [state.year]);
    body += `</section>`;
    $("#analysisBody").innerHTML = body;

    $("#axSelect").value = ix.key; $("#aySelect").value = iy.key; $("#scopeSelect").value = state.scope;
    $("#axSelect").onchange = (e) => { state.ax = e.target.value; render(); };
    $("#aySelect").onchange = (e) => { state.ay = e.target.value; render(); };
    $("#scopeSelect").onchange = (e) => { state.scope = e.target.value; render(); };
    if ($("#baseSelect")) { $("#baseSelect").value = base || ""; $("#baseSelect").onchange = (e) => { state.abase = e.target.value; render(); }; }
    $("#trendChk").onchange = (e) => { state.atrend = e.target.checked ? "1" : "0"; render(); };
    const setLog = () => { state.alog = ($("#logxChk").checked ? "x" : "") + ($("#logyChk").checked ? "y" : ""); render(); };
    $("#logxChk").onchange = setLog; $("#logyChk").onchange = setLog;
    if (pts.length < 3) return;
    bindPng({ cXY: {
      title: `${L(iy)} vs ${L(ix)}, ${state.year}${base ? ` (${T("movement_from").toLowerCase()} ${base})` : ""}`,
      sub: [scopeText(), `${pts.length} ${T("points")}`, logX || logY ? T("corr_log") : ""].filter(Boolean).join(" · "),
      notes: [fit ? `${T("corr_label")} (r) = ${fmt(fit.r, 2)}` : "", T("corr_caution"), pngSources([ix, iy])],
    } });

    const sel = pts.find((p) => isSelected(p.tg));
    const others = pts.filter((p) => p !== sel);
    const datasets = [];
    let pairs = [];
    if (base) {
      const old = pts.map((p) => ({ p, x: mval(ix, p.tg, by(ix)), y: mval(iy, p.tg, by(iy)) }))
        .filter((o) => o.x != null && o.y != null && (!logX || o.x > 0) && (!logY || o.y > 0));
      datasets.push({ label: String(base), kind: "base", data: old.map((o) => ({ x: o.x, y: o.y, name: o.p.u.unit_name })),
        backgroundColor: "rgba(154,165,177,0.55)", pointRadius: 3.5, pointHoverRadius: 5 });
      pairs = old.map((o) => ({ x0: o.x, y0: o.y, x1: o.p.x, y1: o.p.y, hi: o.p === sel }));
    }
    datasets.push({ label: String(state.year), kind: "unit", data: others.map((p) => ({ x: p.x, y: p.y, name: p.u.unit_name, id: p.u.unit_id })),
      backgroundColor: "rgba(21,87,176,0.8)", borderColor: "#fff", borderWidth: 1, pointRadius: 6, pointHoverRadius: 8 });
    if (sel) datasets.push({ label: sel.u.unit_name, kind: "unit", data: [{ x: sel.x, y: sel.y, name: sel.u.unit_name, id: sel.u.unit_id }],
      backgroundColor: COLORS.yellow, borderColor: COLORS.navy, borderWidth: 2, pointRadius: 9, pointHoverRadius: 10 });
    if (showTrend && fit) {
      const xs = pts.map((p) => p.x), lo = Math.min(...xs), hi = Math.max(...xs), line = [];
      for (let i = 0; i <= 40; i++) {
        const x = logX ? 10 ** (Math.log10(lo) + ((Math.log10(hi) - Math.log10(lo)) * i) / 40) : lo + ((hi - lo) * i) / 40;
        const ty = fit.a + fit.b * (logX ? Math.log10(x) : x);
        line.push({ x, y: logY ? 10 ** ty : ty });
      }
      datasets.push({ type: "line", label: T("trend_line"), kind: "trend", data: line, borderColor: COLORS.gold, borderWidth: 2, borderDash: [6, 4], pointRadius: 0, pointHitRadius: 0 });
    }
    const showNat = (i) => i.compareNational !== false;
    const natX = showNat(ix) ? mnat(ix, yx) : null, natY = showNat(iy) ? mnat(iy, yy) : null;
    const axis = (ind, log) => ({
      type: log ? "logarithmic" : "linear", ticks: log ? logTicks : numTicks,
      title: { display: true, text: indLabel(ind), color: COLORS.navy, font: { weight: "600" } },
    });
    makeChart("cXY", {
      type: "scatter",
      plugins: [crossLinesPlugin, trailsPlugin],
      data: { datasets },
      options: {
        layout: { padding: { top: 8, right: 12 } },
        scales: { x: axis(ix, logX), y: axis(iy, logY) },
        plugins: {
          legend: { display: !!(base || sel || showTrend), position: "bottom" },
          crossLines: { x: natX, y: natY, label: T("national_line") },
          trails: { pairs, label: sel ? { x: sel.x, y: sel.y, text: sel.u.unit_name } : null },
          tooltip: {
            filter: (it) => it.dataset.kind !== "trend",
            callbacks: {
              title: (items) => items[0].raw.name + (items[0].dataset.kind === "base" ? ` (${base})` : ""),
              label: (c) => [` ${L(ix)}: ${fmt(c.raw.x, ix.decimals)} ${L(ix.unit)}`, ` ${L(iy)}: ${fmt(c.raw.y, iy.decimals)} ${L(iy.unit)}`],
            },
          },
        },
        onClick: (_e, els) => {
          const el = els.find((x) => datasets[x.datasetIndex].kind === "unit");
          const id = el && datasets[el.datasetIndex].data[el.index].id;
          if (id) goUnit(id, "summary");
        },
        onHover: (e, els) => (e.native.target.style.cursor = els.some((x) => datasets[x.datasetIndex].kind === "unit" && datasets[x.datasetIndex].data[x.index].id) ? "pointer" : "default"),
      },
    });
  }

  const SERIES_COLORS = ["#1557b0", "#c9992f", "#1e8e4e", "#c8382a", "#6b4fa0"];
  const MAX_SERIES = 5;
  function renderYears() {
    const ind = metric(state.indicator) || IND.electrification_ratio;
    state.indicator = ind.key;
    /* Indikator tambahan di grafik tren (maks. 4 + indikator utama) dan sumbu kanan */
    const extras = [...new Set(String(state.aextra || "").split("~"))].filter((k) => k && k !== ind.key && metric(k)).slice(0, MAX_SERIES - 1).map(metric);
    state.aextra = extras.map((m) => m.key).join("~");
    const all = [ind, ...extras];
    if (!all.some((m) => m.key === state.aright) || all.length < 2) state.aright = "";
    const ys = ind.prov ? ind.years : db.years;
    const bindCommon = () => {
      $("#indSelect").value = ind.key; $("#scopeSelect").value = state.scope;
      $("#indSelect").onchange = (e) => { state.indicator = e.target.value; state.y1 = null; state.y2 = null; render(); };
      $("#scopeSelect").onchange = (e) => { state.scope = e.target.value; render(); };
    };
    if (ind.prov && !provScope()) {
      $("#analysisBody").innerHTML = `<section class="card"><p class="sub">${esc(T("years_sub"))}</p><div class="toolbar">
        <label>${esc(T("indicator"))}<select id="indSelect">${indOptions()}</select></label>${scopeSelectHtml()}</div>${empty(T("prov_only"))}</section>`;
      return bindCommon();
    }
    const canChange = ys.length >= 2;
    let y1 = null, y2 = null;
    if (canChange) {
      y2 = ys.includes(Number(state.y2)) ? Number(state.y2) : ys.includes(state.year) ? state.year : ys[ys.length - 1];
      const from = ind.trendFrom && ys.includes(ind.trendFrom) && ind.trendFrom < y2 ? ind.trendFrom : ys[0];
      y1 = ys.includes(Number(state.y1)) ? Number(state.y1) : from;
      if (y1 >= y2) y1 = ys[Math.max(0, ys.indexOf(y2) - 1)];
      if (y1 >= y2) { y2 = ys[ys.length - 1]; y1 = ys[0]; }
    }
    state.y1 = y1; state.y2 = y2;
    const pp = L(ind.unit) === "%";
    const change = (a, b) => (a == null || b == null ? null : pp ? b - a : a !== 0 ? ((b - a) / Math.abs(a)) * 100 : null);
    const tgs = canChange ? targets([ind], [y1, y2]) : [];
    const rows = tgs.map((tg) => ({ tg, u: { unit_id: tg.unit, unit_name: tg.name }, v: change(mval(ind, tg, y1), mval(ind, tg, y2)) })).filter((d) => d.v != null);
    const sign = ind.better === "low" ? -1 : 1;
    rows.sort((a, b) => sign * (b.v - a.v));
    const natChange = !canChange || (ind.compareNational === false && ind.prov) ? null : change(mnat(ind, y1), mnat(ind, y2));
    const yOpts = (list) => list.map((y) => `<option value="${y}">${y}</option>`).join("");

    /* Garis tren per indikator: unit terpilih (data PLN), atau wilayah provinsi yang memuat unit terpilih (data per provinsi). */
    const seriesOf = (m) => {
      const mys = m.prov ? m.years : db.years;
      if (m.prov) {
        if (!provScope()) return null;
        const tg = targets([m], mys).find(isSelected);
        return { m, years: mys, name: tg ? tg.name : unitName(NATIONAL), unitShown: tg ? tg.id : NATIONAL, val: (y) => (tg ? mval(m, tg, y) : mnat(m, y)) };
      }
      return { m, years: mys, name: unitName(state.unit), unitShown: state.unit, val: (y) => indValue(m, state.unit, y) };
    };
    const series = all.map(seriesOf);
    const skipped = all.filter((m, i) => !series[i]);
    const shown = series.filter(Boolean);
    const multiSeries = shown.length > 1;
    const axisYears = [...new Set(shown.flatMap((sr) => sr.years))].sort((a, b) => a - b);
    const main = shown[0];
    const showNatSeries = !multiSeries && main.unitShown !== NATIONAL && ind.compareNational !== false;
    const names = [...new Set(shown.map((sr) => sr.name))];
    const leftUnits = [...new Set(shown.filter((sr) => sr.m.key !== state.aright).map((sr) => L(sr.m.unit) || "-"))];
    const trendTitle = multiSeries ? T("trend_title_multi") : T("trend_title").replace("{ind}", L(ind));
    const trendSub = `${names.join(" / ")}${showNatSeries ? " · " + T("vs_national") : ""} · ${axisYears[0]}–${axisYears[axisYears.length - 1]}${multiSeries ? "" : ` (${L(ind.unit)})`}`;

    const chip = (m, i) => `<span class="ind-chip"><i style="background:${SERIES_COLORS[i]}"></i>${esc(L(m))}${i === 0 ? ` <small>(${esc(T("main_ind"))})</small>` : `<button type="button" data-rm="${esc(m.key)}" title="${esc(T("remove"))}" aria-label="${esc(T("remove"))}">×</button>`}</span>`;
    const multiUi = `<div class="multi-ind">
        <div class="chips">${all.map(chip).join("")}
          ${all.length < MAX_SERIES ? `<select id="addInd" aria-label="${esc(T("add_ind"))}"><option value="">＋ ${esc(T("add_ind"))}</option>${indOptions()}</select>` : `<small class="muted">${esc(T("max_ind").replace("{n}", MAX_SERIES))}</small>`}
        </div>
        ${all.length > 1 ? `<label class="inline">${esc(T("right_axis"))} <select id="rightSel"><option value="">${esc(T("none"))}</option>${all.map((m) => `<option value="${esc(m.key)}">${esc(L(m))}</option>`).join("")}</select></label>` : ""}
      </div>
      ${skipped.length ? `<p class="sub">ℹ ${esc(T("multi_skipped").replace("{list}", skipped.map((m) => L(m)).join(", ")))}</p>` : ""}
      ${leftUnits.length > 1 ? `<p class="sub">ℹ ${esc(T(state.aright ? "multi_units_left" : "multi_units"))}</p>` : ""}`;

    $("#analysisBody").innerHTML = `<section class="card"><p class="sub">${esc(T("years_sub"))}</p>
        <div class="toolbar">
          <label>${esc(T("indicator"))}<select id="indSelect">${indOptions()}</select></label>
          ${scopeSelectHtml()}
          ${canChange ? `<label>${esc(T("year_from"))}<select id="y1Select">${yOpts(ys.slice(0, -1))}</select></label>
          <label>${esc(T("year_to"))}<select id="y2Select">${yOpts(ys.slice(1))}</select></label>` : ""}
        </div>
        ${chartHead("cTrend", trendTitle)}
        <p class="sub">${esc(trendSub)}</p>
        ${multiUi}
        <div class="chart-box"><canvas id="cTrend"></canvas></div>
        ${canChange ? `${rows.length ? chartHead("cChange", T("change_title").replace("{y1}", y1).replace("{y2}", y2)) : `<h3 class="mt">${esc(T("change_title").replace("{y1}", y1).replace("{y2}", y2))}</h3>`}
        ${ind.trendFrom && ys[0] < ind.trendFrom ? `<p class="sub">ℹ ${esc(T("trend_from_note").replace("{year}", ind.trendFrom))}</p>` : ""}
        <p class="sub">${esc(T(pp ? "change_sub_pp" : "change_sub_pct"))}</p>
        ${rows.length ? `<div class="chart-box" style="height:${Math.max(320, rows.length * 26 + 60)}px"><canvas id="cChange"></canvas></div>` : empty()}`
        : `<h3 class="mt">${esc(T("change_title").replace("{y1} → {y2}", "").replace("{y1}", "").replace("{y2}", "").trim())}</h3>${empty(ind.prov ? T("prov_years_need").replace("{title}", L(ind.group)).replace("{years}", ys.join(", ")) : T("years_need").replace("{years}", ys.join(", ")))}`}
        ${all.filter((m) => m.note).map((m) => `<p class="foot">${multiSeries ? `<b>${esc(L(m))}</b>: ` : ""}${esc(L(m.note))}</p>`).join("")}
        ${provFoot(all.filter((m, i) => series[i]), tgs, ind.prov || !canChange ? [] : [y1, y2])}
        ${ind.prov || !canChange ? "" : qualityNotes({ tables: ind.table ? [ind.table] : (ind.uses || []).map((u) => u.split(".")[0]), columns: ind.column ? [ind.column] : (ind.uses || []).map((u) => u.split(".")[1]), yFrom: y1, yTo: y2, units: [NATIONAL, "jawa", "luar_jawa", main.unitShown, ...rows.flatMap((d) => d.tg.unit ? [d.tg.unit, ...Object.values(d.tg.units || {})] : [])] })}
      </section>`;
    bindCommon();
    if (canChange) {
      $("#y1Select").value = y1; $("#y2Select").value = y2;
      $("#y1Select").onchange = (e) => { state.y1 = Number(e.target.value); render(); };
      $("#y2Select").onchange = (e) => { state.y2 = Number(e.target.value); render(); };
    }
    if ($("#addInd")) $("#addInd").onchange = (e) => { if (e.target.value) { state.aextra = [...extras.map((m) => m.key), e.target.value].join("~"); render(); } };
    document.querySelectorAll("[data-rm]").forEach((b) => (b.onclick = () => { state.aextra = extras.map((m) => m.key).filter((k) => k !== b.dataset.rm).join("~"); render(); }));
    if ($("#rightSel")) { $("#rightSel").value = state.aright; $("#rightSel").onchange = (e) => { state.aright = e.target.value; render(); }; }
    bindPng({
      cTrend: { title: multiSeries ? `${trendTitle}: ${all.map((m) => L(m)).join(", ")}` : `${trendTitle} (${L(ind.unit)})`, sub: [trendSub, scopeText()].join(" · "),
        notes: [...all.filter((m) => m.note).map((m) => L(m.note)), pngSources(all)] },
      cChange: { title: `${L(ind)}: ${T("change_title").replace("{y1}", y1).replace("{y2}", y2)}`, sub: [T(pp ? "change_sub_pp" : "change_sub_pct"), scopeText()].join(" · "),
        notes: [ind.note ? L(ind.note) : "", pngSources([ind])] },
    });

    const datasets = shown.map((sr, i) => {
      const k = all.indexOf(sr.m), right = sr.m.key === state.aright, c = SERIES_COLORS[k];
      const label = `${L(sr.m)}${multiSeries && L(sr.m.unit) ? ` (${L(sr.m.unit)})` : ""}${multiSeries && names.length > 1 ? ` · ${sr.name}` : ""}${right ? ` ▸ ${T("right_axis_short")}` : ""}`;
      return { label: multiSeries ? label : sr.name, ind: sr.m, data: axisYears.map((y) => (sr.years.includes(y) ? sr.val(y) : null)), yAxisID: right ? "y2" : "y",
        borderColor: c, backgroundColor: c, borderWidth: i === 0 ? 3 : 2.5, pointRadius: 4, tension: 0.2, spanGaps: true, borderDash: right ? [8, 4] : [] };
    });
    if (showNatSeries) datasets.push({ label: T("national_line"), ind, data: axisYears.map((y) => mnat(ind, y)), yAxisID: "y", borderColor: COLORS.navy, backgroundColor: COLORS.navy, borderDash: [6, 4], borderWidth: 2, pointRadius: 3, tension: 0.2, spanGaps: true });
    const rightInd = shown.find((sr) => sr.m.key === state.aright);
    const scales = { x: gridless, y: { ticks: numTicks, title: { display: multiSeries, text: leftUnits.join(" / "), color: COLORS.navy } } };
    if (rightInd) scales.y2 = { position: "right", ticks: numTicks, grid: { drawOnChartArea: false }, title: { display: true, text: `${L(rightInd.m)}${L(rightInd.m.unit) ? ` (${L(rightInd.m.unit)})` : ""}`, color: COLORS.navy } };
    makeChart("cTrend", {
      type: "line",
      data: { labels: axisYears.map(String), datasets },
      options: {
        interaction: { mode: "index", intersect: false },
        plugins: { legend: { position: "bottom" }, tooltip: { callbacks: { label: (c) => c.parsed.y == null ? null : ` ${c.dataset.label}: ${fmt(c.parsed.y, c.dataset.ind.decimals)} ${L(c.dataset.ind.unit)}` } } },
        scales,
      },
    });

    if (!canChange || !rows.length) return;
    const color = (d) => {
      if (isSelected(d.tg)) return COLORS.yellow;
      if (!ind.better) return COLORS.blue;
      return d.v * sign >= 0 ? COLORS.good : COLORS.bad;
    };
    makeChart("cChange", {
      type: "bar",
      plugins: [nationalLinePlugin],
      data: { labels: rows.map((d) => d.u.unit_name), datasets: [{ data: rows.map((d) => d.v), backgroundColor: rows.map(color), borderRadius: 4 }] },
      options: {
        indexAxis: "y",
        layout: { padding: { top: 18, right: 8 } },
        plugins: {
          legend: { display: false },
          nationalLine: { value: natChange, label: T("national_line"), decimals: pp ? 2 : 1, suffix: pp ? " " + T("pp") : "%", signed: true },
          barValues: { enabled: true, decimals: pp ? 2 : 1, signed: true, suffix: pp ? "" : "%" },
          tooltip: { callbacks: { label: (c) => ` ${c.parsed.x > 0 ? "+" : ""}${fmt(c.parsed.x, pp ? 2 : 1)}${pp ? " " + T("pp") : "%"}` } },
        },
        scales: { x: { ticks: { callback: (v) => (v > 0 ? "+" : "") + fmtTick(v) + (pp ? "" : "%"), maxRotation: 0 } }, y: { grid: { display: false }, ticks: { autoSkip: false } } },
        onClick: (_e, els) => { if (els.length && rows[els[0].index].tg.unit) goUnit(rows[els[0].index].tg.unit); },
        onHover: (e, els) => (e.native.target.style.cursor = els.length && rows[els[0].index].tg.unit ? "pointer" : "default"),
      },
    });
  }

  /* ======================= TAB: DATA ======================= */
  function tableColumns(t) {
    const rows = db.tables[t] || [];
    const header = rows.header || Object.keys(rows[0] || {});
    return header.filter((h) => !["year", "row_order", "unit_id", "unit_name", "unit_name_reported", "row_type", "parent_unit_id", "region", "derived"].includes(h));
  }

  function renderData() {
    const tables = Object.keys(db.tables).sort();
    if (!tables.includes(state.table)) state.table = tables[0];
    const t = state.table;
    const cols = tableColumns(t);
    const rows = (db.tables[t] || []).filter((r) => r.year === state.year).sort((a, b) => (a.row_order || 0) - (b.row_order || 0));
    const head = `<tr><th>${esc(T("unit_name"))}</th>${cols.map((c) => `<th>${esc(db.label(t, c, state.lang))}<small>${esc(db.uom(t, c))}</small></th>`).join("")}</tr>`;
    const body = rows.map((r) => {
      const cls = [r.row_type === "province" ? "province" : "", /total/.test(r.row_type || "") ? "total" : "", r.unit_id === state.unit ? "selected" : ""].join(" ");
      const rn = r.unit_name_reported && r.unit_name_reported.trim() !== (r.unit_name || "").trim() ? `<small class="reported">${esc(r.unit_name_reported)}</small>` : "";
      const dv = r.derived === "true" ? ` <span class="derived" title="${esc(T("derived_hint"))}">*</span>` : "";
      return `<tr class="${cls}"><td>${esc(r.unit_name)}${dv}${rn}</td>${cols.map((c) => `<td class="num">${r[c] == null ? "" : fmt(r[c], Number.isInteger(r[c]) ? 0 : 2)}</td>`).join("")}</tr>`;
    }).join("");
    const xlsxUrl = CFG.dataFilePattern.replace("{year}", state.year);

    let html = `<div class="context-line"><h2>${esc(T("data_title"))}</h2><span class="chip">${state.year}</span></div>`;
    html += `<section class="card"><p class="sub">${esc(T("data_sub"))}</p>
      <div class="toolbar">
        <label>${esc(T("table"))}<select id="tableSelect">${tables.map((x) => `<option value="${x}">${x.toUpperCase()} – ${esc(db.tableTitle(x, state.lang))}</option>`).join("")}</select></label>
        <button class="btn primary" id="csvBtn" type="button">⬇ ${esc(T("download_csv"))}</button>
        <a class="btn" href="${esc(xlsxUrl)}" download>⬇ ${esc(T("download_xlsx"))}</a>
      </div>
      <div class="table-wrap"><table class="data"><thead>${head}</thead><tbody>${body}</tbody></table></div>
      ${rows.some((r) => r.unit_name_reported && r.unit_name_reported.trim() !== (r.unit_name || "").trim()) ? `<p class="foot">${esc(T("reported_hint"))}</p>` : ""}
      ${qualityNotes({ tables: [t], yFrom: state.year, yTo: state.year })}
    </section>`;
    if (PKP().unitCodes.size) html += `<section class="card mt"><h3>${esc(T("x_title"))}</h3><p class="sub">${esc(T("x_sub"))}</p><div class="toolbar">${provXlsxButton()}</div></section>`;
    html += card(T("notes_title"), "", `<ul>${T("notes").map((n) => `<li>${esc(n)}</li>`).join("")}</ul>`, "mt");
    $("#view").innerHTML = html;
    bindProvXlsx();
    $("#tableSelect").value = t;
    $("#tableSelect").onchange = (e) => { state.table = e.target.value; render(); };
    $("#csvBtn").onclick = () => {
      const all = ["year", "unit_id", "unit_name", "unit_name_reported", "row_type", "parent_unit_id", "region", ...cols, "derived"];
      const q = (v) => (v == null ? "" : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
      const csv = [all.join(","), ...rows.map((r) => all.map((c) => q(r[c])).join(","))].join("\n");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
      a.download = `praktik_${t}_${state.year}.csv`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };
  }

  /* ---------- Main render ---------- */
  const RENDER = { summary: renderSummary, generation: renderGeneration, network: renderNetwork, analysis: renderAnalysis, data: renderData };
  /* Tab tambahan sektor Ketenagalistrikan (PK.registerElecTab): tampil hanya jika available(). Saat ini tidak dipakai. */
  const ELEC_EXTRA = [];
  const elecTabs = () => {
    const tabs = ELEC_TABS.slice();
    for (const x of ELEC_EXTRA) if (x.available()) tabs.splice(tabs.findIndex((t) => t[0] === "data"), 0, [x.key, x.label]);
    return tabs;
  };
  const tabsOf = (sector) => (sector === "listrik" ? elecTabs() : MODULES[sector] ? MODULES[sector].tabs : []);
  function buildTabs() {
    $("#tabs").innerHTML = tabsOf(state.sector).map(([k, label]) =>
      `<button role="tab" data-tab="${k}" aria-selected="${k === state.tab}" data-i18n="${label}">${esc(T(label))}</button>`).join("");
    document.querySelectorAll("#tabs button").forEach((b) => (b.onclick = () => { state.tab = b.dataset.tab; render(); }));
  }
  function render() {
    const tabs = tabsOf(state.sector).map((t) => t[0]);
    if (!tabs.includes(state.tab)) state.tab = tabs[0];
    if (db || state.sector !== "listrik") {
      const ys = sectorYears();
      if (ys.length && !ys.includes(state.year)) state.year = ys.filter((y) => y <= state.year).pop() ?? ys[ys.length - 1];
      const sel = $("#yearSelect");
      if (sel && [...sel.options].map((o) => o.value).join() !== ys.slice().reverse().join()) fillFilters();
    }
    destroyCharts();
    document.querySelectorAll("#tabs button").forEach((b) => b.setAttribute("aria-selected", b.dataset.tab === state.tab));
    const extra = state.sector === "listrik" && ELEC_EXTRA.find((x) => x.key === state.tab);
    $(".filters").style.display = extra ? "none" : "";   // tab tambahan memakai pilihan sendiri
    if (extra) extra.render();
    else if (state.sector === "listrik") RENDER[state.tab]();
    else MODULES[state.sector].render(state.tab);
    writeHash();
  }

  function showBanner(kind, msg, details) {
    const d = details && details.length
      ? `<details><summary>${esc(msg)}</summary><ul>${details.slice(0, 50).map((x) => `<li>${esc(x)}</li>`).join("")}</ul></details>`
      : esc(msg);
    $("#banners").insertAdjacentHTML("beforeend", `<div class="banner ${kind}">${d}</div>`);
  }

  /* ---------- Sektor ---------- */
  const problemsShown = new Set();
  async function ensureLoaded(sector) {
    if (sector === "listrik") {
      if (!db) db = await window.PraktikData.loadFromServer();
      const extraProblems = [];
      if (window.PKP && !window.PKP.loaded) {
        try { extraProblems.push(...(await window.PKP.load())); } catch (e) { window.PKP.loaded = true; extraProblems.push(e.message); }
        addProvinceAliases();
      }
      for (const x of ELEC_EXTRA) if (!x.loaded) { x.loaded = true; try { extraProblems.push(...((await x.load()) || [])); } catch (e) { extraProblems.push(e.message); } }
      return db.problems.concat(extraProblems);
    }
    const m = MODULES[sector];
    if (!m) throw new Error("sector " + sector);
    if (!m.data) {
      const raw = await window.PraktikData.loadEdition(SECTORS.find((x) => x.key === sector));
      m.data = m.prepare(raw);
      m.data.problems = raw.problems;
      m.data.url = raw.url;
      m.data.edition = raw.edition;
    }
    return m.data.problems;
  }
  async function openSector(sector, keepState) {
    state.sector = sector;
    if (!keepState) { state.tab = tabsOf(sector)[0][0]; state.year = null; state.params = {}; }
    $("#banners").innerHTML = "";
    destroyCharts();
    $("#view").hidden = true;
    $("#loader").hidden = false;
    buildTabs();
    applyStaticText();
    $("#yearSelect").disabled = true;
    let problems;
    try {
      problems = await ensureLoaded(sector);
    } catch (e) {
      $("#loader").hidden = true;
      if (location.protocol === "file:") showBanner("error", T("err_file"));
      else showBanner("error", e.message === "NO_DATA" ? T("err_nodata") : T("err_generic") + " " + e.message);
      return;
    }
    if (state.sector !== sector) return; // pengguna sudah pindah sektor lagi
    if (problems.length) showBanner("warn", T("warn_problems"), problems);
    const ys = sectorYears();
    /* Tahun awal: tahun data utama terbaru (untuk listrik: tahun Statistik PLN terbaru, bukan tahun target data provinsi). */
    if (!ys.includes(state.year)) state.year = sector === "listrik" ? db.years[db.years.length - 1] : ys[ys.length - 1];
    if (sector === "listrik" && !db.units.has(state.unit)) state.unit = NATIONAL;
    applyStaticText();
    fillFilters();
    buildTabs();   // tab tambahan (mis. Provinsi) baru diketahui setelah data dimuat
    $("#loader").hidden = true;
    $("#view").hidden = false;
    render();
  }

  /* ---------- Init ---------- */
  async function init() {
    readHash();
    try { const saved = localStorage.getItem("praktik_lang"); if (saved && !location.hash.includes("lang=")) state.lang = saved; } catch {}
    if (!window.I18N[state.lang]) state.lang = "id";
    $("#sectorNav").innerHTML = SECTORS.map((x) => `<button type="button" data-sector="${x.key}" aria-pressed="false">${esc(L(x))}</button>`).join("");
    document.querySelectorAll("#sectorNav button").forEach((b) => (b.onclick = () => { if (b.dataset.sector !== state.sector) openSector(b.dataset.sector); }));
    document.querySelectorAll(".lang-toggle button").forEach((b) => (b.onclick = () => {
      state.lang = b.dataset.lang;
      try { localStorage.setItem("praktik_lang", state.lang); } catch {}
      applyStaticText();
      buildTabs();
      if (!$("#view").hidden) { fillFilters(); render(); }
    }));
    $("#unitSelect").onchange = (e) => { state.unit = e.target.value; render(); };
    $("#yearSelect").onchange = (e) => { state.year = Number(e.target.value); fillFilters(); render(); };
    await openSector(state.sector, true);
  }

  /* Dipakai modul sektor (assets/js/sektor-*.js). */
  window.PK = {
    state, T, L, esc, fmt, fmtAuto, fmtTick, $, card, chartBox, empty, makeChart, COLORS, numTicks, logTicks, gridless,
    render, showBanner, nationalLinePlugin, yearRange,
    registerSector(key, mod) { MODULES[key] = mod; },
    registerElecTab(tab) { ELEC_EXTRA.push(tab); },
  };
  document.addEventListener("DOMContentLoaded", init);
})();
