// 整理券を確かめてからスコアを保存する
// (データベースへの書き込みはこの関数だけが行う。公開キーでは直接書き込めない)
import { CORS, json, verifyRun } from "../_shared/run.ts";

const MAX_AGE_MS = 6 * 60 * 60 * 1000; // 整理券の有効期限: 6時間
const MIN_ELAPSED_MS = 5000;           // どんなに早くても5秒はかかる
// 1連勝あたりの最短時間 (トス演出 + 結果表示で約2.6秒)。
// サドンデスは「跳躍」で1回の表で最大4連勝ほど進むことがあるため短めにする
const MIN_MS_PER_STREAK: Record<1 | 2, number> = { 1: 2400, 2: 600 };
const MAX_SCORE: Record<1 | 2, number> = { 1: 100_000_000, 2: 10_000 };

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

function rest(path: string, init: RequestInit & { prefer?: string } = {}) {
  const headers: Record<string, string> = {
    apikey: SERVICE_KEY,
    Authorization: "Bearer " + SERVICE_KEY,
    "Content-Type": "application/json",
  };
  if (init.prefer) headers.Prefer = init.prefer;
  return fetch(`${SUPABASE_URL}/rest/v1/${path}`, { ...init, headers });
}

// 制御文字を除き、前後の空白を取り、12文字まで
function cleanName(v: unknown): string {
  return Array.from(String(v ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim()).slice(0, 12).join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return json({ error: "bad_json" }, 400);
  }

  // 1) 整理券が本物か (署名の確認)
  const run = await verifyRun(b.token);
  if (!run) return json({ error: "bad_token" }, 400);

  // 2) 期限とプレイ時間
  const elapsed = Date.now() - run.iat;
  if (elapsed > MAX_AGE_MS) return json({ error: "expired" }, 400);

  // 3) 値の確認
  const name = cleanName(b.name);
  if (!name) return json({ error: "bad_name" }, 400);
  const score = Math.floor(Number(b.score));
  const streak = Math.floor(Number(b.streak));
  if (!Number.isFinite(score) || !Number.isFinite(streak)) return json({ error: "bad_value" }, 400);
  if (score < 1 || score > MAX_SCORE[run.mode] || streak < 0 || streak > 100_000) return json({ error: "bad_value" }, 400);
  if (run.mode === 2 && score !== streak) return json({ error: "bad_value" }, 400);
  if (elapsed < MIN_ELAPSED_MS || streak * MIN_MS_PER_STREAK[run.mode] > elapsed) {
    return json({ error: "too_fast" }, 400);
  }

  // 4) 整理券の使い回し防止 (同じ券は1回だけ)
  const used = await rest("used_runs", { method: "POST", body: JSON.stringify({ rid: run.rid }), prefer: "return=minimal" });
  if (used.status === 409) return json({ error: "already_used" }, 409);
  if (!used.ok) return json({ error: "server" }, 500);

  // 5) 保存
  const ins = await rest("scores?select=id", {
    method: "POST",
    body: JSON.stringify({ mode: run.mode, name, score, streak }),
    prefer: "return=representation",
  });
  if (!ins.ok) return json({ error: "server" }, 500);
  const rows = await ins.json();
  const id = Array.isArray(rows) && rows[0] ? rows[0].id : null;

  // 6) 順位 = 自分より高いスコア (非表示を除く) の件数 + 1
  let rank: number | null = null;
  const cnt = await rest(`scores?select=id&mode=eq.${run.mode}&hidden=is.false&score=gt.${score}&limit=1`, { prefer: "count=exact" });
  if (cnt.ok) {
    const n = parseInt((cnt.headers.get("content-range") || "").split("/")[1], 10);
    if (!isNaN(n)) rank = n + 1;
  }
  return json({ id, rank });
});
