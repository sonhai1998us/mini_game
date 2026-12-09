"use client";
import { useEffect, useRef, useState } from "react";
import type { RatingScene } from "@/lib/games/rating";
import { closest } from "@/lib/rating";
import type { MemberView, RoomView } from "@/lib/rooms";
import { useTick } from "./Board";
import { serverNow } from "./client";
import Pitch from "./Pitch";

const day = (at: number) => new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", year: "numeric" }).format(at * 1000);
const off = (guess: string, rating: number) => Math.round(Math.abs(Number(guess) - rating) * 10) / 10;
/** The real rating once the question ended (the answer card's name is "8.4"). */
export const ratingOf = (room: RoomView) => (room.phase === "end" && room.answer ? Number(room.answer.name) : null);

/** One member's result line at the end of a rating question. */
export function ratingLine(m: MemberView, rating: number | null) {
  if (m.guess == null || rating == null) return "Không trả lời";
  return `Đoán ${m.guess} · lệch ${off(m.guess, rating).toFixed(1)} · +${m.score}`;
}

/** "Sát nhất: An (9.9) · lệch 0.1", or null when nobody answered. */
export function closestLine(members: MemberView[], rating: number | null) {
  if (rating == null) return null;
  const ids = new Set(closest(members.map((m) => ({ id: m.id, guess: m.guess == null ? null : Number(m.guess) })), rating));
  const best = members.filter((m) => ids.has(m.id));
  if (!best.length) return null;
  return `Sát nhất: ${best.map((m) => `${m.nickname} (${m.guess})`).join(", ")} · lệch ${off(best[0].guess!, rating).toFixed(1)}`;
}

/** The question card: player, match, map, the six stats; the real rating and the closest guess once it ended. */
export function RatingCard({ room, meId, host = false, onExpire }: { room: RoomView; meId?: string; host?: boolean; onExpire?: () => void }) {
  const s = room.scene as RatingScene | undefined;
  const live = room.phase === "turn";
  useTick(live);
  const left = live ? Math.max(0, (room.deadline - serverNow()) / 1000) : 0;
  const expired = useRef("");
  useEffect(() => {
    const k = `${room.code}:${room.game}`;
    if (live && left <= 0 && expired.current !== k) { expired.current = k; onExpire?.(); }
  });
  if (!s) return null;
  const rating = ratingOf(room);
  const me = room.members.find((m) => m.id === meId);
  const answered = room.members.filter((m) => m.answered).length;
  const side = (t: { id: string; name: string }) => (t.id === s.match.teamId ? <b>{t.name}</b> : t.name);
  const best = closestLine(room.members, rating);
  return (
    <div className="rq">
      <div className="rq-top">
        <span className="mini" style={{ width: 56, height: 56 }}><img src={s.player.img} alt="" /></span>
        <span className="tx">
          {room.progress ? <small className="kick">Vòng {room.progress.round}/{room.progress.rounds} · Câu {room.progress.q}/{room.progress.qs} · Đoán rating</small> : null}
          <b className="rq-name">{s.player.name}</b>
          <small>{s.player.team}</small>
        </span>
        {live ? <span className={`sec${left <= 5 ? " low" : ""}`}>{Math.ceil(left)}s</span> : null}
      </div>
      <p className="rq-match">{s.match.tournament} · {day(s.match.at)}<br />{side(s.match.home)} {s.match.homeScore}-{s.match.awayScore} {side(s.match.away)}</p>
      {rating != null ? (
        <div className="rq-res">
          <small>Rating thật</small>
          <div className="rq-big">{rating.toFixed(1)}</div>
          {!host && me ? <p>{me.guess == null ? "Bạn không trả lời" : `Bạn đoán ${me.guess} · lệch ${off(me.guess, rating).toFixed(1)} · +${me.score} điểm`}</p> : null}
          {best ? <p className="rq-best">{best}</p> : null}
        </div>
      ) : host && live ? <p className="lead" style={{ margin: "0 0 10px" }}>{answered}/{room.members.length} người đã trả lời · rating ẩn đến hết câu</p> : null}
      {s.map ? <Pitch map={s.map} /> : null}
      <div className="rq-stats">{s.stats.map((c) => <div key={c.key} className="rq-st">{c.text}</div>)}</div>
    </div>
  );
}

/** Slider 3.0–10.0 (step 0.1) with ±0.1 nudges and a confirm button. */
export function RatingInput({ busy, onGuess }: { busy: boolean; onGuess: (v: string) => void }) {
  const [v, setV] = useState(6.5);
  const set = (x: number) => setV(Math.min(10, Math.max(3, Math.round(x * 10) / 10)));
  return (
    <div className="rin">
      <div className="rin-v" aria-live="polite">{v.toFixed(1)}</div>
      <input type="range" min={3} max={10} step={0.1} value={v} aria-label="Rating bạn đoán" onChange={(e) => set(Number(e.target.value))} />
      <div className="rin-row">
        <button className="btn sec2" aria-label="Giảm 0.1" disabled={v <= 3} onClick={() => set(v - 0.1)}>−0.1</button>
        <button className="big" disabled={busy} onClick={() => onGuess(v.toFixed(1))}>Chốt đáp án</button>
        <button className="btn sec2" aria-label="Tăng 0.1" disabled={v >= 10} onClick={() => set(v + 0.1)}>+0.1</button>
      </div>
    </div>
  );
}
