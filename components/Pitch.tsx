"use client";
import { useId } from "react";
import type { RatingScene } from "@/lib/games/rating";

const W = 100, H = 64; // pitch drawn landscape, attacking to the right; uniscore coords are 0–100 on both axes

/** Shot outcome → colour + legend label. */
const SHOT: Record<string, [string, string]> = {
  goal: ["var(--hit)", "Bàn thắng"],
  save: ["var(--near)", "Bị cứu"],
  block: ["#8a8a8a", "Bị chặn"],
};
const shotStyle = (t: string): [string, string] => SHOT[t] ?? ["var(--bad)", "Trượt"];

function Lines() {
  const box = (x: number, w: number, h: number) => <rect x={x} y={(H - h) / 2} width={w} height={h} />;
  return (
    <g fill="none" stroke="#ffffff38" strokeWidth={0.4}>
      <rect x={0.2} y={0.2} width={W - 0.4} height={H - 0.4} rx={1} />
      <line x1={W / 2} y1={0} x2={W / 2} y2={H} />
      <circle cx={W / 2} cy={H / 2} r={8.7} />
      {box(0, 15.7, 37.9)}{box(W - 15.7, 15.7, 37.9)}
      {box(0, 5.2, 17.3)}{box(W - 5.2, 5.2, 17.3)}
    </g>
  );
}

/** Heat map (where the player was) or shot map (where they shot from, coloured by outcome) for one match. */
export default function Pitch({ map }: { map: NonNullable<RatingScene["map"]> }) {
  const id = useId().replace(/:/g, "");
  const legend = map.type === "shot" ? [...new Map(map.shots.map((s) => [shotStyle(s.type)[1], shotStyle(s.type)[0]])).entries()] : [];
  return (
    <figure className="pitch">
      {/* Heat points are raw pitch positions from both halves (teams swap ends), so only the shot map has a direction. */}
      <figcaption>{map.type === "heat" ? "Heat map: các vùng cầu thủ hoạt động cả trận" : <>Shot map: {map.shots.length} cú sút <span>→ hướng tấn công</span></>}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={map.type === "heat" ? "Heat map của cầu thủ" : "Shot map của cầu thủ"}>
        <defs>
          <radialGradient id={`h${id}`}>
            <stop offset="0%" stopColor="#ff6a00" stopOpacity={0.55} />
            <stop offset="100%" stopColor="#ff6a00" stopOpacity={0} />
          </radialGradient>
        </defs>
        <rect width={W} height={H} fill="#0d2a17" />
        <Lines />
        {map.type === "heat"
          ? map.points.map((p, i) => <circle key={i} cx={p.x} cy={(p.y / 100) * H} r={7} fill={`url(#h${id})`} />)
          // Shot x counts from the goal being attacked, so flip it to draw that goal on the right.
          : map.shots.map((s, i) => <circle key={i} cx={W - s.x} cy={(s.y / 100) * H} r={1.6} fill={shotStyle(s.type)[0]} stroke="#000" strokeWidth={0.3}><title>{`${shotStyle(s.type)[1]} · phút ${s.minute}${s.xg != null ? ` · xG ${s.xg.toFixed(2)}` : ""}`}</title></circle>)}
      </svg>
      {legend.length ? <div className="lg">{legend.map(([label, color]) => <span key={label}><i style={{ background: color }} />{label}</span>)}</div> : null}
    </figure>
  );
}
