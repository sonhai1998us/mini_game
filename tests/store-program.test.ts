import { test } from "node:test";
import assert from "node:assert/strict";
import type { SupabaseClient } from "@supabase/supabase-js";
import { SupabaseStore } from "@/lib/store";

/** A Supabase client stub whose every query resolves to `result`. */
const fakeDb = (result: { data: unknown; error: unknown }) => {
  const q: Record<string, unknown> = {};
  for (const m of ["select", "eq", "upsert"]) q[m] = () => q;
  q.maybeSingle = () => Promise.resolve(result);
  return { from: () => q } as unknown as SupabaseClient;
};

test("getProgram is null while the room_program table does not exist yet", async () => {
  for (const code of ["PGRST205", "42P01"])
    assert.equal(await new SupabaseStore(fakeDb({ data: null, error: { code, message: "missing table" } })).getProgram(), null);
});

test("getProgram still throws other errors", async () => {
  await assert.rejects(new SupabaseStore(fakeDb({ data: null, error: { code: "28P01", message: "auth failed" } })).getProgram());
});

test("getProgram returns the saved program", async () => {
  const p = { rounds: [{ kind: "club", count: 2 }] };
  assert.deepEqual(await new SupabaseStore(fakeDb({ data: { data: p }, error: null })).getProgram(), p);
});
