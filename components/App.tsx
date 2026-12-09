"use client";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, initRealtime } from "./client";
import Daily from "./Daily";
import Live from "./Live";
import Rank from "./Rank";
import Admin from "./Admin";
import { UICtx, type Me, type UI } from "./ui";

const TABS = [["play", "Đề đang mở"], ["live", "Chơi cùng nhau"], ["rank", "Xếp hạng"], ["admin", "Quản lý"]] as const;
type Tab = (typeof TABS)[number][0];
const TITLES: Record<Tab, string> = { play: "Cầu thủ bí ẩn", live: "Cầu thủ bí ẩn", rank: "Xếp hạng", admin: "Quản lý đề" };
const readTab = (): Tab => { const h = location.hash.slice(1); return (TABS.some(([k]) => k === h) ? h : "play") as Tab; };

function NameForm({ initial, onDone }: { initial: string; onDone: (me: Me) => void }) {
  const [name, setName] = useState(initial);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setErr("");
      try { const r = await api<{ player: Me }>("/api/me", { body: { nickname: name } }); onDone(r.player); }
      catch (x) { setErr((x as Error).message); setBusy(false); }
    }}>
      <h3>Tên của bạn</h3>
      <p>Tên này hiện trên bảng xếp hạng và trong phòng chơi.</p>
      <input className="in" value={name} onChange={(e) => setName(e.target.value)} maxLength={24} placeholder="Ví dụ: Minh Tuấn" autoFocus aria-label="Tên hiển thị" />
      {err ? <p className="err">{err}</p> : null}
      <div className="acts"><button className="big" disabled={busy || name.trim().length < 2}>Lưu tên</button></div>
    </form>
  );
}

export default function App() {
  const [tab, setTab] = useState<Tab>("play");
  const [me, setMe] = useState<Me | null>(null);
  const [sheet, setSheet] = useState<{ node: ReactNode; kind: string } | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [joinCode, setJoinCode] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const meRef = useRef<Me | null>(null);
  meRef.current = me;

  useEffect(() => {
    setTab(readTab());
    const onHash = () => setTab(readTab());
    addEventListener("hashchange", onHash);
    const room = new URLSearchParams(location.search).get("room");
    if (room && /^[a-z0-9]{4}$/i.test(room)) { setJoinCode(room.toLowerCase()); history.replaceState(null, "", location.pathname + "#live"); setTab("live"); }
    (async () => {
      try { const c = await api<{ realtime: { url: string; key: string } | null }>("/api/config"); initRealtime(c.realtime); } catch { /* polling still works */ }
      try { setMe((await api<{ player: Me | null }>("/api/me")).player); } catch { /* not signed up yet */ }
      setReady(true);
    })();
    return () => removeEventListener("hashchange", onHash);
  }, []);

  const go = useCallback((t: string) => { location.hash = "#" + t; }, []);
  const closeSheet = useCallback(() => setSheet(null), []);
  const openSheet = useCallback((node: ReactNode, kind = "") => setSheet({ node, kind }), []);
  const ensureName = useCallback(() => new Promise<boolean>((resolve) => {
    if (meRef.current) return resolve(true);
    setSheet({ kind: "name", node: <NameForm initial="" onDone={(p) => { setMe(p); setSheet(null); resolve(true); }} /> });
  }), []);
  const rename = () => setSheet({ kind: "name", node: <NameForm initial={me?.nickname ?? ""} onDone={(p) => { setMe(p); setSheet(null); }} /> });

  useEffect(() => { if (!sheet) return; const k = (e: KeyboardEvent) => { if (e.key === "Escape") setSheet(null); }; addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, [sheet]);
  useEffect(() => { setSheet((s) => (s && s.kind !== "name" ? null : s)); }, [tab]);

  const ui: UI = useMemo(() => ({ me, openSheet, closeSheet, sheetKind: sheet?.kind ?? "", ensureName, go, setPreview, setPlaying }), [me, openSheet, closeSheet, sheet?.kind, ensureName, go]);

  const info = () => openSheet(<>
    <h3>Cách chơi</h3>
    <ul>
      <li>Admin bật đề lúc nào thì chơi lúc đó, mỗi đề là một cầu thủ bí ẩn. Bạn có 5 lượt, mỗi lượt 30 giây; chọn đáp án là sang lượt ngay.</li>
      <li>Bắt đầu có sẵn 2 gợi ý, mỗi lượt sai lật thêm 1 gợi ý. Đồng hồ vẫn chạy khi bạn rời trang.</li>
      <li>Điểm = điểm của lượt (1000, 800, 600, 400, 200) × (50% + 50% thời gian còn lại).</li>
      <li>Chơi cùng nhau: cả phòng đoán chung một cầu thủ, lượt chuyển khi mọi người đã trả lời hoặc hết giờ.</li>
    </ul>
    <div className="legend"><div className="t hit">FW</div><div className="t near"><span>26<sub>↑</sub></span></div><div className="t miss"><span>17<sub>↑</sub></span></div></div>
    <p>Xanh: trùng khớp. Vàng: gần đúng (cùng châu lục, giải cùng quốc gia, hoặc lệch không quá 2). Mũi tên: đáp án lớn hơn hay nhỏ hơn.</p>
    {me ? <div className="acts"><button className="btn sec2" onClick={rename}>Đổi tên ({me.nickname})</button></div> : null}
  </>);

  return (
    <UICtx.Provider value={ui}>
      <div className="app">
        <header className="bar">
          <h1>{TITLES[tab]}</h1>
          <button className="ib" onClick={info} aria-label="Luật chơi"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="10" /><path d="M12 11v6" /><circle cx="12" cy="7.5" r=".6" fill="currentColor" /></svg></button>
        </header>
        <nav className={`tabs noscroll${playing ? " hideLive" : ""}`}
          onWheel={(e) => { const el = e.currentTarget; if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) el.scrollLeft += e.deltaY; }}>
          {TABS.map(([k, label]) => <a key={k} href={`#${k}`} className={tab === k ? "on" : ""} onClick={(e) => { if (playing && tab === "play" && k !== "play") { e.preventDefault(); } }}>{label}</a>)}
        </nav>
        {preview && tab === "play" ? <div className="pv"><span>Đang chơi thử, không tính điểm.</span><button onClick={() => setPreview(null)}>Thoát</button></div> : null}
        {!ready ? <div className="view"><div className="empty"><b>Đang tải…</b></div></div>
          : tab === "play" ? <Daily previewId={preview} />
          : tab === "live" ? <Live joinCode={joinCode} onJoined={() => setJoinCode(null)} />
          : tab === "rank" ? <Rank />
          : <Admin />}
        {sheet ? <div><div className="shade" onClick={() => setSheet(null)} /><div className="sheet" role="dialog" aria-modal="true"><div className="grab" />{sheet.node}</div></div> : null}
        <canvas id="fx" />
      </div>
    </UICtx.Provider>
  );
}
