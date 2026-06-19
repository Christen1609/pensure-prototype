// ============================================================================
// ui.jsx — shared primitives: icons, logo, severity badge, confidence meter
// ============================================================================
const { useState, useEffect, useRef, useMemo, useCallback } = React;

// ---- Severity tokens -------------------------------------------------------
// One source of truth for color-coding, used everywhere.
const SEV = {
  CRITICAL: { label: "Critical", abbr: "C", varName: "--sev-critical" },
  HIGH:     { label: "High",     abbr: "H", varName: "--sev-high" },
  MEDIUM:   { label: "Medium",   abbr: "M", varName: "--sev-medium" },
  LOW:      { label: "Low",      abbr: "L", varName: "--sev-low" },
  INFO:     { label: "Info",     abbr: "I", varName: "--sev-info" },
};
const sevColor = (s) => `var(${SEV[s].varName})`;

// ---- Icons (simple Lucide-style line glyphs) -------------------------------
function Icon({ name, size = 16, className = "", strokeWidth = 1.75 }) {
  const paths = {
    shield: <path d="M12 3l7 3v5c0 4.5-3 7.6-7 9-4-1.4-7-4.5-7-9V6l7-3z" />,
    search: <><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.3-4.3" /></>,
    play: <path d="M7 5l11 7-11 7V5z" />,
    spinner: <path d="M12 3a9 9 0 1 0 9 9" />,
    check: <path d="M20 6L9 17l-5-5" />,
    x: <path d="M18 6L6 18M6 6l12 12" />,
    alert: <><path d="M12 9v4" /><path d="M12 17h.01" /><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /></>,
    chevDown: <path d="M6 9l6 6 6-6" />,
    chevRight: <path d="M9 6l6 6-6 6" />,
    arrowUp: <path d="M12 19V5M5 12l7-7 7 7" />,
    arrowDown: <path d="M12 5v14M5 12l7 7 7 7" />,
    sort: <><path d="M8 4v16M5 17l3 3 3-3" /><path d="M16 20V4M13 7l3-3 3 3" /></>,
    filter: <path d="M4 4h16l-6 8v6l-4 2v-8L4 4z" />,
    copy: <><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V5a2 2 0 0 1 2-2h10" /></>,
    link: <><path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1.5 1.5" /><path d="M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1.5-1.5" /></>,
    code: <><path d="M16 18l6-6-6-6" /><path d="M8 6l-6 6 6 6" /></>,
    sparkle: <path d="M12 3l1.9 5.6L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.4L12 3z" />,
    bolt: <path d="M13 2L4.5 13.5H11l-1 8.5L18.5 10H12l1-8z" />,
    eye: <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z" /><circle cx="12" cy="12" r="3" /></>,
    eyeOff: <><path d="M3 3l18 18" /><path d="M10.6 10.6a3 3 0 0 0 4.2 4.2" /><path d="M9.4 5.2A10.8 10.8 0 0 1 12 5c6.5 0 10 7 10 7a18 18 0 0 1-3.4 4.3M6.6 6.6A18 18 0 0 0 2 12s3.5 7 10 7a10.8 10.8 0 0 0 3-.4" /></>,
    target: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1.4" /></>,
    clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" /></>,
    doc: <><path d="M14 3v5h5" /><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5z" /></>,
    gavel: <><path d="m14 13-7.5 7.5a2.1 2.1 0 0 1-3-3L11 10" /><path d="m16 4 4 4" /><path d="m9 11 4 4" /><path d="M14.5 6.5 17 4l3 3-2.5 2.5z" /><path d="M4 21h8" /></>,
    refresh: <><path d="M3 12a9 9 0 0 1 15-6.7L21 8" /><path d="M21 3v5h-5" /><path d="M21 12a9 9 0 0 1-15 6.7L3 16" /><path d="M3 21v-5h5" /></>,
  };
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round"
      strokeLinejoin="round" className={className} aria-hidden="true">
      {paths[name]}
    </svg>
  );
}

// ---- Logo ------------------------------------------------------------------
function Logo({ size = 22 }) {
  return (
    <div className="flex items-center gap-2.5 select-none">
      <div className="grid place-items-center rounded-[7px]"
        style={{ width: size + 8, height: size + 8,
          background: "linear-gradient(150deg, var(--accent) 0%, var(--accent-2) 100%)",
          boxShadow: "0 0 0 1px var(--accent-line) inset, 0 4px 14px -6px var(--accent)" }}>
        <Icon name="shield" size={size - 6} className="text-white" strokeWidth={2} />
      </div>
      <div className="leading-none">
        <div className="text-[15px] font-semibold tracking-tight text-[var(--fg)]">Pensure</div>
      </div>
    </div>
  );
}

// ---- Severity Badge (3 variation styles) -----------------------------------
function SeverityBadge({ severity, style = "filled", size = "md" }) {
  const c = sevColor(severity);
  const label = SEV[severity].label;
  const pad = size === "sm" ? "px-2 py-[3px] text-[11px]" : "px-2.5 py-1 text-xs";
  if (style === "dot") {
    return (
      <span className="inline-flex items-center gap-2 font-medium tracking-wide text-[var(--fg)]"
        style={{ fontSize: size === "sm" ? 12 : 13 }}>
        <span className="rounded-full" style={{ width: 8, height: 8, background: c, boxShadow: `0 0 7px -1px ${c}` }} />
        {label}
      </span>
    );
  }
  if (style === "outline") {
    return (
      <span className={`inline-flex items-center gap-1.5 rounded-md font-semibold tracking-wide uppercase ${pad}`}
        style={{ color: c, border: `1px solid color-mix(in oklch, ${c} 55%, transparent)`,
          background: `color-mix(in oklch, ${c} 7%, transparent)` }}>
        {label}
      </span>
    );
  }
  // filled (default)
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-md font-semibold tracking-wide uppercase ${pad}`}
      style={{ color: `color-mix(in oklch, ${c} 92%, white)`,
        background: `color-mix(in oklch, ${c} 16%, transparent)`,
        boxShadow: `0 0 0 1px color-mix(in oklch, ${c} 32%, transparent) inset` }}>
      {label}
    </span>
  );
}

// ---- Confidence display (3 variation styles) -------------------------------
function Confidence({ value, style = "bar" }) {
  const pct = Math.round(value * 100);
  const hue = value >= 0.8 ? "var(--accent)" : value >= 0.5 ? "var(--sev-medium)" : "var(--sev-info)";
  if (style === "pct") {
    return (
      <span className="font-mono text-[13px] tabular-nums text-[var(--fg)]">{pct}
        <span className="text-[var(--fg-faint)]">%</span></span>
    );
  }
  if (style === "ring") {
    const r = 9, circ = 2 * Math.PI * r;
    return (
      <div className="flex items-center gap-2">
        <svg width="24" height="24" viewBox="0 0 24 24" className="-rotate-90">
          <circle cx="12" cy="12" r={r} fill="none" stroke="var(--line)" strokeWidth="3" />
          <circle cx="12" cy="12" r={r} fill="none" stroke={hue} strokeWidth="3"
            strokeLinecap="round" strokeDasharray={circ} strokeDashoffset={circ * (1 - value)} />
        </svg>
        <span className="font-mono text-[12px] tabular-nums text-[var(--fg-soft)]">{pct}%</span>
      </div>
    );
  }
  // bar (default)
  return (
    <div className="flex items-center gap-2.5 w-[112px]">
      <div className="h-1.5 flex-1 rounded-full overflow-hidden" style={{ background: "var(--line)" }}>
        <div className="h-full rounded-full" style={{ width: `${pct}%`, background: hue,
          boxShadow: `0 0 8px -2px ${hue}` }} />
      </div>
      <span className="font-mono text-[12px] tabular-nums text-[var(--fg-soft)] w-8 text-right">{pct}%</span>
    </div>
  );
}

// ---- Small FP tag ----------------------------------------------------------
function FalsePositiveTag({ size = "md" }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-md font-medium ${size === "sm" ? "px-2 py-[3px] text-[11px]" : "px-2.5 py-1 text-xs"}`}
      style={{ color: "var(--fg-soft)", background: "var(--surface-3)", border: "1px solid var(--line)" }}>
      <Icon name="eyeOff" size={12} /> Likely false positive
    </span>
  );
}

Object.assign(window, { Icon, Logo, SeverityBadge, Confidence, FalsePositiveTag, SEV, sevColor });
