// 整理券 (1プレイごとの署名つきトークン) と共通処理

export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

export type Run = { rid: string; mode: 1 | 2; iat: number };

const enc = new TextEncoder();

async function hmacKey(): Promise<CryptoKey> {
  const secret = Deno.env.get("RUN_SECRET");
  if (!secret) throw new Error("RUN_SECRET is not set");
  return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

const toB64u = (b: Uint8Array) =>
  btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64u = (s: string) =>
  Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));

// 整理券 = base64url(JSON) + "." + base64url(HMAC-SHA256 署名)
export async function signRun(run: Run): Promise<string> {
  const body = toB64u(enc.encode(JSON.stringify(run)));
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", await hmacKey(), enc.encode(body)));
  return body + "." + toB64u(sig);
}

// 署名が正しければ中身を返す。改ざん・形式不正なら null
export async function verifyRun(token: unknown): Promise<Run | null> {
  if (typeof token !== "string" || token.length > 512) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  try {
    const ok = await crypto.subtle.verify("HMAC", await hmacKey(), fromB64u(sig), enc.encode(body));
    if (!ok) return null;
    const r = JSON.parse(new TextDecoder().decode(fromB64u(body)));
    if (typeof r.rid !== "string" || (r.mode !== 1 && r.mode !== 2) || typeof r.iat !== "number") return null;
    return r as Run;
  } catch {
    return null;
  }
}
