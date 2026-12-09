// Registry of room games. A new game = a new file in lib/games + one line here.
import { playerGame } from "./player";
import type { GameDef } from "./types";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const GAMES: Record<string, GameDef<any>> = { [playerGame.kind]: playerGame };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function gameOf(kind: string): GameDef<any> {
  const g = GAMES[kind];
  if (!g) throw new Error("Trò chơi không tồn tại");
  return g;
}

export const GAME_KINDS = Object.values(GAMES).map((g) => ({ kind: g.kind, name: g.name }));
