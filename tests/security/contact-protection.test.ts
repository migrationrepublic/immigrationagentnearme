import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const wp = vi.hoisted(() => ({
  processWPWebhook: vi.fn(),
}));

const supabaseMock = vi.hoisted(() => {
  const query = {
    select: vi.fn(),
    eq: vi.fn(),
    gte: vi.fn(),
  };
  query.select.mockReturnValue(query);
  query.eq.mockReturnValue(query);
  query.gte.mockResolvedValue({ count: 0, error: null });
  return {
    from: vi.fn(() => query),
    __query: query,
  };
});

let mockIp = "203.0.113.10";

vi.mock("@/modules/crm/services/wordpress.service", () => ({
  WordPressService: wp,
}));
vi.mock("@/lib/supabase/admin", () => ({
  supabaseServer: supabaseMock,
}));
vi.mock("next/headers", () => ({
  headers: async () => new Map([["x-forwarded-for", mockIp]]),
}));

import {
  createHumanChallenge,
  verifyHumanChallenge,
} from "@/lib/security/humanVerification";
import { checkRateLimit } from "@/lib/security/rateLimit";
import {
  getContactChallengeAction,
  createWebsiteLeadAction,
} from "@/modules/crm/actions/websiteLead";

function solveQuestion(question: string): string {
  const addMatch = question.match(/What is (\d+) \+ (\d+)\?/);
  if (addMatch) {
    return String(Number(addMatch[1]) + Number(addMatch[2]));
  }
  const subMatch = question.match(/What is (\d+) − (\d+)\?/);
  if (subMatch) {
    return String(Number(subMatch[1]) - Number(subMatch[2]));
  }
  throw new Error(`Unexpected question format: ${question}`);
}

describe("humanVerification", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-28T10:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("rejects submissions faster than the minimum human completion time", () => {
    const challenge = createHumanChallenge();
    const answer = solveQuestion(challenge.question);

    const fast = verifyHumanChallenge(challenge.token, answer);
    expect(fast.valid).toBe(false);
    expect(fast.reason).toContain("fast");
  });

  it("accepts a valid single-use answer after minimum delay and rejects replay", () => {
    const challenge = createHumanChallenge();
    const answer = solveQuestion(challenge.question);

    vi.advanceTimersByTime(3000);
    const ok = verifyHumanChallenge(challenge.token, answer);
    expect(ok.valid).toBe(true);

    const replay = verifyHumanChallenge(challenge.token, answer);
    expect(replay.valid).toBe(false);
  });

  it("rejects tampered tokens and wrong answers", () => {
    const challenge = createHumanChallenge();
    const answer = solveQuestion(challenge.question);
    vi.advanceTimersByTime(3000);

    const tampered = `${challenge.token.slice(0, -4)}ffff`;
    expect(verifyHumanChallenge(tampered, answer).valid).toBe(false);
    expect(verifyHumanChallenge(challenge.token, "999").valid).toBe(false);
  });
});

describe("checkRateLimit", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-28T11:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("enforces cooldown and sliding-window maxRequests", () => {
    const key = "test-rate-limit-key";
    expect(checkRateLimit(key, { maxRequests: 2, windowMs: 60_000, minIntervalMs: 5_000 }).allowed).toBe(true);

    // Immediate second call hits 5s cooldown
    const tooSoon = checkRateLimit(key, { maxRequests: 2, windowMs: 60_000, minIntervalMs: 5_000 });
    expect(tooSoon.allowed).toBe(false);

    vi.advanceTimersByTime(6_000);
    expect(checkRateLimit(key, { maxRequests: 2, windowMs: 60_000, minIntervalMs: 5_000 }).allowed).toBe(true);

    // Third call within window hits maxRequests = 2
    vi.advanceTimersByTime(6_000);
    expect(checkRateLimit(key, { maxRequests: 2, windowMs: 60_000, minIntervalMs: 5_000 }).allowed).toBe(false);
  });
});

describe("createWebsiteLeadAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-28T12:00:00Z"));
    wp.processWPWebhook.mockResolvedValue({ id: "lead-1" });
    supabaseMock.__query.gte.mockResolvedValue({ count: 0, error: null });
    mockIp = "198.51.100.42";
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("blocks honeypot submissions", async () => {
    const ch = await getContactChallengeAction();
    expect(ch.success).toBe(true);
    if (!ch.success) return;

    vi.advanceTimersByTime(4000);
    const res = await createWebsiteLeadAction({
      name: "Bot User",
      country_code: "+61",
      phone_number: "400123456",
      email: "bot@example.com",
      message: "Automated spam message here.",
      challenge_token: ch.token,
      challenge_answer: solveQuestion(ch.question),
      honeypot: "http://spam.example",
    });

    expect(res.success).toBe(false);
    expect(wp.processWPWebhook).not.toHaveBeenCalled();
  });

  it("validates phone number with country code and saves valid enquiries", async () => {
    mockIp = "198.51.100.43";
    const ch = await getContactChallengeAction();
    expect(ch.success).toBe(true);
    if (!ch.success) return;

    vi.advanceTimersByTime(4000);
    const badPhone = await createWebsiteLeadAction({
      name: "Alex Smith",
      country_code: "+61",
      phone_number: "123",
      email: "alex@example.com",
      message: "I need advice on Subclass 190 skilled migration.",
      challenge_token: ch.token,
      challenge_answer: solveQuestion(ch.question),
    });
    expect(badPhone.success).toBe(false);

    const ch2 = await getContactChallengeAction();
    expect(ch2.success).toBe(true);
    if (!ch2.success) return;

    vi.advanceTimersByTime(4000);
    const ok = await createWebsiteLeadAction({
      name: "Alex Smith",
      country_code: "+61",
      phone_number: "0400 123 456",
      email: "alex@example.com",
      message: "I need advice on Subclass 190 skilled migration.",
      challenge_token: ch2.token,
      challenge_answer: solveQuestion(ch2.question),
    });

    expect(ok.success).toBe(true);
    expect(wp.processWPWebhook).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Alex Smith",
        email: "alex@example.com",
        phone: "+61 0400123456",
        subject: "Website Contact Form",
      })
    );
  });

  it("blocks submissions when persistent email rate limit is reached", async () => {
    mockIp = "198.51.100.44";
    const ch = await getContactChallengeAction();
    expect(ch.success).toBe(true);
    if (!ch.success) return;

    supabaseMock.__query.gte.mockResolvedValueOnce({ count: 3, error: null });
    vi.advanceTimersByTime(4000);

    const res = await createWebsiteLeadAction({
      name: "Repeat Sender",
      country_code: "+61",
      phone_number: "400123456",
      email: "repeat@example.com",
      message: "Checking if persistent DB rate limit triggers.",
      challenge_token: ch.token,
      challenge_answer: solveQuestion(ch.question),
    });

    expect(res.success).toBe(false);
    expect(res.error).toContain("Too many enquiries");
    expect(wp.processWPWebhook).not.toHaveBeenCalled();
  });
});
