import crypto from "node:crypto";
import { env } from "@/config/env";

interface ChallengePayload {
  jti: string;
  ans: number;
  iat: number;
  exp: number;
}

export interface HumanChallenge {
  token: string;
  question: string;
}

const CHALLENGE_TTL_MS = 15 * 60 * 1000; // 15 minutes
const MIN_HUMAN_TIME_MS = 2500; // 2.5 seconds minimum to fill form
const usedNonces = new Map<string, number>();

function getSigningSecret(): string {
  return (
    env.WORDPRESS_WEBHOOK_SECRET ||
    env.SUPABASE_SERVICE_ROLE_KEY ||
    "migration-republic-contact-verification"
  );
}

function signPayload(encodedPayload: string): string {
  return crypto
    .createHmac("sha256", getSigningSecret())
    .update(encodedPayload)
    .digest("hex");
}

function pruneUsedNonces(now: number) {
  if (usedNonces.size < 2000) return;
  for (const [jti, exp] of usedNonces.entries()) {
    if (exp <= now) usedNonces.delete(jti);
  }
}

/**
 * Creates a stateless HMAC-signed human verification challenge.
 */
export function createHumanChallenge(): HumanChallenge {
  const useSubtraction = crypto.randomInt(0, 2) === 1;
  let a = crypto.randomInt(3, 15);
  let b = crypto.randomInt(2, 10);
  if (useSubtraction && b > a) {
    [a, b] = [b, a];
  }

  const answer = useSubtraction ? a - b : a + b;
  const question = useSubtraction ? `What is ${a} − ${b}?` : `What is ${a} + ${b}?`;

  const now = Date.now();
  const payload: ChallengePayload = {
    jti: crypto.randomBytes(12).toString("hex"),
    ans: answer,
    iat: now,
    exp: now + CHALLENGE_TTL_MS,
  };

  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = signPayload(encoded);

  return {
    token: `${encoded}.${sig}`,
    question,
  };
}

/**
 * Verifies an HMAC-signed challenge token, enforces single-use, expiry,
 * minimum completion delay, and numeric answer equality.
 */
export function verifyHumanChallenge(
  token: string,
  userAnswer: string
): { valid: boolean; reason?: string } {
  if (!token || !token.includes(".")) {
    return { valid: false, reason: "Verification challenge is missing. Please refresh and try again." };
  }

  const parts = token.split(".");
  if (parts.length !== 2) {
    return { valid: false, reason: "Invalid verification token." };
  }

  const [encoded, sig] = parts;
  const expectedSig = signPayload(encoded);

  const sigBuf = Buffer.from(sig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (
    sigBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expectedBuf)
  ) {
    return { valid: false, reason: "Human verification failed. Please answer the new question." };
  }

  let payload: ChallengePayload;
  try {
    payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
  } catch {
    return { valid: false, reason: "Verification data could not be read." };
  }

  const now = Date.now();
  pruneUsedNonces(now);

  if (now > payload.exp) {
    return { valid: false, reason: "Verification expired. Please answer the refreshed question." };
  }

  if (usedNonces.has(payload.jti)) {
    return { valid: false, reason: "This verification has already been used. Please answer the new question." };
  }

  if (now - payload.iat < MIN_HUMAN_TIME_MS) {
    return { valid: false, reason: "Submission was too fast. Please wait a moment and try again." };
  }

  const parsedAnswer = Number.parseInt(userAnswer.trim(), 10);
  if (Number.isNaN(parsedAnswer) || parsedAnswer !== payload.ans) {
    return { valid: false, reason: "Incorrect verification answer. Please try again." };
  }

  usedNonces.set(payload.jti, payload.exp);
  return { valid: true };
}
