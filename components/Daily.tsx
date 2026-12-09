"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { DailyView } from "@/lib/daily";
import Board from "./Board";
import Search from "./Search";
import { api, confetti, listen } from "./client";
import { Wait, countUp, hm, shareRows, useUI } from "./ui";

const EMPTY = [null, null, null, null, null, null];

interface Row { playerId: string; nickname: string; score: number; won: boolean; turns: number; marks: number[] }

function Result({ view, previewing }: { view: DailyView; previewing: boolean }) {
  const ui = useUI();
  const play = view.play!, round = view.round!;
  const [rank, setRank] = useState<{ pos: number; of: number } | null>(null);
  const [msg, setMsg] = useState("");
  const scoreRef = useRef<HTMLSpanElement>(null);
  const rows = shareRows(play.guesses);
  const last = play.guesses[play.guesses.length - 1];
  const stats = (() => { try { return JSON.parse(localStorage.getItem("ctba:stats") || "null") as { played: number; wins: number; streak: number; best: number } | null; } catch { return null; } })();
  useEffect(() => { countUp(scoreRef.current, play.score); }, [play.score]);
  useEffect(() => {
    if (previewing) return;
    api<{ rows: Row[] }>(`/api/leaderboard?round=${round.id}`).then((r) => {
      const i = r.rows.findIndex((x) => x.playerId === ui.me?.id);
      if (i >= 0) setRank({ pos: i + 1, of: r.rows.length });
    }).catch(() => {});
  }, [round.id, previewing, ui.me?.id]);
  const text = `Uniscore · Cầu thủ bí ẩn #${round.n}\n${play.status === "won" ? play.guesses.length : "X"}/5 · ${play.score} điểm\n${rows.join("\n")}`;
  return (
    <div className="res">
      <div className={`av2${play.status === "lost" ? " lost" : ""}`}>{play.answer ? <img src={play.answer.img} alt="" /> : null}</div>
      <p className="k1">{play.status === "won" ? "Chính xác! Cầu thủ của đề này là" : "Tiếc quá! Cầu thủ của đề này là"}</p>
      <h3>{play.answer?.name}</h3>
      <p>{play.status === "won" ? `Đoán đúng ở lượt ${play.guesses.length}/5, còn ${Math.round(last?.left ?? 0)} giây` : "Bạn đã dùng hết 5 lượt"}{rank ? <> · hạng <b>{rank.pos}</b>/{rank.of}</> : null}</p>
      <div className="score"><span ref={scoreRef}>0</span><small> / 1000</small></div>
      <div className="emo">{rows.join("\n")}</div>
      {previewing ? <p>Chế độ chơi thử, không tính điểm.</p> : stats ? (
        <div className="stats"><div><b>{stats.played}</b>Đã chơi</div><div><b>{stats.played ? Math.round((stats.wins / stats.played) * 100) : 0}%</b>Thắng</div><div><b>{stats.streak}</b>Chuỗi</div><div><b>{stats.best}</b>Dài nhất</div></div>
      ) : null}
      <p>Đề mới sẽ hiện ngay khi admin bật.</p>
      <div className="acts">
        <button className="big" onClick={async () => { try { await navigator.clipboard.writeText(text); setMsg("Đã sao chép, dán vào tin nhắn để khoe với bạn bè."); } catch { setMsg(text); } }}>Chia sẻ kết quả</button>
        {!previewing ? <button className="btn sec2" onClick={() => { ui.closeSheet(); ui.go("rank"); }}>Xem bảng xếp hạng</button> : null}
      </div>
      {msg ? <p style={{ fontSize: 13, whiteSpace: "pre-line" }}>{msg}</p> : null}
    </div>
  );
}

function recordStats(roundId: string, won: boolean) {
  try {
    const seen = JSON.parse(localStorage.getItem("ctba:seen") || "[]") as string[];
    if (seen.includes(roundId)) return;
    const s = JSON.parse(localStorage.getItem("ctba:stats") || '{"played":0,"wins":0,"streak":0,"best":0}');
    s.played++; if (won) { s.wins++; s.streak++; s.best = Math.max(s.best, s.streak); } else s.streak = 0;
    localStorage.setItem("ctba:stats", JSON.stringify(s));
    localStorage.setItem("ctba:seen", JSON.stringify([...seen, roundId].slice(-200)));
  } catch { /* storage unavailable */ }
}

export default function Daily({ previewId }: { previewId: string | null }) {
  const ui = useUI();
  const [view, setView] = useState<DailyView | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const prevStatus = useRef<string>("");

  const load = useCallback(async () => {
    try { setView(await api<DailyView>(`/api/round${previewId ? `?id=${previewId}` : ""}`)); setErr(""); }
    catch (e) { setErr((e as Error).message); }
  }, [previewId]);

  useEffect(() => { prevStatus.current = ""; setView(null); void load(); }, [load]);
  useEffect(() => listen("game", () => { if (view?.play?.status !== "playing") void load(); }), [load, view?.play?.status]);
  useEffect(() => { const t = setInterval(() => { if (view?.play?.status !== "playing") void load(); }, 20000); return () => clearInterval(t); }, [load, view?.play?.status]);

  const playing = view?.play?.status === "playing";
  useEffect(() => { ui.setPlaying(!!playing); return () => ui.setPlaying(false); }, [playing, ui]);

  // celebrate / show result once when the game finishes
  useEffect(() => {
    const st = view?.play?.status ?? "";
    const was = prevStatus.current;
    prevStatus.current = st;
    if (!view?.round || !view.play || was !== "playing" || st === "playing") return;
    if (!previewId) recordStats(view.round.id, st === "won");
    if (st === "won") confetti();
    const v = view;
    setTimeout(() => ui.openSheet(<Result view={v} previewing={!!previewId} />, "result"), st === "won" ? 1500 : 1100);
  }, [view, previewId, ui]);

  const start = async () => {
    if (!view?.round || busy) return;
    if (!(await ui.ensureName())) return;
    setBusy(true);
    try { setView(await api<DailyView>("/api/round/start", { body: { roundId: view.round.id } })); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const guess = async (guessId: string | null) => {
    if (!view?.round || !view.play || busy) return;
    setBusy(true);
    try { setView(await api<DailyView>("/api/round/guess", { body: { roundId: view.round.id, turn: view.play.turn, guessId } })); setErr(""); }
    catch (e) { setErr((e as Error).message); void load(); } finally { setBusy(false); }
  };

  const round = view?.round ?? null, play = view?.play ?? null;
  const phase = !round ? "none" : !play ? "ready" : play.status === "playing" ? "playing" : "done";
  const sub = !view ? "Đang tải đề…" : !round ? "Đề mới sẽ hiện ngay khi admin bật"
    : phase === "ready" ? `${round.preview ? "Chơi thử" : `Đề #${round.n} · mở lúc ${hm(round.startedAt)}`} · 5 lượt · 30 giây/lượt`
    : play ? `${play.answer?.team ?? ""} · ${play.status === "won" ? play.score + " điểm" : "Hết lượt"}` : "";

  return (
    <>
      <Board
        gameKey={round?.id ?? "none"}
        clues={play?.clues ?? EMPTY}
        hints={view?.hints ?? []}
        guesses={play?.guesses ?? []}
        phase={phase}
        turn={play?.turn ?? 0}
        deadline={play?.deadline ?? null}
        ticking={phase === "playing"}
        answer={play?.answer}
        title={round ? "???" : "Chưa có đề"}
        sub={sub}
        onExpire={() => void guess(null)}
        empty={err ? <><b>Có lỗi</b>{err}</> : !view ? <b>Đang tải…</b> : !round
          ? <><b>Chưa có đề nào đang mở</b>Admin bật đề trong tab Quản lý. Trong lúc chờ, bạn có thể vào Chơi cùng nhau.</>
          : <><b>Chưa có lượt đoán nào</b>{phase === "ready" ? "Bấm Bắt đầu, 2 gợi ý đầu tiên sẽ được lật." : "Gõ tên cầu thủ ở ô bên dưới."}</>}
      />
      <div className="dock">
        {err && play ? <p className="err" style={{ margin: "0 0 8px" }}>{err}</p> : null}
        {phase === "playing" ? <Search key={play!.turn} autoFocus exclude={play!.guesses.flatMap((g) => (g.id ? [g.id] : []))} onPick={(h) => void guess(h.id)} />
          : phase === "done" ? <button className="big" onClick={() => ui.openSheet(<Result view={view!} previewing={!!previewId} />, "result")}>Xem kết quả</button>
          : phase === "ready" ? <button className="big" disabled={busy} onClick={start}>{busy ? "Đang bắt đầu…" : "Bắt đầu"}</button>
          : view ? <Wait>Chưa có đề đang mở</Wait> : <button className="big" disabled>Đang tải…</button>}
      </div>
    </>
  );
}

