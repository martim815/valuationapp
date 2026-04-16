import { useState, useMemo, useCallback } from "react";
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, ReferenceLine, CartesianGrid } from "recharts";

const fmt = (n, d = 2) => isFinite(n) && !isNaN(n) ? n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }) : "—";
const fmtPct = (n, d = 1) => isFinite(n) ? `${(n * 100).toFixed(d)}%` : "—";
const fmtUsd = (n) => isFinite(n) && n !== 0 ? `$${fmt(n)}` : "—";

const BASE_YEAR = new Date().getFullYear();
const YEARS = [0, 1, 2, 3, 4].map(i => BASE_YEAR + i);

const emptyRows = () => YEARS.map((yr, i) => ({
  year: yr,
  revenueGrowth: i === 0 ? null : 0,
  netMargin: 0,
  shareChange: i === 0 ? null : 0,
  peLow: 0,
  peHigh: 0,
}));

const C = {
  bg: "#060d18", panel: "#091525", border: "#122038", border2: "#1e3050",
  text: "#c8dff5", muted: "#4a6a8a", accent: "#3d7fff", teal: "#2dd4bf",
  amber: "#f59e0b", green: "#4ade80", input: "#a8d4ff", dim: "#071220",
};

function EditCell({ value, onChange, pct = false, color = C.input, disabled = false }) {
  const [editing, setEditing] = useState(false);
  const [raw, setRaw] = useState("");
  const displayed = pct ? (value * 100).toFixed(1) : Number(value).toFixed(1);

  if (disabled) return <span style={{ fontFamily: "monospace", fontSize: 12, color: "#1e3050" }}>—</span>;

  if (editing) return (
    <input autoFocus type="number" step={pct ? 0.1 : 0.5} value={raw}
      onChange={e => setRaw(e.target.value)}
      onBlur={() => { const n = parseFloat(raw); if (!isNaN(n)) onChange(pct ? n / 100 : n); setEditing(false); }}
      onKeyDown={e => { if (e.key === "Enter" || e.key === "Tab") e.target.blur(); if (e.key === "Escape") setEditing(false); }}
      style={{ width: 60, textAlign: "right", background: "#0a1e38", border: `1px solid ${C.accent}`, color: "#e8f4ff", fontFamily: "monospace", fontSize: 12, fontWeight: 600, padding: "2px 5px", borderRadius: 3, outline: "none", WebkitAppearance: "none", MozAppearance: "textfield" }}
    />
  );

  return (
    <div onClick={() => { setRaw(displayed); setEditing(true); }}
      style={{ fontFamily: "monospace", fontSize: 12, fontWeight: 600, color, cursor: "text", padding: "2px 5px", borderRadius: 3, border: "1px solid transparent", display: "inline-flex", alignItems: "center", gap: 3, userSelect: "none" }}
      onMouseEnter={e => { e.currentTarget.style.borderColor = "#1e3a5f"; e.currentTarget.style.background = "#0a1929"; }}
      onMouseLeave={e => { e.currentTarget.style.borderColor = "transparent"; e.currentTarget.style.background = "transparent"; }}
    >
      {displayed}{pct ? "%" : ""}
      <span style={{ fontSize: 8, color: "#2a4060" }}>✎</span>
    </div>
  );
}

const TIP = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background: C.dim, border: `1px solid ${C.border2}`, padding: "8px 12px", borderRadius: 5, fontFamily: "monospace", fontSize: 11 }}>
      <div style={{ color: C.muted, marginBottom: 4 }}>{label}</div>
      {payload.map((p, i) => <div key={i} style={{ color: p.color }}>{p.name}: {fmtUsd(p.value)}</div>)}
    </div>
  );
};

function RefTag({ label, value }) {
  return (
    <div style={{ background: "#071d35", border: `1px solid #1a3555`, borderRadius: 4, padding: "6px 12px", display: "flex", flexDirection: "column", gap: 2 }}>
      <span style={{ fontSize: 9, letterSpacing: "0.12em", textTransform: "uppercase", color: C.muted }}>{label}</span>
      <span style={{ fontFamily: "monospace", fontSize: 14, fontWeight: 700, color: C.teal }}>{value}</span>
    </div>
  );
}

export default function App() {
  const [ticker, setTicker] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [company, setCompany] = useState(null);
  const [refData, setRefData] = useState(null); // imported reference margins

  const [baseRevenue, setBaseRevenue] = useState(0);
  const [baseShares, setBaseShares] = useState(0);
  const [spotPrice, setSpotPrice] = useState(0);
  const [targetCagr, setTargetCagr] = useState(0.15);
  const [rows, setRows] = useState(emptyRows);

  const updateRow = useCallback((idx, field, val) => {
    setRows(prev => prev.map((r, i) => i === idx ? { ...r, [field]: val } : r));
  }, []);

  async function fetchData() {
    if (!ticker.trim()) return;
    setLoading(true); setError(null); setCompany(null); setRefData(null);
    try {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "claude-sonnet-4-20250514", max_tokens: 1000,
          tools: [{ type: "web_search_20250305", name: "web_search" }],
          messages: [{ role: "user", content: `Current financial data for ticker "${ticker.trim().toUpperCase()}". Reply ONLY with raw JSON (no markdown). IMPORTANT: all margin and growth values must be decimals between -1 and 1 (e.g. 25% = 0.25, NOT 25). PE multiples are plain numbers (e.g. 22.5):\n{"name":"string","ticker":"string","revenue_billions":number,"net_margin":number,"gross_margin":number,"operating_margin":number,"shares_outstanding_billions":number,"current_price":number,"revenue_growth_estimate":number,"pe_low":number,"pe_high":number}` }],
        }),
      });
      if (!res.ok) throw new Error();
      const data = await res.json();
      const text = data.content.filter(c => c.type === "text").map(c => c.text).join("");
      const s = text.indexOf("{"), e = text.lastIndexOf("}");
      const j = JSON.parse(text.slice(s, e + 1));

      setCompany({ name: j.name, ticker: j.ticker });
      setBaseRevenue(+j.revenue_billions || 0);
      setBaseShares(+j.shares_outstanding_billions || 0);
      setSpotPrice(+j.current_price || 0);
      // Normalize: if value > 1 it was returned as percentage (e.g. 25 instead of 0.25)
      const norm = v => { const n = +v || 0; return Math.abs(n) > 1 ? n / 100 : n; };
      setRefData({
        netMargin: norm(j.net_margin),
        grossMargin: norm(j.gross_margin),
        operatingMargin: norm(j.operating_margin),
        revenueGrowth: norm(j.revenue_growth_estimate),
        peLow: +j.pe_low || 0,
        peHigh: +j.pe_high || 0,
      });
      // reset rows to 0 defaults - user must fill in their own forecasts
      setRows(emptyRows());
    } catch { setError("Ticker não encontrado. Verifica o símbolo."); }
    finally { setLoading(false); }
  }

  const projection = useMemo(() => {
    let prevRev = baseRevenue, prevShr = baseShares;
    return rows.map((r, i) => {
      const revenue = i === 0 ? baseRevenue : prevRev * (1 + r.revenueGrowth);
      const shares = i === 0 ? baseShares : prevShr * (1 + r.shareChange);
      const ni = revenue * r.netMargin;
      const eps = shares > 0 ? ni / shares : 0;
      const result = { year: r.year, revenue, shares, ni, eps, lo: eps * r.peLow, hi: eps * r.peHigh };
      prevRev = revenue; prevShr = shares;
      return result;
    });
  }, [rows, baseRevenue, baseShares]);

  const last = projection[4];
  const cagrLo = spotPrice > 0 && last?.lo > 0 ? Math.pow(last.lo / spotPrice, 0.25) - 1 : null;
  const cagrHi = spotPrice > 0 && last?.hi > 0 ? Math.pow(last.hi / spotPrice, 0.25) - 1 : null;
  const entryLo = last?.lo > 0 ? last.lo / Math.pow(1 + targetCagr, 4) : null;
  const entryHi = last?.hi > 0 ? last.hi / Math.pow(1 + targetCagr, 4) : null;
  const chartData = projection.map(p => ({ year: String(p.year), High: +p.hi.toFixed(2), Low: +p.lo.toFixed(2) }));

  const thS = (align = "right", col) => ({
    fontSize: 9, letterSpacing: "0.12em", textTransform: "uppercase",
    color: col || C.muted, padding: "9px 8px", textAlign: align, fontWeight: 500,
    borderBottom: `1px solid ${C.border2}`, background: C.dim, whiteSpace: "nowrap",
  });
  const tdS = (extra = {}) => ({
    padding: "0 8px", height: 40, borderBottom: `1px solid ${C.border}`,
    verticalAlign: "middle", fontFamily: "monospace", fontSize: 12,
    color: C.text, textAlign: "right", ...extra,
  });

  return (
    <div style={{ background: C.bg, minHeight: "100vh", color: C.text, fontFamily: "system-ui,-apple-system,sans-serif", fontSize: 13 }}>

      {/* HEADER */}
      <div style={{ background: C.dim, borderBottom: `1px solid ${C.border}` }}>
        <div style={{ maxWidth: 1280, margin: "0 auto", padding: "22px 24px 20px" }}>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
          <div>
            <div style={{ fontSize: 9, letterSpacing: "0.2em", textTransform: "uppercase", color: C.accent, marginBottom: 6 }}>Forward PE · Equity Valuation</div>
            <div style={{ fontSize: 28, fontWeight: 800, color: "#e8f4ff", lineHeight: 1, letterSpacing: "-0.02em" }}>
              Intrinsic <span style={{ color: C.accent }}>Value</span><span style={{ color: C.teal }}>.</span>
            </div>
          </div>
          {/* search + yt */}
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <a href="https://www.youtube.com/@martim.pires0" target="_blank" rel="noopener noreferrer"
              style={{ display: "flex", alignItems: "center", gap: 7, background: "rgba(248,113,113,0.1)", border: "1px solid rgba(248,113,113,0.25)", borderRadius: 4, padding: "9px 14px", color: "#f4b0b0", textDecoration: "none", fontSize: 11, fontWeight: 700, letterSpacing: "0.06em", whiteSpace: "nowrap" }}
              onMouseEnter={e => { e.currentTarget.style.background = "rgba(248,113,113,0.18)"; e.currentTarget.style.color = "#f87171"; }}
              onMouseLeave={e => { e.currentTarget.style.background = "rgba(248,113,113,0.1)"; e.currentTarget.style.color = "#f4b0b0"; }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="#f87171"><path d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.5 12 3.5 12 3.5s-7.5 0-9.4.6A3 3 0 0 0 .5 6.2 31 31 0 0 0 0 12a31 31 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.6 9.4.6 9.4.6s7.5 0 9.4-.6a3 3 0 0 0 2.1-2.1A31 31 0 0 0 24 12a31 31 0 0 0-.5-5.8zM9.7 15.5V8.5l6.3 3.5-6.3 3.5z"/></svg>
              @martim.pires0
            </a>
            <input
              style={{ width: 200, background: "#0d1929", border: `1.5px solid ${C.border2}`, color: "#e8f4ff", fontFamily: "monospace", fontSize: 14, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", padding: "9px 12px", outline: "none", borderRadius: 4 }}
              placeholder="AAPL, NVDA…"
              value={ticker} onChange={e => setTicker(e.target.value)}
              onKeyDown={e => e.key === "Enter" && fetchData()}
              onFocus={e => e.target.style.borderColor = C.accent}
              onBlur={e => e.target.style.borderColor = C.border2}
            />
            <button onClick={fetchData} disabled={loading || !ticker.trim()}
              style={{ background: C.accent, color: "#fff", fontWeight: 700, fontSize: 11, letterSpacing: "0.08em", border: "none", padding: "9px 18px", borderRadius: 4, cursor: "pointer", opacity: loading || !ticker.trim() ? 0.45 : 1, whiteSpace: "nowrap" }}>
              {loading ? "…" : "IMPORTAR"}
            </button>
          </div>
        </div>
        {error && <div style={{ fontSize: 11, color: "#f87171", marginTop: 8, padding: "7px 10px", background: "#1a0a0a", border: "1px solid #3a1515", borderRadius: 4 }}>{error}</div>}

        {/* company + reference margins */}
        {company && (
          <div style={{ marginTop: 14, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, background: "#0d1929", border: `1px solid ${C.border2}`, borderLeft: `3px solid ${C.accent}`, padding: "8px 12px", borderRadius: "0 4px 4px 0" }}>
              <span style={{ fontWeight: 700, color: "#e8f4ff", fontSize: 14 }}>{company.name}</span>
              <span style={{ fontSize: 10, color: C.accent, background: "rgba(61,127,255,0.12)", padding: "2px 7px", borderRadius: 3 }}>{company.ticker}</span>
              <span style={{ fontSize: 13, color: C.teal, fontFamily: "monospace", fontWeight: 700 }}>{fmtUsd(spotPrice)}</span>
            </div>
            {refData && <>
              <div style={{ fontSize: 9, letterSpacing: "0.14em", textTransform: "uppercase", color: C.muted }}>Margens atuais →</div>
              <RefTag label="Gross Margin" value={fmtPct(refData.grossMargin)} />
              <RefTag label="Op. Margin" value={fmtPct(refData.operatingMargin)} />
              <RefTag label="Net Margin" value={fmtPct(refData.netMargin)} />
              <RefTag label="Rev. Growth" value={fmtPct(refData.revenueGrowth)} />
              <RefTag label="PE Low / High" value={`${refData.peLow}x / ${refData.peHigh}x`} />
            </>}
          </div>
        )}
      </div>

        </div>
      {/* BODY */}
      <div style={{ background: C.bg }}>
      <div style={{ maxWidth: 1280, margin: "0 auto", padding: "20px 24px", display: "flex", flexDirection: "column", gap: 20 }}>

        {/* BASE YEAR + TARGET */}
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          {[["Revenue base ($B)", baseRevenue, setBaseRevenue, 0.1], ["Shares Out ($B)", baseShares, setBaseShares, 0.01], ["Preço Atual ($)", spotPrice, setSpotPrice, 0.5]].map(([label, val, set, step]) => (
            <div key={label} style={{ background: C.panel, border: `1px solid ${C.border}`, borderRadius: 5, padding: "10px 14px", flex: "1 1 140px" }}>
              <div style={{ fontSize: 9, letterSpacing: "0.12em", textTransform: "uppercase", color: C.muted, marginBottom: 6 }}>{label}</div>
              <input type="number" step={step} value={Number(val).toFixed(2)}
                onChange={e => { const n = parseFloat(e.target.value); if (!isNaN(n)) set(n); }}
                style={{ width: "100%", background: "#0d1929", border: `1px solid ${C.border2}`, color: "#c8dff5", fontFamily: "monospace", fontSize: 16, fontWeight: 700, padding: "6px 8px", outline: "none", borderRadius: 3, textAlign: "right", WebkitAppearance: "none", MozAppearance: "textfield", boxSizing: "border-box" }}
              />
            </div>
          ))}
          {/* target cagr inline */}
          <div style={{ background: C.panel, border: `1px solid ${C.border}`, borderTop: `2px solid ${C.amber}`, borderRadius: 5, padding: "10px 14px", flex: "1 1 180px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <span style={{ fontSize: 9, letterSpacing: "0.12em", textTransform: "uppercase", color: C.muted }}>Target CAGR</span>
              <span style={{ fontFamily: "monospace", fontSize: 18, fontWeight: 800, color: C.amber }}>{fmtPct(targetCagr, 0)}</span>
            </div>
            <input type="range" min={0.05} max={0.30} step={0.01} value={targetCagr}
              onChange={e => setTargetCagr(+e.target.value)} style={{ width: "100%", accentColor: C.amber }} />
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: C.muted, marginTop: 3 }}>
              <span>5%</span><span>30%</span>
            </div>
          </div>
        </div>

        {/* PROJECTION TABLE */}
        <div>
          <div style={{ fontSize: 9, letterSpacing: "0.18em", textTransform: "uppercase", color: C.accent, marginBottom: 10, paddingBottom: 6, borderBottom: `1px solid ${C.border}`, display: "flex", gap: 10, alignItems: "center" }}>
            <span>Projeção 5 Anos</span>
            <span style={{ color: C.muted, fontSize: 10, textTransform: "none", letterSpacing: 0 }}>campos <span style={{ color: C.input }}>azul claro</span> = editáveis por ano</span>
          </div>
          <div style={{ background: C.panel, border: `1px solid ${C.border}`, borderRadius: 5, overflow: "hidden" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed" }}>
              <colgroup>
                <col style={{ width: "7%" }} />   {/* Year */}
                <col style={{ width: "9%" }} />   {/* Rev Growth */}
                <col style={{ width: "9%" }} />   {/* Net Margin */}
                <col style={{ width: "9%" }} />   {/* Share Chg */}
                <col style={{ width: "7%" }} />   {/* PE Low */}
                <col style={{ width: "7%" }} />   {/* PE High */}
                <col style={{ width: "10.5%" }} />{/* Revenue */}
                <col style={{ width: "10.5%" }} />{/* Net Inc */}
                <col style={{ width: "9%" }} />   {/* Shares */}
                <col style={{ width: "8%" }} />   {/* EPS */}
                <col style={{ width: "7%" }} />   {/* P. Low */}
                <col style={{ width: "7%" }} />   {/* P. High */}
              </colgroup>
              <thead>
                <tr>
                  <th style={thS("left")}>Ano</th>
                  <th style={thS("right", C.input)}>Rev. Grw.</th>
                  <th style={thS("right", C.input)}>Net Mg.</th>
                  <th style={thS("right", C.input)}>Shr. Chg.</th>
                  <th style={thS("right", C.input)}>PE Low</th>
                  <th style={thS("right", C.input)}>PE High</th>
                  <th style={thS("right")}>Revenue</th>
                  <th style={thS("right")}>Net Inc.</th>
                  <th style={thS("right")}>Shares</th>
                  <th style={thS("right")}>EPS</th>
                  <th style={thS("right", C.teal)}>Pr. Low</th>
                  <th style={thS("right", "#5a9fff")}>Pr. High</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => {
                  const p = projection[i];
                  return (
                    <tr key={r.year} style={{ background: i % 2 === 0 ? "transparent" : "rgba(255,255,255,0.015)" }}>
                      <td style={tdS({ textAlign: "left", color: "#e8f4ff", fontWeight: 700, fontSize: 13 })}>
                        {r.year}{i === 0 && <span style={{ fontSize: 8, color: C.accent, marginLeft: 4 }}>BASE</span>}
                      </td>
                      <td style={tdS()}><EditCell value={r.revenueGrowth ?? 0} onChange={v => updateRow(i, "revenueGrowth", v)} pct disabled={i === 0} /></td>
                      <td style={tdS()}><EditCell value={r.netMargin} onChange={v => updateRow(i, "netMargin", v)} pct /></td>
                      <td style={tdS()}><EditCell value={r.shareChange ?? 0} onChange={v => updateRow(i, "shareChange", v)} pct disabled={i === 0} /></td>
                      <td style={tdS()}><EditCell value={r.peLow} onChange={v => updateRow(i, "peLow", v)} /></td>
                      <td style={tdS()}><EditCell value={r.peHigh} onChange={v => updateRow(i, "peHigh", v)} /></td>
                      <td style={tdS()}>{fmt(p.revenue)}</td>
                      <td style={tdS()}>{fmt(p.ni)}</td>
                      <td style={tdS()}>{fmt(p.shares, 3)}</td>
                      <td style={tdS()}>{fmt(p.eps)}</td>
                      <td style={tdS({ color: C.teal, fontWeight: 700 })}>{fmtUsd(p.lo)}</td>
                      <td style={tdS({ color: "#5a9fff", fontWeight: 700 })}>{fmtUsd(p.hi)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* CHART + RESULTS side by side */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 340px", gap: 16 }}>

          {/* chart */}
          <div style={{ background: C.panel, border: `1px solid ${C.border}`, borderRadius: 5, padding: "16px 12px 10px" }}>
            <div style={{ fontSize: 9, letterSpacing: "0.18em", textTransform: "uppercase", color: C.muted, marginBottom: 10 }}>Price Fan</div>
            <div style={{ height: 200 }}>
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 4, right: 16, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="gHi" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#3d7fff" stopOpacity={0.3} /><stop offset="100%" stopColor="#3d7fff" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="gLo" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#2dd4bf" stopOpacity={0.25} /><stop offset="100%" stopColor="#2dd4bf" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="#0e1e30" vertical={false} />
                  <XAxis dataKey="year" stroke="#3a5470" tick={{ fontFamily: "monospace", fontSize: 10, fill: "#4a6a8a" }} tickLine={false} axisLine={false} />
                  <YAxis stroke="#3a5470" tick={{ fontFamily: "monospace", fontSize: 10, fill: "#4a6a8a" }} tickLine={false} axisLine={false} tickFormatter={v => `$${v}`} width={52} />
                  <Tooltip content={<TIP />} />
                  <Area type="monotone" dataKey="High" stroke="#3d7fff" strokeWidth={2} fill="url(#gHi)" dot={{ fill: "#3d7fff", r: 3, strokeWidth: 0 }} />
                  <Area type="monotone" dataKey="Low" stroke="#2dd4bf" strokeWidth={2} fill="url(#gLo)" dot={{ fill: "#2dd4bf", r: 3, strokeWidth: 0 }} />
                  {spotPrice > 0 && (
                    <ReferenceLine y={spotPrice} stroke={C.amber} strokeDasharray="4 4"
                      label={{ value: `Spot $${spotPrice}`, position: "insideTopRight", fill: C.amber, fontFamily: "monospace", fontSize: 10 }} />
                  )}
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* results stacked */}
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ background: C.panel, border: `1px solid ${C.border}`, borderTop: `2px solid ${cagrLo !== null && cagrLo >= targetCagr ? C.green : C.accent}`, borderRadius: 5, padding: "14px 16px", flex: 1 }}>
              <div style={{ fontSize: 9, letterSpacing: "0.14em", textTransform: "uppercase", color: C.muted, marginBottom: 10 }}>CAGR Esperado · 4 anos</div>
              <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
                <span style={{ fontSize: 28, fontWeight: 800, lineHeight: 1, color: cagrLo !== null && cagrLo >= targetCagr ? C.green : "#7a9fbc" }}>
                  {cagrLo !== null ? fmtPct(cagrLo) : "—"}
                </span>
                <span style={{ color: "#1e3050", fontSize: 16 }}>—</span>
                <span style={{ fontSize: 28, fontWeight: 800, lineHeight: 1, color: cagrHi !== null && cagrHi >= targetCagr ? C.green : C.accent }}>
                  {cagrHi !== null ? fmtPct(cagrHi) : "—"}
                </span>
              </div>
              <div style={{ fontSize: 10, color: C.muted, marginTop: 6 }}>target {fmtPct(targetCagr, 0)} · spot {fmtUsd(spotPrice)}</div>
            </div>

            <div style={{ background: C.panel, border: `1px solid ${C.border}`, borderTop: `2px solid ${C.teal}`, borderRadius: 5, padding: "14px 16px", flex: 1 }}>
              <div style={{ fontSize: 9, letterSpacing: "0.14em", textTransform: "uppercase", color: C.muted, marginBottom: 10 }}>Entry Price @ Target CAGR</div>
              <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
                <span style={{ fontSize: 28, fontWeight: 800, lineHeight: 1, color: C.teal }}>{entryLo ? fmtUsd(entryLo) : "—"}</span>
                <span style={{ color: "#1e3050", fontSize: 16 }}>—</span>
                <span style={{ fontSize: 28, fontWeight: 800, lineHeight: 1, color: "#5a9fff" }}>{entryHi ? fmtUsd(entryHi) : "—"}</span>
              </div>
              <div style={{ fontSize: 10, color: C.muted, marginTop: 6 }}>comprar abaixo para {fmtPct(targetCagr, 0)}/ano</div>
            </div>
          </div>
        </div>

        <div style={{ borderTop: `1px solid ${C.border}`, paddingTop: 10, fontSize: 9, color: "#1e3050", letterSpacing: "0.06em", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
          <span>NOT INVESTMENT ADVICE · Dados importados via web search em tempo real · Verifica sempre as assunções de forma independente</span>
          <a href="https://www.youtube.com/@martim.pires0" target="_blank" rel="noopener noreferrer"
            style={{ display: "flex", alignItems: "center", gap: 6, color: "#c8dff5", textDecoration: "none", fontSize: 10, fontWeight: 600, letterSpacing: "0.06em", opacity: 0.6 }}
            onMouseEnter={e => e.currentTarget.style.opacity = 1}
            onMouseLeave={e => e.currentTarget.style.opacity = 0.6}
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="#f87171"><path d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.5 12 3.5 12 3.5s-7.5 0-9.4.6A3 3 0 0 0 .5 6.2 31 31 0 0 0 0 12a31 31 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.6 9.4.6 9.4.6s7.5 0 9.4-.6a3 3 0 0 0 2.1-2.1A31 31 0 0 0 24 12a31 31 0 0 0-.5-5.8zM9.7 15.5V8.5l6.3 3.5-6.3 3.5z"/></svg>
            @martim.pires0
          </a>
        </div>
      </div>
      </div>
    </div>
  );
}
