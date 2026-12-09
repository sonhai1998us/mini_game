// Registry of room games. A new game = a new file in lib/games + one line here.
import { clubGame } from "./club";
import { playerGame } from "./player";
import { ratingGame } from "./rating";
import type { GameDef } from "./types";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const GAMES: Record<string, GameDef<any>> = { [playerGame.kind]: playerGame, [clubGame.kind]: clubGame, [ratingGame.kind]: ratingGame };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function gameOf(kind: string): GameDef<any> {
  const g = GAMES[kind];
  if (!g) throw new Error("Trò chơi không tồn tại");
  return g;
}

export const GAME_KINDS = Object.values(GAMES).map((g) => ({ kind: g.kind, name: g.name }));
