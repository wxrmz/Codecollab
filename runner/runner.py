import codecs
import fcntl
import hmac
import json
import os
import re
import resource
import secrets
import select
import shutil
import signal
import struct
import subprocess
import tempfile
import termios
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

TOKEN = os.environ.get("RUNNER_TOKEN", "")
LINT_TIMEOUT_S = 15
SESSION_TIMEOUT_S = int(os.environ.get("RUNNER_SESSION_TIMEOUT", "300"))
CPU_S = 10
COMPILE_CPU_S = 60
MAX_OUTPUT = 100 * 1024
MAX_SESSION_OUTPUT = 1024 * 1024
RUN_FSIZE = 8 * 1024 * 1024
COMPILE_FSIZE = 64 * 1024 * 1024
MEM_BYTES = 512 * 1024 * 1024
MAX_BODY = 8 * 1024 * 1024
MAX_FILES = 1000
MAX_INPUT = 4096
MAX_PROCS = 128
SLOTS = threading.BoundedSemaphore(int(os.environ.get("RUNNER_CONCURRENCY", "4")))
LINT_DIR = "/srv/lint"
GOCACHE = os.environ.get("GOCACHE", "/tmp/gocache")
CLEAN_ENV = {"PATH": "/usr/local/bin:/usr/bin:/bin", "HOME": "/tmp", "LANG": "C.UTF-8"}
TERM_ENV = {**CLEAN_ENV, "TERM": "xterm-256color", "PYTHONUNBUFFERED": "1",
            "GOCACHE": GOCACHE, "GOPATH": "/tmp/gopath", "GOTOOLCHAIN": "local",
            "GOTELEMETRY": "off", "CGO_ENABLED": "0"}
_PATH_RE = re.compile(r"^(?!/)(?!.*(?:^|/)\.\.?(?:/|$))[\w\-. /]{1,500}$")


def _limits(limit_memory: bool, cpu: int = CPU_S, fsize: int = MAX_OUTPUT * 10, tty: bool = False):
    def apply():
        resource.setrlimit(resource.RLIMIT_CPU, (cpu, cpu))
        resource.setrlimit(resource.RLIMIT_FSIZE, (fsize, fsize))
        resource.setrlimit(resource.RLIMIT_NPROC, (MAX_PROCS, MAX_PROCS))
        resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
        if limit_memory:
            resource.setrlimit(resource.RLIMIT_AS, (MEM_BYTES, MEM_BYTES))
        if tty:
            fcntl.ioctl(0, termios.TIOCSCTTY, 0)
    return apply


def _exec(cmd: list[str], cwd: str, stdin: str, limit_memory: bool = True, timeout: float = LINT_TIMEOUT_S):
    out_path, err_path = os.path.join(cwd, ".stdout"), os.path.join(cwd, ".stderr")
    with open(out_path, "wb") as out, open(err_path, "wb") as err:
        proc = subprocess.Popen(cmd, cwd=cwd, env=CLEAN_ENV, stdin=subprocess.PIPE, stdout=out, stderr=err,
                                start_new_session=True, preexec_fn=_limits(limit_memory))
        try:
            proc.communicate(stdin.encode("utf-8"), timeout=timeout)
        except subprocess.TimeoutExpired:
            pass
        finally:
            try:
                os.killpg(proc.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            proc.wait()
    with open(out_path, "rb") as fh:
        stdout = fh.read(MAX_OUTPUT).decode("utf-8", "replace")
    return stdout, "", proc.returncode


class PlanError(Exception):
    pass


def _sources(work: str, exts: tuple[str, ...], folder: str = "") -> list[str]:
    found = []
    for root, _, names in os.walk(os.path.join(work, folder)):
        if not folder and os.path.relpath(root, work).startswith(".bin"):
            continue
        for n in names:
            if n.endswith(exts) and not n.endswith("_test.go"):
                found.append(os.path.relpath(os.path.join(root, n), work))
        if folder:
            break
    return sorted(found)


def plan(language: str, entry: str, work: str) -> list[tuple[list[str], bool, bool]]:
    node = ["node", "--max-old-space-size=256", "--disable-warning=ExperimentalWarning"]
    if language == "python":
        return [(["python3", "-E", "-s", "-B", entry], True, False)]
    if language == "javascript":
        return [(node + [entry], False, False)]
    if language == "typescript":
        return [(node + ["--experimental-strip-types", entry], False, False)]
    if language == "java":
        with open(os.path.join(work, entry), encoding="utf-8", errors="replace") as fh:
            pkg = re.search(r"^\s*package\s+([\w.]+)\s*;", fh.read(), re.M)
        cls = os.path.splitext(os.path.basename(entry))[0]
        cls = f"{pkg.group(1)}.{cls}" if pkg else cls
        return [(["javac", "-J-Xmx256m", "-J-XX:+UseSerialGC", "-encoding", "UTF-8", "-d", ".bin",
                  *_sources(work, (".java",))], False, True),
                (["java", "-Xmx256m", "-XX:+UseSerialGC", "-Xss1m", "-cp", ".bin", cls], False, False)]
    if language == "c":
        return [(["gcc", "-std=c17", "-O1", "-Wall", "-o", ".bin/main", *_sources(work, (".c",)), "-lm"], True, True),
                ([".bin/main"], True, False)]
    if language == "cpp":
        return [(["g++", "-std=c++20", "-O1", "-Wall", "-o", ".bin/main",
                  *_sources(work, (".cpp", ".cc", ".cxx"))], False, True),
                ([".bin/main"], True, False)]
    if language == "go":
        files = ["./" + f for f in _sources(work, (".go",), os.path.dirname(entry))]
        return [(["go", "build", "-o", ".bin/main", *files], False, True),
                ([".bin/main"], False, False)]
    raise PlanError("unsupported language")


class Session:
    def __init__(self):
        self.id = secrets.token_hex(16)
        self.master: int | None = None
        self.proc: subprocess.Popen | None = None
        self.stopped = False
        self.lock = threading.Lock()

    def write(self, data: str) -> None:
        with self.lock:
            if self.master is not None:
                try:
                    os.write(self.master, data.encode("utf-8"))
                except OSError:
                    pass

    def kill(self) -> None:
        with self.lock:
            self.stopped = True
            if self.proc is not None:
                try:
                    os.killpg(self.proc.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass


SESSIONS: dict[str, Session] = {}


def _write_files(work: str, files) -> None:
    if not isinstance(files, list) or not 0 < len(files) <= MAX_FILES:
        raise PlanError("bad files")
    root = os.path.realpath(work)
    for f in files:
        path, content = (f.get("path"), f.get("content")) if isinstance(f, dict) else (None, None)
        if (not isinstance(path, str) or not isinstance(content, str) or not _PATH_RE.match(path)
                or path.split("/")[0] == ".bin"):
            raise PlanError("bad file")
        full = os.path.realpath(os.path.join(work, path))
        if not full.startswith(root + os.sep):
            raise PlanError("bad file")
        os.makedirs(os.path.dirname(full), exist_ok=True)
        with open(full, "w", encoding="utf-8") as fh:
            fh.write(content)


def run_session(sess: Session, req: dict, emit) -> None:
    start = time.monotonic()
    deadline = start + SESSION_TIMEOUT_S
    work = tempfile.mkdtemp(prefix="run-")
    sent = 0
    decoder = codecs.getincrementaldecoder("utf-8")("replace")
    code: int | None = None
    try:
        entry, language = req.get("entry"), req.get("language")
        if not isinstance(entry, str) or not _PATH_RE.match(entry) or not isinstance(language, str):
            raise PlanError("bad request")
        _write_files(work, req.get("files"))
        if not os.path.isfile(os.path.join(work, entry)):
            raise PlanError("entry file missing")
        os.makedirs(os.path.join(work, ".bin"), exist_ok=True)
        cols = min(max(int(req.get("cols") or 100), 20), 400)
        rows = min(max(int(req.get("rows") or 24), 5), 200)
        steps = plan(language, entry, work)
        for argv, limit_memory, compiling in steps:
            if sess.stopped:
                break
            master, slave = os.openpty()
            fcntl.ioctl(master, termios.TIOCSWINSZ, struct.pack("HHHH", rows, cols, 0, 0))
            limits = _limits(limit_memory, COMPILE_CPU_S if compiling else CPU_S,
                             COMPILE_FSIZE if compiling else RUN_FSIZE, tty=True)
            try:
                proc = subprocess.Popen(argv, cwd=work, env=TERM_ENV, stdin=slave, stdout=slave, stderr=slave,
                                        start_new_session=True, preexec_fn=limits, close_fds=True)
            except (OSError, subprocess.SubprocessError):
                os.close(master)
                os.close(slave)
                raise PlanError("could not start the program") from None
            os.close(slave)
            with sess.lock:
                sess.master, sess.proc = master, proc
            if sess.stopped:
                sess.kill()
            exited_at = None
            try:
                while True:
                    now = time.monotonic()
                    if now >= deadline:
                        sess.kill()
                        emit("output", f"\r\n\x1b[33mStopped: the {SESSION_TIMEOUT_S // 60}-minute time limit was reached.\x1b[0m\r\n")
                        break
                    ready, _, _ = select.select([master], [], [], 0.1)
                    if ready:
                        try:
                            data = os.read(master, 8192)
                        except OSError:
                            data = b""
                        if not data:
                            break
                        sent += len(data)
                        emit("output", decoder.decode(data))
                        if sent > MAX_SESSION_OUTPUT:
                            sess.kill()
                            emit("output", "\r\n\x1b[33mStopped: output limit (1 MB) reached.\x1b[0m\r\n")
                            break
                    elif proc.poll() is not None:
                        exited_at = exited_at or now
                        if now - exited_at > 0.3:
                            break
            finally:
                with sess.lock:
                    sess.master = None
                    try:
                        os.killpg(proc.pid, signal.SIGKILL)
                    except ProcessLookupError:
                        pass
                proc.wait()
                os.close(master)
            code = proc.returncode
            if code == -signal.SIGXCPU or (code == -signal.SIGKILL and not sess.stopped):
                emit("output", "\r\n\x1b[33mStopped: CPU time limit exceeded.\x1b[0m\r\n")
            elif code == -signal.SIGXFSZ:
                emit("output", "\r\n\x1b[33mStopped: file size limit exceeded.\x1b[0m\r\n")
            if code != 0 or sess.stopped:
                break
    finally:
        shutil.rmtree(work, ignore_errors=True)
    emit("exit", {"exit_code": code if code is not None else -1, "stopped": sess.stopped,
                  "duration_ms": int((time.monotonic() - start) * 1000)})


def lint_js(content: str) -> dict:
    work = tempfile.mkdtemp(prefix="lint-")
    try:
        esm = re.search(r"^\s*(import|export)\s", content, re.M)
        name = os.path.join(work, "main.mjs" if esm else "main.cjs")
        stdout, _, code = _exec(["node", "--max-old-space-size=256",
                                 os.path.join(LINT_DIR, "node_modules/eslint/bin/eslint.js"),
                                 "--config", os.path.join(LINT_DIR, "eslint.config.mjs"), "--format", "json",
                                 "--stdin", "--stdin-filename", name], work, content, limit_memory=False)
    finally:
        shutil.rmtree(work, ignore_errors=True)
    try:
        messages = json.loads(stdout)[0]["messages"] if code in (0, 1) else None
    except (ValueError, LookupError, TypeError):
        messages = None
    if messages is None:
        return {"error": "lint failed"}
    return {"issues": [
        {"line_number": m.get("line") or 1, "column": m.get("column"),
         "issue_type": m.get("ruleId") or "syntax", "message": str(m.get("message", ""))[:500],
         "severity": "error" if m.get("fatal") or m.get("severity") == 2 else "warning"}
        for m in messages
    ]}


class Handler(BaseHTTPRequestHandler):
    def _send(self, status: int, body: dict):
        data = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        self._send(200, {"ok": True}) if self.path == "/health" else self._send(404, {"error": "not found"})

    def do_POST(self):
        if self.path not in ("/session", "/session/input", "/session/kill", "/lint"):
            return self._send(404, {"error": "not found"})
        if not TOKEN or not hmac.compare_digest(self.headers.get("X-Runner-Token", ""), TOKEN):
            return self._send(401, {"error": "unauthorized"})
        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0 or length > MAX_BODY:
            return self._send(413, {"error": "request too large"})
        try:
            req = json.loads(self.rfile.read(length))
            if not isinstance(req, dict):
                raise TypeError("body must be an object")
        except Exception:
            return self._send(400, {"error": "bad request"})

        if self.path in ("/session/input", "/session/kill"):
            sess = SESSIONS.get(req.get("id") if isinstance(req.get("id"), str) else "")
            if not sess:
                return self._send(404, {"error": "no such session"})
            if self.path == "/session/kill":
                sess.kill()
            else:
                data = req.get("data")
                if not isinstance(data, str) or len(data) > MAX_INPUT:
                    return self._send(400, {"error": "bad request"})
                sess.write(data)
            return self._send(200, {"ok": True})

        if not SLOTS.acquire(blocking=False):
            return self._send(503, {"error": "busy"})
        try:
            if self.path == "/lint":
                content = req.get("content")
                if not isinstance(content, str):
                    return self._send(400, {"error": "bad request"})
                result = lint_js(content)
                return self._send(500 if "error" in result else 200, result)
            self._session(req)
        finally:
            SLOTS.release()

    def _session(self, req: dict):
        self.send_response(200)
        self.send_header("Content-Type", "application/x-ndjson")
        self.end_headers()
        sess = Session()
        SESSIONS[sess.id] = sess

        def emit(kind, payload):
            obj = {"type": kind, **payload} if isinstance(payload, dict) else {"type": kind, "data": payload}
            self.wfile.write(json.dumps(obj).encode() + b"\n")
            self.wfile.flush()

        try:
            emit("start", {"id": sess.id})
            run_session(sess, req, emit)
        except PlanError as e:
            try:
                emit("error", {"message": str(e)})
            except OSError:
                pass
        except (BrokenPipeError, ConnectionResetError):
            sess.kill()
        finally:
            SESSIONS.pop(sess.id, None)

    def log_message(self, fmt, *args):
        pass


def _warm_go():
    work = tempfile.mkdtemp(prefix="warm-")
    try:
        with open(os.path.join(work, "main.go"), "w") as fh:
            fh.write('package main\nimport ("bufio"; "fmt"; "os"; "strings"; "strconv"; "sort"; "math")\n'
                     'func main() { _ = bufio.NewReader(os.Stdin); fmt.Println(strings.TrimSpace(strconv.Itoa(1)), '
                     'sort.IntsAreSorted(nil), math.Pi) }\n')
        subprocess.run(["go", "build", "-o", "main", "./main.go"], cwd=work, env=TERM_ENV, timeout=300,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=False)
    except (OSError, subprocess.SubprocessError):
        pass
    finally:
        shutil.rmtree(work, ignore_errors=True)


if __name__ == "__main__":
    if not TOKEN:
        raise SystemExit("RUNNER_TOKEN is required")
    threading.Thread(target=_warm_go, daemon=True).start()
    ThreadingHTTPServer(("0.0.0.0", int(os.environ.get("PORT", "8080"))), Handler).serve_forever()
