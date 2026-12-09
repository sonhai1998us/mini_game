"use client";
import { useEffect, useRef, useState } from "react";
import type { SearchHit } from "@/lib/uniscore";
import { api } from "./client";
import { viCountry } from "./vi";

export default function Search({ onPick, exclude = [], placeholder = "Nhập tên cầu thủ…", down = false, autoFocus = false, icon = true }:
  { onPick: (h: SearchHit) => void; exclude?: string[]; placeholder?: string; down?: boolean; autoFocus?: boolean; icon?: boolean }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [hl, setHl] = useState(0);
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const input = useRef<HTMLInputElement>(null);
  const seq = useRef(0);

  useEffect(() => { if (autoFocus) setTimeout(() => input.current?.focus(), 0); }, [autoFocus]);
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setHits([]); setState("idle"); return; }
    const my = ++seq.current;
    setState("loading");
    const t = setTimeout(async () => {
      try {
        const r = await api<{ results: SearchHit[] }>(`/api/search?q=${encodeURIComponent(term)}`);
        if (my === seq.current) { setHits(r.results); setHl(0); setState("idle"); }
      } catch { if (my === seq.current) setState("error"); }
    }, 220);
    return () => clearTimeout(t);
  }, [q]);

  const list = hits.filter((h) => !exclude.includes(h.id));
  const pick = (h?: SearchHit) => { if (!h) return; setQ(""); setHits([]); setOpen(false); onPick(h); };
  const show = open && q.trim().length >= 2;

  return (
    <div className="ask">
      {icon ? <svg className="mg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg> : null}
      <input ref={input} className="in" value={q} placeholder={placeholder} autoComplete="off" aria-label="Tên cầu thủ"
        onChange={(e) => { setQ(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (!show || !list.length) return;
          if (e.key === "ArrowDown") { setHl((hl + 1) % list.length); e.preventDefault(); }
          else if (e.key === "ArrowUp") { setHl((hl + list.length - 1) % list.length); e.preventDefault(); }
          else if (e.key === "Enter") { pick(list[hl]); e.preventDefault(); }
          else if (e.key === "Escape") setOpen(false);
        }} />
      {show ? (
        <ul className={`ac${down ? " down" : ""}`} onMouseDown={(e) => e.preventDefault()}>
          {list.length ? list.map((h, i) => (
            <li key={h.id} style={{ animationDelay: `${i * 0.03}s` }}>
              <button type="button" className={i === hl ? "hl" : ""} onClick={() => pick(h)}>
                <span className="mini"><img src={h.img} alt="" /></span>
                <span className="tx"><b>{h.name}</b><small>{h.teamName}{h.natName ? ` · ${viCountry(h.natName)}` : ""}</small></span>
                {h.teamImg ? <img className="lg" src={h.teamImg} alt="" /> : null}
              </button>
            </li>
          )) : <li className="note">{state === "loading" ? "Đang tìm…" : state === "error" ? "Không tìm được, thử lại." : "Không thấy cầu thủ nào."}</li>}
        </ul>
      ) : null}
    </div>
  );
}
