/**
 * Burnett Street Weather Station — Vintage Rainfall Ledger Card
 * -----------------------------------------------------------
 * A hand-ruled ledger of monthly rainfall: one row per month, one column
 * per year, with the long-term average alongside. Months a good deal
 * wetter or drier than average are tinted so the pattern shows at a glance.
 * The current year is picked out, and the month in progress is filled in
 * live (in italics) until it is saved to the archive at month end.
 *
 * This card only DISPLAYS the archive — it reads the attributes of an
 * archive sensor. See docs/rainfall-ledger.md for the archive setup.
 * Milestone: v0.6 "Downpour"
 *
 * Config example:
 * type: custom:burnett-vintage-rainfall-ledger
 * archive_entity: sensor.rain_archive          # attributes: monthly, monthly_average
 * month_entity: sensor.rain_this_month         # optional — fills the month in progress
 * year_entity: sensor.rain_year_to_date        # optional — "year to date" line
 * name: Burnett Street
 * subtitle: Weather Station
 * established: "2026"
 * theme: classic_oak       # or "observatory"
 * years_shown: 5           # most recent years to show (default 5)
 * unit: mm
 * footnote: "Rain data before July 2026 obtained from West Crichie Farm."   # optional
 *
 * The archive sensor's attributes:
 *   monthly:          { "2025": [12 numbers or null], "2026": [...], ... }
 *   monthly_average:  [12 numbers]   (optional — worked out from the years if absent)
 */

class BurnettVintageRainfallLedger extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._signature = null;
  }

  static MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  setConfig(config) {
    if (!config.archive_entity) {
      throw new Error("archive_entity is required (for example sensor.rain_archive)");
    }
    this._config = {
      theme: "classic_oak",
      name: "Burnett Street",
      subtitle: "Weather Station",
      established: "2026",
      years_shown: 5,
      unit: "mm",
      wet_threshold: 25, // % above average that counts as a wet month
      dry_threshold: 25, // % below average that counts as a dry month
      ...config,
    };
    this._signature = null;
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    this._update();
  }

  // ---------- data ----------

  _num(v) {
    if (v === null || v === undefined || v === "") return null;
    const n = typeof v === "number" ? v : parseFloat(v);
    return isNaN(n) ? null : n;
  }

  _stateNumber(entityId) {
    if (!entityId || !this._hass) return null;
    const st = this._hass.states[entityId];
    if (!st || st.state === "unknown" || st.state === "unavailable") return null;
    return this._num(st.state);
  }

  // Pulls everything the card needs out of hass into plain data, so the
  // table is only rebuilt when something it shows has actually changed.
  _collect() {
    const archive = this._hass && this._hass.states[this._config.archive_entity];
    const attrs = archive && archive.attributes ? archive.attributes : null;
    const monthlyRaw = attrs && attrs.monthly && typeof attrs.monthly === "object" ? attrs.monthly : null;
    if (!monthlyRaw) return { ok: false };

    const now = new Date();
    const thisYear = now.getFullYear();
    const thisMonth = now.getMonth(); // 0-11

    // Normalise every year to exactly twelve numbers-or-null.
    const monthly = {};
    for (const key of Object.keys(monthlyRaw)) {
      const arr = Array.isArray(monthlyRaw[key]) ? monthlyRaw[key] : [];
      monthly[key] = Array.from({ length: 12 }, (_, i) => this._num(arr[i]));
    }

    // Fill the month in progress from the live meter, if the archive
    // doesn't have it yet.
    const liveMonth = this._stateNumber(this._config.month_entity);
    const liveKey = String(thisYear);
    let liveCell = null;
    if (liveMonth !== null) {
      if (!monthly[liveKey]) monthly[liveKey] = Array(12).fill(null);
      if (monthly[liveKey][thisMonth] === null) {
        monthly[liveKey][thisMonth] = liveMonth;
        liveCell = { year: liveKey, month: thisMonth };
      }
    }

    const years = Object.keys(monthly).sort();
    const shown = years.slice(-Math.max(1, parseInt(this._config.years_shown, 10) || 5));

    // Average: use the archive's own figures (complete years) if it has
    // them, otherwise work it out from the complete years we can see.
    let average = Array.isArray(attrs.monthly_average) ? attrs.monthly_average.map((v) => this._num(v)) : null;
    if (!average || average.length !== 12 || average.every((v) => v === null)) {
      const complete = years.filter((y) => monthly[y].every((v) => v !== null) && String(y) !== liveKey);
      average = Array.from({ length: 12 }, (_, i) =>
        complete.length ? complete.reduce((s, y) => s + monthly[y][i], 0) / complete.length : null
      );
    }

    const yearToDate = this._stateNumber(this._config.year_entity);
    return { ok: true, shown, monthly, average, liveCell, thisYear: liveKey, yearToDate };
  }

  // ---------- formatting ----------

  _escape(text) {
    return String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  _fmt(v) {
    if (v === null || v === undefined) return "·";
    return (+v.toFixed(1)).toLocaleString("en-GB", { minimumFractionDigits: 0, maximumFractionDigits: 1 });
  }

  _tint(value, avg) {
    if (value === null || avg === null || avg <= 0) return "";
    const pct = (value / avg - 1) * 100;
    if (pct >= this._config.wet_threshold) return "wet";
    if (pct <= -this._config.dry_threshold) return "dry";
    return "";
  }

  // ---------- drawing ----------

  _update() {
    if (!this._config || !this._hass) return;
    const data = this._collect();
    const signature = JSON.stringify(data);
    if (signature === this._signature) return;
    this._signature = signature;

    const body = this.shadowRoot.querySelector("#body");
    const foot = this.shadowRoot.querySelector("#foot");
    const note = this.shadowRoot.querySelector("#note");
    if (!body || !foot || !note) return;

    if (!data.ok) {
      body.innerHTML = `<tr><td colspan="9" class="empty">Rain archive not available</td></tr>`;
      foot.innerHTML = "";
      note.textContent = "";
      return;
    }

    const { shown, monthly, average, liveCell, thisYear, yearToDate } = data;
    const cols = shown.length;

    // Header row (years + average)
    const head = this.shadowRoot.querySelector("#head");
    head.innerHTML =
      `<th></th>` +
      shown.map((y) => `<th class="${y === thisYear ? "now" : ""}">${y}</th>`).join("") +
      `<th class="avg">Avg</th>`;

    // Twelve month rows
    body.innerHTML = BurnettVintageRainfallLedger.MONTHS.map((m, i) => {
      const cells = shown
        .map((y) => {
          const v = monthly[y][i];
          const live = liveCell && liveCell.year === y && liveCell.month === i;
          const cls = [this._tint(v, average[i]), y === thisYear ? "now" : "", live ? "live" : "", v === null ? "blank" : ""]
            .filter(Boolean)
            .join(" ");
          return `<td class="${cls}">${this._fmt(v)}</td>`;
        })
        .join("");
      return `<tr><th scope="row">${m}</th>${cells}<td class="avg">${this._fmt(average[i])}</td></tr>`;
    }).join("");

    // Totals row. Years still in progress only sum the months recorded.
    const sumOf = (arr) => {
      const vals = arr.filter((v) => v !== null);
      return vals.length ? vals.reduce((s, v) => s + v, 0) : null;
    };
    const avgTotal = average.every((v) => v === null) ? null : sumOf(average);
    foot.innerHTML =
      `<th scope="row">Total</th>` +
      shown
        .map((y) => {
          const partial = monthly[y].some((v) => v === null);
          const cls = [y === thisYear ? "now" : "", partial ? "partial" : ""].filter(Boolean).join(" ");
          return `<td class="${cls}">${this._fmt(sumOf(monthly[y]))}${partial ? "*" : ""}</td>`;
        })
        .join("") +
      `<td class="avg">${this._fmt(avgTotal)}</td>`;

    // Footnote: year to date against the average year
    const unit = this._config.unit;
    const parts = [];
    if (yearToDate !== null) {
      let line = `${thisYear} to date: ${this._fmt(yearToDate)} ${unit}`;
      if (avgTotal) line += ` · ${Math.round((yearToDate / avgTotal) * 100)}% of an average year`;
      parts.push(line);
    }
    if (shown.some((y) => monthly[y].some((v) => v === null))) {
      parts.push("* year not yet complete");
    }
    if (liveCell) parts.push("italics: month in progress");
    if (this._config.footnote) parts.push(this._escape(this._config.footnote));
    note.innerHTML = parts.join("<br>");
  }

  _render() {
    const isDark = this._config.theme === "observatory";
    const page = isDark ? "#1b1f24" : "#f4ecd8";
    const rule = isDark ? "#4a4030" : "#c9b892";
    const rim = isDark ? "#8a7a4f" : "#b08d57";
    const text = isDark ? "#d8c99a" : "#3a2c1a";
    const headText = isDark ? "#e8dcb0" : "#5a4222";
    // Wet months: inked blue-grey wash. Dry months: sun-bleached straw.
    const wet = isDark ? "rgba(96, 140, 190, 0.28)" : "rgba(55, 105, 175, 0.30)";
    const dry = isDark ? "rgba(214, 170, 80, 0.20)" : "rgba(204, 160, 70, 0.26)";
    const nowCol = isDark ? "rgba(232, 220, 176, 0.07)" : "rgba(138, 31, 31, 0.05)";
    const nowRule = isDark ? "#c9a24b" : "#8a1f1f";

    this.shadowRoot.innerHTML = `
      <style>
        :host { display: block; }
        ha-card {
          display: block;
          background: ${isDark ? "#0f1216" : "#fffaf0"};
          border-radius: 16px;
          padding: 16px;
          font-family: Georgia, 'Times New Roman', serif;
          text-align: center;
          cursor: pointer;
          container-type: inline-size;
        }
        .plaque { color: ${text}; font-size: 1.1em; letter-spacing: 1px; margin-bottom: 4px; }
        .plaque .subtitle { font-size: 0.7em; opacity: 0.75; display: block; }
        .ledger {
          margin-top: 10px;
          border: 3px solid ${rim};
          border-radius: 6px;
          background: ${page};
          box-shadow: inset 0 0 0 1px ${isDark ? "#000" : "#fff"};
          overflow: hidden;
        }
        .ledger-title {
          font-style: italic;
          font-size: 0.85em;
          letter-spacing: 2px;
          text-transform: uppercase;
          color: ${headText};
          padding: 8px 0 4px;
          border-bottom: 1px solid ${rule};
        }
        table {
          width: 100%;
          border-collapse: collapse;
          font-size: 0.8em;
          font-variant-numeric: tabular-nums;
        }
        th, td { padding: 4px 3px; border-bottom: 1px solid ${rule}; color: ${text}; }
        thead th {
          color: ${headText};
          font-weight: normal;
          font-style: italic;
          border-bottom: 1px solid ${rim};
        }
        tbody th, tfoot th {
          text-align: left;
          padding-left: 10px;
          font-weight: normal;
          white-space: nowrap;
        }
        td { text-align: right; padding-right: 8px; }
        td.blank { opacity: 0.4; }
        td.wet { background: ${wet}; }
        td.dry { background: ${dry}; }
        td.live { font-style: italic; }
        th.now, td.now { box-shadow: inset 2px 0 0 ${nowRule}, inset -2px 0 0 ${nowRule}; background-color: ${nowCol}; }
        td.wet.now { background: linear-gradient(${wet}, ${wet}), ${nowCol}; }
        td.dry.now { background: linear-gradient(${dry}, ${dry}), ${nowCol}; }
        th.avg, td.avg {
          border-left: 1px solid ${rim};
          opacity: 0.85;
          font-style: italic;
        }
        tfoot th, tfoot td {
          border-top: 2px solid ${rim};
          border-bottom: none;
          color: ${headText};
          font-weight: bold;
        }
        tfoot td.partial { font-weight: normal; }
        tbody tr:last-child th, tbody tr:last-child td { border-bottom: none; }
        /* Narrow cards (phones, tight columns): tighten up so every column fits. */
        @container (max-width: 420px) {
          table { font-size: 0.72em; }
          th, td { padding: 4px 2px; }
          td { padding-right: 5px; }
          tbody th, tfoot th { padding-left: 6px; }
        }
        .empty { padding: 16px; opacity: 0.7; font-style: italic; text-align: center; }
        .note {
          margin-top: 8px;
          color: ${text};
          opacity: 0.75;
          font-size: 0.72em;
          font-style: italic;
          line-height: 1.5;
        }
        .key { margin-top: 6px; font-size: 0.68em; color: ${text}; opacity: 0.7; }
        .key span { display: inline-block; padding: 1px 7px; margin: 0 3px; border-radius: 3px; }
        .key .w { background: ${wet}; }
        .key .d { background: ${dry}; }
      </style>
      <ha-card>
        <div class="plaque">
          ${this._config.name}
          <span class="subtitle">${this._config.subtitle} · Est. ${this._config.established}</span>
        </div>
        <div class="ledger">
          <div class="ledger-title">Rainfall Ledger (${this._config.unit})</div>
          <table>
            <thead><tr id="head"></tr></thead>
            <tbody id="body"><tr><td colspan="9" class="empty">Loading…</td></tr></tbody>
            <tfoot><tr id="foot"></tr></tfoot>
          </table>
        </div>
        <div class="key">
          <span class="w">wetter than average</span><span class="d">drier than average</span>
        </div>
        <div class="note" id="note"></div>
      </ha-card>
    `;

    this.shadowRoot.querySelector("ha-card").addEventListener("click", () => {
      this.dispatchEvent(
        new CustomEvent("hass-more-info", {
          detail: { entityId: this._config.archive_entity },
          bubbles: true,
          composed: true,
        })
      );
    });

    this._signature = null;
    this._update();
  }

  getCardSize() {
    return 8;
  }
}

customElements.define("burnett-vintage-rainfall-ledger", BurnettVintageRainfallLedger);

window.customCards = window.customCards || [];
window.customCards.push({
  type: "burnett-vintage-rainfall-ledger",
  name: "Burnett Vintage Rainfall Ledger",
  description: "A ledger of monthly rainfall by year, with the average and this year's running total.",
});
