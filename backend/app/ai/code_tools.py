import io
import json
import os
from pathlib import Path
import re
import shutil
import sqlite3
import subprocess
import sys
import tempfile
from typing import Any
import httpx
from langchain_core.tools import tool
from pydantic import BaseModel, Field

WORKSPACE_ROOT = Path(__file__).resolve().parents[3]
IGNORED_DIRS = {
    ".git",
    "node_modules",
    "venv",
    ".venv",
    "__pycache__",
    "dist",
    ".pytest_cache",
}
BLOCKED_NAMES = {".env", ".env.local", ".env.production", ".env.development"}
WANDBOX_COMPILE_URL = "https://wandbox.org/api/compile.json"
CODAPI_EXEC_URL = "https://api.codapi.org/v1/exec"

CODAPI_SANDBOXES: dict[str, str] = {
    "c": "gcc",
    "cpp": "cpp",
    "java": "java",
    "go": "go",
    "rust": "rust",
    "csharp": "dotnet",
    "kotlin": "kotlin",
    "swift": "swift",
    "php": "php",
    "ruby": "ruby",
    "lua": "lua",
    "zig": "zig",
    "haskell": "haskell",
    "elixir": "elixir",
}

LANGUAGE_ALIASES: dict[str, str] = {
    "py": "python",
    "python3": "python",
    "js": "javascript",
    "jsx": "javascript",
    "mjs": "javascript",
    "cjs": "javascript",
    "ts": "typescript",
    "tsx": "typescript",
    "c++": "cpp",
    "cc": "cpp",
    "cxx": "cpp",
    "cs": "csharp",
    "c#": "csharp",
    "dotnet": "csharp",
    "golang": "go",
    "rs": "rust",
    "rb": "ruby",
    "kt": "kotlin",
    "sh": "bash",
    "shell": "bash",
    "zsh": "bash",
    "ps1": "powershell",
    "pwsh": "powershell",
    "pl": "perl",
    "hs": "haskell",
    "ex": "elixir",
    "exs": "elixir",
    "jl": "julia",
    "ml": "ocaml",
    "pas": "pascal",
    "sqlite": "sql",
    "sqlite3": "sql",
    "mysql": "sql",
    "postgres": "sql",
    "postgresql": "sql",
}

WANDBOX_COMPILERS: dict[str, str] = {
    "c": "gcc-13.2.0-c",
    "cpp": "gcc-13.2.0",
    "java": "openjdk-jdk-22+36",
    "go": "go-1.27.4",
    "rust": "rust-1.100.0",
    "csharp": "dotnetcore-8.0.402",
    "php": "php-8.3.12",
    "ruby": "ruby-3.4.9",
    "swift": "swift-6.0.1",
    "scala": "scala-3.5.1",
    "lua": "lua-5.4.7",
    "r": "r-4.4.1",
    "perl": "perl-5.44.0",
    "bash": "bash",
    "haskell": "ghc-9.10.1",
    "elixir": "elixir-1.17.3",
    "zig": "zig-0.16.0",
    "julia": "julia-1.10.5",
    "nim": "nim-2.4.2",
    "ocaml": "ocaml-5.2.0",
    "groovy": "groovy-4.0.23",
    "pascal": "fpc-3.2.2",
    "d": "dmd-2.109.1",
    "crystal": "crystal-1.13.3",
    "erlang": "erlang-27.1",
    "javascript": "nodejs-20.17.0",
    "typescript": "typescript-5.6.2",
    "python": "cpython-3.15.2",
    "sql": "sqlite-3.46.1",
}

SUPPORTED_LANGUAGES: list[dict[str, Any]] = [
    {"id": "python", "label": "Python", "ext": "py", "runnable": True},
    {"id": "javascript", "label": "JavaScript", "ext": "js", "runnable": True},
    {"id": "typescript", "label": "TypeScript", "ext": "ts", "runnable": True},
    {"id": "c", "label": "C", "ext": "c", "runnable": True},
    {"id": "cpp", "label": "C++", "ext": "cpp", "runnable": True},
    {"id": "java", "label": "Java", "ext": "java", "runnable": True},
    {"id": "go", "label": "Go", "ext": "go", "runnable": True},
    {"id": "rust", "label": "Rust", "ext": "rs", "runnable": True},
    {"id": "csharp", "label": "C#", "ext": "cs", "runnable": True},
    {"id": "sql", "label": "SQL (SQLite)", "ext": "sql", "runnable": True},
    {"id": "php", "label": "PHP", "ext": "php", "runnable": True},
    {"id": "ruby", "label": "Ruby", "ext": "rb", "runnable": True},
    {"id": "bash", "label": "Bash / Shell", "ext": "sh", "runnable": True},
    {"id": "powershell", "label": "PowerShell", "ext": "ps1", "runnable": True},
    {"id": "swift", "label": "Swift", "ext": "swift", "runnable": True},
    {"id": "kotlin", "label": "Kotlin", "ext": "kt", "runnable": True},
    {"id": "scala", "label": "Scala", "ext": "scala", "runnable": True},
    {"id": "lua", "label": "Lua", "ext": "lua", "runnable": True},
    {"id": "r", "label": "R", "ext": "r", "runnable": True},
    {"id": "perl", "label": "Perl", "ext": "pl", "runnable": True},
    {"id": "haskell", "label": "Haskell", "ext": "hs", "runnable": True},
    {"id": "elixir", "label": "Elixir", "ext": "ex", "runnable": True},
    {"id": "zig", "label": "Zig", "ext": "zig", "runnable": True},
    {"id": "julia", "label": "Julia", "ext": "jl", "runnable": True},
    {"id": "nim", "label": "Nim", "ext": "nim", "runnable": True},
    {"id": "ocaml", "label": "OCaml", "ext": "ml", "runnable": True},
    {"id": "groovy", "label": "Groovy", "ext": "groovy", "runnable": True},
    {"id": "pascal", "label": "Pascal", "ext": "pas", "runnable": True},
    {"id": "d", "label": "D", "ext": "d", "runnable": True},
    {"id": "crystal", "label": "Crystal", "ext": "cr", "runnable": True},
    {"id": "erlang", "label": "Erlang", "ext": "erl", "runnable": True},
    {"id": "json", "label": "JSON (Validate)", "ext": "json", "runnable": True},
    {"id": "html", "label": "HTML / Preview", "ext": "html", "runnable": False},
    {"id": "css", "label": "CSS", "ext": "css", "runnable": False},
    {"id": "markdown", "label": "Markdown", "ext": "md", "runnable": False},
]


class RunPythonInput(BaseModel):
    code: str = Field(..., min_length=1, description="Python 3 source code to execute")


class RunCodeInput(BaseModel):
    code: str = Field(..., min_length=1, description="Source code to compile/execute")
    language: str = Field(
        default="python",
        description="Programming language id (python, javascript, typescript, c, cpp, java, go, rust, csharp, sql, php, ruby, bash, powershell, swift, scala, lua, r, perl, haskell, elixir, zig, julia, etc.)",
    )
    stdin: str = Field(default="", description="Optional standard input string")


class SearchCodeInput(BaseModel):
    query: str = Field(..., min_length=1, description="Function, route, symbol, or text pattern to search")
    sub_path: str = Field(default="", description="Optional relative folder inside repo (e.g. 'backend/app' or 'frontend/src')")


class ReadFileInput(BaseModel):
    file_path: str = Field(..., min_length=1, description="Workspace-relative path (e.g. 'backend/app/ai/tools.py')")
    start_line: int = Field(default=1, ge=1, description="1-based start line")
    end_line: int = Field(default=120, ge=1, description="1-based inclusive end line (max 160 lines per read)")


def normalize_language(language: str) -> str:
    cleaned = (language or "python").strip().lower()
    return LANGUAGE_ALIASES.get(cleaned, cleaned)


def _safe_resolve(rel_path: str) -> Path:
    cleaned = (rel_path or ".").strip().lstrip("/\\") or "."
    candidate = (WORKSPACE_ROOT / cleaned).resolve()
    if not candidate.is_relative_to(WORKSPACE_ROOT):
        raise ValueError("Path must stay inside the workspace root.")
    if any(part in IGNORED_DIRS or part in BLOCKED_NAMES or part.startswith(".env") for part in candidate.parts):
        raise ValueError("Access to protected/environment directories or files is blocked.")
    return candidate


def _scrubbed_env() -> dict[str, str]:
    allowed = ("PATH", "SYSTEMROOT", "TEMP", "TMP", "WINDIR", "COMSPEC")
    env = {k: os.environ[k] for k in allowed if k in os.environ}
    env["PYTHONIOENCODING"] = "utf-8"
    return env


def _cap_output(text: str, limit: int = 3500) -> str:
    stripped = (text or "").strip()
    if len(stripped) > limit:
        return stripped[:limit] + "\n...[truncated]"
    return stripped


def _run_local_subprocess(
    cmd: list[str],
    *,
    stdin: str = "",
    timeout_seconds: int = 10,
    language: str,
) -> dict[str, Any]:
    try:
        proc = subprocess.run(
            cmd,
            cwd=str(WORKSPACE_ROOT),
            env=_scrubbed_env(),
            input=stdin or None,
            capture_output=True,
            text=True,
            timeout=timeout_seconds,
        )
        return {
            "language": language,
            "engine": "local",
            "returncode": proc.returncode,
            "stdout": _cap_output(proc.stdout),
            "stderr": _cap_output(proc.stderr, 1500),
            "timed_out": False,
        }
    except subprocess.TimeoutExpired:
        return {
            "language": language,
            "engine": "local",
            "returncode": -1,
            "stdout": "",
            "stderr": f"Execution timed out after {timeout_seconds}s.",
            "timed_out": True,
        }


def _find_node() -> str | None:
    node = shutil.which("node")
    if node:
        return node
    win_default = Path(r"D:\New folder\node.exe")
    return str(win_default) if win_default.is_file() else None


def _run_local_sql(code: str) -> dict[str, Any]:
    out = io.StringIO()
    conn = sqlite3.connect(":memory:")
    try:
        cur = conn.cursor()
        # Split statements cleanly while supporting multiple queries and final SELECT printing
        statements = [s.strip() for s in code.split(";") if s.strip()]
        for stmt in statements:
            cur.execute(stmt)
            if cur.description:
                cols = [d[0] for d in cur.description]
                rows = cur.fetchall()
                out.write(" | ".join(cols) + "\n")
                out.write("-+-".join("-" * max(len(c), 3) for c in cols) + "\n")
                for row in rows[:200]:
                    out.write(" | ".join(str(v) for v in row) + "\n")
                if len(rows) > 200:
                    out.write(f"...({len(rows) - 200} more rows)\n")
        conn.commit()
        return {
            "language": "sql",
            "engine": "local-sqlite3",
            "returncode": 0,
            "stdout": _cap_output(out.getvalue() or f"OK ({cur.rowcount} rows affected)"),
            "stderr": "",
            "timed_out": False,
        }
    except sqlite3.Error as exc:
        return {
            "language": "sql",
            "engine": "local-sqlite3",
            "returncode": 1,
            "stdout": _cap_output(out.getvalue()),
            "stderr": str(exc),
            "timed_out": False,
        }
    finally:
        conn.close()


def _run_local_json(code: str) -> dict[str, Any]:
    try:
        parsed = json.loads(code)
        return {
            "language": "json",
            "engine": "local-json",
            "returncode": 0,
            "stdout": _cap_output(json.dumps(parsed, indent=2, ensure_ascii=False)),
            "stderr": "",
            "timed_out": False,
        }
    except json.JSONDecodeError as exc:
        return {
            "language": "json",
            "engine": "local-json",
            "returncode": 1,
            "stdout": "",
            "stderr": f"Invalid JSON: {exc}",
            "timed_out": False,
        }


def _run_via_codapi(code: str, language: str, stdin: str = "") -> dict[str, Any]:
    sandbox = CODAPI_SANDBOXES[language]
    files = {"": code}
    if stdin:
        files["stdin"] = stdin
    response = httpx.post(
        CODAPI_EXEC_URL,
        json={"sandbox": sandbox, "command": "run", "files": files},
        timeout=25.0,
    )
    response.raise_for_status()
    data = response.json()
    ok = bool(data.get("ok"))
    return {
        "language": language,
        "engine": f"codapi ({sandbox})",
        "returncode": 0 if ok else 1,
        "stdout": _cap_output(data.get("stdout") or ""),
        "stderr": _cap_output(data.get("stderr") or "", 1500),
        "timed_out": False,
    }


def _run_via_wandbox(code: str, language: str, stdin: str = "") -> dict[str, Any]:
    compiler = WANDBOX_COMPILERS.get(language)
    if not compiler:
        raise ValueError(f"Unsupported execution language '{language}'.")

    prepared_code = (
        re.sub(r"\bpublic\s+(class|interface|enum)\b", r"\1", code)
        if language == "java"
        else code
    )
    payload: dict[str, Any] = {"compiler": compiler, "code": prepared_code}
    if stdin:
        payload["stdin"] = stdin

    response = httpx.post(WANDBOX_COMPILE_URL, json=payload, timeout=25.0)
    response.raise_for_status()
    data = response.json()

    status_raw = data.get("status")
    try:
        returncode = int(status_raw) if status_raw not in (None, "") else 0
    except ValueError:
        returncode = 1

    compiler_err = (data.get("compiler_error") or "").strip()
    compiler_out = (data.get("compiler_output") or "").strip()
    prog_out = (data.get("program_output") or "").strip()
    prog_err = (data.get("program_error") or "").strip()
    combined_err = "\n".join(part for part in [compiler_err, prog_err] if part)
    combined_out = "\n".join(part for part in [prog_out, compiler_out] if part)

    if compiler_err and returncode == 0:
        returncode = 1

    return {
        "language": language,
        "engine": f"wandbox ({compiler})",
        "returncode": returncode,
        "stdout": _cap_output(combined_out),
        "stderr": _cap_output(combined_err, 1500),
        "timed_out": False,
    }


def _run_remote(code: str, language: str, stdin: str = "") -> dict[str, Any]:
    if language in CODAPI_SANDBOXES:
        try:
            return _run_via_codapi(code, language, stdin=stdin)
        except Exception as codapi_exc:
            if language in WANDBOX_COMPILERS:
                return _run_via_wandbox(code, language, stdin=stdin)
            raise codapi_exc
    return _run_via_wandbox(code, language, stdin=stdin)


def execute_code(
    code: str,
    language: str = "python",
    stdin: str = "",
    timeout_seconds: int = 10,
) -> dict[str, Any]:
    """Execute code across Python, JS/TS, SQL, PowerShell, and 25+ compiled/script languages."""
    snippet = (code or "").strip()
    if not snippet:
        raise ValueError("Code cannot be empty.")

    lang = normalize_language(language)

    if lang == "python":
        return _run_local_subprocess(
            [sys.executable, "-I", "-c", snippet],
            stdin=stdin,
            timeout_seconds=timeout_seconds,
            language=lang,
        )

    if lang == "javascript":
        node = _find_node()
        if node:
            with tempfile.NamedTemporaryFile("w", suffix=".mjs", encoding="utf-8", delete=False) as tf:
                tf.write(snippet)
                temp_path = tf.name
            try:
                return _run_local_subprocess(
                    [node, temp_path],
                    stdin=stdin,
                    timeout_seconds=timeout_seconds,
                    language=lang,
                )
            finally:
                try:
                    os.unlink(temp_path)
                except OSError:
                    pass

    if lang == "typescript":
        node = _find_node()
        if node:
            with tempfile.NamedTemporaryFile("w", suffix=".ts", encoding="utf-8", delete=False) as tf:
                tf.write(snippet)
                temp_path = tf.name
            try:
                return _run_local_subprocess(
                    [node, temp_path],
                    stdin=stdin,
                    timeout_seconds=timeout_seconds,
                    language=lang,
                )
            finally:
                try:
                    os.unlink(temp_path)
                except OSError:
                    pass

    if lang == "sql":
        return _run_local_sql(snippet)

    if lang == "json":
        return _run_local_json(snippet)

    if lang == "powershell":
        ps = shutil.which("powershell") or shutil.which("pwsh")
        if not ps:
            raise RuntimeError("PowerShell runtime is not available on this host.")
        return _run_local_subprocess(
            [ps, "-NoProfile", "-NonInteractive", "-Command", snippet],
            stdin=stdin,
            timeout_seconds=timeout_seconds,
            language=lang,
        )

    return _run_remote(snippet, lang, stdin=stdin)


def execute_python_snippet(code: str, timeout_seconds: int = 8) -> dict[str, Any]:
    """Run Python 3 snippet in an isolated subprocess without .env secrets."""
    return execute_code(code, language="python", timeout_seconds=timeout_seconds)


def _format_exec_output(res: dict[str, Any]) -> str:
    parts = [f"Language: {res['language']} ({res['engine']}) | Exit code: {res['returncode']}"]
    if res["stdout"]:
        parts.append(f"Stdout:\n{res['stdout']}")
    if res["stderr"]:
        parts.append(f"Stderr:\n{res['stderr']}")
    if not res["stdout"] and not res["stderr"]:
        parts.append("(no output produced)")
    return "\n\n".join(parts)


@tool("run_code", args_schema=RunCodeInput)
def run_code(code: str, language: str = "python", stdin: str = "") -> str:
    """Compile and execute code in Python, JavaScript, TypeScript, C, C++, Java, Go, Rust, C#, SQL, PHP, Ruby, Bash, PowerShell, Swift, Scala, Lua, R, Perl, Haskell, Elixir, Zig, Julia, or validate JSON."""
    res = execute_code(code=code, language=language, stdin=stdin)
    return _format_exec_output(res)


@tool("run_python_code", args_schema=RunPythonInput)
def run_python_code(code: str) -> str:
    """Execute Python 3 code in an isolated subprocess to verify calculations, algorithms, JSON/text transforms, or code behavior."""
    return _format_exec_output(execute_python_snippet(code))


@tool("search_workspace_code", args_schema=SearchCodeInput)
def search_workspace_code(query: str, sub_path: str = "") -> str:
    """Search repository source files (backend/app and frontend/src) for function names, classes, routes, or text."""
    target = _safe_resolve(sub_path or ".")
    if not target.exists():
        return f"Path '{sub_path}' does not exist."

    needle = query.strip().lower()
    if not needle:
        return "Search query cannot be empty."

    hits: list[str] = []
    files = [target] if target.is_file() else target.rglob("*")
    for fpath in files:
        if fpath.is_dir():
            continue
        if any(part in IGNORED_DIRS or part in BLOCKED_NAMES or part.startswith(".env") for part in fpath.parts):
            continue
        if fpath.suffix.lower() not in {".py", ".js", ".jsx", ".ts", ".tsx", ".css", ".json", ".md", ".txt", ".html"}:
            continue
        try:
            content = fpath.read_text(encoding="utf-8", errors="ignore")
        except Exception:
            continue
        rel = fpath.relative_to(WORKSPACE_ROOT).as_posix()
        for line_no, line in enumerate(content.splitlines(), start=1):
            if needle in line.lower():
                hits.append(f"{rel}:{line_no}: {line.strip()[:160]}")
                if len(hits) >= 25:
                    return "\n".join(hits)
    return "\n".join(hits) if hits else f"No matches found for '{query}'."


@tool("read_workspace_file", args_schema=ReadFileInput)
def read_workspace_file(file_path: str, start_line: int = 1, end_line: int = 120) -> str:
    """Read lines from a source file inside the repository (protected files like .env are excluded)."""
    target = _safe_resolve(file_path)
    if not target.is_file():
        return f"File '{file_path}' does not exist."

    lines = target.read_text(encoding="utf-8", errors="ignore").splitlines()
    start = max(1, start_line)
    end = min(len(lines), start + 159, max(start, end_line))
    numbered = [f"{idx}: {lines[idx - 1]}" for idx in range(start, end + 1)]
    rel = target.relative_to(WORKSPACE_ROOT).as_posix()
    header = f"File: {rel} (lines {start}-{end} of {len(lines)})"
    return header + "\n" + "\n".join(numbered)


CODE_TOOLS = [run_code, run_python_code, search_workspace_code, read_workspace_file]
