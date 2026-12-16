// ゲーム開始時に整理券を発行する
import { CORS, json, signRun } from "../_shared/run.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  let mode: unknown = null;
  try {
    mode = (await req.json()).mode;
  } catch { /* 不正なJSON */ }
  if (mode !== 1 && mode !== 2) return json({ error: "bad_mode" }, 400);

  const token = await signRun({ rid: crypto.randomUUID(), mode, iat: Date.now() });
  return json({ token });
});
