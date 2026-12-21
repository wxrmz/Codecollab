import asyncio
import json
import os
from dataclasses import dataclass, field
import httpx
from .realtime import notify_project

RUNNER_URL = os.getenv("RUNNER_URL", "http://runner:8080")
RUNNER_TOKEN = os.getenv("RUNNER_TOKEN", "")
BUFFER_CHARS = 64 * 1024


@dataclass
class Term:
    running: bool = False
    session: str | None = None
    file_name: str | None = None
    started_by: dict | None = None
    exit_code: int | None = None
    duration_ms: int | None = None
    output: str = ""
    seq: int = 0
    task: asyncio.Task | None = field(default=None, repr=False)

    def state(self) -> dict:
        return {"running": self.running, "session": self.session is not None, "file_name": self.file_name,
                "started_by": self.started_by, "exit_code": self.exit_code, "duration_ms": self.duration_ms,
                "output": self.output, "seq": self.seq}


class TerminalManager:
    def __init__(self):
        self.terms: dict[int, Term] = {}

    def get(self, project_id: int) -> Term:
        return self.terms.setdefault(project_id, Term())

    async def _emit_state(self, project_id: int) -> None:
        state = self.get(project_id).state()
        state.pop("output")
        await notify_project(project_id, "term_state", {"project_id": project_id, **state})

    async def _out(self, project_id: int, data: str) -> None:
        t = self.get(project_id)
        t.output = (t.output + data)[-BUFFER_CHARS:]
        t.seq += 1
        await notify_project(project_id, "term_output", {"project_id": project_id, "data": data, "seq": t.seq})

    def is_running(self, project_id: int) -> bool:
        return self.get(project_id).running

    async def start(self, project_id: int, user: dict, language: str, entry: str, files: list[dict],
                    cols: int, rows: int) -> dict:
        t = self.get(project_id)
        t.running, t.session, t.exit_code, t.duration_ms = True, None, None, None
        t.file_name, t.started_by, t.output = entry, user, ""
        await self._emit_state(project_id)
        await self._out(project_id, f"\x1b[2m$ run {entry}  · started by {user['username']}\x1b[0m\r\n")
        body = {"language": language, "entry": entry, "files": files, "cols": cols, "rows": rows}
        t.task = asyncio.create_task(self._relay(project_id, body))
        return t.state()

    async def _relay(self, project_id: int, body: dict) -> None:
        t = self.get(project_id)
        try:
            async with httpx.AsyncClient(timeout=httpx.Timeout(30, read=None)) as client:
                async with client.stream("POST", f"{RUNNER_URL}/session", json=body,
                                         headers={"X-Runner-Token": RUNNER_TOKEN}) as r:
                    if r.status_code != 200:
                        busy = r.status_code == 503
                        await self._out(project_id, "\x1b[31m" + ("The code runner is busy, try again in a moment."
                                                                  if busy else "The code runner failed.") + "\x1b[0m\r\n")
                        return
                    async for line in r.aiter_lines():
                        if not line:
                            continue
                        msg = json.loads(line)
                        kind = msg.get("type")
                        if kind == "start":
                            t.session = msg.get("id")
                            await self._emit_state(project_id)
                        elif kind == "output":
                            await self._out(project_id, str(msg.get("data", "")))
                        elif kind == "exit":
                            t.exit_code, t.duration_ms = msg.get("exit_code"), msg.get("duration_ms")
                            colour = "32" if t.exit_code == 0 else "31"
                            how = "stopped" if msg.get("stopped") else f"exited with code {t.exit_code}"
                            await self._out(project_id, f"\r\n\x1b[{colour}m● Process {how}\x1b[0m"
                                                        f"\x1b[2m · {t.duration_ms} ms\x1b[0m\r\n")
                        elif kind == "error":
                            await self._out(project_id, f"\x1b[31m{msg.get('message', 'error')}\x1b[0m\r\n")
        except (httpx.HTTPError, ValueError):
            await self._out(project_id, "\x1b[31mThe code runner is unavailable.\x1b[0m\r\n")
        finally:
            t.running, t.session, t.task = False, None, None
            await self._emit_state(project_id)

    async def _runner_call(self, path: str, payload: dict) -> None:
        try:
            async with httpx.AsyncClient(timeout=5) as client:
                await client.post(f"{RUNNER_URL}{path}", json=payload, headers={"X-Runner-Token": RUNNER_TOKEN})
        except httpx.HTTPError:
            pass

    async def send_input(self, project_id: int, data: str) -> None:
        t = self.get(project_id)
        if t.running and t.session:
            await self._runner_call("/session/input", {"id": t.session, "data": data})

    async def stop(self, project_id: int) -> None:
        t = self.get(project_id)
        if t.running and t.session:
            await self._runner_call("/session/kill", {"id": t.session})
        elif t.task:
            t.task.cancel()


manager = TerminalManager()
