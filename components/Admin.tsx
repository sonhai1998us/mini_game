"use client";
import { useCallback, useEffect, useState } from "react";
import type { Cell, Key, PlayerCard } from "@/lib/game";
import type { RoundView } from "@/lib/daily";
import type { Program } from "@/lib/program";
import { Face } from "./Board";
import Search from "./Search";
import { ApiError, api } from "./client";
import { hm, useUI } from "./ui";

type RoundRow = RoundView & { answer: PlayerCard; plays: number };
const LBL: Record<Key, string> = { nat: "Quốc tịch", league: "Giải", team: "CLB", pos: "Vị trí", age: "Tuổi", shirt: "Số áo" };
const DEFAULT: Key[] = ["league", "pos", "nat", "age", "shirt", "team"];

/** Round program for rooms: one row per round (game kind + number of questions). */
function ProgramCard({ program, kinds, busy, onSave }: { program: Program; kinds: { kind: string; name: string }[]; busy: boolean; onSave: (p: Program) => void }) {
  const [draft, setDraft] = useState<Program>(program);
  useEffect(() => setDraft(program), [program]);
  const set = (i: number, patch: Partial<Program["rounds"][number]>) => setDraft((d) => ({ rounds: d.rounds.map((r, j) => (j === i ? { ...r, ...patch } : r)) }));
  const dirty = JSON.stringify(draft) !== JSON.stringify(program);
  return (
    <div className="card">
      <h3>Chương trình phòng chơi</h3>
      <p className="lead">Mỗi phòng chơi lần lượt các vòng dưới đây, câu hỏi được rút ngẫu nhiên. Phòng đang chơi giữ chương trình cũ tới khi chơi lại từ đầu.</p>
      {draft.rounds.map((r, i) => (
        <div key={i} className="prow">
          <span className="mini">{i + 1}</span>
          <span className="tx" style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <select className="in" value={r.kind} aria-label={`Loại trò vòng ${i + 1}`} onChange={(e) => set(i, { kind: e.target.value })}>
              {kinds.map((k) => <option key={k.kind} value={k.kind}>{k.name}</option>)}
            </select>
            <input className="in" type="number" min={1} max={10} value={r.count} aria-label={`Số câu vòng ${i + 1}`} style={{ width: 72 }}
              onChange={(e) => set(i, { count: Math.max(1, Math.min(10, Math.round(Number(e.target.value)) || 1)) })} />
            <small>câu</small>
          </span>
          <button className="ib" aria-label={`Xoá vòng ${i + 1}`} disabled={draft.rounds.length <= 1} onClick={() => setDraft((d) => ({ rounds: d.rounds.filter((_, j) => j !== i) }))}>✕</button>
        </div>
      ))}
      <div className="eacts">
        <button className="btn sec2" disabled={draft.rounds.length >= 10} onClick={() => setDraft((d) => ({ rounds: [...d.rounds, { kind: kinds[0]?.kind ?? "player", count: 3 }] }))}>+ Thêm vòng</button>
        <button className="btn" disabled={busy || !dirty} onClick={() => onSave(draft)}>{dirty ? "Lưu chương trình" : "Đã lưu"}</button>
      </div>
    </div>
  );
}

export default function Admin() {
  const ui = useUI();
  const [state, setState] = useState<{ current: RoundRow | null; history: RoundRow[]; pack: { id: string; answer: PlayerCard; addedAt: number }[]; ratingPack: { id: string; card: PlayerCard; addedAt: number }[]; program: Program; kinds: { kind: string; name: string }[] } | null>(null);
  const [locked, setLocked] = useState(false);
  const [pass, setPass] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [noteAt, setNoteAt] = useState<"pick" | "rating">("pick"); // which card shows msg/err
  const [cand, setCand] = useState<{ player: PlayerCard; cells: Record<Key, Cell> } | null>(null);
  const [order, setOrder] = useState<Key[]>(DEFAULT);

  const load = useCallback(async () => {
    try { setState(await api("/api/admin")); setLocked(false); }
    catch (e) { if (e instanceof ApiError && e.status === 401) setLocked(true); else setErr((e as Error).message); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const pick = async (id: string) => {
    setErr(""); setMsg(""); setNoteAt("pick");
    try { setCand(await api(`/api/admin?player=${id}`)); } catch (e) { setErr((e as Error).message); }
  };
  const run = async (body: Record<string, unknown>, okMsg: string, at: "pick" | "rating" = "pick") => {
    setBusy(true); setErr(""); setMsg(""); setNoteAt(at);
    try { setState(await api("/api/admin", { body })); setMsg(okMsg); setCand(null); setOrder(DEFAULT); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const preview = async (playerId: string, ord: Key[]) => {
    try { const r = await api<{ previewId: string }>("/api/admin", { body: { action: "preview", playerId, order: ord } }); ui.setPreview(r.previewId); ui.go("play"); }
    catch (e) { setNoteAt("pick"); setErr((e as Error).message); }
  };

  if (locked) return (
    <section className="view"><div className="panel">
      <div className="card">
        <h3>Nhập passcode admin</h3>
        <form style={{ display: "flex", gap: 8, marginTop: 10 }} onSubmit={async (e) => {
          e.preventDefault(); setErr("");
          try { await api("/api/admin/login", { body: { passcode: pass } }); setPass(""); await load(); } catch (x) { setErr((x as Error).message); setPass(""); }
        }}>
          <input className="in" type="password" inputMode="numeric" value={pass} onChange={(e) => setPass(e.target.value)} aria-label="Passcode" style={{ letterSpacing: ".3em" }} />
          <button className="btn">Mở</button>
        </form>
        {err ? <p className="err">{err}</p> : <p className="lead" style={{ margin: "10px 0 0", fontSize: 13 }}>Passcode đặt trong biến môi trường ADMIN_PASSCODE.</p>}
      </div>
    </div></section>
  );

  const cur = state?.current;
  return (
    <section className="view"><div className="panel">
      <p className="lead">Bật đề lúc nào thì mọi người chơi lúc đó. Mỗi lúc chỉ có một đề đang mở.</p>
      <div className="card">
        <h3>Đề đang mở</h3>
        {!state ? <p className="lead">Đang tải…</p> : cur ? (
          <>
            <div className="pick" style={{ marginTop: 6 }}>
              <span className="mini"><img src={cur.answer.img} alt="" /></span>
              <span><b>{cur.answer.name}</b><small>Đề #{cur.n} · mở lúc {hm(cur.startedAt)} · {cur.plays} người đã chơi</small></span>
            </div>
            <div className="eacts" style={{ marginTop: 12 }}>
              <button className="btn ghost" disabled={busy} onClick={() => void run({ action: "end" }, `Đã kết thúc đề #${cur.n}`)}>Kết thúc đề</button>
            </div>
          </>
        ) : <p className="lead" style={{ margin: 0 }}>Chưa có đề nào đang mở. Chọn cầu thủ bên dưới rồi bấm Bật đề ngay.</p>}
      </div>

      <div className="card">
        <h3>Chọn cầu thủ</h3>
        <p className="lead">Tìm cầu thủ (toàn bộ dữ liệu uniscore) hoặc bấm Ngẫu nhiên, sắp thứ tự lật gợi ý. Sau đó Bật đề ngay cho tab Đề đang mở{cur ? " (đề đang mở sẽ tự kết thúc)" : ""}, hoặc Thêm vào bộ đề phòng cho Chơi cùng nhau.</p>
        <div style={{ display: "flex", gap: 8 }}>
          <div style={{ flex: 1 }}><Search down icon={false} placeholder={cand ? "Đổi cầu thủ…" : "Tìm cầu thủ…"} onPick={(h) => void pick(h.id)} /></div>
          <button className="btn sec2" onClick={async () => { try { const r = await api<{ playerId: string }>("/api/admin?random=1"); await pick(r.playerId); } catch (e) { setErr((e as Error).message); } }}>Ngẫu nhiên</button>
        </div>
        {cand ? (
          <>
            <div className="pick"><span className="mini"><img src={cand.player.img} alt="" /></span><span><b>{cand.player.name}</b><small>{cand.player.team}</small></span></div>
            <div className="ord">
              {order.map((k, i) => (
                <div key={k} className="or">
                  <div className="t"><Face c={cand.cells[k]} /></div>
                  <span className="tx"><b>{i + 1}. {LBL[k]}: {cand.cells[k].label}</b><small>{i < 2 ? "Hiện sẵn khi bắt đầu" : `Lật sau lượt sai thứ ${i - 1}`}</small></span>
                  <button disabled={i === 0} aria-label="Lên" onClick={() => setOrder((o) => { const n = [...o]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; return n; })}>↑</button>
                  <button disabled={i === 5} aria-label="Xuống" onClick={() => setOrder((o) => { const n = [...o]; [n[i + 1], n[i]] = [n[i], n[i + 1]]; return n; })}>↓</button>
                </div>
              ))}
            </div>
            <div className="eacts">
              <button className="btn" disabled={busy} onClick={() => void run({ action: "open", playerId: cand.player.id, order }, "Đã bật đề mới, mọi người chơi được rồi")}>Bật đề ngay</button>
              <button className="btn sec2" disabled={busy} onClick={() => void run({ action: "pack-add", playerId: cand.player.id, order }, `Đã thêm ${cand.player.name} vào bộ đề phòng chơi`)}>Thêm vào bộ đề phòng</button>
              <button className="btn sec2" onClick={() => void preview(cand.player.id, order)}>Chơi thử</button>
            </div>
          </>
        ) : null}
        {noteAt === "pick" && msg ? <p className="toast">{msg}</p> : null}
        {noteAt === "pick" && err ? <p className="err">{err}</p> : null}
      </div>

      {state ? <ProgramCard program={state.program} kinds={state.kinds} busy={busy} onSave={(p) => void run({ action: "program-save", program: p }, "Đã lưu chương trình phòng chơi")} /> : null}

      <div className="card">
        <h3>Bộ đề cho phòng chơi ({state?.pack.length ?? 0})</h3>
        <p className="lead">Câu đoán cầu thủ trong phòng được rút ngẫu nhiên từ danh sách này. Thêm từng người ở mục Chọn cầu thủ, hoặc lấy ngẫu nhiên cầu thủ giá trị cao từ đội hình 26 CLB lớn trên uniscore.</p>
        <div className="eacts" style={{ marginBottom: 6 }}>
          <button className="btn sec2" disabled={busy} onClick={() => void run({ action: "pack-random", count: 10 }, "Đã thêm cầu thủ ngẫu nhiên vào bộ đề phòng")}>{busy ? "Đang lấy…" : "Thêm 10 cầu thủ ngẫu nhiên"}</button>
        </div>
        {state?.pack.map((x, i) => (
          <div key={x.id} className="prow" style={{ animationDelay: `${Math.min(i, 12) * 0.03}s` }}>
            <span className="mini"><img src={x.answer.img} alt="" /></span>
            <span className="tx"><b>{x.answer.name}</b><small>{x.answer.team}</small></span>
            <button className="ib" aria-label={`Xoá ${x.answer.name}`} onClick={() => void run({ action: "pack-remove", id: x.id }, `Đã xoá ${x.answer.name} khỏi bộ đề`)}>✕</button>
          </div>
        ))}
      </div>

      <div className="card">
        <h3>Bộ cầu thủ · Đoán rating ({state?.ratingPack.length ?? 0})</h3>
        <p className="lead">Câu đoán rating rút ngẫu nhiên một cầu thủ trong danh sách này, rồi tự chọn một trận gần đây của cầu thủ đó.</p>
        <Search down icon={false} placeholder="Tìm cầu thủ để thêm…" onPick={(h) => void run({ action: "rating-add", playerId: h.id }, `Đã thêm ${h.name} vào bộ Đoán rating`, "rating")} />
        {noteAt === "rating" && msg ? <p className="toast">{msg}</p> : null}
        {noteAt === "rating" && err ? <p className="err">{err}</p> : null}
        {state?.ratingPack.map((x, i) => (
          <div key={x.id} className="prow" style={{ animationDelay: `${Math.min(i, 12) * 0.03}s` }}>
            <span className="mini"><img src={x.card.img} alt="" /></span>
            <span className="tx"><b>{x.card.name}</b><small>{x.card.team}</small></span>
            <button className="ib" aria-label={`Xoá ${x.card.name}`} onClick={() => void run({ action: "rating-remove", id: x.id }, `Đã xoá ${x.card.name} khỏi bộ Đoán rating`, "rating")}>✕</button>
          </div>
        ))}
      </div>

      {state?.history.length ? (
        <div className="card">
          <h3>Các đề trước</h3>
          {state.history.map((r, i) => (
            <div key={r.id} className="prow" style={{ animationDelay: `${i * 0.04}s` }}>
              <span className="mini"><img src={r.answer.img} alt="" /></span>
              <span className="tx"><b>{r.answer.name}</b><small>Đề #{r.n} · {hm(r.startedAt)} · {r.plays} người chơi</small></span>
            </div>
          ))}
        </div>
      ) : null}
    </div></section>
  );
}
