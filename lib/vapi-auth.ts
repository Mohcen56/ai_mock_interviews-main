import { createHmac, timingSafeEqual } from "crypto";

const TOKEN_TTL_SECONDS = 5 * 60;

function getTokenSecret() {
  const secret = process.env.VAPI_USER_TOKEN_SECRET?.trim();

  if (!secret) {
    throw new Error("VAPI_USER_TOKEN_SECRET is not configured");
  }

  return secret;
}

function sign(payload: string) {
  return createHmac("sha256", getTokenSecret())
    .update(payload)
    .digest("base64url");
}

export function createVapiUserToken(userId: string) {
  const expiresAt = Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS;
  const payload = Buffer.from(
    JSON.stringify({ userId, expiresAt }),
    "utf8"
  ).toString("base64url");

  return `${payload}.${sign(payload)}`;
}

export function verifyVapiUserToken(token: unknown): string | null {
  if (typeof token !== "string") return null;

  const parts = token.split(".");
  if (parts.length !== 2) return null;

  const [payload, signature] = parts;
  if (!payload || !signature) return null;

  const expectedSignature = sign(payload);
  const providedBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expectedSignature);

  if (
    providedBuffer.length !== expectedBuffer.length ||
    !timingSafeEqual(providedBuffer, expectedBuffer)
  ) {
    return null;
  }

  try {
    const decoded = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8")
    ) as { userId?: unknown; expiresAt?: unknown };

    if (
      typeof decoded.userId !== "string" ||
      !decoded.userId ||
      typeof decoded.expiresAt !== "number" ||
      decoded.expiresAt < Math.floor(Date.now() / 1000)
    ) {
      return null;
    }

    return decoded.userId;
  } catch {
    return null;
  }
}
