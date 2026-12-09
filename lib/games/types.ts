// The shape every room game follows. lib/rooms.ts only talks to games through this.
import type { Cell, GuessRec } from "../game";

export type InputKind = "player-search" | "club-grid" | "rating-slider";
export interface AnswerCard { name: string; sub: string; img: string }
export interface Choice { id: string; name: string; img: string }
export interface Checked { rec: GuessRec; done: boolean; score: number }
export interface GameInfo { kind: string; name: string; input: InputKind; labels: string[]; turns: number }

export interface GameDef<S = unknown> extends GameInfo {
  /** A random question, avoiding keys in `used` and players in `shown` (uniscore ids already seen this session) while possible. null when there is nothing to pick from. */
  pick(used: Set<string>, shown?: Set<string>): Promise<{ key: string; secret: S } | null>;
  /** The uniscore player a question is about, so other games skip that player for the rest of the session. */
  subject?(s: S): string | null;
  /** One-answer games where a score or a right/wrong mark would give the answer away: until the question ends,
   *  views only say who has answered (no answer, scores, marks or "done"). */
  sealed?: boolean;
  /** Game-specific data for the question screen, safe for everyone while it runs (never the answer). */
  scene?(s: S): unknown;
  /** Clue per column, null where not revealed yet. */
  clues(s: S, revealed: number): (Cell | null)[];
  /** Tooltip for each hidden column. */
  hints(s: S): string[];
  /** Every clue for the host, with the 0-based reveal position of each column. */
  hostCells(s: S): { cells: Cell[]; step: number[] };
  answer(s: S): AnswerCard;
  /** Grade one answer (timeouts are recorded by rooms). Throws an Error with a Vietnamese message for an invalid answer. */
  check(s: S, raw: string, turn: number, leftSec: number): Promise<Checked>;
  /** Fixed answer options, for games answered from a list. */
  choices?(): Choice[];
}
