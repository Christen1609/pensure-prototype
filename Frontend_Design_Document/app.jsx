// ============================================================================
// app.jsx — root: state machine, tweaks wiring, detail navigation
// ============================================================================

const TWEAK_DEFAULTS = /*EDITMODE-BEGIN*/{
  "accent": ["#7c6bff", "#9d7bff"],
  "badgeStyle": "filled",
  "confidenceStyle": "bar",
  "summaryStyle": "cards",
  "detailLayout": "slideover"
}/*EDITMODE-END*/;

const ACCENT_OPTIONS = [
  ["#7c6bff", "#9d7bff"], // indigo/violet (default)
  ["#5b8def", "#5bb8ef"], // cyan/blue
  ["#16b981", "#3dd9a0"], // green
  ["#9aa0ad", "#b6bcc8"], // near-monochrome
];

function App() {
  const [t, setTweak] = useTweaks(TWEAK_DEFAULTS);
  const { api } = window.PensureData;

  const [screen, setScreen] = useState("launch"); // launch | dashboard
  const [findings, setFindings] = useState([]);
  const [openId, setOpenId] = useState(null);

  // apply accent tweak as CSS vars
  useEffect(() => {
    const [a1, a2] = t.accent;
    const root = document.documentElement;
    root.style.setProperty("--accent", a1);
    root.style.setProperty("--accent-2", a2);
    root.style.setProperty("--accent-line", `color-mix(in oklch, ${a1} 50%, transparent)`);
  }, [t.accent]);

  async function handleComplete(url) {
    const data = await api.getFindings();
    setFindings(data);
    setScreen("dashboard");
  }

  function rescan() { setOpenId(null); setScreen("launch"); }

  // detail navigation across the *currently visible* order isn't tracked here;
  // we navigate across the full findings list by index for simplicity.
  const openIndex = findings.findIndex((f) => f.id === openId);
  const navDetail = (dir) => {
    const next = openIndex + dir;
    if (next >= 0 && next < findings.length) setOpenId(findings[next].id);
  };
  const openFinding = openIndex >= 0 ? findings[openIndex] : null;

  return (
    <div className="min-h-screen" style={{ background: "var(--surface-0)" }}>
      {screen === "launch" && <ScanLauncher onComplete={handleComplete} />}

      {screen === "dashboard" && (
        <>
          {/* top chrome */}
          <header className="sticky top-0 z-30 flex items-center justify-between px-6 h-[58px] border-b"
            style={{ background: "color-mix(in oklch, var(--surface-1) 88%, transparent)",
              backdropFilter: "blur(12px)", borderColor: "var(--line)" }}>
            <Logo />
            <div className="flex items-center gap-2 text-[12.5px] text-[var(--fg-faint)]">
              <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1"
                style={{ background: "var(--surface-2)", border: "1px solid var(--line)" }}>
                <span className="rounded-full" style={{ width: 6, height: 6, background: "var(--sev-low)", boxShadow: "0 0 6px var(--sev-low)" }} />
                Scan complete
              </span>
            </div>
          </header>

          <main style={{ marginRight: t.detailLayout === "split" && openFinding ? 480 : 0, transition: "margin-right .26s cubic-bezier(.22,.61,.36,1)" }}>
            <Dashboard findings={findings} tweaks={t} onOpen={setOpenId} selectedId={openId} onRescan={rescan} />
          </main>

          {openFinding && (
            <FindingDetail finding={openFinding} onClose={() => setOpenId(null)}
              layout={t.detailLayout} badgeStyle={t.badgeStyle}
              index={openIndex} total={findings.length} onNav={navDetail} />
          )}
        </>
      )}

      {/* Tweaks */}
      <TweaksPanel>
        <TweakSection label="Severity badges" />
        <TweakRadio label="Badge style" value={t.badgeStyle}
          options={["filled", "outline", "dot"]} onChange={(v) => setTweak("badgeStyle", v)} />
        <TweakSection label="Confidence" />
        <TweakRadio label="Display" value={t.confidenceStyle}
          options={["bar", "pct", "ring"]} onChange={(v) => setTweak("confidenceStyle", v)} />
        <TweakSection label="Summary strip" />
        <TweakRadio label="Layout" value={t.summaryStyle}
          options={["cards", "inline"]} onChange={(v) => setTweak("summaryStyle", v)} />
        <TweakSection label="Finding detail" />
        <TweakRadio label="Opens as" value={t.detailLayout}
          options={["slideover", "split", "full"]} onChange={(v) => setTweak("detailLayout", v)} />
        <TweakSection label="Accent" />
        <TweakColor label="UI accent" value={t.accent} options={ACCENT_OPTIONS}
          onChange={(v) => setTweak("accent", v)} />
      </TweaksPanel>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(<App />);
