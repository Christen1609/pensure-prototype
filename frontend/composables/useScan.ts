// The single seam between UI and API (the README's data.jsx). Swap the runScan
// body and nothing else in the app changes.

export interface Finding {
  _id: string
  severity: string
  type: string
  location: string
  evidence: string
  confidence: number
  false_positive: boolean
  suggested_fix: string
  source_tool: string
  raw: string
  rationale: string
}

export interface ScanResult {
  meta: { target: string; location?: string; finding_count?: number }
  findings: Finding[]
}

export const SEV_ORDER = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO'] as const
export const SEV_RANK: Record<string, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3, INFO: 4 }
export const SEV_LABEL: Record<string, string> = { CRITICAL: 'Critical', HIGH: 'High', MEDIUM: 'Medium', LOW: 'Low', INFO: 'Info' }
export const sevColor = (s: string) => `var(--sev-${s})`
export const sevSoft = (s: string) =>
  (({
    CRITICAL: 'rgba(251,59,92,.13)',
    HIGH: 'rgba(255,138,61,.13)',
    MEDIUM: 'rgba(255,194,51,.13)',
    LOW: 'rgba(74,163,255,.13)',
    INFO: 'rgba(139,147,167,.13)',
  }) as Record<string, string>)[s] || 'rgba(139,147,167,.13)'

// Map the backend Finding (common_finding.py) onto the UI shape.
export function mapFinding(f: any, i: number | string): Finding {
  return {
    _id: (f.rule_id || 'f') + '-' + i,
    severity: String(f.severity || 'INFO').toUpperCase(),
    type: f.title || 'Unknown finding',
    location: f.url || '',
    evidence: f.evidence || '',
    confidence: typeof f.confidence === 'number' ? f.confidence : 0,
    false_positive: !!f.false_positive,
    suggested_fix: f.fix || '',
    source_tool: f.tool === 'zap' ? 'OWASP ZAP' : f.tool || 'scanner',
    raw: f.description || '',
    rationale: f.rationale || '',
  }
}

export interface Progress {
  phase: string
  percent: number
}

export function useScan() {
  // Start a scan (instant), then poll the job until it finishes. Each request is
  // tiny, so nothing is held open and nothing times out.
  async function runScan(target: string, onProgress?: (p: Progress) => void): Promise<ScanResult> {
    const start: any = await $fetch('/scan', {
      method: 'POST',
      body: target ? { target } : {},
      retry: 0,
    })
    const jobId: string = start.job_id

    while (true) {
      await new Promise((resolve) => setTimeout(resolve, 1500))
      let s: any
      try {
        s = await $fetch(`/scan/${jobId}`, { retry: 0 })
      } catch (e: any) {
        throw new Error(e?.data?.detail || e?.message || 'Lost connection to the scan')
      }
      onProgress?.({ phase: s.phase, percent: s.percent ?? 0 })
      if (s.status === 'done') {
        const data = s.result
        return { meta: data, findings: (data.findings || []).map(mapFinding) }
      }
      if (s.status === 'error') throw new Error(s.error || 'Scan failed')
    }
  }
  return { runScan }
}

// 12 sample findings for instant design preview (demo.fruitbox-shop.io).
const RAW_SAMPLES = [
  { rule_id: '40018', severity: 'CRITICAL', title: 'SQL Injection', url: 'https://demo.fruitbox-shop.io/api/products?category=1', evidence: "category=1' OR '1'='1 -> 200, returned 4,812 rows (full table)", confidence: 0.97, false_positive: false, tool: 'zap', description: "Boolean-based blind SQLi confirmed on the 'category' parameter.", fix: 'Replace string-concatenated SQL with parameterized queries / prepared statements, and apply least-privilege DB credentials. Validate that `category` is an integer before it reaches the query layer.', rationale: 'Payload altered the result set deterministically — a real, exploitable injection.' },
  { rule_id: 'AUTH-1', severity: 'CRITICAL', title: 'Authentication Bypass (JWT alg=none)', url: 'https://demo.fruitbox-shop.io/admin', evidence: 'Server accepted a JWT signed with "alg":"none" and granted admin scope.', confidence: 0.93, false_positive: false, tool: 'zap', description: 'Forged unsigned token accepted by the auth middleware.', fix: 'Reject tokens whose algorithm is "none"; pin the expected signing algorithm server-side and verify the signature. Never trust the alg header from the client.', rationale: 'Admin endpoint reachable with a forged token — critical access-control failure.' },
  { rule_id: '40012', severity: 'HIGH', title: 'Cross-Site Scripting (Reflected)', url: 'https://demo.fruitbox-shop.io/search?q=', evidence: '<script>alert(1)</script> reflected unencoded in the results heading.', confidence: 0.95, false_positive: false, tool: 'zap', description: 'User input reflected into HTML without output encoding.', fix: 'Context-aware output-encode the `q` parameter before rendering, and add a strict Content-Security-Policy as defense-in-depth.', rationale: 'Script payload executed in the response context.' },
  { rule_id: 'IDOR-7', severity: 'HIGH', title: 'Insecure Direct Object Reference', url: 'https://demo.fruitbox-shop.io/api/orders/1002', evidence: "User 1001's session read order 1002 (belongs to another customer).", confidence: 0.88, false_positive: false, tool: 'zap', description: 'Object access not scoped to the authenticated user.', fix: 'Enforce per-object authorization: verify the requested order belongs to the authenticated user before returning it. Prefer non-sequential identifiers.', rationale: 'Cross-tenant data read succeeded.' },
  { rule_id: 'SSRF-3', severity: 'HIGH', title: 'Server-Side Request Forgery', url: 'https://demo.fruitbox-shop.io/api/fetch?url=', evidence: 'url=http://169.254.169.254/latest/meta-data/ returned cloud metadata.', confidence: 0.84, false_positive: false, tool: 'zap', description: 'Server fetched an attacker-controlled URL reaching the metadata service.', fix: 'Allowlist permitted destinations, block link-local/private ranges (169.254.0.0/16, 10/8, 127/8), and disable redirects. Use a dedicated egress proxy.', rationale: 'Reached the instance metadata endpoint — exploitable SSRF.' },
  { rule_id: '10038', severity: 'MEDIUM', title: 'Content Security Policy Header Not Set', url: 'https://demo.fruitbox-shop.io/', evidence: 'No Content-Security-Policy header on any response.', confidence: 0.9, false_positive: false, tool: 'zap', description: 'CSP absent, so XSS has no second line of defense.', fix: "Add a restrictive CSP, e.g. default-src 'self'; script-src 'self'; object-src 'none'; frame-ancestors 'self'; then tighten as needed.", rationale: 'Header genuinely missing.' },
  { rule_id: '10036', severity: 'MEDIUM', title: 'Server Version Disclosure', url: 'https://demo.fruitbox-shop.io/', evidence: 'Server: Apache/2.4.49 (a version with known path-traversal CVEs).', confidence: 0.7, false_positive: false, tool: 'zap', description: 'Response headers leak the exact server build.', fix: 'Suppress the Server / X-Powered-By banner and keep the server patched. Disclosing the exact build aids targeted exploitation.', rationale: 'Version banner present and outdated.' },
  { rule_id: '10035', severity: 'LOW', title: 'Strict-Transport-Security Header Not Set', url: 'https://demo.fruitbox-shop.io/', evidence: 'No HSTS header — first request can be downgraded.', confidence: 0.8, false_positive: false, tool: 'zap', description: 'Missing HSTS allows SSL-stripping on first contact.', fix: 'Send Strict-Transport-Security: max-age=63072000; includeSubDomains; preload over HTTPS.', rationale: 'Header absent.' },
  { rule_id: '10010', severity: 'LOW', title: 'Cookie Without Secure Flag', url: 'https://demo.fruitbox-shop.io/', evidence: 'Set-Cookie: session=... (no Secure, no SameSite).', confidence: 0.75, false_positive: false, tool: 'zap', description: 'Session cookie can travel over plaintext.', fix: 'Set Secure, HttpOnly, and SameSite=Lax (or Strict) on session cookies.', rationale: 'Flags missing on the session cookie.' },
  { rule_id: '10096', severity: 'INFO', title: 'Timestamp Disclosure - Unix', url: 'https://demo.fruitbox-shop.io/assets/app.4f2c.js', evidence: '1666666667 embedded in an asset filename.', confidence: 0.3, false_positive: false, tool: 'zap', description: 'A Unix timestamp appears in a static asset path.', fix: 'Confirm the value is a build hash rather than sensitive data; if it is just cache-busting, no action needed.', rationale: 'Low-risk informational leak.' },
  { rule_id: '10098', severity: 'MEDIUM', title: 'Cross-Domain Misconfiguration', url: 'https://demo.fruitbox-shop.io/assets/', evidence: 'Access-Control-Allow-Origin: * on the static asset host.', confidence: 0.35, false_positive: true, tool: 'zap', description: 'Wildcard CORS on a public, credential-free asset path.', fix: 'No change required here — these are public static assets with no credentials. If sensitive endpoints share the host, scope ACAO to trusted origins there.', rationale: 'Flagged by ZAP, but the wildcard is acceptable on credential-free public assets — likely a false positive.' },
  { rule_id: '2', severity: 'INFO', title: 'Private IP Disclosure', url: 'https://demo.fruitbox-shop.io/status', evidence: '10.0.0.5 returned in a health-check JSON body.', confidence: 0.2, false_positive: true, tool: 'zap', description: 'An internal IP appears in a non-sensitive health endpoint.', fix: 'Optional: strip internal IPs from public health responses. Low impact on its own.', rationale: 'Internal IP in a benign health endpoint — not exploitable; treating as a false positive.' },
]

export const SAMPLE: ScanResult = {
  meta: { target: 'https://demo.fruitbox-shop.io', location: 's3://crawler-findings/runs/demo.fruitbox-shop.io/2026-06-14T0130Z-7c1ab9.json' },
  findings: RAW_SAMPLES.map((f, i) => mapFinding(f, i)),
}
