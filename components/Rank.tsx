"use client";
import { useCallback, useEffect, useState } from "react";
import type { RoundView } from "@/lib/daily";
import { api, listen } from "./client";
import { Marks, hm, initial, useUI } from "./ui";

interface Row { playerId: string; nickname: string; score: number; won: boolean; turns: number; marks: number[] }

export default function Rank() {
  const ui = useUI();
  const [data, setData] = useState<{ round: RoundView | null; rows: Row[] } | null>(null);
  const load = useCallback(async () => { try { setData(await api("/api/leaderboard")); } catch { /* keep last */ } }, []);
  useEffect(() => { void load(); const stop = listen("game", () => void load()); const t = setInterval(() => void load(), 15000); return () => { stop(); clearInterval(t); }; }, [load]);
  const r = data?.round;
  return (
    <section className="view"><div className="panel">
      <div className="card">
        <h3>{r ? `Xếp hạng đề #${r.n}` : "Xếp hạng"}</h3>
        <p className="lead" style={{ margin: "0 0 6px" }}>{!data ? "Đang tải…" : r ? `${data.rows.length} người đã chơi · mở lúc ${hm(r.startedAt)}${r.ended ? " · đề đã kết thúc" : " · đề đang mở"}` : "Chưa có đề nào."}</p>
        {data && r && !data.rows.length ? <p className="lead">Chưa ai chơi xong. Hãy là người đầu tiên!</p> : null}
        {data?.rows.map((x, i) => (
          <div key={x.playerId} className={`prow${x.playerId === ui.me?.id ? " me" : ""}`} style={{ animationDelay: `${i * 0.04}s` }}>
            <span className={`rk g${i + 1}`}>{i + 1}</span>
            <span className="mini">{initial(x.nickname)}</span>
            <span className="tx"><b>{x.nickname}{x.playerId === ui.me?.id ? " (bạn)" : ""}</b><small>{x.won ? `${x.turns}/5 lượt` : "Không đoán ra"}<Marks marks={x.marks} /></small></span>
            <span className="sc">{x.score}</span>
          </div>
        ))}
      </div>
    </div></section>
  );
}
