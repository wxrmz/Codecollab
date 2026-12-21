"use client";

import * as Y from "yjs";
import { WebsocketProvider } from "y-websocket";
import type * as MonacoNS from "monaco-editor";
import { API_URL } from "@/lib/api";

type Monaco = typeof MonacoNS;
type Editor = MonacoNS.editor.IStandaloneCodeEditor;
type Model = MonacoNS.editor.ITextModel;

const WS_URL = API_URL.replace(/^http/, "ws") + "/yjs";
const TEXT_NAME = "content";

const PALETTE = ["#f0f0f0", "#b4b4b4", "#d8d8d8", "#9a9a9a", "#e4e4e4", "#c4c4c4", "#a8a8a8", "#cccccc"];
export const colorFor = (id: number) => PALETTE[Math.abs(id) % PALETTE.length];

const safeName = (v: unknown) => String(v ?? "").replace(/[^\w.\- ]/g, "").slice(0, 24) || "user";
const safeColor = (v: unknown) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v : "#888888");

export interface CollabSession {
  provider: WebsocketProvider;
  doc: Y.Doc;
  text: Y.Text;
  destroy: () => void;
}

export function connectFile(fileId: number, onStatus: (s: "connecting" | "synced" | "offline") => void): CollabSession {
  const doc = new Y.Doc();
  const provider = new WebsocketProvider(WS_URL, `file-${fileId}`, doc, {
    disableBc: true,
  });
  onStatus("connecting");
  provider.on("sync", (synced: boolean) => onStatus(synced ? "synced" : "connecting"));
  provider.on("status", (e: { status: string }) => { if (e.status === "disconnected") onStatus("offline"); });
  return {
    provider, doc, text: doc.getText(TEXT_NAME),
    destroy: () => { provider.destroy(); doc.destroy(); },
  };
}

export class MonacoBinding {
  private muted = false;
  private disposers: (() => void)[] = [];
  private decorations: MonacoNS.editor.IEditorDecorationsCollection;
  private style: HTMLStyleElement;

  constructor(
    private monaco: Monaco,
    private session: CollabSession,
    private model: Model,
    private editor: Editor,
    user: { id: number; name: string },
    onLocalChange: () => void,
  ) {
    const { text, doc, provider } = session;
    model.setEOL(monaco.editor.EndOfLineSequence.LF);
    this.mute(() => model.setValue(text.toString()));

    const onRemote = (event: Y.YTextEvent, tr: Y.Transaction) => {
      if (tr.origin === this) return;
      const edits: MonacoNS.editor.IIdentifiedSingleEditOperation[] = [];
      let index = 0;
      for (const op of event.delta) {
        if (op.retain !== undefined) index += op.retain;
        else if (typeof op.insert === "string") {
          const p = model.getPositionAt(index);
          edits.push({ range: new monaco.Range(p.lineNumber, p.column, p.lineNumber, p.column), text: op.insert });
        } else if (op.delete !== undefined) {
          const a = model.getPositionAt(index), b = model.getPositionAt(index + op.delete);
          edits.push({ range: new monaco.Range(a.lineNumber, a.column, b.lineNumber, b.column), text: "" });
          index += op.delete;
        }
      }
      this.mute(() => model.applyEdits(edits));
      this.renderCursors();
    };
    text.observe(onRemote);
    this.disposers.push(() => text.unobserve(onRemote));

    const sub = model.onDidChangeContent((e) => {
      if (this.muted) return;
      doc.transact(() => {
        [...e.changes].sort((a, b) => b.rangeOffset - a.rangeOffset).forEach((c) => {
          if (c.rangeLength) text.delete(c.rangeOffset, c.rangeLength);
          if (c.text) text.insert(c.rangeOffset, c.text);
        });
      }, this);
      onLocalChange();
    });
    this.disposers.push(() => sub.dispose());

    const aw = provider.awareness;
    aw.setLocalStateField("user", { name: user.name, color: colorFor(user.id) });
    const publishSelection = () => {
      const sel = editor.getSelection();
      if (!sel || editor.getModel() !== model) return;
      const rel = (pos: MonacoNS.IPosition) =>
        Y.relativePositionToJSON(Y.createRelativePositionFromTypeIndex(text, model.getOffsetAt(pos)));
      aw.setLocalStateField("selection", { anchor: rel(sel.getStartPosition()), head: rel(sel.getEndPosition()) });
    };
    const selSub = editor.onDidChangeCursorSelection(publishSelection);
    this.disposers.push(() => selSub.dispose());

    this.style = document.createElement("style");
    document.head.appendChild(this.style);
    this.decorations = editor.createDecorationsCollection();
    const onAwareness = () => this.renderCursors();
    aw.on("change", onAwareness);
    this.disposers.push(() => aw.off("change", onAwareness));
    this.disposers.push(() => aw.setLocalStateField("selection", null));
  }

  private mute(f: () => void) {
    this.muted = true;
    try { f(); } finally { this.muted = false; }
  }

  private renderCursors() {
    const { provider, doc } = this.session;
    const aw = provider.awareness;
    const css: string[] = [];
    const decos: MonacoNS.editor.IModelDeltaDecoration[] = [];
    aw.getStates().forEach((state, clientId) => {
      if (clientId === doc.clientID || !state.selection?.anchor || !state.selection?.head) return;
      const abs = (j: unknown) => {
        try { return Y.createAbsolutePositionFromRelativePosition(Y.createRelativePositionFromJSON(j), doc); }
        catch { return null; }
      };
      const a = abs(state.selection.anchor), h = abs(state.selection.head);
      if (!a || !h) return;
      const color = safeColor(state.user?.color), name = safeName(state.user?.name);
      const id = Number(clientId) >>> 0;
      css.push(
        `.yc-sel-${id}{background:${color}33}`,
        `.yc-cur-${id}{border-left:2px solid ${color};margin-left:-1px}`,
        `.yc-cur-${id}::after{content:"${name}";position:absolute;transform:translateY(-100%);background:${color};color:#111;font:600 10px/14px Inter,sans-serif;padding:0 4px;border-radius:3px 3px 3px 0;white-space:nowrap;pointer-events:none}`,
      );
      const start = this.model.getPositionAt(Math.min(a.index, h.index));
      const end = this.model.getPositionAt(Math.max(a.index, h.index));
      const head = this.model.getPositionAt(h.index);
      if (a.index !== h.index) {
        decos.push({ range: new this.monaco.Range(start.lineNumber, start.column, end.lineNumber, end.column), options: { className: `yc-sel-${id}` } });
      }
      decos.push({
        range: new this.monaco.Range(head.lineNumber, head.column, head.lineNumber, head.column),
        options: { beforeContentClassName: `yc-cur-${id}`, stickiness: 1 },
      });
    });
    this.style.textContent = css.join("\n");
    if (this.editor.getModel() === this.model) this.decorations.set(decos);
  }

  destroy() {
    this.disposers.forEach((d) => d());
    this.decorations.clear();
    this.style.remove();
  }
}
