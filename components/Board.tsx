"use client";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { Cell, GuessRec } from "@/lib/game";
import { serverNow, vibrate } from "./client";

export const LABELS = ["Quốc tịch", "Giải", "CLB", "Vị trí", "Tuổi", "Số áo"];
const BASE = [1000, 800, 600, 400, 200];
const RO = 2 * Math.PI * 52, RT = 2 * Math.PI * 45;

export function Face({ c }: { c: Cell }) {
  const [broken, setBroken] = useState(false);
  if (c.img && !broken) return <img className={c.round ? "flag" : undefined} src={c.img} alt={c.label} title={c.label} onError={() => setBroken(true)} />;
  if (c.img) return <span className="fb" title={c.label}>{c.label}</span>;
  // Short values (player game) stay big; longer ones (club capacity, city) shrink or wrap to fit the tile.
  const n = c.text?.length ?? 0;
  return <span className={n > 6 ? "fb" : n > 4 ? "sm" : undefined} title={c.label}>{c.text}{c.arrow ? <sub>{c.arrow}</sub> : null}</span>;
}

export function useTick(active: boolean, ms = 100) {
  const [, set] = useState(0);
  useEffect(() => { if (!active) return; const t = setInterval(() => set((x) => x + 1), ms); return () => clearInterval(t); }, [active, ms]);
}

export interface BoardProps {
  gameKey: string;
  clues: (Cell | null)[];
  hints: string[];
  guesses: GuessRec[];
  phase: "none" | "ready" | "playing" | "done";
  won?: boolean;
  turn: number;
  deadline: number | null;
  ticking: boolean;
  answer?: { name: string; img: string };
  /** Column labels and number of turns of the game being played (default: the player game). */
  labels?: string[];
  turns?: number;
  title: string;
  /** Small line above the title (e.g. room progress). */
  kicker?: string;
  sub: ReactNode;
  chips?: ReactNode;
  empty: ReactNode;
  onExpire?: () => void;
}

export default function Board(p: BoardProps) {
  useTick(p.ticking && !!p.deadline);
  const labels = p.labels ?? LABELS, turns = p.turns ?? 5;
  const ringRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLElement>(null);
  const mem = useRef({ key: "", rows: 0, clues: new Set<number>(), newRows: new Map<number, number>(), newClues: new Map<number, number>(), added: false, wasDone: false, revealUntil: 0 });
  const expired = useRef("");
  const now = Date.now();
  const done = p.phase === "done";
  const m = mem.current;
  if (m.key !== p.gameKey) {
    Object.assign(m, { key: p.gameKey, rows: p.guesses.length, clues: new Set(p.clues.flatMap((c, i) => (c ? [i] : []))), newRows: new Map(), newClues: new Map(), added: false, wasDone: done, revealUntil: 0 });
  } else {
    if (p.guesses.length > m.rows) { for (let i = m.rows; i < p.guesses.length; i++) m.newRows.set(i, now + 1800); m.added = true; }
    m.rows = p.guesses.length;
    p.clues.forEach((c, i) => { if (c && !m.clues.has(i)) { m.clues.add(i); m.newClues.set(i, now + 1000); } });
    if (done && !m.wasDone) m.revealUntil = now + 1200;
    m.wasDone = done;
  }
  const isNewRow = (i: number) => (m.newRows.get(i) ?? 0) > now;
  const isNewClue = (i: number) => (m.newClues.get(i) ?? 0) > now && !done;

  useLayoutEffect(() => {
    if (!mem.current.added) return;
    mem.current.added = false;
    requestAnimationFrame(() => listRef.current?.scrollTo({ top: 0, behavior: "smooth" }));
    const last = p.guesses[p.guesses.length - 1];
    if (last && !last.ok && ringRef.current) { const r = ringRef.current; r.classList.remove("shake"); void r.offsetWidth; r.classList.add("shake"); vibrate(60); }
  });

  const left = p.ticking && p.deadline ? Math.max(0, (p.deadline - serverNow()) / 1000) : 0;
  useEffect(() => {
    const k = p.gameKey + ":" + p.turn;
    if (p.ticking && p.deadline && left <= 0 && expired.current !== k) { expired.current = k; p.onExpire?.(); }
  });
  const low = p.ticking && left <= 5;

  return (
    <section className="view">
      <section className="hero">
        <div className="who">
          <div className={`ring${low ? " low" : ""}`} ref={ringRef}>
            <svg viewBox="0 0 112 112">
              {Array.from({ length: turns }, (_, i) => {
                const g = p.guesses[i];
                const cls = g ? (g.ok ? "win" : "bad") : i === p.turn - 1 && p.phase === "playing" ? "cur" : "";
                return <circle key={i} className={`seg ${cls}`} cx="56" cy="56" r="52" strokeDasharray={`${RO / turns - 9} ${RO}`} strokeDashoffset={-(i * RO / turns + 4.5)} />;
              })}
              <circle className="tm" cx="56" cy="56" r="45" strokeDasharray={RT} style={{ strokeDashoffset: p.ticking ? RT * (1 - left / 30) : done ? RT : 0 }} />
            </svg>
            <div className={`av${m.revealUntil > now ? " reveal" : ""}`}>
              {done && p.answer ? <img src={p.answer.img} alt="" /> : <span className="mq">?</span>}
            </div>
          </div>
          <div className="nm">
            {p.kicker ? <small className="kick">{p.kicker}</small> : null}
            <h2>{done && p.answer ? p.answer.name : p.title}</h2>
            <p>
              {p.ticking ? (
                <>Lượt {p.turn}/{turns} <span className={`sec${low ? " low" : ""}`}>{Math.ceil(left)} giây</span>{p.phase === "playing" ? <span>+{Math.round(BASE[p.turn - 1] * (0.5 + 0.5 * left / 30))}</span> : null}</>
              ) : p.sub}
            </p>
          </div>
        </div>
        <div className="lbls">{labels.map((l) => <span key={l}>{l}</span>)}</div>
        <div className="cols">
          {p.clues.map((c, i) => c
            ? <div key={i} className={`t${done ? " hit" : ""}${isNewClue(i) ? " flip" : ""}`}><Face c={c} /></div>
            : <div key={i} className="t q" title={p.hints[i]}>?</div>)}
        </div>
      </section>
      {p.chips}
      <section className="list" ref={listRef} aria-label="Các lượt đoán">
        <div className="stick"><div className="lbls">{labels.map((l) => <span key={l}>{l}</span>)}</div></div>
        {p.guesses.length ? [...p.guesses].map((g, i) => ({ g, i })).reverse().map(({ g, i }) => {
          const isNew = isNewRow(i);
          if (!g.id) return (
            <div key={i} className={`row to${isNew ? " new" : ""}`}>
              <div className="rh"><span className="mini">!</span><b>Hết giờ</b><small>Lượt đoán thứ {i + 1}</small></div>
              <div className="cols">{labels.map((l) => <div key={l} className="t" />)}</div>
            </div>
          );
          return (
            <div key={i} className={`row${g.ok ? " win" : ""}${isNew ? " new" : ""}`}>
              <div className="rh"><span className="mini"><img src={g.img} alt="" /></span><b>{g.name}</b><small>Lượt đoán thứ {i + 1}</small></div>
              <div className="cols">{(g.cells ?? []).map((c, j) => (
                <div key={j} className={`t ${c.st ?? ""}${isNew ? " flip" : ""}`} style={isNew ? { animationDelay: g.ok ? `${j * 0.12}s, ${j * 0.12 + 0.6}s` : `${j * 0.12}s` } : undefined}><Face c={c} /></div>
              ))}</div>
            </div>
          );
        }) : <div className="empty">{p.empty}</div>}
      </section>
    </section>
  );
}
