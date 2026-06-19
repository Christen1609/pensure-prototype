"""verify_finding confirms/refutes header findings deterministically (no live HTTP)."""

from vuln_pipeline.verification import Verdict, verify_finding


def test_confirmed_when_header_absent():
    # CSP rule (10038); the response has no CSP header -> the finding holds -> confirmed.
    out = verify_finding("10038", "http://localhost:3000/", fetch=lambda url: {"Server": "nginx"})
    assert out["verdict"] == Verdict.CONFIRMED.value


def test_refuted_when_header_present():
    # CSP rule; the response DOES carry a CSP header (any casing) -> refuted.
    out = verify_finding(
        "10038",
        "http://localhost:3000/",
        fetch=lambda url: {"Content-Security-Policy": "default-src 'self'"},
    )
    assert out["verdict"] == Verdict.REFUTED.value


def test_unverifiable_for_unknown_rule():
    # 40012 (XSS) is exploit-class — no deterministic check -> unverifiable.
    out = verify_finding("40012", "http://localhost:3000/", fetch=lambda url: {})
    assert out["verdict"] == Verdict.UNVERIFIABLE.value


def test_unverifiable_when_fetch_fails():
    def boom(url):
        raise ConnectionError("connection refused")

    out = verify_finding("10038", "http://localhost:3000/", fetch=boom)
    assert out["verdict"] == Verdict.UNVERIFIABLE.value
