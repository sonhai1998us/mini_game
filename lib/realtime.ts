// Server → browsers "something changed" pings over Supabase Realtime broadcast.
// Payloads never carry answers; browsers re-fetch their own view from the API.
export async function ping(topic: string, payload: Record<string, unknown> = {}) {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return;
  try {
    await fetch(`${url}/realtime/v1/api/broadcast`, {
      method: "POST",
      headers: { "content-type": "application/json", apikey: key, authorization: `Bearer ${key}` },
      body: JSON.stringify({ messages: [{ topic, event: "sync", payload: { ...payload, at: Date.now() } }] }),
    });
  } catch { /* clients also poll, so a lost ping only delays an update */ }
}
