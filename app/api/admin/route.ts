import { isAdmin } from "@/lib/auth";
import { roundView } from "@/lib/daily";
import { DEFAULT_ORDER, cardOf, cell, isKeyOrder, snapOf, type Key } from "@/lib/game";
import { GAME_KINDS } from "@/lib/games";
import { body, fail, ok } from "@/lib/http";
import { DEFAULT_PROGRAM, validProgram } from "@/lib/program";
import { ping } from "@/lib/realtime";
import { PackError, addRatingPlayer, removeRatingPlayer } from "@/lib/ratingPack";
import { store, type RoundRec } from "@/lib/store";
import { POPULAR_IDS, getPlayer, imageUrl, randomFromClubs } from "@/lib/uniscore";

async function state() {
  const s = store();
  const [cur, hist, pack, ratingPack, program] = await Promise.all([s.currentRound(), s.listRounds(10), s.listPack(), s.listRatingPack(), s.getProgram()]);
  const withPlays = async (r: RoundRec) => ({ ...roundView(r), answer: r.answer, plays: (await s.listPlays(r.id)).filter((p) => p.status !== "playing").length });
  return {
    current: cur ? await withPlays(cur) : null,
    history: await Promise.all(hist.filter((r) => r.id !== cur?.id).map(withPlays)),
    pack: pack.map((x) => ({ id: x.id, answer: x.answer, addedAt: x.addedAt })),
    ratingPack: ratingPack.map((x) => ({ id: x.id, card: x.card, addedAt: x.addedAt })),
    program: program ?? DEFAULT_PROGRAM,
    kinds: GAME_KINDS,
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
  const b = await body<{ action: string; playerId: string; order: Key[]; id: string; count: number; program: unknown }>(req);
  const s = store();
  const now = Date.now();

  if (b.action === "program-save") {
    const p = validProgram(b.program);
    if (!p) return fail(400, "Chương trình không hợp lệ");
    await s.saveProgram(p);
    return ok(await state());
  }
  if (b.action === "pack-add") {
    const p = typeof b.playerId === "string" ? await getPlayer(b.playerId) : null;
    if (!p) return fail(404, "Không lấy được dữ liệu cầu thủ, thử lại");
    if ((await s.listPack()).some((x) => x.playerId === p.id)) return fail(409, `${p.name} đã có trong bộ đề`);
    await s.savePackItem({ id: "k" + now.toString(36) + Math.random().toString(36).slice(2, 6), playerId: p.id, order: isKeyOrder(b.order) ? b.order : DEFAULT_ORDER, snap: snapOf(p), answer: cardOf(p), addedAt: now });
    return ok(await state());
  }
  if (b.action === "rating-add") {
    try { await addRatingPlayer(b.playerId); }
    catch (e) { if (e instanceof PackError) return fail(e.status, e.message); throw e; }
    return ok(await state());
  }
  if (b.action === "rating-remove") {
    await removeRatingPlayer(b.id);
    return ok(await state());
  }
  if (b.action === "pack-remove") {
    if (typeof b.id === "string") await s.deletePackItem(b.id);
    return ok(await state());
  }
  if (b.action === "pack-random") {
    const have = new Set((await s.listPack()).map((x) => x.playerId));
    const n = Math.max(1, Math.min(20, Number(b.count) || 10));
    const ids = await randomFromClubs(n, have);
    let added = 0;
    for (const id of ids) {
      const p = await getPlayer(id);
      if (!p || !p.teamId || have.has(p.id)) continue;
      await s.savePackItem({ id: "k" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), playerId: p.id, order: DEFAULT_ORDER, snap: snapOf(p), answer: cardOf(p), addedAt: Date.now() + added });
      have.add(p.id); added++;
    }
    if (!added) return fail(502, "Không lấy được cầu thủ từ uniscore, thử lại");
    return ok({ ...(await state()), added });
  }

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
