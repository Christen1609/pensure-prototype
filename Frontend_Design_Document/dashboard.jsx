// ============================================================================
// dashboard.jsx — Findings dashboard: summary strip + sortable/filterable table
// ============================================================================

function SummaryStrip({ findings, style, activeFilter, onFilter }) {
  const { SEVERITY_ORDER } = window.PensureData;
  const counts = useMemo(() => {
    const c = Object.fromEntries(SEVERITY_ORDER.map((s) => [s, 0]));
    findings.forEach((f) => { c[f.severity]++; });
    return c;
  }, [findings]);
  const open = findings.filter((f) => !f.false_positive).length;

  if (style === "inline") {
    return (
      <div className="flex items-center flex-wrap gap-x-6 gap-y-3 px-1">
        <div className="flex items-baseline gap-2">
          <span className="text-[28px] font-semibold tracking-tight text-[var(--fg)] tabular-nums">{open}</span>
          <span className="text-[13px] text-[var(--fg-soft)]">confirmed findings</span>
        </div>
        <div className="h-7 w-px" style={{ background: "var(--line)" }} />
        <div className="flex items-center gap-4 flex-wrap">
          {SEVERITY_ORDER.map((s) => {
            const sel = activeFilter.includes(s);
            return (
              <button key={s} onClick={() => onFilter(s)}
                className="flex items-center gap-2 transition-opacity"
                style={{ opacity: activeFilter.length === 0 || sel ? 1 : 0.4 }}>
                <span className="rounded-full" style={{ width: 9, height: 9, background: sevColor(s), boxShadow: `0 0 7px -1px ${sevColor(s)}` }} />
                <span className="font-mono text-[14px] tabular-nums text-[var(--fg)]">{counts[s]}</span>
                <span className="text-[12.5px] text-[var(--fg-soft)]">{SEV[s].label}</span>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // cards (default)
  return (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
      {SEVERITY_ORDER.map((s) => {
        const sel = activeFilter.includes(s);
        const c = sevColor(s);
        return (
          <button key={s} onClick={() => onFilter(s)}
            className="group relative text-left rounded-xl px-4 py-3.5 transition-all hover:-translate-y-0.5"
            style={{ background: "var(--surface-2)",
              border: `1px solid ${sel ? "color-mix(in oklch, " + c + " 55%, transparent)" : "var(--line)"}`,
              boxShadow: sel ? `0 0 0 1px color-mix(in oklch, ${c} 30%, transparent), 0 8px 22px -16px ${c}` : "none" }}>
            <span className="absolute left-0 top-3.5 bottom-3.5 w-[3px] rounded-full" style={{ background: c }} />
            <div className="flex items-baseline justify-between mb-1.5 pl-2.5">
              <span className="text-[28px] font-semibold tracking-tight tabular-nums text-[var(--fg)]">{counts[s]}</span>
              <span className="rounded-full" style={{ width: 8, height: 8, background: c, boxShadow: `0 0 8px -1px ${c}` }} />
            </div>
            <div className="text-[12.5px] font-medium uppercase tracking-wider pl-2.5" style={{ color: `color-mix(in oklch, ${c} 80%, var(--fg-soft))` }}>
              {SEV[s].label}
            </div>
          </button>
        );
      })}
    </div>
  );
}

function SortHeader({ label, col, sort, setSort, align = "left", width }) {
  const active = sort.col === col;
  return (
    <th style={{ width }} className={`text-${align} font-medium select-none`}>
      <button onClick={() => setSort((s) => ({ col, dir: s.col === col && s.dir === "desc" ? "asc" : "desc" }))}
        className={`group inline-flex items-center gap-1.5 text-[12px] uppercase tracking-wider transition-colors hover:text-[var(--fg)] ${active ? "text-[var(--fg)]" : "text-[var(--fg-faint)]"} ${align === "right" ? "flex-row-reverse" : ""}`}>
        {label}
        <span className="opacity-60 group-hover:opacity-100" style={{ opacity: active ? 1 : 0.35 }}>
          <Icon name={active ? (sort.dir === "desc" ? "arrowDown" : "arrowUp") : "sort"} size={12} />
        </span>
      </button>
    </th>
  );
}

function Dashboard({ findings, tweaks, onOpen, selectedId, onRescan }) {
  const { SEVERITY_ORDER, TARGET } = window.PensureData;
  const [sevFilter, setSevFilter] = useState([]);
  const [hideFP, setHideFP] = useState(false);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState({ col: "severity", dir: "desc" });

  const toggleSev = (s) => setSevFilter((f) => f.includes(s) ? f.filter((x) => x !== s) : [...f, s]);

  const rows = useMemo(() => {
    let r = findings.slice();
    if (sevFilter.length) r = r.filter((f) => sevFilter.includes(f.severity));
    if (hideFP) r = r.filter((f) => !f.false_positive);
    if (query.trim()) {
      const q = query.toLowerCase();
      r = r.filter((f) => (f.type + f.location + f.evidence).toLowerCase().includes(q));
    }
    const sevRank = (s) => SEVERITY_ORDER.length - SEVERITY_ORDER.indexOf(s);
    r.sort((a, b) => {
      let d = 0;
      if (sort.col === "severity") d = sevRank(a.severity) - sevRank(b.severity);
      else if (sort.col === "confidence") d = a.confidence - b.confidence;
      else if (sort.col === "type") d = a.type.localeCompare(b.type);
      else if (sort.col === "location") d = a.location.localeCompare(b.location);
      return sort.dir === "desc" ? -d : d;
    });
    return r;
  }, [findings, sevFilter, hideFP, query, sort]);

  const badgeStyle = tweaks.badgeStyle;
  const confStyle = tweaks.confidenceStyle;
  const fpCount = findings.filter((f) => f.false_positive).length;

  return (
    <div className="max-w-[1180px] mx-auto px-6 py-7">
      {/* page header */}
      <div className="flex items-start justify-between gap-4 mb-6 flex-wrap">
        <div>
          <div className="flex items-center gap-2 text-[12.5px] text-[var(--fg-faint)] mb-1.5">
            <Icon name="clock" size={13} /> Scan completed · just now
          </div>
          <h1 className="text-[22px] font-semibold tracking-tight text-[var(--fg)] flex items-center gap-2.5">
            Findings
            <span className="font-mono text-[13px] font-normal text-[var(--fg-soft)] px-2 py-0.5 rounded-md" style={{ background: "var(--surface-2)", border: "1px solid var(--line)" }}>
              {findings.length}
            </span>
          </h1>
          <div className="mt-1.5 flex items-center gap-1.5 text-[13px] text-[var(--fg-soft)] font-mono">
            <Icon name="target" size={13} className="text-[var(--fg-faint)]" /> {TARGET}
          </div>
        </div>
        <button onClick={onRescan}
          className="inline-flex items-center gap-2 rounded-lg px-3.5 py-2.5 text-[13px] font-medium text-[var(--fg-soft)] transition-colors hover:text-[var(--fg)]"
          style={{ background: "var(--surface-2)", border: "1px solid var(--line)" }}>
          <Icon name="refresh" size={14} /> New scan
        </button>
      </div>

      {/* summary strip */}
      <div className="mb-6">
        <SummaryStrip findings={findings} style={tweaks.summaryStyle} activeFilter={sevFilter} onFilter={toggleSev} />
      </div>

      {/* toolbar */}
      <div className="flex items-center gap-3 mb-3 flex-wrap">
        <div className="flex items-center gap-2 rounded-lg pl-3 pr-2 py-2 flex-1 min-w-[220px] max-w-[340px]"
          style={{ background: "var(--surface-2)", border: "1px solid var(--line)" }}>
          <Icon name="search" size={15} className="text-[var(--fg-faint)]" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filter findings…"
            spellCheck={false}
            className="flex-1 bg-transparent outline-none text-[13px] text-[var(--fg)] placeholder:text-[var(--fg-faint)]" />
          {query && <button onClick={() => setQuery("")} className="text-[var(--fg-faint)] hover:text-[var(--fg)]"><Icon name="x" size={14} /></button>}
        </div>

        {/* severity filter chips */}
        <div className="flex items-center gap-1.5 flex-wrap">
          {SEVERITY_ORDER.map((s) => {
            const sel = sevFilter.includes(s);
            const c = sevColor(s);
            return (
              <button key={s} onClick={() => toggleSev(s)}
                className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[12px] font-medium transition-all"
                style={{ color: sel ? `color-mix(in oklch, ${c} 90%, white)` : "var(--fg-soft)",
                  background: sel ? `color-mix(in oklch, ${c} 14%, transparent)` : "var(--surface-2)",
                  border: `1px solid ${sel ? "color-mix(in oklch, " + c + " 40%, transparent)" : "var(--line)"}` }}>
                <span className="rounded-full" style={{ width: 7, height: 7, background: c }} />
                {SEV[s].label}
              </button>
            );
          })}
        </div>

        <div className="ml-auto flex items-center gap-3">
          {/* hide FP toggle */}
          <button onClick={() => setHideFP((v) => !v)}
            className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-[12.5px] font-medium transition-colors"
            style={{ color: hideFP ? "var(--fg)" : "var(--fg-soft)", background: "var(--surface-2)", border: "1px solid var(--line)" }}>
            <span className="relative inline-block rounded-full transition-colors" style={{ width: 30, height: 17,
              background: hideFP ? "var(--accent)" : "var(--line)" }}>
              <span className="absolute top-[2px] rounded-full bg-white transition-all" style={{ width: 13, height: 13, left: hideFP ? 15 : 2 }} />
            </span>
            Hide false positives
            {fpCount > 0 && <span className="font-mono text-[11px] text-[var(--fg-faint)]">({fpCount})</span>}
          </button>
        </div>
      </div>

      {/* table */}
      <div className="rounded-xl overflow-hidden" style={{ background: "var(--surface-1)", border: "1px solid var(--line)" }}>
        <table className="w-full border-collapse">
          <thead>
            <tr style={{ background: "var(--surface-2)", borderBottom: "1px solid var(--line)" }}>
              <th className="w-[10px]"></th>
              <SortHeader label="Severity" col="severity" sort={sort} setSort={setSort} width="128px" />
              <SortHeader label="Type" col="type" sort={sort} setSort={setSort} />
              <SortHeader label="Location" col="location" sort={sort} setSort={setSort} />
              <SortHeader label="Confidence" col="confidence" sort={sort} setSort={setSort} width="150px" />
              <th className="w-[20px]"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((f) => {
              const sel = f.id === selectedId;
              return (
                <tr key={f.id} onClick={() => onOpen(f.id)}
                  className="group cursor-pointer transition-colors"
                  style={{ borderBottom: "1px solid var(--line-soft)",
                    background: sel ? "color-mix(in oklch, var(--accent) 9%, transparent)" : "transparent",
                    opacity: f.false_positive ? 0.62 : 1 }}
                  onMouseEnter={(e) => { if (!sel) e.currentTarget.style.background = "var(--surface-2)"; }}
                  onMouseLeave={(e) => { if (!sel) e.currentTarget.style.background = "transparent"; }}>
                  <td className="py-0">
                    <span className="block h-full w-[3px]" style={{ background: sel ? sevColor(f.severity) : "transparent", height: 52 }} />
                  </td>
                  <td className="py-3.5 pr-3"><SeverityBadge severity={f.severity} style={badgeStyle} size="sm" /></td>
                  <td className="py-3.5 pr-4">
                    <div className="flex items-center gap-2">
                      <span className="text-[14px] font-medium text-[var(--fg)] leading-snug">{f.type}</span>
                      {f.false_positive && (
                        <span className="inline-flex items-center gap-1 text-[10.5px] font-medium rounded px-1.5 py-0.5 shrink-0"
                          style={{ color: "var(--fg-faint)", background: "var(--surface-3)", border: "1px solid var(--line)" }}>
                          <Icon name="eyeOff" size={10} /> FP
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-3.5 pr-4">
                    <span className="font-mono text-[12.5px] text-[var(--fg-soft)] truncate block max-w-[260px]">{f.location}</span>
                  </td>
                  <td className="py-3.5 pr-4"><Confidence value={f.confidence} style={confStyle} /></td>
                  <td className="py-3.5 pr-4 text-[var(--fg-faint)] opacity-0 group-hover:opacity-100 transition-opacity">
                    <Icon name="chevRight" size={16} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {rows.length === 0 && (
          <div className="py-16 text-center text-[14px] text-[var(--fg-soft)]">
            <Icon name="search" size={22} className="mx-auto mb-3 text-[var(--fg-faint)]" />
            No findings match your filters.
          </div>
        )}
      </div>
      <div className="mt-3 px-1 text-[12px] text-[var(--fg-faint)] flex items-center justify-between">
        <span>Showing {rows.length} of {findings.length} findings</span>
        <span className="flex items-center gap-1.5"><Icon name="sparkle" size={12} className="text-[var(--accent)]" /> Triaged by judge agent</span>
      </div>
    </div>
  );
}

window.Dashboard = Dashboard;
