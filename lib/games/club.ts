// "Đoán CLB": guess the club from facts revealed one per wrong turn (no per-guess comparison).
import { points, type Cell } from "../game";
import { CLUB_IDS, getClub, imageUrl, type ClubInfo } from "../uniscore";
import type { GameDef } from "./types";

const txt = (v: string | number | null, k: Cell["k"], label: string): Cell =>
  v == null || v === "" ? { k, text: "?", label: "?" } : { k, text: String(v), label };

// Cell.k is typed with the player game's column keys; nothing reads it for display, so club cells borrow the closest ones.
function cells(c: ClubInfo): Cell[] {
  return [
    txt(c.founded, "age", c.founded ? `Thành lập năm ${c.founded}` : "?"),
    txt(c.capacity == null ? null : c.capacity.toLocaleString("vi-VN"), "shirt", c.capacity ? `Sân ${c.capacity.toLocaleString("vi-VN")} chỗ` : "?"),
    txt(c.trophies, "pos", c.trophies ? `${c.trophies} danh hiệu` : "?"),
    c.coachNatId ? { k: "nat", img: imageUrl("country", c.coachNatId), round: true, label: c.coachNat || "?" } : txt(null, "nat", ""),
    c.leagueId ? { k: "league", img: imageUrl("competition", c.leagueId), label: c.leagueName || "?" } : txt(null, "league", ""),
    txt(c.city, "team", c.city),
  ];
}
const nameOf = (id: string) => CLUB_IDS.find(([x]) => x === id)?.[1];

export const clubGame: GameDef<ClubInfo> = {
  kind: "club",
  name: "Đoán CLB",
  input: "club-grid",
  labels: ["Năm", "Sân", "Cúp", "HLV", "Giải", "TP"], // short to fit 52px tiles on phones; cell tooltips spell them out
  turns: 5,

  async pick(used) {
    const fresh = CLUB_IDS.filter(([id]) => !used.has("club:" + id));
    const pool = [...(fresh.length ? fresh : CLUB_IDS)];
    for (let tries = 0; tries < 3 && pool.length; tries++) {
      const [id] = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
      const c = await getClub(id);
      if (c) return { key: "club:" + id, secret: c };
    }
    return null;
  },
  clues: (s, revealed) => cells(s).map((c, i) => (i < revealed ? c : null)),
  hints: (s) => cells(s).map((_, i) => (i < 2 ? "Hiện khi bắt đầu" : `Mở sau lượt sai thứ ${i - 1}`)),
  hostCells: (s) => ({ cells: cells(s), step: cells(s).map((_, i) => i) }),
  answer: (s) => ({ name: s.name, sub: s.leagueName, img: imageUrl("team", s.id, "medium") }),

  async check(s, raw, turn, leftSec) {
    const name = nameOf(raw);
    if (!name) throw new Error("CLB không hợp lệ");
    const ok = raw === s.id;
    return { rec: { id: raw, name, img: imageUrl("team", raw), left: Math.round(leftSec * 10) / 10, ok }, done: ok, score: ok ? points(turn, leftSec) : 0 };
  },
  choices: () => CLUB_IDS.map(([id, name]) => ({ id, name, img: imageUrl("team", id) })),
};
