"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  DndContext, DragEndEvent, DragOverlay, DragStartEvent, KeyboardSensor, MouseSensor, TouchSensor,
  closestCenter, useSensor, useSensors,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, rectSortingStrategy, sortableKeyboardCoordinates, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { toast } from "sonner";
import { Project } from "@/types";
import api, { errMsg } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import ProjectCard, { CardActions, GripHandle } from "@/components/ProjectCard";
import { EASE_OUT, itemVariants, layoutSpring } from "@/lib/motion";

export function useProjectActions(projects: Project[], setProjects: React.Dispatch<React.SetStateAction<Project[]>>) {
  const { user } = useAuth();
  const confirm = useConfirm();

  const patch = (id: number, p: Project) => setProjects((prev) => prev.map((x) => (x.id === id ? p : x)));

  const onPin = async (p: Project) => {
    patch(p.id, { ...p, pinned: !p.pinned });
    try {
      patch(p.id, (await api.put<Project>(`/api/projects/${p.id}/pin`, { pinned: !p.pinned })).data);
      toast.success(p.pinned ? "Unpinned" : "Pinned to the top");
    } catch (err) {
      patch(p.id, p);
      toast.error(errMsg(err, "Could not pin the project."));
    }
  };

  const onMove = async (p: Project, orgId: number | null) => {
    if ((p.org?.id ?? null) === orgId) return;
    try {
      const next = (await api.put<Project>(`/api/projects/${p.id}/org`, { org_id: orgId })).data;
      patch(p.id, next);
      toast.success(next.org ? `Moved to ${next.org.name}` : "Moved to personal");
    } catch (err) {
      toast.error(errMsg(err, "Could not move the project."));
    }
  };

  const onRemove = async (p: Project) => {
    const isOwner = p.role === "owner";
    const ok = await confirm(isOwner
      ? { title: `Delete ${p.name}?`, body: "All files, comments, snapshots and reviews are deleted for every member. This cannot be undone.", confirmLabel: "Delete", danger: true }
      : { title: `Leave ${p.name}?`, body: "You lose access until the owner adds you again.", confirmLabel: "Leave", danger: true });
    if (!ok || !user) return;
    try {
      await api.delete(isOwner ? `/api/projects/${p.id}` : `/api/projects/${p.id}/members/${user.id}`);
      setProjects((prev) => prev.filter((x) => x.id !== p.id));
      toast.success(isOwner ? "Project deleted" : "You left the project");
    } catch (err) {
      toast.error(errMsg(err, isOwner ? "Failed to delete project." : "Failed to leave project."));
    }
  };

  const onReorder = (moved: Project[]) => {
    const ids = new Set(moved.map((p) => p.id));
    const queue = [...moved];
    const next = projects.map((p) => (ids.has(p.id) ? queue.shift()! : p)).map((p, i) => ({ ...p, position: i }));
    setProjects(next);
    api.put("/api/projects/order", { ids: next.map((p) => p.id) })
      .catch((err) => toast.error(errMsg(err, "Could not save the order.")));
  };

  return { onPin, onMove, onRemove, onReorder };
}

function SortableItem({ project, actions, layoutOn }: { project: Project; actions: CardActions; layoutOn: boolean }) {
  const { setNodeRef, setActivatorNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({ id: project.id });
  const [menuOpen, setMenuOpen] = useState(false);
  const on = listeners as { onMouseDown?: React.MouseEventHandler; onTouchStart?: React.TouchEventHandler; onKeyDown?: React.KeyboardEventHandler } | undefined;
  return (
    <motion.div layout={layoutOn ? "position" : false} transition={{ layout: layoutSpring }}
      variants={itemVariants} initial="hidden" animate="show" exit="exit"
      style={{ zIndex: menuOpen ? 30 : undefined, position: "relative" }}>
      <div ref={setNodeRef} onMouseDown={on?.onMouseDown} onTouchStart={on?.onTouchStart}
        style={{ transform: CSS.Translate.toString(transform), transition, touchAction: "manipulation" }}
        className={`h-full select-none transition-opacity duration-200 ${isDragging ? "opacity-30" : ""}`}>
        <ProjectCard project={project} actions={actions} onMenuOpen={setMenuOpen}
          handle={<GripHandle ref={setActivatorNodeRef} {...attributes} onKeyDown={on?.onKeyDown}
            aria-label={`Reorder ${project.name}. Press space, then arrow keys`} />} />
      </div>
    </motion.div>
  );
}

export function SortableGrid({ list, actions, onReorder }: { list: Project[]; actions: CardActions; onReorder: (l: Project[]) => void }) {
  const [active, setActive] = useState<Project | null>(null);
  const [layoutOn, setLayoutOn] = useState(true);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const start = (e: DragStartEvent) => {
    setLayoutOn(false);
    setActive(list.find((p) => p.id === e.active.id) ?? null);
  };
  const end = (e: DragEndEvent) => {
    setActive(null);
    const from = list.findIndex((p) => p.id === e.active.id);
    const to = e.over ? list.findIndex((p) => p.id === e.over!.id) : -1;
    if (from >= 0 && to >= 0 && from !== to) onReorder(arrayMove(list, from, to));
    requestAnimationFrame(() => requestAnimationFrame(() => setLayoutOn(true)));
  };

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={start} onDragEnd={end}
      onDragCancel={() => { setActive(null); setLayoutOn(true); }}>
      <SortableContext items={list.map((p) => p.id)} strategy={rectSortingStrategy}>
        <motion.div layout={layoutOn ? "position" : false} className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          <AnimatePresence mode="popLayout" initial={false}>
            {list.map((p) => <SortableItem key={p.id} project={p} actions={actions} layoutOn={layoutOn} />)}
          </AnimatePresence>
        </motion.div>
      </SortableContext>
      <DragOverlay dropAnimation={{ duration: 240, easing: `cubic-bezier(${EASE_OUT.join(",")})` }}>
        {active && (
          <motion.div initial={{ scale: 1 }} animate={{ scale: 1.03 }} transition={{ duration: 0.16, ease: EASE_OUT }} className="h-full">
            <ProjectCard project={active} ghost />
          </motion.div>
        )}
      </DragOverlay>
    </DndContext>
  );
}

export default function ProjectBoard({ projects, actions, onReorder, title = "Projects" }: {
  projects: Project[]; actions: CardActions; onReorder: (l: Project[]) => void; title?: string;
}) {
  const pinned = projects.filter((p) => p.pinned);
  const rest = projects.filter((p) => !p.pinned);
  return (
    <div className="space-y-12">
      <AnimatePresence initial={false}>
        {pinned.length > 0 && (
          <motion.section key="pinned" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.3, ease: EASE_OUT }} className="overflow-visible">
            <h2 className="text-[24px] font-semibold tracking-tight mb-5">Pinned <span className="text-editor-faint font-normal tabular-nums">{pinned.length}</span></h2>
            <SortableGrid list={pinned} actions={actions} onReorder={onReorder} />
          </motion.section>
        )}
      </AnimatePresence>
      {rest.length > 0 && (
        <motion.section layout="position" transition={{ layout: layoutSpring }}>
          <h2 className="text-[24px] font-semibold tracking-tight mb-5">{title} <span className="text-editor-faint font-normal tabular-nums">{rest.length}</span></h2>
          <SortableGrid list={rest} actions={actions} onReorder={onReorder} />
        </motion.section>
      )}
    </div>
  );
}
