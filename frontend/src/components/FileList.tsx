"use client";

import { useRef, useState, useMemo, useEffect, useCallback } from "react";
import { toast } from "sonner";
import { ChevronRight, FileCode2, FileJson, FilePlus2, FileText, Folder, FolderOpen, FolderPlus, GitBranch, Trash2, Upload } from "lucide-react";
import api, { errMsg } from "@/lib/api";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { FileItem, ZipUploadResult } from "@/types";

function FileIcon({ name, selected }: { name: string; selected?: boolean }) {
  const ext = name.includes(".") ? name.split(".").pop()!.toLowerCase() : "";
  const Icon = ext === "json" ? FileJson : ["md", "txt"].includes(ext) || !ext ? FileText : FileCode2;
  return <Icon aria-hidden size={14} className={`shrink-0 mr-2 ${selected ? "text-editor-text" : "text-editor-faint"}`} />;
}

const pad = (depth: number) => ({ paddingLeft: 10 + depth * 14, paddingRight: 6 });

type FileNode   = { kind: "file";   name: string; path: string; file: FileItem };
type FolderNode = { kind: "folder"; name: string; path: string; children: TreeNode[] };
type TreeNode   = FileNode | FolderNode;

function ensureFolder(nodes: TreeNode[], segs: string[], depth = 0): void {
  if (depth >= segs.length) return;
  const name = segs[depth];
  const path = segs.slice(0, depth + 1).join("/");
  let f = nodes.find(n => n.kind === "folder" && n.name === name) as FolderNode | undefined;
  if (!f) { f = { kind: "folder", name, path, children: [] }; nodes.push(f); }
  ensureFolder(f.children, segs, depth + 1);
}

function buildTree(files: FileItem[], extraFolders: string[]): TreeNode[] {
  const root: TreeNode[] = [];
  for (const fp of extraFolders) ensureFolder(root, fp.split("/").filter(Boolean));
  for (const file of files) {
    const parts = file.name.split("/").filter(Boolean);
    let nodes = root;
    for (let i = 0; i < parts.length - 1; i++) {
      const name = parts[i], path = parts.slice(0, i + 1).join("/");
      let folder = nodes.find(n => n.kind === "folder" && n.name === name) as FolderNode | undefined;
      if (!folder) { folder = { kind: "folder", name, path, children: [] }; nodes.push(folder); }
      nodes = folder.children;
    }
    nodes.push({ kind: "file", name: parts[parts.length - 1], path: file.name, file });
  }
  const sort = (ns: TreeNode[]) => {
    ns.sort((a, b) => a.kind !== b.kind ? (a.kind === "folder" ? -1 : 1) : a.name.localeCompare(b.name));
    for (const n of ns) if (n.kind === "folder") sort(n.children);
  };
  sort(root);
  return root;
}

type InlineMode =
  | { mode: "new-file";   folder: string }
  | { mode: "new-folder"; folder: string }
  | { mode: "rename";     fileId: number; oldPath: string }
  | { mode: "github" }
  | null;

interface Props {
  projectId: number;
  files: FileItem[];
  selectedFileId: number | null;
  onSelect: (file: FileItem) => void;
  onCreated: (file: FileItem) => void;
  onDeleted: (fileId: number) => void;
  onRenamed: (file: FileItem) => void;
  onZipUploaded: (created: FileItem[]) => void;
  canEdit: boolean;
}

export default function FileList({
  projectId, files, selectedFileId, onSelect, onCreated, onDeleted, onRenamed, onZipUploaded, canEdit,
}: Props) {
  const confirm = useConfirm();

  const [collapsed,    setCollapsed]    = useState<Set<string>>(new Set());
  const [extraFolders, setExtraFolders] = useState<string[]>([]);
  const [inline,       setInline]       = useState<InlineMode>(null);
  const [inputVal,     setInputVal]     = useState("");
  const [dragFileId,   setDragFileId]   = useState<number | null>(null);
  const [dragOverPath, setDragOverPath] = useState<string | null>(null);

  const inputRef  = useRef<HTMLInputElement>(null);
  const uploadRef = useRef<HTMLInputElement>(null);
  const submitting = useRef(false);

  useEffect(() => {
    api.get<string[]>(`/api/projects/${projectId}/folders`).then(r => setExtraFolders(r.data)).catch(() => {});
  }, [projectId, files]);

  const keepFolder = (path: string) =>
    api.post<string[]>(`/api/projects/${projectId}/folders`, { path }).then(r => setExtraFolders(r.data));

  const tree = useMemo(() => buildTree(files, extraFolders), [files, extraFolders]);

  useEffect(() => {
    if (!inline) return;
    const handler = (e: MouseEvent) => {
      if (inputRef.current && !inputRef.current.contains(e.target as Node)) {
        setInline(null);
        setInputVal("");
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [inline]);

  const expand = (path: string) =>
    setCollapsed(prev => { const n = new Set(prev); n.delete(path); return n; });

  const toggleFolder = (path: string) =>
    setCollapsed(prev => {
      const n = new Set(prev); n.has(path) ? n.delete(path) : n.add(path); return n;
    });

  const openInline = useCallback((m: InlineMode, val = "") => {
    submitting.current = false;
    setInline(m);
    setInputVal(val);
    setTimeout(() => inputRef.current?.focus(), 30);
  }, []);

  const submitInline = useCallback(async () => {
    if (!inline || submitting.current) return;
    submitting.current = true;

    const raw = inputVal.trim();
    if (!raw) {
      setInline(null);
      setInputVal("");
      submitting.current = false;
      return;
    }

    try {
      if (inline.mode === "new-folder") {
        const fp = inline.folder ? `${inline.folder}/${raw}` : raw;
        await keepFolder(fp);
        expand(fp.split("/")[0]);
        setInline(null);
        setInputVal("");

      } else if (inline.mode === "new-file") {
        const fullName = inline.folder ? `${inline.folder}/${raw}` : raw;
        const res = await api.post<FileItem>(`/api/files/create/${projectId}`, { name: fullName });
        onCreated(res.data);
        setInline(null);
        setInputVal("");

      } else if (inline.mode === "github") {
        const loading = toast.loading("Importing from GitHub…");
        try {
          const res = await api.post<ZipUploadResult>(`/api/files/import-github/${projectId}`, { url: raw });
          imported(res.data);
        } finally { toast.dismiss(loading); }
        setInline(null);
        setInputVal("");

      } else if (inline.mode === "rename") {
        const parts = inline.oldPath.split("/");
        parts[parts.length - 1] = raw;
        const newName = parts.join("/");
        if (newName !== inline.oldPath) {
          const res = await api.patch<FileItem>(`/api/files/${inline.fileId}/rename`, { name: newName });
          onRenamed(res.data);
        }
        setInline(null);
        setInputVal("");
      }
    } catch (err) {
      toast.error(errMsg(err, "Operation failed."));
    } finally {
      submitting.current = false;
    }
  }, [inline, inputVal, projectId, onCreated, onRenamed]);

  const handleDeleteFile = async (e: React.MouseEvent, node: FileNode) => {
    e.stopPropagation();
    if (!await confirm({ title: `Delete ${node.name}?`, body: "Its comments, analysis and snapshots are deleted too. This cannot be undone.", confirmLabel: "Delete", danger: true })) return;
    try {
      await api.delete(`/api/files/${node.file.id}`);

      const parts = node.path.split("/");
      if (parts.length > 1) {
        const folderPath = parts.slice(0, -1).join("/");
        const remaining = files.filter(f => f.id !== node.file.id && f.name.startsWith(folderPath + "/"));
        if (remaining.length === 0) {
          await keepFolder(folderPath);
        }
      }
      onDeleted(node.file.id);
    } catch (err) { toast.error(errMsg(err, "Failed to delete.")); }
  };

  const handleDeleteFolder = async (e: React.MouseEvent, folderPath: string) => {
    e.stopPropagation();
    const filesInFolder = files.filter(f => f.name.startsWith(folderPath + "/"));
    const msg = filesInFolder.length > 0
      ? `Delete folder "${folderPath}" and its ${filesInFolder.length} file(s)?`
      : `Delete folder "${folderPath}"?`;
    if (!await confirm({ title: msg, body: filesInFolder.length ? "This cannot be undone." : undefined, confirmLabel: "Delete", danger: true })) return;
    try {
      await Promise.all(filesInFolder.map(f => api.delete(`/api/files/${f.id}`)));
      filesInFolder.forEach(f => onDeleted(f.id));
      const res = await api.delete<string[]>(`/api/projects/${projectId}/folders`, { params: { path: folderPath } });
      setExtraFolders(res.data);
    } catch (err) { toast.error(errMsg(err, "Failed to delete the folder.")); }
  };

  const handleDrop = async (targetFolder: string) => {
    setDragOverPath(null);
    if (dragFileId === null) return;
    const file = files.find(f => f.id === dragFileId);
    if (!file) return;
    const fileName = file.name.split("/").pop()!;
    const newName = targetFolder ? `${targetFolder}/${fileName}` : fileName;
    if (newName === file.name) return;
    try {
      const res = await api.patch<FileItem>(`/api/files/${dragFileId}/rename`, { name: newName });
      const oldParts = file.name.split("/");
      if (oldParts.length > 1) {
        const oldFolder = oldParts.slice(0, -1).join("/");
        const remaining = files.filter(f => f.id !== dragFileId && f.name.startsWith(oldFolder + "/"));
        if (remaining.length === 0) {
          await keepFolder(oldFolder);
        }
      }
      if (targetFolder) expand(targetFolder.split("/")[0]);
      onRenamed(res.data);
    } catch (err) { toast.error(errMsg(err, "Failed to move file.")); }
  };

  const imported = (data: ZipUploadResult) => {
    onZipUploaded(data.created);
    const skipped = data.skipped;
    toast.success(`Imported ${data.created.length} file(s)`, skipped.length ? {
      description: `Skipped ${skipped.length}: ` + skipped.slice(0, 5).map((x) => `${x.name} (${x.reason})`).join(", ") + (skipped.length > 5 ? "…" : ""),
    } : undefined);
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    try {
      if (file.name.toLowerCase().endsWith(".zip")) {
        const res = await api.post<ZipUploadResult>(`/api/files/upload-zip/${projectId}`, fd);
        imported(res.data);
      } else {
        const res = await api.post<FileItem>(`/api/files/upload/${projectId}`, fd);
        onCreated(res.data);
      }
    } catch (err) {
      toast.error(errMsg(err, "Upload failed."));
    }
    if (uploadRef.current) uploadRef.current.value = "";
  };

  const renderInlineInput = (placeholder: string, depth: number) => (
    <div className="flex items-center py-1" style={pad(depth)}>
      <input
        ref={inputRef}
        value={inputVal}
        onChange={e => setInputVal(e.target.value)}
        onKeyDown={e => {
          if (e.key === "Enter")  { e.preventDefault(); submitInline(); }
          if (e.key === "Escape") { e.preventDefault(); setInline(null); setInputVal(""); }
        }}
        placeholder={placeholder}
        className="w-full h-7 rounded-md bg-editor-bg border border-editor-border-strong focus:border-editor-muted text-editor-text text-[13px] px-2 outline-none placeholder-editor-faint"
        autoComplete="off" spellCheck={false}
      />
    </div>
  );

  const renderTree = (nodes: TreeNode[], depth = 0): React.ReactNode =>
    nodes.map(node => {
      if (node.kind === "folder") {
        const isOpen = !collapsed.has(node.path);
        const inlineFolder = inline && "folder" in inline ? (inline as { folder: string }).folder : null;
        const creatingFileHere   = inline?.mode === "new-file"   && inlineFolder === node.path;
        const creatingFolderHere = inline?.mode === "new-folder" && inlineFolder === node.path;

        const isDragOver = dragOverPath === node.path;
        return (
          <div key={node.path}
            onDragOver={e => { e.preventDefault(); setDragOverPath(node.path); }}
            onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragOverPath(null); }}
            onDrop={e => { e.preventDefault(); handleDrop(node.path); }}
          >
            <div
              className={`item-in group flex items-center h-7 mx-1.5 rounded-md cursor-pointer select-none transition-colors ${
                isDragOver ? "bg-editor-accent-dim outline outline-1 -outline-offset-1 outline-dashed outline-editor-muted" : "hover:bg-editor-surface"
              }`}
              style={pad(depth)}
              onClick={() => toggleFolder(node.path)}
            >
              <ChevronRight size={13} className={`shrink-0 -ml-1 mr-0.5 text-editor-faint transition-transform duration-200 ease-out ${isOpen ? "rotate-90" : ""}`} />
              {isOpen ? <FolderOpen size={14} className="shrink-0 mr-2 text-editor-muted" /> : <Folder size={14} className="shrink-0 mr-2 text-editor-muted" />}
              <span className="text-[13px] flex-1 truncate">{node.name}</span>
              {canEdit && <span className="[@media(hover:hover)]:opacity-0 group-hover:opacity-100 focus-within:opacity-100 flex items-center gap-0.5 transition-opacity">
                <button title="New File"
                  onClick={e => { e.stopPropagation(); expand(node.path); openInline({ mode: "new-file", folder: node.path }); }}
                  aria-label={`New file in ${node.name}`} className="icon-btn !w-6 !h-6">
                  <FilePlus2 size={13} />
                </button>
                <button title="New Subfolder"
                  onClick={e => { e.stopPropagation(); expand(node.path); openInline({ mode: "new-folder", folder: node.path }); }}
                  aria-label={`New folder in ${node.name}`} className="icon-btn !w-6 !h-6">
                  <FolderPlus size={13} />
                </button>
                <button title="Delete Folder"
                  onClick={e => handleDeleteFolder(e, node.path)}
                  aria-label={`Delete folder ${node.name}`} className="icon-btn !w-6 !h-6 hover:!text-editor-red">
                  <Trash2 size={13} />
                </button>
              </span>}
            </div>
            {isOpen && (
              <>
                {creatingFolderHere && renderInlineInput("folder name", depth + 1)}
                {creatingFileHere   && renderInlineInput("filename.py",  depth + 1)}
                {renderTree(node.children, depth + 1)}
              </>
            )}
          </div>
        );
      }

      const isSelected = selectedFileId === node.file.id;
      const isRenaming = inline?.mode === "rename" && (inline as { fileId: number }).fileId === node.file.id;

      return (
        <div key={node.file.id}
          draggable={canEdit && !isRenaming}
          onDragStart={e => { e.dataTransfer.effectAllowed = "move"; setDragFileId(node.file.id); }}
          onDragEnd={() => { setDragFileId(null); setDragOverPath(null); }}
          className={`item-in group relative flex items-center h-7 mx-1.5 rounded-md select-none transition-colors ${
            isRenaming ? "cursor-text" : canEdit ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"
          } ${
            isSelected ? "bg-editor-raised text-editor-text" : "text-editor-muted hover:text-editor-text hover:bg-editor-surface"
          } ${dragFileId === node.file.id ? "opacity-40" : ""}`}
          style={{ ...pad(depth), paddingLeft: pad(depth).paddingLeft + 14 }}
          onClick={() => !isRenaming && onSelect(node.file)}
          onKeyDown={e => { if (e.key === "Enter" && !isRenaming) onSelect(node.file); }}
          tabIndex={0} role="treeitem" aria-selected={isSelected}
          onDoubleClick={e => {
            e.preventDefault();
            if (!canEdit) return;
            openInline({ mode: "rename", fileId: node.file.id, oldPath: node.path }, node.name);
          }}
        >
          <FileIcon name={node.name} selected={isSelected} />
          {isRenaming ? (
            <input
              ref={inputRef}
              value={inputVal}
              onChange={e => setInputVal(e.target.value)}
              onKeyDown={e => {
                if (e.key === "Enter")  { e.preventDefault(); submitInline(); }
                if (e.key === "Escape") { e.preventDefault(); setInline(null); setInputVal(""); }
              }}
              className="flex-1 h-6 rounded bg-editor-bg border border-editor-border-strong text-editor-text text-[13px] px-1.5 outline-none min-w-0"
              autoComplete="off" spellCheck={false}
              onClick={e => e.stopPropagation()}
            />
          ) : (
            <span className={`truncate flex-1 text-[13px] ${isSelected ? "font-medium" : ""}`}>{node.name}</span>
          )}
          {canEdit && !isRenaming && (
            <button onClick={e => handleDeleteFile(e, node)} aria-label={`Delete ${node.name}`} title="Delete"
              className="icon-btn !w-6 !h-6 shrink-0 hover:!text-editor-red [@media(hover:hover)]:opacity-0 group-hover:opacity-100 focus-visible:opacity-100">
              <Trash2 size={13} />
            </button>
          )}
        </div>
      );
    });

  const inlineFolder = inline && "folder" in inline ? (inline as { folder: string }).folder : null;
  const rootCreatingFile   = inline?.mode === "new-file"   && inlineFolder === "";
  const rootCreatingFolder = inline?.mode === "new-folder" && inlineFolder === "";

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="pl-4 pr-2 h-10 flex items-center justify-between">
        <span className="section-label">Explorer</span>
        {canEdit && <div className="flex items-center gap-0.5">
          <button onClick={() => openInline({ mode: "new-file", folder: "" })} title="New file" aria-label="New file"
            className="icon-btn"><FilePlus2 size={15} /></button>
          <button onClick={() => openInline({ mode: "new-folder", folder: "" })} title="New folder" aria-label="New folder"
            className="icon-btn"><FolderPlus size={15} /></button>
          <button onClick={() => uploadRef.current?.click()} title="Upload a file or a .zip of files" aria-label="Upload"
            className="icon-btn"><Upload size={15} /></button>
          <button onClick={() => openInline({ mode: "github" })} title="Import a public GitHub repository" aria-label="Import from GitHub"
            className="icon-btn"><GitBranch size={15} /></button>
          <input ref={uploadRef} type="file" className="hidden"
            accept=".zip,.py,.java,.ts,.tsx,.js,.mjs,.jsx,.css,.html,.json,.txt,.md,.go,.rs,.cpp,.c,.h,.yml,.yaml,.sql,.sh"
            onChange={handleUpload} />
        </div>}
      </div>

      <div className="flex-1 overflow-y-auto pb-2"
        onDragOver={e => { e.preventDefault(); if (dragFileId !== null) setDragOverPath(""); }}
        onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragOverPath(null); }}
        onDrop={e => { e.preventDefault(); handleDrop(""); }}
        role="tree" aria-label="Project files"
      >
        {inline?.mode === "github" && renderInlineInput("owner/repo or GitHub URL, Enter to import", 0)}
        {rootCreatingFolder && renderInlineInput("folder name", 0)}
        {rootCreatingFile   && renderInlineInput("filename.py",  0)}

        {files.length === 0 && extraFolders.length === 0 && !inline ? (
          <div className="fade-swap mx-3 mt-2 rounded-xl border border-dashed border-editor-border-strong px-4 py-6 text-center">
            <p className="text-[13px] font-medium">No files yet</p>
            <p className="mt-1 text-[12px] text-editor-muted leading-relaxed">
              {canEdit ? "Create a file, upload a .zip or import a GitHub repo using the buttons above." : "The project is empty."}
            </p>
          </div>
        ) : renderTree(tree)}
      </div>
    </div>
  );
}
