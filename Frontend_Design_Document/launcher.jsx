// ============================================================================
// launcher.jsx — Scan launcher screen + running pipeline view
// status: 'idle' | 'running' | 'error'  (parent flips to dashboard on complete)
// ============================================================================

function ScanLauncher({ onComplete }) {
  const { api } = window.PensureData;
  const [url, setUrl] = useState(api.target);
  const [status, setStatus] = useState("idle"); // idle | running | error
  const [logLines, setLogLines] = useState([]);
  const [phase, setPhase] = useState(null); // scanner | judge | done
  const [progress, setProgress] = useState(0);
  const timers = useRef([]);
  const logBoxRef = useRef(null);

  const clearTimers = () => { timers.current.forEach(clearTimeout); timers.current = []; };
  useEffect(() => clearTimers, []);

  useEffect(() => {
    if (logBoxRef.current) logBoxRef.current.scrollTop = logBoxRef.current.scrollHeight;
  }, [logLines]);

  const valid = /^https?:\/\/.+\..+/.test(url.trim());

  function run() {
    if (!valid) { setStatus("error"); return; }
    // Demo: typing "fail" or an unreachable-looking host triggers the error state.
    const willFail = /fail|unreachable|error/i.test(url);
    setStatus("running");
    setLogLines([]);
    setPhase("scanner");
    setProgress(0);
    clearTimers();

    const log = api.scanLog;
    const total = log[log.length - 1].t + 700;

    if (willFail) {
      timers.current.push(setTimeout(() => {
        setLogLines((l) => [...l, { phase: "scanner", text: "› spider: resolving host …" }]);
      }, 300));
      timers.current.push(setTimeout(() => {
        setLogLines((l) => [...l, { phase: "scanner", text: "✗ connection refused — target did not respond (ECONNREFUSED)" }]);
        setStatus("error");
        setPhase(null);
      }, 1600));
      return;
    }

    log.forEach((line) => {
      timers.current.push(setTimeout(() => {
        setLogLines((l) => [...l, line]);
        setPhase(line.phase);
        setProgress(Math.min(99, Math.round((line.t / total) * 100)));
      }, line.t));
    });
    timers.current.push(setTimeout(() => {
      setProgress(100);
      setPhase("done");
    }, total - 400));
    timers.current.push(setTimeout(() => onComplete(url), total + 400));
  }

  function reset() { clearTimers(); setStatus("idle"); setLogLines([]); setPhase(null); setProgress(0); }

  return (
    <div className="min-h-screen w-full grid place-items-center px-6 py-16"
      style={{ background: "radial-gradient(1200px 600px at 50% -10%, color-mix(in oklch, var(--accent) 12%, transparent), transparent 70%)" }}>
      <div className="w-full max-w-[620px]">
        {/* header */}
        <div className="flex flex-col items-center text-center mb-9">
          <div className="mb-5"><Logo size={26} /></div>
          <h1 className="text-[30px] font-semibold tracking-[-0.02em] text-[var(--fg)] leading-tight">
            Scan a web application
          </h1>
          <p className="mt-2.5 text-[15px] text-[var(--fg-soft)] max-w-[440px] text-pretty">
            Pensure Prototype
          </p>
        </div>

        {/* input card */}
        <div className="rounded-2xl p-2 pl-2"
          style={{ background: "var(--surface-2)", border: "1px solid var(--line)",
            boxShadow: "0 24px 60px -28px rgba(0,0,0,0.7)" }}>
          <div className="flex items-center gap-2 rounded-xl pl-3.5 pr-2 py-2"
            style={{ background: "var(--surface-1)", border: status === "error" && !valid ? "1px solid color-mix(in oklch, var(--sev-critical) 55%, transparent)" : "1px solid var(--line)" }}>
            <Icon name="target" size={18} className="text-[var(--fg-faint)] shrink-0" />
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && status !== "running" && run()}
              disabled={status === "running"}
              spellCheck={false}
              placeholder="https://target.example.com"
              className="flex-1 bg-transparent outline-none font-mono text-[14px] text-[var(--fg)] placeholder:text-[var(--fg-faint)] disabled:opacity-60"
            />
            {status !== "running" ? (
              <button onClick={run}
                className="shrink-0 inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-[14px] font-medium text-white transition-all hover:brightness-110 active:scale-[0.98]"
                style={{ background: "linear-gradient(160deg, var(--accent), var(--accent-2))",
                  boxShadow: "0 6px 18px -8px var(--accent)" }}>
                <Icon name="play" size={15} strokeWidth={2.2} /> Run scan
              </button>
            ) : (
              <button onClick={reset}
                className="shrink-0 inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-[14px] font-medium text-[var(--fg-soft)] transition-colors hover:text-[var(--fg)]"
                style={{ background: "var(--surface-3)", border: "1px solid var(--line)" }}>
                Cancel
              </button>
            )}
          </div>
          {status === "error" && !valid && (
            <div className="px-3.5 pt-2.5 pb-1 text-[13px] flex items-center gap-2" style={{ color: "var(--sev-critical)" }}>
              <Icon name="alert" size={14} /> Enter a valid URL including http:// or https://
            </div>
          )}
        </div>

        {/* idle helper */}
        {status === "idle" && (
          <div className="mt-5 flex items-center justify-center gap-2.5 flex-wrap text-[12.5px] text-[var(--fg-faint)]">
            <span>Try:</span>
            {["https://demo.fruitbox-shop.io", "https://staging.fruitbox-shop.io"].map((u) => (
              <button key={u} onClick={() => setUrl(u)}
                className="font-mono rounded-md px-2 py-1 transition-colors hover:text-[var(--fg-soft)]"
                style={{ background: "var(--surface-2)", border: "1px solid var(--line)" }}>{u}</button>
            ))}
          </div>
        )}

        {/* pipeline / running */}
        {(status === "running" || status === "error") && logLines.length > 0 && (
          <div className="mt-6 rounded-2xl overflow-hidden"
            style={{ background: "var(--surface-2)", border: "1px solid var(--line)" }}>
            {/* agent pipeline header */}
            <div className="flex items-stretch border-b" style={{ borderColor: "var(--line)" }}>
              <PipeStep icon="search" label="Scanner agent" sub="OWASP ZAP"
                active={phase === "scanner"} done={phase === "judge" || phase === "done"} error={status === "error"} />
              <div className="self-center px-1 text-[var(--fg-faint)]"><Icon name="chevRight" size={16} /></div>
              <PipeStep icon="gavel" label="Judge agent" sub="Triage + fixes"
                active={phase === "judge"} done={phase === "done"} error={false} dimmed={status === "error"} />
              <div className="ml-auto flex items-center pr-4 pl-3">
                {status === "running" && phase !== "done" && (
                  <span className="font-mono text-[12px] tabular-nums text-[var(--fg-soft)]">{progress}%</span>
                )}
                {phase === "done" && (
                  <span className="inline-flex items-center gap-1.5 text-[12px] font-medium" style={{ color: "var(--sev-low)" }}>
                    <Icon name="check" size={14} strokeWidth={2.4} /> Complete
                  </span>
                )}
                {status === "error" && (
                  <span className="inline-flex items-center gap-1.5 text-[12px] font-medium" style={{ color: "var(--sev-critical)" }}>
                    <Icon name="x" size={14} strokeWidth={2.4} /> Failed
                  </span>
                )}
              </div>
            </div>
            {/* progress bar */}
            {status === "running" && (
              <div className="h-[3px] w-full" style={{ background: "var(--line)" }}>
                <div className="h-full transition-all duration-500 ease-out"
                  style={{ width: `${progress}%`, background: "linear-gradient(90deg, var(--accent), var(--accent-2))" }} />
              </div>
            )}
            {/* log */}
            <div ref={logBoxRef} className="px-4 py-3.5 font-mono text-[12.5px] leading-[1.7] max-h-[220px] overflow-y-auto">
              {logLines.map((l, i) => (
                <div key={i} className="flex gap-2.5"
                  style={{ color: l.text.startsWith("✗") ? "var(--sev-critical)"
                    : l.text.startsWith("✓") ? "var(--sev-low)"
                    : l.text.startsWith("›") ? "var(--fg)" : "var(--fg-soft)" }}>
                  <span className="shrink-0 select-none uppercase text-[10px] tracking-wider mt-[3px] w-[52px]"
                    style={{ color: l.phase === "judge" ? "var(--accent)" : "var(--fg-faint)" }}>
                    {l.phase}
                  </span>
                  <span className="text-pretty">{l.text}</span>
                </div>
              ))}
            </div>
            {status === "error" && (
              <div className="px-4 py-3 border-t flex items-center justify-between" style={{ borderColor: "var(--line)" }}>
                <span className="text-[13px] text-[var(--fg-soft)]">The scan could not complete.</span>
                <button onClick={run}
                  className="inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-[13px] font-medium text-[var(--fg)] transition-colors"
                  style={{ background: "var(--surface-3)", border: "1px solid var(--line)" }}>
                  <Icon name="refresh" size={14} /> Retry scan
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function PipeStep({ icon, label, sub, active, done, error, dimmed }) {
  const color = error ? "var(--sev-critical)" : done ? "var(--sev-low)" : active ? "var(--accent)" : "var(--fg-faint)";
  return (
    <div className="flex items-center gap-3 px-4 py-3.5" style={{ opacity: dimmed ? 0.45 : 1 }}>
      <div className="grid place-items-center rounded-lg relative" style={{ width: 34, height: 34,
        background: active ? "color-mix(in oklch, var(--accent) 14%, transparent)" : "var(--surface-3)",
        border: `1px solid ${active ? "color-mix(in oklch, var(--accent) 45%, transparent)" : "var(--line)"}`,
        color }}>
        {active ? <Icon name="spinner" size={17} className="animate-spin" strokeWidth={2.2} />
          : done ? <Icon name="check" size={17} strokeWidth={2.4} />
          : <Icon name={icon} size={16} />}
      </div>
      <div className="leading-tight">
        <div className="text-[13px] font-medium text-[var(--fg)]">{label}</div>
        <div className="text-[11.5px] text-[var(--fg-faint)] font-mono">{sub}</div>
      </div>
    </div>
  );
}

window.ScanLauncher = ScanLauncher;
