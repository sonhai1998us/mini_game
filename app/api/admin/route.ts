import { isAdmin } from "@/lib/auth";
import { roundView } from "@/lib/daily";
import { DEFAULT_ORDER, cardOf, cell, isKeyOrder, snapOf, type Key } from "@/lib/game";
import { body, fail, ok } from "@/lib/http";
import { ping } from "@/lib/realtime";
import { store, type RoundRec } from "@/lib/store";
import { POPULAR_IDS, getPlayer, imageUrl } from "@/lib/uniscore";

async function state() {
  const s = store();
  const [cur, hist] = await Promise.all([s.currentRound(), s.listRounds(10)]);
  const withPlays = async (r: RoundRec) => ({ ...roundView(r), answer: r.answer, plays: (await s.listPlays(r.id)).filter((p) => p.status !== "playing").length });
  return {
    current: cur ? await withPlays(cur) : null,
    history: await Promise.all(hist.filter((r) => r.id !== cur?.id).map(withPlays)),
  };
}

export async function GET(req: Request) {
  if (!(await isAdmin())) return fail(401, "Cần đăng nhập admin");
  const url = new URL(req.url);
  const pid = url.searchParams.get("player");
  if (pid) {
    // Preview of a candidate: the clue values the round would show.
    const p = await getPlayer(pid);
    if (!p) return fail(404, "Không tìm thấy cầu thủ");
    const snap = snapOf(p);
    return ok({ player: { ...cardOf(p), img: imageUrl("player", p.id) }, cells: Object.fromEntries((["nat", "league", "team", "pos", "age", "shirt"] as Key[]).map((k) => [k, cell(k, snap)])) });
  }
  if (url.searchParams.get("random")) {
    const cur = await store().currentRound();
    const used = new Set((await store().listRounds(20)).map((r) => r.playerId).concat(cur ? [cur.playerId] : []));
    const pool = POPULAR_IDS.filter((id) => !used.has(id));
    const list = pool.length ? pool : POPULAR_IDS;
    return ok({ playerId: list[Math.floor(Math.random() * list.length)] });
  }
  return ok(await state());
}

export async function POST(req: Request) {
  if (!(await isAdmin())) return fail(401, "Cần đăng nhập admin");
  const b = await body<{ action: string; playerId: string; order: Key[] }>(req);
  const s = store();
  const now = Date.now();

  if (b.action === "end") {
    const cur = await s.currentRound();
    if (cur) { await s.saveRound({ ...cur, endedAt: now }); void ping("game", { round: true }); }
    return ok(await state());
  }

  if (b.action === "open" || b.action === "preview") {
    const p = typeof b.playerId === "string" ? await getPlayer(b.playerId) : null;
    if (!p) return fail(404, "Không lấy được dữ liệu cầu thủ, thử lại");
    const order = isKeyOrder(b.order) ? b.order : DEFAULT_ORDER;
    const id = (b.action === "preview" ? "p" : "r") + now.toString(36) + Math.random().toString(36).slice(2, 6);
    const round: RoundRec = { id, n: 0, playerId: p.id, order, snap: snapOf(p), answer: cardOf(p), startedAt: now, endedAt: null };
    if (b.action === "preview") {
      await s.saveRound({ ...round, preview: true });
      return ok({ previewId: id });
    }
    const cur = await s.currentRound();
    if (cur) await s.saveRound({ ...cur, endedAt: now });
    await s.saveRound({ ...round, n: (await s.countRounds()) + 1 });
    void ping("game", { round: true });
    return ok(await state());
  }
  return fail(400, "Thao tác không hợp lệ");
}
