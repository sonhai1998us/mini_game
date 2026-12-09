"use client";
import { createContext, useContext, type ReactNode } from "react";

export interface Me { id: string; nickname: string }
export interface UI {
  me: Me | null;
  openSheet: (node: ReactNode, kind?: string) => void;
  closeSheet: () => void;
  sheetKind: string;
  ensureName: () => Promise<boolean>;
  go: (tab: string) => void;
  setPreview: (id: string | null) => void;
  setPlaying: (b: boolean) => void;
}
export const UICtx = createContext<UI | null>(null);
export const useUI = () => useContext(UICtx)!;

export function Wait({ children }: { children: ReactNode }) {
  return <div className="wait"><i /><i /><i /> {children}</div>;
}
export const Marks = ({ marks }: { marks: number[] }) => (
  <span className="sq">{marks.map((m, i) => <i key={i} className={m === 2 ? "h" : m === 1 ? "" : "x"} />)}</span>
);
export const initial = (n: string) => (n.trim()[0] || "?").toUpperCase();
export const hm = (t: number) => {
  const d = new Date(t);
  const day = new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit" }).format(d);
  const today = new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit" }).format(new Date());
  return d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Ho_Chi_Minh" }) + (day === today ? "" : " " + day);
};
export function countUp(el: HTMLElement | null, to: number) {
  if (!el) return;
  const t0 = performance.now(), D = 1100;
  const f = (t: number) => { const k = Math.min(1, (t - t0) / D); el.textContent = String(Math.round(to * (1 - (1 - k) ** 3))); if (k < 1) requestAnimationFrame(f); };
  requestAnimationFrame(f);
}
export const shareRows = (cells: ({ ok: boolean; id: string | null; cells?: { st?: string }[] })[]) =>
  cells.map((g) => (!g.id ? "⏱️⏱️⏱️⏱️⏱️⏱️" : g.ok ? "🟩🟩🟩🟩🟩🟩" : (g.cells ?? []).map((c) => (c.st === "hit" ? "🟩" : c.st === "near" ? "🟨" : "⬛")).join("")));
