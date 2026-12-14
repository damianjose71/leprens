export const AUTH_COOKIE_NAME = "leprens_session";

function getSecret(): string {
  return (
    process.env.AUTH_SESSION_SECRET ||
    process.env.CRON_SECRET ||
    "leprens_dev_fallback_secret_2026"
  );
}

export function getExpectedPassword(): string {
  return process.env.APP_ACCESS_PASSWORD || "leprens2026";
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(str: string): Uint8Array | null {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4);
  try {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

async function hmacSha256(message: string, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return bytesToBase64Url(new Uint8Array(sig));
}

export async function createSessionToken(maxAgeSeconds = 60 * 60 * 24 * 14): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + maxAgeSeconds;
  const payload = bytesToBase64Url(new TextEncoder().encode(JSON.stringify({ exp, role: "staff" })));
  const signature = await hmacSha256(payload, getSecret());
  return `${payload}.${signature}`;
}

export async function verifySessionToken(token?: string | null): Promise<boolean> {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;

  const [payload, signature] = parts;
  const expectedSig = await hmacSha256(payload, getSecret());
  if (signature.length !== expectedSig.length) return false;

  let diff = 0;
  for (let i = 0; i < signature.length; i++) {
    diff |= signature.charCodeAt(i) ^ expectedSig.charCodeAt(i);
  }
  if (diff !== 0) return false;

  const rawBytes = base64UrlToBytes(payload);
  if (!rawBytes) return false;

  try {
    const parsed = JSON.parse(new TextDecoder().decode(rawBytes)) as { exp?: number };
    if (!parsed.exp || typeof parsed.exp !== "number") return false;
    return parsed.exp > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}
