"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import type { RoomView } from "@/lib/rooms";
import Board, { Face, LABELS, useTick } from "./Board";
import Search from "./Search";
import { api, confetti, listen, serverNow } from "./client";
import { Marks, Wait, initial, useUI } from "./ui";

interface RoomItem { code: string; phase: string; turn: number; players: number; host: string; updatedAt: number }
const KEY = "ctba:room";
const joinUrl = (code: string) => `${location.origin}/?room=${code}`;
const KEYS = ["nat", "league", "team", "pos", "age", "shirt"];

function Qr({ text }: { text: string }) {
  const [svg, setSvg] = useState("");
  useEffect(() => { QRCode.toString(text, { type: "svg", margin: 1, errorCorrectionLevel: "M" }).then(setSvg).catch(() => setSvg("")); }, [text]);
  return svg ? <div className="qr" role="img" aria-label="Mã QR vào phòng" dangerouslySetInnerHTML={{ __html: svg }} /> : null;
}

function Invite({ code }: { code: string }) {
  const [msg, setMsg] = useState("");
  return (
    <div className="res">
      <p className="k1">Mời vào phòng</p>
      <div className="code">{code}</div>
      <Qr text={joinUrl(code)} />
      <p>Quét mã bằng camera điện thoại để vào phòng.</p>
      <p className="link">{joinUrl(code)}</p>
      <div className="acts"><button className="big" onClick={async () => { try { await navigator.clipboard.writeText(joinUrl(code)); setMsg("Đã sao chép link mời."); } catch { setMsg(joinUrl(code)); } }}>Sao chép link mời</button></div>
      {msg ? <p className="link">{msg}</p> : null}
    </div>
  );
}

function Players({ room, meId, title }: { room: RoomView; meId?: string; title?: string }) {
  const playing = room.phase === "turn";
  return (
    <div className="card">
      <h3>{title ?? `Người chơi (${room.members.length})`}</h3>
      {room.members.length ? room.members.map((m, i) => (
        <div key={m.id} className={`prow${m.id === meId ? " me" : ""}`} style={{ animationDelay: `${i * 0.04}s` }}>
          {room.phase === "end" ? <span className={`rk g${i + 1}`}>{i + 1}</span> : null}
          <span className="mini">{initial(m.nickname)}</span>
          <span className="tx">
            <b>{m.nickname}{m.id === meId ? " (bạn)" : ""}</b>
            <small>{m.done ? `Đúng ở lượt ${m.marks.length}` : playing ? (m.answered ? "Đã trả lời lượt này" : "Đang nghĩ…") : room.phase === "end" ? "Không đoán ra" : "Sẵn sàng"}{m.marks.length ? <Marks marks={m.marks} /> : null}</small>
          </span>
          {room.game > 0 ? <span className="sc">{m.score}</span> : null}
        </div>
      )) : <p className="lead" style={{ margin: 0 }}>Chưa có ai vào. Cho mọi người quét mã QR để vào phòng.</p>}
    </div>
  );
}

/** What the host sees: the answer, every clue (dimmed until players see it), everyone's progress, and the puzzle picker. */
function HostView({ room, act, busy }: { room: RoomView; act: (b: Record<string, unknown>) => Promise<unknown>; busy: boolean }) {
  const ui = useUI();
  const [pick, setPick] = useState<string | null>(null);
  const live = room.phase === "turn";
  useTick(live);
  const left = live ? Math.max(0, (room.deadline - serverNow()) / 1000) : 0;
  const h = room.host!;
  const between = room.phase === "lobby" || room.phase === "end";
  const answered = room.members.filter((m) => m.done || m.answered).length;
  return (
    <>
      <section className="view"><div className="panel">
        {room.game > 0 && room.answer ? (
          <div className="card">
            <div className="pick" style={{ marginTop: 0 }}>
              <span className="mini" style={{ width: 56, height: 56 }}><img src={room.answer.img} alt="" /></span>
              <span style={{ flex: 1 }}><small>{live ? "Đáp án ván này (chỉ chủ phòng thấy)" : "Đáp án ván vừa rồi"}</small><b>{room.answer.name}</b><small>{room.answer.team}</small></span>
              {live ? <span className={`sec${left <= 5 ? " low" : ""}`} style={{ fontSize: 18 }}>{Math.ceil(left)}s</span> : null}
            </div>
            <p className="lead" style={{ margin: "12px 0 6px" }}>{live ? `Lượt ${room.turn}/5 · ${answered}/${room.members.length} người đã trả lời · người chơi đang thấy ${h.revealed} gợi ý` : "Ván đã kết thúc"}</p>
            <div className="lbls">{LABELS.map((l) => <span key={l}>{l}</span>)}</div>
            <div className="cols">{h.cells.map((c, i) => {
              const step = h.order.indexOf(KEYS[i]);
              const seen = step < h.revealed;
              return <div key={i} className={`t${seen ? " hit" : ""}`} style={seen ? undefined : { opacity: 0.4 }} title={seen ? "Người chơi đang thấy" : step < 2 ? "Hiện khi bắt đầu" : `Lật sau lượt ${step - 1}`}><Face c={c} /></div>;
            })}</div>
          </div>
        ) : (
          <div className="card" style={{ textAlign: "center" }}>
            <p className="lead" style={{ margin: 0 }}>Mã phòng</p>
            <div className="code">{room.code}</div>
            <Qr text={joinUrl(room.code)} />
            <p className="lead" style={{ margin: "0 0 10px" }}>Bạn là chủ phòng: bạn chọn đề và điều khiển ván, không tham gia đoán. Mọi người quét mã để vào phòng.</p>
            <button className="btn sec2" onClick={() => ui.openSheet(<Invite code={room.code} />)}>Sao chép link mời</button>
          </div>
        )}
        <Players room={room} title={room.phase === "end" ? "Kết quả ván" : undefined} />
        {between ? (
          <div className="card">
            <h3>Đề cho ván {room.game > 0 ? "tiếp theo" : "đầu tiên"}</h3>
            {h.packSize ? (
              <>
                <p className="lead">Bộ đề của admin có {h.packSize} cầu thủ, {h.unused} chưa ra trong phòng này. Để trống là chọn ngẫu nhiên trong số chưa ra.</p>
                <div className="prow" onClick={() => setPick(null)} style={{ cursor: "pointer" }}>
                  <span className="mini">?</span><span className="tx"><b>Ngẫu nhiên</b><small>Chủ phòng cũng không biết trước</small></span>
                  <input type="radio" readOnly checked={pick === null} aria-label="Ngẫu nhiên" />
                </div>
                {h.pack.map((x) => (
                  <div key={x.id} className="prow" onClick={() => setPick(x.id)} style={{ cursor: "pointer", opacity: x.used ? 0.55 : 1 }}>
                    <span className="mini"><img src={x.img} alt="" /></span>
                    <span className="tx"><b>{x.name}</b><small>{x.team}{x.used ? " · đã ra" : ""}</small></span>
                    <input type="radio" readOnly checked={pick === x.id} aria-label={x.name} />
                  </div>
                ))}
              </>
            ) : <p className="lead" style={{ margin: 0 }}>Admin chưa soạn bộ đề cho phòng chơi. Vào tab Quản lý để thêm cầu thủ.</p>}
          </div>
        ) : null}
        <div className="eacts"><button className="btn ghost" onClick={() => void act({ action: "leave" })}>Đóng phòng</button>{room.game > 0 ? <button className="btn sec2" onClick={() => ui.openSheet(<Invite code={room.code} />)}>Mời thêm người</button> : null}</div>
      </div></section>
      <div className="dock">
        {live ? <button className="big" disabled={busy} onClick={() => void act({ action: "skip", game: room.game, turn: room.turn })}>{room.turn < 5 ? "Chuyển lượt ngay" : "Kết thúc ván"}</button>
          : <button className="big" disabled={busy || !room.members.length || !h.packSize} onClick={() => void act({ action: "start", packId: pick })}>
            {!h.packSize ? "Chưa có bộ đề" : !room.members.length ? "Chờ người chơi vào" : `${room.game > 0 ? "Ván mới" : "Bắt đầu"} với ${room.members.length} người`}
          </button>}
      </div>
    </>
  );
}

export default function Live({ joinCode, onJoined }: { joinCode: string | null; onJoined: () => void }) {
  const ui = useUI();
  const [rooms, setRooms] = useState<RoomItem[] | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [room, setRoom] = useState<RoomView | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const last = useRef({ key: "", phase: "", done: false });

  const loadRooms = useCallback(async () => { try { setRooms((await api<{ rooms: RoomItem[] }>("/api/rooms")).rooms); } catch { /* keep last list */ } }, []);
  const loadRoom = useCallback(async (c: string) => {
    try { const r = (await api<{ room: RoomView }>(`/api/rooms/${c}`)).room; setRoom(r); return r; }
    catch (e) { setErr((e as Error).message); return null; }
  }, []);
  const enter = (r: RoomView) => { setCode(r.code); setRoom(r); try { sessionStorage.setItem(KEY, r.code); } catch { /* ignore */ } };
  const exit = useCallback(() => { setCode(null); setRoom(null); try { sessionStorage.removeItem(KEY); } catch { /* ignore */ } void loadRooms(); }, [loadRooms]);

  const act = useCallback(async (c: string, body: Record<string, unknown>) => {
    setBusy(true); setErr("");
    try { const r = (await api<{ room: RoomView }>(`/api/rooms/${c}`, { body })).room; setRoom(r); return r; }
    catch (e) { setErr((e as Error).message); return null; } finally { setBusy(false); }
  }, []);
  const join = async (c: string) => { if (!(await ui.ensureName())) return; const r = await act(c, { action: "join" }); if (r) enter(r); };
  const create = async () => {
    if (!(await ui.ensureName())) return;
    setBusy(true); setErr("");
    try { enter((await api<{ room: RoomView }>("/api/rooms", { body: {} })).room); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const leave = async () => { if (code) await act(code, { action: "leave" }); ui.closeSheet(); exit(); };

  // restore the room this tab was in, or join from a QR link
  useEffect(() => {
    (async () => {
      if (joinCode) { onJoined(); await join(joinCode); return; }
      let saved: string | null = null; try { saved = sessionStorage.getItem(KEY); } catch { /* ignore */ }
      if (saved) { const r = await loadRoom(saved); if (r && (r.isMember || r.isHost) && r.phase !== "closed") { setCode(saved); return; } exit(); }
      void loadRooms();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (code) {
      const stop = listen(`room-${code}`, () => void loadRoom(code));
      const t = setInterval(() => void loadRoom(code), 2000);
      return () => { stop(); clearInterval(t); };
    }
    const stop = listen("rooms", () => void loadRooms());
    const t = setInterval(() => void loadRooms(), 6000);
    return () => { stop(); clearInterval(t); };
  }, [code, loadRoom, loadRooms]);

  const isHost = !!room?.isHost;
  const inGame = !!room && !isHost && (room.phase === "turn" || room.phase === "end") && room.game > 0 && !!room.me;
  const me = room?.me ?? null;
  const canAnswer = !!room && room.phase === "turn" && !!me && !me.done && !me.answered;
  useEffect(() => { ui.setPlaying(canAnswer); return () => ui.setPlaying(false); }, [canAnswer, ui]);

  // players: confetti when I get it right, ranking sheet when the game ends
  useEffect(() => {
    if (!room || room.isHost) return;
    const key = room.code + ":" + room.game;
    const prev = last.current;
    const done = !!room.me?.done;
    if (prev.key === key) {
      if (done && !prev.done) confetti();
      if (room.phase === "end" && prev.phase === "turn") setTimeout(() => ui.openSheet(<RoomEnd code={room.code} />, "room"), 1200);
    }
    if (room.phase === "turn" && prev.phase === "end" && ui.sheetKind === "room") ui.closeSheet();
    last.current = { key, phase: room.phase, done };
  }, [room, ui]);

  function RoomEnd({ code: c }: { code: string }) {
    const [r, setR] = useState<RoomView | null>(room);
    useEffect(() => { void api<{ room: RoomView }>(`/api/rooms/${c}`).then((x) => setR(x.room)).catch(() => {}); }, [c]);
    if (!r) return null;
    return (
      <div className="res">
        {r.answer ? <div className="av2"><img src={r.answer.img} alt="" /></div> : null}
        <p className="k1">Cầu thủ ván này là</p>
        <h3>{r.answer?.name}</h3>
        <div className="card" style={{ marginTop: 12 }}>
          {r.members.map((m, i) => (
            <div key={m.id} className={`prow${m.id === ui.me?.id ? " me" : ""}`} style={{ animationDelay: `${i * 0.05}s` }}>
              <span className={`rk g${i + 1}`}>{i + 1}</span>
              <span className="tx"><b>{m.nickname}</b><small>{m.done ? `Đúng ở lượt ${m.marks.length}` : "Không đoán ra"}<Marks marks={m.marks} /></small></span>
              <span className="sc">{m.score}</span>
            </div>
          ))}
        </div>
        <div className="acts">
          <p className="lead" style={{ margin: 0 }}>Chờ {r.hostName || "chủ phòng"} mở ván mới.</p>
          <button className="btn sec2" onClick={leave}>Rời phòng</button>
        </div>
      </div>
    );
  }

  if (code && room && isHost && room.phase !== "closed") {
    return <>{err ? <p className="err" style={{ margin: "0 16px" }}>{err}</p> : null}<HostView room={room} busy={busy} act={async (b) => { const r = await act(room.code, b); if (b.action === "leave") exit(); return r; }} /></>;
  }

  if (inGame && room) {
    const done = room.phase === "end" || !!me?.done;
    const waitingFor = room.members.filter((m) => !m.done && !m.answered).length;
    return (
      <>
        <Board
          gameKey={`${room.code}:${room.game}`}
          clues={room.clues}
          hints={room.hints}
          guesses={me?.guesses ?? []}
          phase={done ? "done" : "playing"}
          turn={room.turn}
          deadline={room.phase === "turn" ? room.deadline : null}
          ticking={room.phase === "turn" && !me?.done}
          answer={room.answer}
          title="???"
          sub={done ? `${room.answer?.team ?? ""} · ${me?.score ?? 0} điểm` : ""}
          onExpire={() => void loadRoom(room.code)}
          chips={
            <div className="chips noscroll">
              {room.members.map((m) => (
                <span key={m.id} className={`chip${m.done ? " win" : room.phase === "turn" && m.answered ? " ans" : ""}`}>
                  <span className="ini">{initial(m.nickname)}</span><b>{m.id === ui.me?.id ? "Bạn" : m.nickname}</b>
                  <small>{m.done ? `${m.score} điểm` : room.phase === "end" ? "0 điểm" : m.answered ? "đã trả lời" : "đang nghĩ…"}</small>
                </span>
              ))}
              <button className="chip inv" onClick={() => ui.openSheet(<Invite code={room.code} />)}>+ Mời</button>
            </div>
          }
          empty={<><b>Chưa có lượt đoán nào</b>{canAnswer ? "Gõ tên cầu thủ ở ô bên dưới." : "Đang chờ lượt mới."}</>}
        />
        <div className="dock">
          {err ? <p className="err" style={{ margin: "0 0 8px" }}>{err}</p> : null}
          {canAnswer ? <Search key={`${room.game}:${room.turn}`} autoFocus exclude={(me?.guesses ?? []).flatMap((g) => (g.id ? [g.id] : []))} onPick={(h) => void act(room.code, { action: "guess", game: room.game, turn: room.turn, guessId: h.id })} />
            : room.phase === "turn" ? <Wait>{me?.done ? "Bạn đã đoán đúng! " : "Đã trả lời. "}Chờ {waitingFor || "các"} người nữa</Wait>
            : <button className="big" onClick={() => ui.openSheet(<RoomEnd code={room.code} />, "room")}>Bảng xếp hạng phòng</button>}
        </div>
      </>
    );
  }

  return (
    <>
      <section className="view"><div className="panel">
        {code && room ? (
          room.phase === "closed" ? (
            <div className="card"><h3>Phòng đã đóng</h3><p className="lead">Chủ phòng đã đóng phòng.</p><button className="btn" onClick={exit}>Về danh sách phòng</button></div>
          ) : (
            <>
              <div className="card" style={{ textAlign: "center" }}>
                <p className="lead" style={{ margin: 0 }}>Mã phòng</p>
                <div className="code">{room.code}</div>
                <Qr text={joinUrl(room.code)} />
                <p className="lead" style={{ margin: "0 0 10px" }}>{room.phase === "turn" ? "Ván đang diễn ra, bạn sẽ vào chơi từ lượt kế tiếp." : `Đang chờ ${room.hostName || "chủ phòng"} bắt đầu. Quét mã để mời thêm người.`}</p>
                <button className="btn sec2" onClick={() => ui.openSheet(<Invite code={room.code} />)}>Sao chép link mời</button>
              </div>
              <Players room={room} meId={ui.me?.id} />
              <div className="eacts"><button className="btn ghost" onClick={leave}>Rời phòng</button></div>
            </>
          )
        ) : (
          <>
            <div className="card"><h3>Chơi cùng nhau</h3><p className="lead" style={{ margin: 0 }}>Một người làm chủ phòng: chọn đề từ bộ đề admin soạn sẵn và điều khiển ván, không tham gia đoán. Cả phòng đoán cùng một cầu thủ, lượt chuyển khi mọi người đã trả lời hoặc hết 30 giây.</p></div>
            <div className="card">
              <h3>Phòng đang mở</h3>
              {rooms === null ? <p className="lead">Đang tải…</p> : rooms.length ? rooms.map((r, i) => (
                <div key={r.code} className="prow" style={{ animationDelay: `${i * 0.05}s` }}>
                  <span className="mini">{initial(r.host)}</span>
                  <span className="tx"><b>Phòng {r.code.toUpperCase()}</b><small>Chủ phòng {r.host} · {r.players} người chơi · {r.phase === "turn" ? `đang chơi lượt ${r.turn}/5` : r.phase === "end" ? "vừa xong ván" : "đang chờ"}</small></span>
                  <button className="btn" disabled={busy} onClick={() => void join(r.code)}>Vào</button>
                </div>
              )) : <p className="lead" style={{ margin: "6px 0 0" }}>Chưa có phòng nào. Tạo phòng để làm chủ phòng rồi gọi mọi người vào chơi.</p>}
            </div>
          </>
        )}
        {err ? <p className="err">{err}</p> : null}
      </div></section>
      <div className="dock">
        {!code ? <button className="big" disabled={busy} onClick={create}>Tạo phòng (làm chủ phòng)</button>
          : room?.phase === "lobby" || room?.phase === "end" ? <Wait>Chờ {room.hostName || "chủ phòng"} bắt đầu</Wait>
          : room?.phase === "turn" ? <Wait>Chờ lượt kế tiếp</Wait> : null}
      </div>
    </>
  );
}
