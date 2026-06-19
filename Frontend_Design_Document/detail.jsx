// ============================================================================
// detail.jsx — Finding detail overlay (slide-over / split / full-screen)
// The suggested fix is the product's payoff → given the most visual weight.
// ============================================================================

function CopyButton({ text, label = "Copy" }) {
  const [done, setDone] = useState(false);
  return (
    <button onClick={(e) => { e.stopPropagation(); navigator.clipboard?.writeText(text); setDone(true); setTimeout(() => setDone(false), 1400); }}
      className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11.5px] font-medium text-[var(--fg-faint)] transition-colors hover:text-[var(--fg)]"
      style={{ background: "var(--surface-3)", border: "1px solid var(--line)" }}>
      <Icon name={done ? "check" : "copy"} size={12} /> {done ? "Copied" : label}
    </button>
  );
}

function MetaCell({ label, children }) {
  return (
    <div className="flex-1 min-w-0">
      <div className="text-[10.5px] uppercase tracking-wider text-[var(--fg-faint)] mb-1.5">{label}</div>
      <div className="text-[13px] text-[var(--fg)]">{children}</div>
    </div>
  );
}

function FindingDetailBody({ f, badgeStyle }) {
  const [rawOpen, setRawOpen] = useState(false);
  const pct = Math.round(f.confidence * 100);
  return (
    <>
      {/* title block */}
      <div className="px-7 pt-6 pb-5">
        <div className="flex items-center gap-2.5 mb-3">
          <SeverityBadge severity={f.severity} style={badgeStyle} />
          {f.false_positive && <FalsePositiveTag />}
        </div>
        <h2 className="text-[22px] font-semibold tracking-tight text-[var(--fg)] leading-snug text-pretty">{f.type}</h2>
        <div className="mt-3 flex items-center gap-2 font-mono text-[13px] text-[var(--fg-soft)]">
          <Icon name="link" size={13} className="text-[var(--fg-faint)] shrink-0" />
          <span className="truncate">{f.location}</span>
        </div>
      </div>

      {/* meta row */}
      <div className="mx-7 mb-6 flex items-stretch gap-5 rounded-xl px-5 py-4"
        style={{ background: "var(--surface-2)", border: "1px solid var(--line)" }}>
        <MetaCell label="Source tool">
          <span className="inline-flex items-center gap-1.5 font-mono text-[12.5px]"><Icon name="search" size={13} className="text-[var(--fg-faint)]" /> {f.source_tool}</span>
        </MetaCell>
        <div className="w-px self-stretch" style={{ background: "var(--line)" }} />
        <MetaCell label="Confidence">
          <div className="flex items-center gap-2.5">
            <div className="h-1.5 w-[68px] rounded-full overflow-hidden" style={{ background: "var(--line)" }}>
              <div className="h-full rounded-full" style={{ width: `${pct}%`,
                background: f.confidence >= 0.8 ? "var(--accent)" : f.confidence >= 0.5 ? "var(--sev-medium)" : "var(--sev-info)" }} />
            </div>
            <span className="font-mono text-[13px] tabular-nums">{pct}%</span>
          </div>
        </MetaCell>
        <div className="w-px self-stretch" style={{ background: "var(--line)" }} />
        <MetaCell label="Judge verdict">
          {f.false_positive
            ? <span className="inline-flex items-center gap-1.5 text-[var(--fg-soft)]"><Icon name="eyeOff" size={13} /> False positive</span>
            : <span className="inline-flex items-center gap-1.5" style={{ color: sevColor(f.severity) }}><Icon name="alert" size={13} /> Confirmed issue</span>}
        </MetaCell>
      </div>

      {/* evidence */}
      <Section title="Evidence" icon="eye">
        <div className="rounded-lg px-4 py-3.5 font-mono text-[12.5px] leading-relaxed text-[var(--fg-soft)] break-all"
          style={{ background: "var(--surface-0)", border: "1px solid var(--line)" }}>
          {f.evidence}
        </div>
      </Section>

      {/* suggested fix — the payoff, given the most weight */}
      <div className="px-7 mb-6">
        <div className="relative rounded-2xl overflow-hidden"
          style={{ background: "linear-gradient(165deg, color-mix(in oklch, var(--accent) 13%, var(--surface-1)), var(--surface-1) 60%)",
            border: "1px solid color-mix(in oklch, var(--accent) 38%, transparent)",
            boxShadow: "0 0 0 1px color-mix(in oklch, var(--accent) 14%, transparent), 0 18px 40px -28px var(--accent)" }}>
          <div className="flex items-center justify-between px-5 pt-4 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="grid place-items-center rounded-lg" style={{ width: 30, height: 30,
                background: "linear-gradient(150deg, var(--accent), var(--accent-2))", boxShadow: "0 4px 12px -4px var(--accent)" }}>
                <Icon name="sparkle" size={16} className="text-white" strokeWidth={2} />
              </div>
              <div>
                <div className="text-[14px] font-semibold text-[var(--fg)] leading-none">Suggested fix</div>
                <div className="text-[11px] text-[var(--fg-faint)] mt-1">Generated by the judge agent</div>
              </div>
            </div>
            <CopyButton text={f.suggested_fix} />
          </div>
          <div className="px-5 pb-5 pt-1">
            <p className="text-[14px] leading-[1.72] text-[var(--fg)] text-pretty"
              style={{ color: "color-mix(in oklch, var(--fg) 92%, transparent)" }}>
              {f.suggested_fix}
            </p>
          </div>
        </div>
      </div>

      {/* raw output — collapsible */}
      <div className="px-7 pb-8">
        <button onClick={() => setRawOpen((v) => !v)}
          className="w-full flex items-center justify-between rounded-lg px-4 py-3 transition-colors group"
          style={{ background: "var(--surface-2)", border: "1px solid var(--line)",
            borderBottomLeftRadius: rawOpen ? 0 : 8, borderBottomRightRadius: rawOpen ? 0 : 8 }}>
          <span className="inline-flex items-center gap-2 text-[13px] font-medium text-[var(--fg-soft)] group-hover:text-[var(--fg)]">
            <Icon name="code" size={14} /> Raw scanner output
            <span className="font-mono text-[11px] text-[var(--fg-faint)]">{f.source_tool}</span>
          </span>
          <span className="text-[var(--fg-faint)] transition-transform" style={{ transform: rawOpen ? "rotate(180deg)" : "none" }}>
            <Icon name="chevDown" size={16} />
          </span>
        </button>
        {rawOpen && (
          <div className="relative rounded-b-lg overflow-hidden" style={{ background: "var(--surface-0)", border: "1px solid var(--line)", borderTop: "none" }}>
            <div className="absolute right-2.5 top-2.5 z-10"><CopyButton text={f.raw} /></div>
            <pre className="px-4 py-4 pr-20 font-mono text-[12px] leading-[1.65] text-[var(--fg-soft)] overflow-x-auto whitespace-pre-wrap">{f.raw}</pre>
          </div>
        )}
      </div>
    </>
  );
}

function Section({ title, icon, children }) {
  return (
    <div className="px-7 mb-6">
      <div className="flex items-center gap-2 mb-2.5 text-[12px] uppercase tracking-wider text-[var(--fg-faint)]">
        <Icon name={icon} size={13} /> {title}
      </div>
      {children}
    </div>
  );
}

function FindingDetail({ finding, onClose, layout, badgeStyle, index, total, onNav }) {
  // keyboard: esc to close, arrows to navigate
  useEffect(() => {
    const h = (e) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowDown" || e.key === "ArrowRight") onNav(1);
      if (e.key === "ArrowUp" || e.key === "ArrowLeft") onNav(-1);
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose, onNav]);

  const isFull = layout === "full";
  const showBackdrop = layout === "slideover" || layout === "full";

  const Nav = (
    <div className="flex items-center gap-1">
      <button onClick={() => onNav(-1)} disabled={index <= 0}
        className="grid place-items-center rounded-md w-7 h-7 text-[var(--fg-soft)] hover:text-[var(--fg)] disabled:opacity-30 transition-colors"
        style={{ background: "var(--surface-3)", border: "1px solid var(--line)" }}>
        <Icon name="arrowUp" size={14} />
      </button>
      <button onClick={() => onNav(1)} disabled={index >= total - 1}
        className="grid place-items-center rounded-md w-7 h-7 text-[var(--fg-soft)] hover:text-[var(--fg)] disabled:opacity-30 transition-colors"
        style={{ background: "var(--surface-3)", border: "1px solid var(--line)" }}>
        <Icon name="arrowDown" size={14} />
      </button>
    </div>
  );

  const Header = (
    <div className="flex items-center justify-between px-7 py-3.5 border-b shrink-0"
      style={{ borderColor: "var(--line)", background: "var(--surface-1)" }}>
      <span className="font-mono text-[12px] text-[var(--fg-faint)]">Finding {index + 1} / {total}</span>
      <div className="flex items-center gap-2">
        {Nav}
        <button onClick={onClose}
          className="grid place-items-center rounded-md w-7 h-7 text-[var(--fg-soft)] hover:text-[var(--fg)] transition-colors"
          style={{ background: "var(--surface-3)", border: "1px solid var(--line)" }}>
          <Icon name="x" size={15} />
        </button>
      </div>
    </div>
  );

  const panel = (
    <div className={isFull ? "relative w-full max-w-[760px] max-h-[88vh] rounded-2xl overflow-hidden flex flex-col"
      : "relative h-full flex flex-col"}
      style={{ background: "var(--surface-1)",
        width: isFull ? undefined : layout === "split" ? 480 : 560,
        borderLeft: isFull ? "none" : "1px solid var(--line)",
        border: isFull ? "1px solid var(--line)" : undefined,
        boxShadow: isFull ? "0 40px 90px -30px rgba(0,0,0,0.8)" : "-24px 0 60px -30px rgba(0,0,0,0.7)",
        animation: isFull ? "fadeScale .22s ease-out" : "slideIn .26s cubic-bezier(.22,.61,.36,1)" }}
      onClick={(e) => e.stopPropagation()}>
      {Header}
      <div className="overflow-y-auto flex-1">
        <FindingDetailBody f={finding} badgeStyle={badgeStyle} />
      </div>
    </div>
  );

  if (layout === "split") {
    // docked right, no backdrop — table stays interactive
    return (
      <div className="fixed top-0 right-0 bottom-0 z-40">{panel}</div>
    );
  }

  return (
    <div className={`fixed inset-0 z-40 flex ${isFull ? "items-center justify-center p-6" : "justify-end"}`}
      style={{ background: showBackdrop ? "color-mix(in oklch, var(--surface-0) 62%, transparent)" : "transparent",
        backdropFilter: showBackdrop ? "blur(2px)" : "none", animation: "fadeIn .2s ease-out" }}
      onClick={onClose}>
      {panel}
    </div>
  );
}

window.FindingDetail = FindingDetail;
