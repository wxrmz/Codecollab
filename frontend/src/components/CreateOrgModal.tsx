"use client";

import { useState } from "react";
import api, { errMsg } from "@/lib/api";
import { OrgDetail } from "@/types";
import Modal from "@/components/ui/Modal";

export default function CreateOrgModal({ onCreated, onClose }: { onCreated: (org: OrgDetail) => void; onClose: () => void }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      onCreated((await api.post<OrgDetail>("/api/orgs/", { name: name.trim(), description })).data);
    } catch (err) {
      setError(errMsg(err, "Could not create the organization."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal title="New organization" onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-2">
        <label htmlFor="org-name" className="text-[14px] font-medium">Name</label>
        <input id="org-name" maxLength={100} value={name} onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Platform team" autoFocus className="field h-11 !text-[15px]" />
        <label htmlFor="org-desc" className="mt-3 text-[14px] font-medium">Description <span className="text-editor-faint font-normal">optional</span></label>
        <textarea id="org-desc" maxLength={300} rows={3} value={description} onChange={(e) => setDescription(e.target.value)}
          placeholder="What the team works on" className="field !h-auto py-2.5 !text-[15px] resize-none" />
        <p className="text-[13px] text-editor-muted leading-relaxed">Members get editor access to every project you keep in the organization.</p>
        {error && <p role="alert" className="item-in text-editor-red text-[14px]">{error}</p>}
        <div className="flex gap-2 justify-end pt-4">
          <button type="button" onClick={onClose} className="btn-ghost">Cancel</button>
          <button type="submit" disabled={loading || name.trim().length < 2} className="btn-primary">
            {loading ? "Creating…" : "Create organization"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
