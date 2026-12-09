// "Đoán rating": one player in one real recent match; everyone guesses the match rating once, closer scores more.
import type { PlayerCard } from "../game";
import { parseGuess, pickStats, ratingOk, ratingScore, roundRating, type StatCell } from "../rating";
import { store, type RatingPackItem } from "../store";
import { heatmap, matchStats, recentMatches, shotmap, type HeatPoint, type RatedMatch, type Shot } from "../uniscore";
import type { GameDef } from "./types";

/** What everyone may see while the question runs. */
export interface RatingScene {
  player: PlayerCard;
  match: Omit<RatedMatch, "rating" | "bench" | "finished">;
  stats: StatCell[];
  map: { type: "heat"; points: HeatPoint[] } | { type: "shot"; shots: Shot[] } | null;
}
export interface RatingSecret extends RatingScene { rating: number }

const MIN_MINUTES = 30, MATCH_TRIES = 3, PLAYER_TRIES = 3;

function shuffle<T>(xs: T[], rand: () => number): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** A question for one pack player, or null when none of a few recent matches qualifies. */
async function question(item: RatingPackItem, rand: () => number): Promise<RatingSecret | null> {
  const pid = item.playerId;
  const matches = shuffle((await recentMatches(pid)).filter((m) => m.finished && m.rating != null && !m.bench), rand);
  for (const m of matches.slice(0, MATCH_TRIES)) {
    const raw = await matchStats(m.id, pid);
    if (!raw || typeof raw.rating !== "number" || Number(raw.minutes_played) < MIN_MINUTES) continue;
    const draw = rand();
    let map: RatingScene["map"] = null;
    if (draw < 1 / 3) { const points = await heatmap(m.id, pid); if (points.length) map = { type: "heat", points }; }
    else if (draw < 2 / 3) { const shots = await shotmap(m.id, pid); if (shots.length) map = { type: "shot", shots }; }
    const { rating: _r, bench: _b, finished: _f, ...match } = m;
    return { player: item.card, match, stats: pickStats(raw, rand), map, rating: roundRating(raw.rating) };
  }
  return null;
}

export const ratingGame: GameDef<RatingSecret> & { pick(used: Set<string>, shown?: Set<string>, rand?: () => number): Promise<{ key: string; secret: RatingSecret } | null> } = {
  kind: "rating",
  name: "Đoán rating",
  input: "rating-slider",
  labels: [],
  turns: 1,
  sealed: true,

  async pick(used: Set<string>, shown: Set<string> = new Set(), rand: () => number = Math.random) {
    const pack = await store().listRatingPack();
    if (!pack.length) throw new Error("Admin chưa soạn bộ cầu thủ cho trò Đoán rating");
    // Same preference as the other games: unused and not yet seen this session, then not seen, then anyone.
    const unseen = pack.filter((x) => !shown.has(x.playerId));
    const fresh = unseen.filter((x) => !used.has("rating:" + x.id));
    const order = [...shuffle(fresh, rand), ...shuffle(unseen.filter((x) => !fresh.includes(x)), rand), ...shuffle(pack.filter((x) => !unseen.includes(x)), rand)];
    for (const item of order.slice(0, PLAYER_TRIES)) {
      const secret = await question(item, rand);
      if (secret) return { key: "rating:" + item.id, secret };
    }
    return null;
  },
  clues: () => [],
  hints: () => [],
  hostCells: () => ({ cells: [], step: [] }),
  scene: ({ rating: _r, ...scene }) => scene,
  subject: (s) => s.player.id,
  answer: (s) => ({ name: s.rating.toFixed(1), sub: `${s.player.name} · ${s.match.home.name} ${s.match.homeScore}-${s.match.awayScore} ${s.match.away.name}`, img: s.player.img }),

  async check(s, raw, _turn, leftSec) {
    const g = parseGuess(raw);
    if (g == null) throw new Error("Rating phải từ 3.0 đến 10.0");
    return { rec: { id: g.toFixed(1), left: leftSec, ok: ratingOk(g, s.rating) }, done: true, score: ratingScore(g, s.rating, leftSec) };
  },
};
