"use client";
import type { Choice } from "@/lib/games/types";

/** Answer grid for "Đoán CLB": one button per club; clubs already guessed are disabled. */
export default function ClubGrid({ choices, exclude, onPick, disabled = false }: { choices: Choice[]; exclude: string[]; onPick: (id: string) => void; disabled?: boolean }) {
  return (
    <div className="cg" role="group" aria-label="Chọn CLB">
      {choices.map((c) => {
        const out = exclude.includes(c.id);
        return (
          <button key={c.id} className="cgi" disabled={disabled || out} aria-label={c.name} title={c.name} onClick={() => onPick(c.id)}>
            <img src={c.img} alt="" />
            <span>{c.name}</span>
          </button>
        );
      })}
    </div>
  );
}
