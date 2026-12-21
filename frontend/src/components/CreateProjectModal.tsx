"use client";

import { useState } from "react";
import api, { errMsg } from "@/lib/api";
import { Org, Project } from "@/types";
import Modal from "@/components/ui/Modal";

const TEMPLATES = [
  ["empty", "Empty", "Start from nothing"],
  ["python", "Python", "main.py + module"],
  ["node", "Node.js", "index.js + lib/"],
  ["typescript", "TypeScript", "main.ts + module"],
  ["java", "Java", "Main + class"],
  ["cpp", "C++", "main.cpp + header"],
  ["go", "Go", "main.go + func"],
] as const;
type Template = (typeof TEMPLATES)[number][0];

interface Props {
  onCreated: (project: Project) => void;
  onClose: () => void;
  orgs?: Org[];
  defaultOrgId?: number | null;
}

export default function CreateProjectModal({ onCreated, onClose, orgs = [], defaultOrgId = null }: Props) {
  const [name, setName] = useState("");
  const [orgId, setOrgId] = useState<number | null>(defaultOrgId);
  const [template, setTemplate] = useState<Template>("empty");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setLoading(true);
    setError("");
    try {
      const res = await api.post<Project>(`/api/projects/`, { name: name.trim(), template, org_id: orgId });
      onCreated(res.data);
    } catch (err) {
      setError(errMsg(err, "Failed to create project."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal title="New project" onClose={onClose}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-2">
        <label htmlFor="project-name" className="text-[14px] font-medium">Project name</label>
        <input id="project-name" type="text" maxLength={200} value={name} onChange={(e) => setName(e.target.value)}
          placeholder="e.g. payments-service" autoFocus className="field h-11 !text-[15px]" />
        <fieldset className="mt-3">
          <legend className="text-[14px] font-medium mb-1.5">Start from</legend>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
            {TEMPLATES.map(([id, label, hint]) => (
              <label key={id} className={`cursor-pointer rounded-lg border px-3 py-2.5 transition-[border-color,background-color,transform] duration-150 active:scale-[0.98] has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-white/40 ${template === id ? "border-white bg-editor-surface" : "border-editor-border hover:border-editor-border-strong"}`}>
                <input type="radio" name="template" value={id} checked={template === id} onChange={() => setTemplate(id)} className="sr-only" />
                <span className="block text-[14px] font-medium">{label}</span>
                <span className="block text-[12.5px] text-editor-muted">{hint}</span>
              </label>
            ))}
          </div>
        </fieldset>
        {orgs.length > 0 && (
          <>
            <label htmlFor="project-org" className="mt-3 text-[14px] font-medium">Owner</label>
            <select id="project-org" value={orgId ?? ""} onChange={(e) => setOrgId(e.target.value ? Number(e.target.value) : null)} className="field h-11 !text-[15px]">
              <option value="">Personal</option>
              {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </>
        )}
        <p className="text-[13px] text-editor-muted">Every template runs as is. You can also upload files, a .zip or a GitHub repo next.</p>
        {error && <p role="alert" className="item-in text-editor-red text-[14px]">{error}</p>}
        <div className="flex gap-2 justify-end pt-4">
          <button type="button" onClick={onClose} className="btn-ghost">Cancel</button>
          <button type="submit" disabled={loading || !name.trim()} className="btn-primary">
            {loading ? "Creating…" : "Create project"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
