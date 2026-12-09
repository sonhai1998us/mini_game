// "Đoán cầu thủ" on the shared game shape; the rules themselves live in lib/game.ts (also used by the daily round).
import { KEYS, cell, guessRecord, points, revealHint, revealedClues, type Key, type PlayerCard, type Snap } from "../game";
import { store } from "../store";
import { getPlayer } from "../uniscore";
import type { GameDef } from "./types";

export interface PlayerSecret { playerId: string; order: Key[]; snap: Snap; answer: PlayerCard }

export const playerGame: GameDef<PlayerSecret> = {
  kind: "player",
  name: "Đoán cầu thủ",
  input: "player-search",
  labels: ["Quốc tịch", "Giải", "CLB", "Vị trí", "Tuổi", "Số áo"],
  turns: 5,

  async pick(used, shown = new Set()) {
    const pack = await store().listPack();
    const unseen = pack.filter((x) => !shown.has(x.playerId));
    const fresh = unseen.filter((x) => !used.has("player:" + x.id));
    const pool = fresh.length ? fresh : unseen.length ? unseen : pack;
    if (!pool.length) return null;
    const x = pool[Math.floor(Math.random() * pool.length)];
    return { key: "player:" + x.id, secret: { playerId: x.playerId, order: x.order, snap: x.snap, answer: x.answer } };
  },
  clues: (s, revealed) => revealedClues(s.order, s.snap, revealed),
  hints: (s) => revealHint(s.order),
  subject: (s) => s.playerId,
  hostCells: (s) => ({ cells: KEYS.map((k) => cell(k, s.snap)), step: KEYS.map((k) => s.order.indexOf(k)) }),
  answer: (s) => ({ name: s.answer.name, sub: s.answer.team, img: s.answer.img }),

  async check(s, raw, turn, leftSec) {
    const g = await getPlayer(raw);
    if (!g) throw new Error("Không tìm thấy cầu thủ");
    const rec = guessRecord(g, { id: s.playerId, snap: s.snap }, leftSec);
    return { rec, done: rec.ok, score: rec.ok ? points(turn, leftSec) : 0 };
  },
};
