"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import type { RoomView } from "@/lib/rooms";
import Board from "./Board";
import Search from "./Search";
import { api, confetti, listen } from "./client";
import { Marks, Wait, initial, useUI } from "./ui";

interface RoomItem { code: string; phase: string; turn: number; players: number; host: string; updatedAt: number }
const KEY = "ctba:room";
const joinUrl = (code: string) => `${location.origin}/?room=${code}`;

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
  const exit = () => { setCode(null); setRoom(null); try { sessionStorage.removeItem(KEY); } catch { /* ignore */ } void loadRooms(); };

  const act = async (c: string, body: Record<string, unknown>) => {
    setBusy(true); setErr("");
    try { const r = (await api<{ room: RoomView }>(`/api/rooms/${c}`, { body })).room; setRoom(r); return r; }
    catch (e) { setErr((e as Error).message); return null; } finally { setBusy(false); }
  };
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
      if (saved) { const r = await loadRoom(saved); if (r?.isMember && r.phase !== "closed") { setCode(saved); return; } exit(); }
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

  const inGame = !!room && (room.phase === "turn" || room.phase === "end") && room.game > 0;
  const me = room?.me ?? null;
  const canAnswer = !!room && room.phase === "turn" && !!me && !me.done && !me.answered;
  useEffect(() => { ui.setPlaying(canAnswer); return () => ui.setPlaying(false); }, [canAnswer, ui]);

  // confetti when I get it right, ranking sheet when the game ends
  useEffect(() => {
    if (!room) return;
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
          {r.isHost ? <button className="big" onClick={async () => { ui.closeSheet(); await act(c, { action: "start" }); }}>Chơi ván mới</button> : <p className="lead" style={{ margin: 0 }}>Chờ chủ phòng mở ván mới.</p>}
          <button className="btn sec2" onClick={leave}>Rời phòng</button>
        </div>
      </div>
    );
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
            : room.phase === "turn" ? <Wait>{me?.done ? "Bạn đã đoán đúng! " : me ? "Đã trả lời. " : ""}Chờ {waitingFor || "các"} người nữa</Wait>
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
            <div className="card"><h3>Phòng đã đóng</h3><p className="lead">Mọi người đã rời phòng.</p><button className="btn" onClick={exit}>Về danh sách phòng</button></div>
          ) : (
            <>
              <div className="card" style={{ textAlign: "center" }}>
                <p className="lead" style={{ margin: 0 }}>Mã phòng</p>
                <div className="code">{room.code}</div>
                <Qr text={joinUrl(room.code)} />
                <p className="lead" style={{ margin: "0 0 10px" }}>{room.isHost ? "Bạn là chủ phòng. Mọi người quét mã bằng camera điện thoại để vào phòng." : "Đang chờ chủ phòng bắt đầu. Quét mã để mời thêm người."}</p>
                <button className="btn sec2" onClick={() => ui.openSheet(<Invite code={room.code} />)}>Sao chép link mời</button>
              </div>
              <div className="card">
                <h3>Người chơi ({room.members.length})</h3>
                {room.members.map((m, i) => (
                  <div key={m.id} className={`prow${m.id === ui.me?.id ? " me" : ""}`} style={{ animationDelay: `${i * 0.05}s` }}>
                    <span className="mini">{initial(m.nickname)}</span>
                    <span className="tx"><b>{m.id === ui.me?.id ? `${m.nickname} (bạn)` : m.nickname}</b><small>{m.isHost ? "Chủ phòng" : "Sẵn sàng"}</small></span>
                  </div>
                ))}
                <div className="eacts" style={{ marginTop: 10 }}><button className="btn ghost" onClick={leave}>Rời phòng</button></div>
              </div>
            </>
          )
        ) : (
          <>
            <div className="card"><h3>Chơi cùng nhau</h3><p className="lead" style={{ margin: 0 }}>Cả phòng đoán cùng một cầu thủ. Mỗi lượt chuyển khi mọi người đã trả lời hoặc hết 30 giây, điểm tính như đề thường.</p></div>
            <div className="card">
              <h3>Phòng đang mở</h3>
              {rooms === null ? <p className="lead">Đang tải…</p> : rooms.length ? rooms.map((r, i) => (
                <div key={r.code} className="prow" style={{ animationDelay: `${i * 0.05}s` }}>
                  <span className="mini">{initial(r.host)}</span>
                  <span className="tx"><b>Phòng {r.code.toUpperCase()}</b><small>{r.host} · {r.players} người · {r.phase === "turn" ? `đang chơi lượt ${r.turn}/5` : r.phase === "end" ? "vừa xong ván" : "đang chờ"}</small></span>
                  <button className="btn" disabled={busy} onClick={() => void join(r.code)}>Vào</button>
                </div>
              )) : <p className="lead" style={{ margin: "6px 0 0" }}>Chưa có phòng nào. Tạo phòng rồi gọi đồng nghiệp vào chơi.</p>}
            </div>
          </>
        )}
        {err ? <p className="err">{err}</p> : null}
      </div></section>
      <div className="dock">
        {!code ? <button className="big" disabled={busy} onClick={create}>Tạo phòng mới</button>
          : room?.phase === "lobby" && room.isHost ? <button className="big" disabled={busy} onClick={() => void act(room.code, { action: "start" })}>Bắt đầu với {room.members.length} người</button>
          : room?.phase === "lobby" ? <Wait>Chờ chủ phòng bắt đầu</Wait> : null}
      </div>
    </>
  );
}
