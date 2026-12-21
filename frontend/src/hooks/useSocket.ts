"use client";

import { useCallback, useEffect, useRef } from "react";
import { io, Socket } from "socket.io-client";
import { API_URL } from "@/lib/api";
import {
  Activity, AppNotification, ChatMessage, Comment, PresenceUser, ProjectPresenceUser, TerminalState, Viewport,
} from "@/types";

export interface ProjectHandlers {
  onPresence: (users: PresenceUser[]) => void;
  onProjectPresence: (users: ProjectPresenceUser[]) => void;
  onCommentCreated: (c: Comment) => void;
  onCommentUpdated: (c: Comment) => void;
  onCommentDeleted: (id: number) => void;
  onFilesChanged: () => void;
  onNotification: (n: AppNotification) => void;
  onChatMessage: (m: ChatMessage) => void;
  onActivity: (a: Activity) => void;
  onChangesChanged: (c: { id: number; status: string }) => void;
  onTermOutput: (o: { data: string; seq: number }) => void;
  onTermState: (s: Omit<TerminalState, "output">) => void;
  onViewport: (v: Viewport) => void;
}

export const NOTIFICATION_EVENT = "cc:notification";

export function useProjectSocket(signedIn: boolean, projectId: number, fileId: number | null, handlers: ProjectHandlers) {
  const socketRef = useRef<Socket | null>(null);
  const fileRef = useRef<number | null>(fileId);
  const h = useRef(handlers);
  h.current = handlers;

  useEffect(() => {
    if (!signedIn || !(projectId > 0)) return;
    const socket = io(API_URL, { withCredentials: true, transports: ["websocket"] });
    socketRef.current = socket;
    socket.on("connect", () => {
      socket.emit("join_project", { project_id: projectId });
      if (fileRef.current !== null) socket.emit("join_file", { file_id: fileRef.current });
    });
    socket.on("presence", (d: { file_id: number; users: PresenceUser[] }) => {
      if (d.file_id === fileRef.current) h.current.onPresence(d.users);
    });
    socket.on("project_presence", (d: { project_id: number; users: ProjectPresenceUser[] }) => {
      if (d.project_id === projectId) h.current.onProjectPresence(d.users);
    });
    socket.on("comment_created", (c: Comment) => h.current.onCommentCreated(c));
    socket.on("comment_updated", (c: Comment) => h.current.onCommentUpdated(c));
    socket.on("comment_deleted", (d: { id: number }) => h.current.onCommentDeleted(d.id));
    socket.on("files_changed", () => h.current.onFilesChanged());
    socket.on("notification", (n: AppNotification) => {
      h.current.onNotification(n);
      window.dispatchEvent(new CustomEvent(NOTIFICATION_EVENT, { detail: n }));
    });
    socket.on("chat_message", (m: ChatMessage) => { if (m.project_id === projectId) h.current.onChatMessage(m); });
    socket.on("activity", (a: Activity) => h.current.onActivity(a));
    socket.on("changes_changed", (c: { id: number; status: string }) => h.current.onChangesChanged(c));
    socket.on("term_output", (o: { project_id: number; data: string; seq: number }) => {
      if (o.project_id === projectId) h.current.onTermOutput(o);
    });
    socket.on("term_state", (s: Omit<TerminalState, "output"> & { project_id: number }) => {
      if (s.project_id === projectId) h.current.onTermState(s);
    });
    socket.on("viewport", (v: Viewport) => h.current.onViewport(v));
    return () => { socket.disconnect(); socketRef.current = null; };
  }, [signedIn, projectId]);

  useEffect(() => {
    fileRef.current = fileId;
    const socket = socketRef.current;
    if (!socket?.connected) return;
    if (fileId === null) socket.emit("leave_file");
    else socket.emit("join_file", { file_id: fileId });
  }, [fileId]);

  const lastViewport = useRef(0);
  const pendingViewport = useRef<ReturnType<typeof setTimeout>>(undefined);
  const emitViewport = useCallback((file_id: number, top: number, cursor: number) => {
    const send = () => { lastViewport.current = Date.now(); socketRef.current?.emit("viewport", { file_id, top, cursor }); };
    clearTimeout(pendingViewport.current);
    const wait = 120 - (Date.now() - lastViewport.current);
    if (wait <= 0) send(); else pendingViewport.current = setTimeout(send, wait);
  }, []);

  const emitTermInput = useCallback((data: string) => {
    for (let i = 0; i < data.length; i += 4096) socketRef.current?.emit("term_input", { data: data.slice(i, i + 4096) });
  }, []);

  return { emitViewport, emitTermInput };
}
