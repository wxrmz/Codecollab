import json
import os
import subprocess
import sys
import httpx
from .python_analyzer import analyze_python
from .java_analyzer import analyze_java

RUFF_RULES = "E4,E7,E9,F,B"
_ERROR_CODES = ("invalid-syntax", "E9", "F63", "F7", "F82")


def _ruff(content: str) -> list[dict]:
    try:
        proc = subprocess.run(
            [sys.executable, "-m", "ruff", "check", "--isolated", "--no-cache", "--select", RUFF_RULES,
             "--output-format", "json", "--stdin-filename", "main.py", "-"],
            input=content, capture_output=True, text=True, timeout=20,
        )
        items = json.loads(proc.stdout or "[]")
    except (OSError, subprocess.TimeoutExpired, json.JSONDecodeError):
        return []
    return [
        {
            "line_number": it["location"]["row"],
            "column": it["location"]["column"],
            "issue_type": it.get("code") or "ruff",
            "severity": "error" if str(it.get("code")).startswith(_ERROR_CODES) else "warning",
            "message": it["message"],
        }
        for it in items
    ]


def _eslint(content: str) -> list[dict]:
    try:
        r = httpx.post(f"{os.getenv('RUNNER_URL', 'http://runner:8080')}/lint", timeout=30,
                       headers={"X-Runner-Token": os.getenv("RUNNER_TOKEN", "")}, json={"content": content})
        r.raise_for_status()
        keys = ("line_number", "column", "issue_type", "severity", "message")
        return [{k: i.get(k) for k in keys} for i in r.json()["issues"] if isinstance(i, dict)]
    except (httpx.HTTPError, ValueError, KeyError, TypeError):
        return []


def analyze_code(filename: str, content: str) -> list[dict]:
    if filename.endswith(".py"):
        lint = _ruff(content)
        own = analyze_python(content)
        if any(i["issue_type"] == "invalid-syntax" for i in lint):
            own = [i for i in own if i["issue_type"] != "syntax_error"]
        issues = lint + own
    elif filename.endswith((".js", ".mjs", ".cjs")):
        issues = _eslint(content)
    elif filename.endswith(".java"):
        issues = analyze_java(content)
    else:
        return []
    for i in issues:
        i.setdefault("column", None)
        i.setdefault("severity", "error" if i["issue_type"] in ("syntax_error", "parse_error") else "warning")
        if i["issue_type"] == "duplicate_code":
            i["severity"] = "info"
    return sorted(issues, key=lambda i: (i["line_number"], i["column"] or 0))
