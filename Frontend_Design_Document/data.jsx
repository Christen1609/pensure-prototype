// ============================================================================
// data.jsx — DATA LAYER (the ONLY place that touches "the backend")
// ----------------------------------------------------------------------------
// Swap the bodies of `api.runScan` / `api.getFindings` for real fetch() calls
// against the FastAPI service. Everything else in the app consumes this shape.
// ============================================================================

const TARGET = "https://demo.fruitbox-shop.io";

// A "finding" — matches the backend contract exactly.
// { severity, type, location, evidence, confidence, false_positive,
//   suggested_fix, source_tool, raw }
const FINDINGS = [
  {
    id: "f-01",
    severity: "CRITICAL",
    type: "SQL Injection",
    location: "/rest/products/search?q=",
    evidence: "q=apple%27%20OR%20%271%27%3D%271 → returned full product table (1,284 rows) + sqlite error leak",
    confidence: 0.97,
    false_positive: false,
    source_tool: "OWASP ZAP",
    suggested_fix:
      "The search endpoint concatenates the `q` parameter directly into a SQL string. Replace string interpolation with parameterized queries (prepared statements) so user input is always bound, never compiled. In SQLAlchemy use bound parameters (`text(\"... WHERE name LIKE :q\").bindparams(q=...)`) or the ORM query API. Additionally, run the database connection under a least-privilege account that cannot read other tables, and disable verbose SQL error messages in production responses.",
    raw: `[CRITICAL] SQL Injection (CWE-89)
URL: https://demo.fruitbox-shop.io/rest/products/search?q=apple'%20OR%20'1'='1
Method: GET
Parameter: q
Attack: apple' OR '1'='1
Evidence: SQLITE_ERROR: near "OR": syntax error
Confidence: High (ZAP)
CWE: 89  WASC: 19  Plugin: 40018
Other Info: The page response indicates the parameter is concatenated into a SQL statement. A boolean-based payload returned 1284 rows vs 12 for the benign request.
Request:
  GET /rest/products/search?q=apple'%20OR%20'1'='1 HTTP/1.1
  Host: demo.fruitbox-shop.io
  User-Agent: Mozilla/5.0 (ZAP)
Response (truncated):
  HTTP/1.1 500 Internal Server Error
  {"error":{"message":"SQLITE_ERROR: near \\"OR\\": syntax error","sql":"SELECT * FROM Products WHERE name LIKE '%apple' OR '1'='1%'"}}`,
  },
  {
    id: "f-02",
    severity: "CRITICAL",
    type: "Broken Authentication — JWT 'none' algorithm",
    location: "/rest/user/whoami",
    evidence: "Forged token signed with alg:none accepted → escalated to admin@fruitbox-shop.io",
    confidence: 0.94,
    false_positive: false,
    source_tool: "OWASP ZAP",
    suggested_fix:
      "The API accepts JWTs with the `none` algorithm, letting an attacker forge an unsigned token for any user. Configure the JWT library to allow only a fixed allow-list of algorithms (e.g. `algorithms=['RS256']`) and reject `none` outright. Verify the signature against your secret/public key on every request before trusting any claim, and treat the `alg` header as untrusted input rather than a routing hint.",
    raw: `[CRITICAL] Authentication Bypass via JWT alg=none (CWE-287)
URL: https://demo.fruitbox-shop.io/rest/user/whoami
Method: GET
Evidence: Authorization: Bearer eyJhbGciOiJub25lIn0.eyJlbWFpbCI6ImFkbWluQGZydWl0Ym94LXNob3AuaW8ifQ.
Response: 200 OK {"email":"admin@fruitbox-shop.io","role":"admin"}
Confidence: High
CWE: 287  Plugin: custom-auth-001`,
  },
  {
    id: "f-03",
    severity: "HIGH",
    type: "Cross-Site Scripting (Stored XSS)",
    location: "/rest/products/{id}/reviews",
    evidence: '<img src=x onerror=alert(document.cookie)> persisted in review body, rendered unescaped on product page',
    confidence: 0.91,
    false_positive: false,
    source_tool: "OWASP ZAP",
    suggested_fix:
      "Product review text is stored verbatim and rendered into the page without encoding, so an attacker's markup executes in every visitor's session. Apply contextual output encoding at render time (HTML-entity-encode review bodies before insertion into the DOM). On the framework side, prefer text bindings over `v-html`/`dangerouslySetInnerHTML`. Add a Content-Security-Policy with a strict `script-src` that disallows inline scripts as defense-in-depth, and sanitize on input with an allow-list library if any HTML must be permitted.",
    raw: `[HIGH] Cross Site Scripting (Persistent) (CWE-79)
URL: https://demo.fruitbox-shop.io/rest/products/14/reviews
Method: POST
Parameter: message
Attack: <img src=x onerror=alert(document.cookie)>
Evidence: payload reflected unescaped at GET /#/product/14
Confidence: High  CWE: 79  WASC: 8  Plugin: 40012`,
  },
  {
    id: "f-04",
    severity: "HIGH",
    type: "Insecure Direct Object Reference (IDOR)",
    location: "/rest/basket/{id}",
    evidence: "Incrementing basket id from 4 → 5 returned another customer's basket + address",
    confidence: 0.88,
    false_positive: false,
    source_tool: "OWASP ZAP",
    suggested_fix:
      "Basket endpoints authorize by presence of a session but not by ownership of the requested resource, so any logged-in user can read others' baskets by changing the numeric id. Enforce an authorization check on every object access: confirm the basket's owner matches the authenticated principal before returning it. Prefer unguessable identifiers (UUIDs) over sequential integers, and add server-side access-control tests for each resource route.",
    raw: `[HIGH] Insecure Direct Object Reference (CWE-639)
URL: https://demo.fruitbox-shop.io/rest/basket/5
Method: GET
Session: customer id=4 (bob@fruitbox-shop.io)
Evidence: 200 OK returned basket belonging to id=5 (alice@…)
Confidence: Medium-High  Plugin: custom-idor-002`,
  },
  {
    id: "f-05",
    severity: "HIGH",
    type: "Sensitive Data Exposure — directory listing",
    location: "/ftp/",
    evidence: "Open directory lists eastere.gg, coupons_2026.md.bak, package.json.bak",
    confidence: 0.82,
    false_positive: false,
    source_tool: "OWASP ZAP",
    suggested_fix:
      "A static directory is served with autoindex enabled, exposing backup and internal files. Disable directory listing at the web-server/proxy layer and remove backup artifacts (`*.bak`, `*.old`) from the document root. Serve only an explicit allow-list of public assets, and add a deploy-time check that fails the build if backup extensions are present in the published bundle.",
    raw: `[HIGH] Directory Browsing (CWE-548)
URL: https://demo.fruitbox-shop.io/ftp/
Evidence: <title>Index of /ftp</title> — 11 entries enumerated
Notable: coupons_2026.md.bak, package.json.bak, www-data.bak
Confidence: High  Plugin: 0`,
  },
  {
    id: "f-06",
    severity: "HIGH",
    type: "Cross-Site Scripting (Reflected XSS)",
    location: "/#/search?q=",
    evidence: "<iframe src=javascript:alert(1)> reflected into search results heading",
    confidence: 0.45,
    false_positive: true,
    source_tool: "OWASP ZAP",
    suggested_fix:
      "ZAP flagged the search term as reflected, but the judge found the value is rendered through the framework's text interpolation and the angle brackets are HTML-encoded in the response (`&lt;iframe&gt;`), so the payload does not execute. This is most likely a false positive. No code change is required; if you want to be certain, add an automated test asserting the search heading encodes `<`/`>` and keep the existing CSP in place.",
    raw: `[HIGH] Cross Site Scripting (Reflected) (CWE-79)
URL: https://demo.fruitbox-shop.io/#/search?q=<iframe src=javascript:alert(1)>
Parameter: q
Evidence: response body contains &lt;iframe src=javascript:alert(1)&gt;
NOTE: payload appears HTML-encoded in response.
Confidence: Low  CWE: 79  Plugin: 40012`,
  },
  {
    id: "f-07",
    severity: "MEDIUM",
    type: "Missing Anti-CSRF Tokens",
    location: "/profile/change-password",
    evidence: "Password-change form has no CSRF token; cookie is SameSite=None",
    confidence: 0.79,
    false_positive: false,
    source_tool: "OWASP ZAP",
    suggested_fix:
      "State-changing form submissions are not protected against cross-site request forgery. Issue a per-session anti-CSRF token, embed it in forms, and verify it server-side on every state-changing request. Set the session cookie to `SameSite=Lax` (or `Strict`) so it is not sent on cross-site POSTs, and require re-authentication for sensitive actions like password changes.",
    raw: `[MEDIUM] Absence of Anti-CSRF Tokens (CWE-352)
URL: https://demo.fruitbox-shop.io/profile/change-password
Method: POST
Evidence: no CSRF token field; Set-Cookie: token=…; SameSite=None
Confidence: Medium  CWE: 352  WASC: 9  Plugin: 10202`,
  },
  {
    id: "f-08",
    severity: "MEDIUM",
    type: "Security Misconfiguration — verbose error",
    location: "/rest/order/checkout",
    evidence: "Stack trace + framework version (Express 4.18.2) returned on malformed body",
    confidence: 0.74,
    false_positive: false,
    source_tool: "OWASP ZAP",
    suggested_fix:
      "The checkout endpoint returns full stack traces and framework version strings on error, handing attackers a map of your internals. Add a global error handler that logs the detail server-side and returns a generic message plus a correlation id to the client. Disable debug mode in production and strip framework/version banners from response headers.",
    raw: `[MEDIUM] Information Disclosure - Suspicious Comments / Stack Trace (CWE-209)
URL: https://demo.fruitbox-shop.io/rest/order/checkout
Method: POST  Body: {malformed}
Evidence: "Error: Cannot read properties of undefined\\n    at /app/routes/checkout.js:42:18 (Express/4.18.2)"
Confidence: Medium  CWE: 209  Plugin: 10023`,
  },
  {
    id: "f-09",
    severity: "MEDIUM",
    type: "Cleartext Submission of Credentials",
    location: "http://demo.fruitbox-shop.io/#/login",
    evidence: "Login form reachable over HTTP; no HSTS header present",
    confidence: 0.81,
    false_positive: false,
    source_tool: "OWASP ZAP",
    suggested_fix:
      "The login page is served over plain HTTP and the site does not send HSTS, so credentials can be intercepted and users can be downgraded from HTTPS. Redirect all HTTP traffic to HTTPS at the edge, and send `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`. Mark all auth cookies `Secure` so they are never transmitted over HTTP.",
    raw: `[MEDIUM] Secure Pages Include Mixed / Cleartext Login (CWE-319)
URL: http://demo.fruitbox-shop.io/#/login
Evidence: form action over http://; no Strict-Transport-Security header
Confidence: Medium  CWE: 319  Plugin: 10202`,
  },
  {
    id: "f-10",
    severity: "MEDIUM",
    type: "Vulnerable JS Library — jquery 1.12.4",
    location: "/assets/vendor/jquery.min.js",
    evidence: "jQuery 1.12.4 detected — CVE-2020-11022, CVE-2020-11023 (XSS via htmlPrefilter)",
    confidence: 0.86,
    false_positive: false,
    source_tool: "OWASP ZAP",
    suggested_fix:
      "A bundled jQuery version has known XSS vulnerabilities in its HTML manipulation methods. Upgrade jQuery to ≥ 3.5.0, or remove the dependency if it is no longer required. Add automated dependency scanning (e.g. `npm audit` / Dependabot) to your CI so vulnerable front-end libraries are flagged before they ship.",
    raw: `[MEDIUM] Vulnerable JS Library (CWE-1395)
URL: https://demo.fruitbox-shop.io/assets/vendor/jquery.min.js
Evidence: /*! jQuery v1.12.4 */
CVE: CVE-2020-11022, CVE-2020-11023
Confidence: High  Plugin: 10003`,
  },
  {
    id: "f-11",
    severity: "LOW",
    type: "Missing Security Headers — X-Content-Type-Options",
    location: "/ (all responses)",
    evidence: "No X-Content-Type-Options: nosniff header on any response",
    confidence: 0.9,
    false_positive: false,
    source_tool: "OWASP ZAP",
    suggested_fix:
      "Responses omit `X-Content-Type-Options: nosniff`, allowing browsers to MIME-sniff and potentially execute mistyped responses. Add the header globally at the proxy or application middleware layer. While you are there, set `X-Frame-Options: DENY` (or a CSP `frame-ancestors`) and a baseline `Content-Security-Policy`.",
    raw: `[LOW] X-Content-Type-Options Header Missing (CWE-693)
URL: https://demo.fruitbox-shop.io/
Evidence: header not set on 200 response
Confidence: High  CWE: 693  WASC: 15  Plugin: 10021`,
  },
  {
    id: "f-12",
    severity: "LOW",
    type: "Cookie Without Secure Flag",
    location: "/rest/user/login (Set-Cookie)",
    evidence: "Set-Cookie: token=…; HttpOnly — missing Secure attribute",
    confidence: 0.88,
    false_positive: false,
    source_tool: "OWASP ZAP",
    suggested_fix:
      "The session cookie lacks the `Secure` attribute, so it can be sent over unencrypted connections. Add `Secure` (and keep `HttpOnly`) to all session and auth cookies, and pair with `SameSite=Lax`. Set these flags centrally in your session middleware so new cookies inherit them by default.",
    raw: `[LOW] Cookie No Secure Flag (CWE-614)
URL: https://demo.fruitbox-shop.io/rest/user/login
Evidence: Set-Cookie: token=eyJ…; Path=/; HttpOnly
Confidence: High  CWE: 614  Plugin: 10011`,
  },
  {
    id: "f-13",
    severity: "LOW",
    type: "Timestamp Disclosure",
    location: "/assets/i18n/en.json",
    evidence: "Unix timestamp 1718323200 found in response body",
    confidence: 0.35,
    false_positive: true,
    source_tool: "OWASP ZAP",
    suggested_fix:
      "ZAP matched a numeric string that looks like a Unix timestamp, but the judge identified it as a translation-bundle version key, not a server timestamp leak. This is a false positive with negligible security impact and requires no remediation. You may suppress this rule for `/assets/i18n/*` to reduce noise in future scans.",
    raw: `[LOW] Timestamp Disclosure - Unix (CWE-200)
URL: https://demo.fruitbox-shop.io/assets/i18n/en.json
Evidence: "1718323200"
NOTE: value located inside i18n bundle, likely a build/version key.
Confidence: Low  CWE: 200  Plugin: 10096`,
  },
  {
    id: "f-14",
    severity: "INFO",
    type: "Server Banner Disclosure",
    location: "/ (Server header)",
    evidence: "Server: nginx/1.21.6",
    confidence: 0.95,
    false_positive: false,
    source_tool: "OWASP ZAP",
    suggested_fix:
      "The `Server` header advertises the exact web-server version, which helps attackers target known CVEs. Suppress or genericize the banner (`server_tokens off;` in nginx). This is informational and low-urgency, but trimming version disclosure is a cheap hardening win.",
    raw: `[INFO] Server Leaks Version Information (CWE-200)
URL: https://demo.fruitbox-shop.io/
Evidence: Server: nginx/1.21.6
Confidence: High  Plugin: 10036`,
  },
  {
    id: "f-15",
    severity: "INFO",
    type: "Information Disclosure — Suspicious Comment",
    location: "/main.bundle.js",
    evidence: "// TODO: remove debug admin backdoor before launch -- found in bundle",
    confidence: 0.6,
    false_positive: false,
    source_tool: "OWASP ZAP",
    suggested_fix:
      "A developer comment referencing a debug backdoor was shipped in the production JavaScript bundle. Even if the code path is gone, the comment signals intent worth investigating — confirm no debug/admin shortcut remains. Strip comments from production builds (minifier `comments: false`) so internal notes never reach clients.",
    raw: `[INFO] Information Disclosure - Suspicious Comments (CWE-200)
URL: https://demo.fruitbox-shop.io/main.bundle.js
Evidence: "// TODO: remove debug admin backdoor before launch"
Confidence: Medium  CWE: 200  Plugin: 10027`,
  },
  {
    id: "f-16",
    severity: "MEDIUM",
    type: "Open Redirect",
    location: "/redirect?to=",
    evidence: "to=https://evil.example.com followed with 302 → no host allow-list",
    confidence: 0.77,
    false_positive: false,
    source_tool: "OWASP ZAP",
    suggested_fix:
      "The redirect endpoint forwards users to any URL supplied in the `to` parameter, enabling phishing and OAuth token theft. Validate the target against a server-side allow-list of permitted hosts/paths, or only accept relative paths and reject absolute URLs. Never echo attacker-controlled absolute URLs into a `Location` header.",
    raw: `[MEDIUM] External Redirect (CWE-601)
URL: https://demo.fruitbox-shop.io/redirect?to=https://evil.example.com
Method: GET
Evidence: HTTP/1.1 302 Found  Location: https://evil.example.com
Confidence: Medium  CWE: 601  WASC: 38  Plugin: 20019`,
  },
  {
    id: "f-17",
    severity: "HIGH",
    type: "Server-Side Request Forgery (SSRF)",
    location: "/rest/products/import?url=",
    evidence: "url=http://169.254.169.254/latest/meta-data/ returned cloud metadata",
    confidence: 0.9,
    false_positive: false,
    source_tool: "OWASP ZAP",
    suggested_fix:
      "The product-import feature fetches any URL the client supplies, including internal cloud-metadata endpoints — a textbook SSRF. Validate and resolve the target URL, then block private/link-local ranges (169.254.0.0/16, 10/8, 127/8, etc.) after DNS resolution to defeat rebinding. Restrict the importer to an allow-list of trusted hosts and route its egress through a proxy that enforces the same policy.",
    raw: `[HIGH] Server Side Request Forgery (CWE-918)
URL: https://demo.fruitbox-shop.io/rest/products/import?url=http://169.254.169.254/latest/meta-data/
Method: GET
Evidence: 200 OK body: "iam/security-credentials/…"
Confidence: High  CWE: 918  Plugin: 90034`,
  },
  {
    id: "f-18",
    severity: "LOW",
    type: "Content Security Policy Not Set",
    location: "/ (all responses)",
    evidence: "No Content-Security-Policy header present",
    confidence: 0.92,
    false_positive: false,
    source_tool: "OWASP ZAP",
    suggested_fix:
      "No Content-Security-Policy is defined, so the browser cannot help contain XSS or data-injection. Deploy a CSP starting in report-only mode to find violations, then enforce a strict policy: `default-src 'self'`, an explicit `script-src` without `unsafe-inline`, and `frame-ancestors 'none'`. Tighten iteratively using the violation reports.",
    raw: `[LOW] Content Security Policy (CSP) Header Not Set (CWE-693)
URL: https://demo.fruitbox-shop.io/
Evidence: no Content-Security-Policy header
Confidence: High  CWE: 693  Plugin: 10038`,
  },
];

// Streaming pipeline log shown while the scan "runs".
const SCAN_LOG = [
  { phase: "scanner", t: 200,  text: "› spider: crawling https://demo.fruitbox-shop.io …" },
  { phase: "scanner", t: 900,  text: "  discovered 47 URLs · 12 forms · 3 APIs" },
  { phase: "scanner", t: 1500, text: "› zap: active scan started (passive + injection rules)" },
  { phase: "scanner", t: 2300, text: "  testing /rest/products/search … SQLi candidate" },
  { phase: "scanner", t: 3000, text: "  testing auth flows … JWT alg=none candidate" },
  { phase: "scanner", t: 3700, text: "  18 raw alerts collected from OWASP ZAP" },
  { phase: "judge",   t: 4400, text: "› judge: triaging 18 findings (confidence + FP)" },
  { phase: "judge",   t: 5100, text: "  f-06 reflected XSS → response HTML-encoded → false positive" },
  { phase: "judge",   t: 5800, text: "  f-13 timestamp → i18n version key → false positive" },
  { phase: "judge",   t: 6400, text: "  drafting remediation guidance for 16 confirmed issues" },
  { phase: "judge",   t: 7100, text: "✓ triage complete · 2 likely false positives suppressed" },
];

const SEVERITY_ORDER = ["CRITICAL", "HIGH", "MEDIUM", "LOW", "INFO"];

// --- The isolated "API". Replace bodies with fetch() to the FastAPI service. ---
const api = {
  target: TARGET,
  severityOrder: SEVERITY_ORDER,
  scanLog: SCAN_LOG,

  // POST /scan { url } → returns when pipeline completes. Here: resolves instantly;
  // the UI drives timing off `scanLog`.
  async runScan(url) {
    return { ok: true, target: url, findingCount: FINDINGS.length };
  },

  // GET /findings → Finding[]
  async getFindings() {
    return FINDINGS.map((f) => ({ ...f }));
  },
};

window.PensureData = { api, FINDINGS, SCAN_LOG, SEVERITY_ORDER, TARGET };
