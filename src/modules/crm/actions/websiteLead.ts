"use server";

import { z } from "zod";
import { WordPressService } from "@/modules/crm/services/wordpress.service";
import { supabaseServer } from "@/lib/supabase/admin";
import { checkRateLimit, getClientIp } from "@/lib/security/rateLimit";
import {
  createHumanChallenge,
  verifyHumanChallenge,
} from "@/lib/security/humanVerification";

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;

const WebsiteLeadSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Please enter your full name (at least 2 characters).")
    .max(100, "Name must be 100 characters or fewer."),
  country_code: z
    .string()
    .trim()
    .regex(/^\+\d{1,4}$/, "Please select a valid country code."),
  phone_number: z
    .string()
    .trim()
    .transform((val) => val.replace(/[\s\-().]/g, ""))
    .refine(
      (digits) => /^\d{6,15}$/.test(digits),
      "Please enter a valid phone number (6 to 15 digits)."
    ),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Please enter a valid email address.")
    .max(160, "Email address is too long."),
  message: z
    .string()
    .trim()
    .min(10, "Please enter a message of at least 10 characters.")
    .max(2000, "Message must be 2,000 characters or fewer."),
  challenge_token: z.string().min(10, "Please complete the human verification."),
  challenge_answer: z
    .string()
    .trim()
    .min(1, "Please answer the human verification question.")
    .max(10, "Invalid verification answer."),
  honeypot: z.string().optional(),
  source_url: z.string().optional(),
});

export type WebsiteLeadInput = z.input<typeof WebsiteLeadSchema>;

export async function getContactChallengeAction() {
  const ip = await getClientIp();
  const limit = checkRateLimit(`challenge:${ip}`, {
    maxRequests: 30,
    windowMs: FIFTEEN_MINUTES_MS,
  });

  if (!limit.allowed) {
    return {
      success: false as const,
      error: `Too many verification requests. Please wait ${limit.retryAfterSeconds}s.`,
    };
  }

  const challenge = createHumanChallenge();
  return {
    success: true as const,
    token: challenge.token,
    question: challenge.question,
  };
}

function formatWaitMessage(seconds: number): string {
  if (seconds >= 60) {
    const mins = Math.ceil(seconds / 60);
    return `Too many enquiries submitted. Please wait ${mins} minute${mins > 1 ? "s" : ""} before trying again.`;
  }
  return `Please wait ${seconds} second${seconds > 1 ? "s" : ""} before submitting another enquiry.`;
}

export async function createWebsiteLeadAction(input: WebsiteLeadInput) {
  try {
    // 1. Silent honeypot trap for automated bots
    if (input.honeypot && input.honeypot.trim().length > 0) {
      return {
        success: false,
        error: "Unable to process submission. Please refresh the page and try again.",
      };
    }

    // 2. Validate required contact fields
    const parsed = WebsiteLeadSchema.safeParse(input);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return {
        success: false,
        error: firstIssue?.message || "Please check all required fields.",
      };
    }
    const validated = parsed.data;

    // 3. IP-based sliding-window rate limiting + 15s cooldown
    const ip = await getClientIp();
    const ipLimit = checkRateLimit(`contact-ip:${ip}`, {
      maxRequests: 5,
      windowMs: FIFTEEN_MINUTES_MS,
      minIntervalMs: 15_000,
    });
    if (!ipLimit.allowed) {
      return {
        success: false,
        error: formatWaitMessage(ipLimit.retryAfterSeconds),
      };
    }

    // 4. Email-based in-memory rate limiting
    const emailLimit = checkRateLimit(`contact-email:${validated.email}`, {
      maxRequests: 3,
      windowMs: FIFTEEN_MINUTES_MS,
    });
    if (!emailLimit.allowed) {
      return {
        success: false,
        error: formatWaitMessage(emailLimit.retryAfterSeconds),
      };
    }

    // 5. Server-signed Human Verification check
    const verification = verifyHumanChallenge(
      validated.challenge_token,
      validated.challenge_answer
    );
    if (!verification.valid) {
      return {
        success: false,
        error: verification.reason || "Human verification failed.",
        refreshChallenge: true,
      };
    }

    // 6. Persistent DB rate-limit check (protects across cold starts)
    const fifteenMinutesAgo = new Date(Date.now() - FIFTEEN_MINUTES_MS).toISOString();
    const { count: recentCount, error: countError } = await supabaseServer
      .from("website_leads")
      .select("id", { count: "exact", head: true })
      .eq("email", validated.email)
      .gte("created_at", fifteenMinutesAgo);

    if (!countError && (recentCount ?? 0) >= 3) {
      return {
        success: false,
        error: "Too many enquiries submitted for this email. Please wait 15 minutes or call +61 435 321 219.",
      };
    }

    // 7. Store lead in CRM
    const fullPhone = `${validated.country_code} ${validated.phone_number}`;
    const lead = await WordPressService.processWPWebhook({
      name: validated.name,
      email: validated.email,
      phone: fullPhone,
      subject: "Website Contact Form",
      message: validated.message,
      source_url: validated.source_url,
    });

    return { success: true, leadId: lead.id };
  } catch (err) {
    console.error("Lead Action error:", err);
    return {
      success: false,
      error: "Unable to send your enquiry right now. Please try again or call +61 435 321 219.",
    };
  }
}
