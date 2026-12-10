"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import type { RoomView } from "@/lib/rooms";
import Board, { Face, useTick } from "./Board";
import ClubGrid from "./ClubGrid";
import Search from "./Search";
import { ApiError, api, confetti, listen, serverNow } from "./client";
import { RatingCard, RatingInput, closestLine, ratingLine, ratingOf } from "./RatingBoard";
import { Marks, Wait, initial, useUI } from "./ui";

interface RoomItem { code: string; phase: string; turn: number; players: number; host: string; updatedAt: number }
const KEY = "ctba:room";
const END_HOLD_MS = 4000;
const joinUrl = (code: string) => `${location.origin}/?room=${code}`;
const where = (r: RoomView) => r.progress ? `Vòng ${r.progress.round}/${r.progress.rounds} · Câu ${r.progress.q}/${r.progress.qs}` : "";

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
  const rated = room.info?.input === "rating-slider";
  return (
    <div className="card">
      <h3>{title ?? `Người chơi (${room.members.length})`}</h3>
      {room.members.length ? room.members.map((m, i) => (
        <div key={m.id} className={`prow${m.id === meId ? " me" : ""}`} style={{ animationDelay: `${i * 0.04}s` }}>
          {room.phase === "end" ? <span className={`rk g${i + 1}`}>{i + 1}</span> : null}
          <span className="mini">{initial(m.nickname)}</span>
          <span className="tx">
            <b>{m.nickname}{m.id === meId ? " (bạn)" : ""}</b>
            <small>{rated && room.phase === "end" ? ratingLine(m, ratingOf(room)) : m.done ? `Đúng ở lượt ${m.marks.length} · +${m.score}` : playing ? (m.answered ? "Đã trả lời lượt này" : "Đang nghĩ…") : room.phase === "end" ? "Không đoán ra" : "Sẵn sàng"}{!rated && m.marks.length ? <Marks marks={m.marks} /> : null}</small>
          </span>
          {room.game > 0 ? <span className="sc" title="Tổng điểm cả buổi">{m.total + (playing ? m.score : 0)}</span> : null}
        </div>
      )) : <p className="lead" style={{ margin: 0 }}>Chưa có ai vào. Cho mọi người quét mã QR để vào phòng.</p>}
    </div>
  );
}

/** What the host sees: the answer, every clue (dimmed until players see it), everyone's progress, and the puzzle picker. */
function HostView({ room, act, busy }: { room: RoomView; act: (b: Record<string, unknown>) => Promise<unknown>; busy: boolean }) {
  const ui = useUI();
  const live = room.phase === "turn";
  // Players open the answer + ranking sheet 1.2s after a question ends; hold "next question" so they get to read it.
  const [holdUntil, setHoldUntil] = useState(0);
  const prevPhase = useRef(room.phase);
  useEffect(() => {
    if (room.phase === "end" && prevPhase.current === "turn") setHoldUntil(Date.now() + END_HOLD_MS);
    prevPhase.current = room.phase;
  }, [room.phase]);
  const hold = Math.max(0, holdUntil - Date.now());
  useTick(live || hold > 0);
  const left = live ? Math.max(0, (room.deadline - serverNow()) / 1000) : 0;
  const h = room.host;
  const between = room.phase === "lobby" || room.phase === "end";
  const answered = room.members.filter((m) => m.done || m.answered).length;
  return (
    <>
      <section className="view"><div className="panel">
        {room.info?.input === "rating-slider" && room.scene ? <div className="card"><RatingCard room={room} host /></div>
        : room.game > 0 && h && (live || room.answer) ? (
          <div className="card">
            <div className="pick" style={{ marginTop: 0 }}>
              <span className="mini" style={{ width: 56, height: 56 }}>{room.answer ? <img src={room.answer.img} alt="" /> : "?"}</span>
              <span style={{ flex: 1 }}>{room.answer
                ? <><small>Đáp án câu vừa rồi</small><b>{room.answer.name}</b><small>{room.answer.sub}</small></>
                : <><small>Đáp án</small><b>Ẩn đến hết câu</b><small>Chủ phòng cũng không biết trước</small></>}</span>
              {live ? <span className={`sec${left <= 5 ? " low" : ""}`} style={{ fontSize: 18 }}>{Math.ceil(left)}s</span> : null}
            </div>
            <p className="lead" style={{ margin: "12px 0 6px" }}>{where(room) ? `${where(room)} · ${room.info?.name} · ` : ""}{live ? `Lượt ${room.turn}/${room.info?.turns ?? 5} · ${answered}/${room.members.length} người đã trả lời · người chơi đang thấy ${h.revealed} gợi ý` : "Câu đã kết thúc"}</p>
            <div className="lbls">{(room.info?.labels ?? []).map((l) => <span key={l}>{l}</span>)}</div>
            <div className="cols">{h.cells.map((c, i) => {
              const step = h.step[i];
              const when = step < 2 ? "Hiện khi bắt đầu" : `Lật sau lượt ${step - 1}`;
              if (!c) return <div key={i} className="t q" title={when}>?</div>;
              const seen = step < h.revealed;
              return <div key={i} className={`t${seen ? " hit" : ""}`} style={seen ? undefined : { opacity: 0.4 }} title={seen ? "Người chơi đang thấy" : when}><Face c={c} /></div>;
            })}</div>
          </div>
        ) : (
          <div className="card" style={{ textAlign: "center" }}>
            <p className="lead" style={{ margin: 0 }}>Mã phòng</p>
            <div className="code">{room.code}</div>
            <Qr text={joinUrl(room.code)} />
            <p className="lead" style={{ margin: "0 0 10px" }}>Bạn là chủ phòng: bạn điều khiển các câu hỏi theo chương trình admin soạn, không tham gia đoán. Mọi người quét mã để vào phòng.</p>
            <button className="btn sec2" onClick={() => ui.openSheet(<Invite code={room.code} />)}>Sao chép link mời</button>
          </div>
        )}
        <Players room={room} title={room.progress?.finished ? "Xếp hạng chung cuộc" : room.phase === "end" ? "Kết quả câu (điểm là tổng cả buổi)" : undefined} />
        {between ? (
          <div className="card">
            <h3>Chương trình</h3>
            {(h?.program ?? []).map((x, i) => {
              const cur = !room.progress?.finished && room.progress?.round === i + 1;
              return (
                <div key={i} className={`prow${cur ? " me" : ""}`}>
                  <span className="mini">{i + 1}</span>
                  <span className="tx"><b>Vòng {i + 1} · {x.name}</b><small>{x.count} câu{cur ? ` · vừa xong câu ${room.progress!.q}` : ""}</small></span>
                </div>
              );
            })}
            <p className="lead" style={{ margin: "8px 0 0" }}>{room.progress?.finished ? "Đã chơi hết chương trình. Chơi lại từ đầu sẽ đưa tổng điểm về 0." : "Câu hỏi được rút ngẫu nhiên, chủ phòng cũng không biết trước."}</p>
          </div>
        ) : null}
        <div className="eacts"><button className="btn ghost" onClick={() => void act({ action: "leave" })}>Đóng phòng</button>{room.game > 0 ? <button className="btn sec2" onClick={() => ui.openSheet(<Invite code={room.code} />)}>Mời thêm người</button> : null}</div>
      </div></section>
      <div className="dock">
        {live ? <button className="big" disabled={busy} onClick={() => void act({ action: "skip", game: room.game, turn: room.turn })}>{room.turn < (room.info?.turns ?? 5) ? "Chuyển lượt ngay" : "Kết thúc câu"}</button>
          : <button className="big" disabled={busy || !room.members.length || hold > 0} onClick={() => void act({ action: "start" })}>
            {hold > 0 ? `Mọi người đang xem kết quả… ${Math.ceil(hold / 1000)}` : !room.members.length ? "Chờ người chơi vào" : !room.progress ? `Bắt đầu với ${room.members.length} người` : room.progress.finished ? "Chơi lại từ đầu" : "Câu tiếp theo"}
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
    catch (e) { if (!(e instanceof ApiError && e.status === 0)) setErr((e as Error).message); return null; } // a missed poll retries in 2s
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

  // players: confetti when I get it right, ranking sheet when the question ends
  const endTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(endTimer.current), []);
  useEffect(() => {
    if (!room || room.isHost) return;
    const key = room.code + ":" + room.game;
    const prev = last.current;
    const done = !!room.me?.done;
    if (prev.key && prev.key !== key) setErr(""); // a "too late" note belongs to the previous question
    if (prev.key === key) {
      if (done && !prev.done && room.info?.input !== "rating-slider") confetti();
      if (room.phase === "end" && prev.phase === "turn") endTimer.current = setTimeout(() => ui.openSheet(<RoomEnd code={room.code} />, "room"), 1200);
    }
    // Once the room is no longer between questions, a results sheet must never cover the board:
    // drop one still waiting to open (the host can start the next question within the delay) and close one already open.
    if (room.phase !== "end") {
      clearTimeout(endTimer.current);
      if (ui.sheetKind === "room") ui.closeSheet();
    }
    last.current = { key, phase: room.phase, done };
  }, [room, ui]);

  function RoomEnd({ code: c }: { code: string }) {
    const [r, setR] = useState<RoomView | null>(room);
    useEffect(() => { void api<{ room: RoomView }>(`/api/rooms/${c}`).then((x) => setR(x.room)).catch(() => {}); }, [c]);
    if (!r) return null;
    const rated = r.info?.input === "rating-slider";
    const best = rated ? closestLine(r.members, ratingOf(r)) : null;
    return (
      <div className="res">
        {/* small and at the top: this sheet opens by itself under the thumb that just tapped the dock button */}
        <button className="leave-link" onClick={leave}>Rời phòng</button>
        {r.progress?.finished ? <p className="k1">Xếp hạng chung cuộc</p> : null}
        {r.answer ? <div className="av2"><img src={r.answer.img} alt="" /></div> : null}
        <p className="k1">{rated ? "Rating thật là" : "Đáp án câu này là"}</p>
        <h3>{r.answer?.name}</h3>
        {rated ? <p className="lead" style={{ margin: "2px 0 0" }}>{r.answer?.sub}</p> : null}
        {rated && best ? <p className="rq-best">{best}</p> : null}
        <div className="card" style={{ marginTop: 12 }}>
          {r.members.map((m, i) => (
            <div key={m.id} className={`prow${m.id === ui.me?.id ? " me" : ""}`} style={{ animationDelay: `${i * 0.05}s` }}>
              <span className={`rk g${i + 1}`}>{i + 1}</span>
              <span className="tx"><b>{m.nickname}</b><small>{rated ? ratingLine(m, ratingOf(r)) : m.done ? `Đúng ở lượt ${m.marks.length} · +${m.score}` : "Không đoán ra"}{rated ? null : <Marks marks={m.marks} />}</small></span>
              <span className="sc" title="Tổng điểm cả buổi">{m.total}</span>
            </div>
          ))}
        </div>
        <div className="acts">
          <p className="lead" style={{ margin: 0 }}>{r.progress?.finished ? `Hết chương trình. Chờ ${r.hostName || "chủ phòng"} chơi lại từ đầu.` : `Chờ ${r.hostName || "chủ phòng"} mở câu tiếp theo.`}</p>
        </div>
      </div>
    );
  }

  if (code && room && isHost && room.phase !== "closed") {
    return <>{err ? <p className="err" style={{ margin: "0 16px" }}>{err}</p> : null}<HostView room={room} busy={busy} act={async (b) => { const r = await act(room.code, b); if (b.action === "leave") exit(); return r; }} /></>;
  }

  if (inGame && room && room.info?.input === "rating-slider") {
    const waitingFor = room.members.filter((m) => !m.answered).length;
    return (
      <>
        <section className="view"><div className="panel">
          <div className="card"><RatingCard room={room} meId={ui.me?.id} onExpire={() => void loadRoom(room.code)} /></div>
          <Players room={room} meId={ui.me?.id} title={room.phase === "end" ? "Kết quả câu (điểm là tổng cả buổi)" : undefined} />
        </div></section>
        <div className="dock">
          {err ? <p className="err" style={{ margin: "0 0 8px" }}>{err}</p> : null}
          {canAnswer ? <RatingInput key={room.game} busy={busy} onGuess={(v) => void act(room.code, { action: "guess", game: room.game, turn: room.turn, answer: v })} />
            : room.phase === "turn" ? <Wait>Bạn đoán {me?.guesses[0]?.id ?? "?"} · chờ {waitingFor || "các"} người nữa</Wait>
            : <button className="big" onClick={() => ui.openSheet(<RoomEnd code={room.code} />, "room")}>Bảng xếp hạng phòng</button>}
        </div>
      </>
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
          labels={room.info?.labels}
          turns={room.info?.turns}
          hints={room.hints}
          guesses={me?.guesses ?? []}
          phase={done ? "done" : "playing"}
          turn={room.turn}
          deadline={room.phase === "turn" ? room.deadline : null}
          ticking={room.phase === "turn" && !me?.done}
          answer={room.answer}
          title={room.info?.name ?? "???"}
          kicker={where(room)}
          sub={done ? `${room.answer?.sub ?? ""} · ${me?.score ?? 0} điểm` : ""}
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
          empty={<><b>Chưa có lượt đoán nào</b>{canAnswer ? (room.info?.input === "club-grid" ? "Chọn một CLB ở bên dưới." : "Gõ tên cầu thủ ở ô bên dưới.") : "Đang chờ lượt mới."}</>}
        />
        <div className="dock">
          {err ? <p className="err" style={{ margin: "0 0 8px" }}>{err}</p> : null}
          {canAnswer && room.info?.input === "club-grid" && room.choices ? <ClubGrid choices={room.choices} disabled={busy} exclude={(me?.guesses ?? []).flatMap((g) => (g.id ? [g.id] : []))} onPick={(id) => void act(room.code, { action: "guess", game: room.game, turn: room.turn, answer: id })} />
            : canAnswer ? <Search autoFocus exclude={(me?.guesses ?? []).flatMap((g) => (g.id ? [g.id] : []))} onPick={(h) => void act(room.code, { action: "guess", game: room.game, turn: room.turn, answer: h.id })} />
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
            <div className="card"><h3>Chơi cùng nhau</h3><p className="lead" style={{ margin: 0 }}>Một người làm chủ phòng: điều khiển các câu hỏi theo chương trình admin soạn sẵn, không tham gia đoán. Cả phòng cùng trả lời một câu, lượt chuyển khi mọi người đã trả lời hoặc hết 30 giây. Điểm cộng dồn cả buổi.</p></div>
            <div className="card">
              <h3>Phòng đang mở</h3>
              {rooms === null ? <p className="lead">Đang tải…</p> : rooms.length ? rooms.map((r, i) => (
                <div key={r.code} className="prow" style={{ animationDelay: `${i * 0.05}s` }}>
                  <span className="mini">{initial(r.host)}</span>
                  <span className="tx"><b>Phòng {r.code.toUpperCase()}</b><small>Chủ phòng {r.host} · {r.players} người chơi · {r.phase === "turn" ? `đang chơi lượt ${r.turn}/5` : r.phase === "end" ? "vừa xong câu" : "đang chờ"}</small></span>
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
