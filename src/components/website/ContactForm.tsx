"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { CheckCircle2, Loader2, RefreshCw, Send, ShieldCheck } from "lucide-react";
import {
  createWebsiteLeadAction,
  getContactChallengeAction,
} from "@/modules/crm/actions/websiteLead";

const COUNTRY_CODES = [
  { code: "+61", label: "AU (+61)" },
  { code: "+64", label: "NZ (+64)" },
  { code: "+91", label: "IN (+91)" },
  { code: "+92", label: "PK (+92)" },
  { code: "+44", label: "UK (+44)" },
  { code: "+1", label: "US/CA (+1)" },
  { code: "+86", label: "CN (+86)" },
  { code: "+63", label: "PH (+63)" },
  { code: "+65", label: "SG (+65)" },
  { code: "+60", label: "MY (+60)" },
  { code: "+84", label: "VN (+84)" },
  { code: "+977", label: "NP (+977)" },
  { code: "+94", label: "LK (+94)" },
  { code: "+880", label: "BD (+880)" },
  { code: "+971", label: "AE (+971)" },
  { code: "+27", label: "ZA (+27)" },
  { code: "+353", label: "IE (+353)" },
  { code: "+49", label: "DE (+49)" },
  { code: "+33", label: "FR (+33)" },
  { code: "+81", label: "JP (+81)" },
  { code: "+82", label: "KR (+82)" },
];

export default function ContactForm() {
  const [name, setName] = useState("");
  const [countryCode, setCountryCode] = useState("+61");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [honeypot, setHoneypot] = useState("");

  const [challengeToken, setChallengeToken] = useState("");
  const [challengeQuestion, setChallengeQuestion] = useState("Loading verification...");
  const [challengeAnswer, setChallengeAnswer] = useState("");
  const [loadingChallenge, setLoadingChallenge] = useState(true);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadChallenge = useCallback(async () => {
    setLoadingChallenge(true);
    setChallengeAnswer("");
    try {
      const res = await getContactChallengeAction();
      if (res.success) {
        setChallengeToken(res.token);
        setChallengeQuestion(res.question);
      } else {
        setChallengeQuestion("Verification unavailable");
        setError(res.error);
      }
    } catch {
      setChallengeQuestion("Verification unavailable");
    } finally {
      setLoadingChallenge(false);
    }
  }, []);

  useEffect(() => {
    loadChallenge();
  }, [loadChallenge]);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    const trimmedName = name.trim();
    const cleanedDigits = phoneNumber.replace(/[\s\-().]/g, "");
    const trimmedEmail = email.trim();
    const trimmedMessage = message.trim();

    if (trimmedName.length < 2) {
      setError("Please enter your full name (at least 2 characters).");
      return;
    }
    if (!/^\d{6,15}$/.test(cleanedDigits)) {
      setError("Please enter a valid phone number (6 to 15 digits).");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError("Please enter a valid email address.");
      return;
    }
    if (trimmedMessage.length < 10) {
      setError("Please enter a message of at least 10 characters.");
      return;
    }
    if (!challengeToken || !challengeAnswer.trim()) {
      setError("Please complete the human verification question.");
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await createWebsiteLeadAction({
        name: trimmedName,
        country_code: countryCode,
        phone_number: phoneNumber,
        email: trimmedEmail,
        message: trimmedMessage,
        challenge_token: challengeToken,
        challenge_answer: challengeAnswer.trim(),
        honeypot,
        source_url: typeof window !== "undefined" ? window.location.href : "/contact",
      });

      if (result.success) {
        setSubmitted(true);
        setName("");
        setPhoneNumber("");
        setEmail("");
        setMessage("");
        setChallengeAnswer("");
      } else {
        setError(result.error || "Unable to send your enquiry. Please try again.");
        await loadChallenge();
      }
    } catch {
      setError("An unexpected error occurred. Please call or email us directly.");
      await loadChallenge();
    } finally {
      setIsSubmitting(false);
    }
  }

  if (submitted) {
    return (
      <div className="pt-4">
        <div className="relative card-glass border rounded-md pt-8 pb-7 px-6 sm:px-8 space-y-4">
          <div className="absolute -top-4 left-1/2 -translate-x-1/2">
            <span className="brand-tab-pill whitespace-nowrap">
              Enquiry Received
            </span>
          </div>
          <div className="inline-flex items-center gap-2 text-[#012269] font-bold text-sm uppercase tracking-wider">
            <CheckCircle2 className="w-5 h-5 text-[#E40229]" />
            <span>Submitted Successfully</span>
          </div>
          <h3 className="text-2xl font-extrabold text-[#012269]">
            Thank you for contacting Migration Republic
          </h3>
          <p className="text-sm sm:text-base text-black leading-relaxed">
            Your enquiry has been logged with our team. A MARA-registered migration agent will review your message and respond within one business day.
          </p>
          <div className="pt-2 flex flex-wrap gap-3">
            <Link
              href="/book-consultation"
              className="btn-red-glass inline-flex items-center justify-center px-6 py-3 text-sm"
            >
              Book a Consultation
            </Link>
            <button
              type="button"
              onClick={() => {
                setSubmitted(false);
                loadChallenge();
              }}
              className="btn-outline-glass inline-flex items-center justify-center px-6 py-3 text-sm cursor-pointer"
            >
              Send Another Enquiry
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="pt-4">
      <form
        onSubmit={handleSubmit}
        noValidate
        className="relative card-glass border rounded-md pt-8 pb-7 px-6 sm:px-8 space-y-5"
      >
        <div className="absolute -top-4 left-1/2 -translate-x-1/2">
          <span className="brand-tab-pill whitespace-nowrap">
            Enquiry Form
          </span>
        </div>

        <div>
          <h2 className="text-2xl font-extrabold text-[#012269]">Send Us a Message</h2>
        </div>

        {error && (
          <div
            role="alert"
            className="border border-[#E40229] bg-white text-[#E40229] p-3.5 rounded-sm text-sm font-semibold"
          >
            {error}
          </div>
        )}

        {/* Hidden Honeypot Field for Bot Protection */}
        <div className="sr-only" aria-hidden="true">
          <label htmlFor="website">Website</label>
          <input
            id="website"
            name="website"
            type="text"
            tabIndex={-1}
            autoComplete="off"
            value={honeypot}
            onChange={(e) => setHoneypot(e.target.value)}
          />
        </div>

        {/* 1. Name */}
        <div className="space-y-1.5">
          <label
            htmlFor="name"
            className="block text-xs font-bold uppercase tracking-wider text-[#012269]"
          >
            Full Name <span className="text-[#E40229]">*</span>
          </label>
          <input
            id="name"
            name="name"
            type="text"
            required
            minLength={2}
            maxLength={100}
            autoComplete="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Your full name"
            className="w-full px-3.5 py-2.5 border border-gray-300 focus:border-[#012269] rounded-sm text-sm text-black bg-white outline-none transition-colors"
          />
        </div>

        {/* 2. Phone Number with Country Code */}
        <div className="space-y-1.5">
          <label
            htmlFor="phone_number"
            className="block text-xs font-bold uppercase tracking-wider text-[#012269]"
          >
            Phone Number <span className="text-[#E40229]">*</span>
          </label>
          <div className="grid grid-cols-[128px_1fr] sm:grid-cols-[148px_1fr] gap-2.5">
            <select
              id="country_code"
              name="country_code"
              aria-label="Country code"
              required
              value={countryCode}
              onChange={(e) => setCountryCode(e.target.value)}
              className="px-3 py-2.5 border border-gray-300 focus:border-[#012269] rounded-sm text-sm font-semibold text-[#012269] bg-white outline-none transition-colors"
            >
              {COUNTRY_CODES.map((c) => (
                <option key={`${c.code}-${c.label}`} value={c.code}>
                  {c.label}
                </option>
              ))}
            </select>
            <input
              id="phone_number"
              name="phone_number"
              type="tel"
              required
              inputMode="tel"
              autoComplete="tel-national"
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(e.target.value)}
              placeholder="400 000 000"
              className="w-full px-3.5 py-2.5 border border-gray-300 focus:border-[#012269] rounded-sm text-sm text-black bg-white outline-none transition-colors"
            />
          </div>
        </div>

        {/* 3. Email */}
        <div className="space-y-1.5">
          <label
            htmlFor="email"
            className="block text-xs font-bold uppercase tracking-wider text-[#012269]"
          >
            Email Address <span className="text-[#E40229]">*</span>
          </label>
          <input
            id="email"
            name="email"
            type="email"
            required
            maxLength={160}
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="w-full px-3.5 py-2.5 border border-gray-300 focus:border-[#012269] rounded-sm text-sm text-black bg-white outline-none transition-colors"
          />
        </div>

        {/* 4. Message */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label
              htmlFor="message"
              className="block text-xs font-bold uppercase tracking-wider text-[#012269]"
            >
              Message <span className="text-[#E40229]">*</span>
            </label>
            <span className="text-[11px] font-medium text-black tabular-nums">
              {message.length}/2000
            </span>
          </div>
          <textarea
            id="message"
            name="message"
            rows={4}
            required
            minLength={10}
            maxLength={2000}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Tell us about your visa question or migration goal..."
            className="w-full px-3.5 py-2.5 border border-gray-300 focus:border-[#012269] rounded-sm text-sm text-black bg-white outline-none transition-colors resize-y"
          />
        </div>

        {/* 5. Human Verification */}
        <div className="border border-[#012269]/20 rounded-sm p-4 bg-white space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#012269]">
              <ShieldCheck className="w-4 h-4 text-[#E40229]" />
              Human Verification <span className="text-[#E40229]">*</span>
            </span>
            <button
              type="button"
              onClick={loadChallenge}
              disabled={loadingChallenge}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#012269] hover:text-[#E40229] cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3 h-3 ${loadingChallenge ? "animate-spin" : ""}`} />
              New Question
            </button>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <label
              htmlFor="challenge_answer"
              className="text-sm font-bold text-[#012269] whitespace-nowrap"
            >
              {challengeQuestion}
            </label>
            <input
              id="challenge_answer"
              name="challenge_answer"
              type="text"
              inputMode="numeric"
              required
              maxLength={10}
              value={challengeAnswer}
              onChange={(e) => setChallengeAnswer(e.target.value)}
              placeholder="Enter answer"
              className="sm:w-36 px-3.5 py-2 border border-gray-300 focus:border-[#012269] rounded-sm text-sm text-black bg-white outline-none transition-colors"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={isSubmitting || loadingChallenge || !challengeToken}
          className="btn-red-glass w-full inline-flex items-center justify-center gap-2 disabled:opacity-60 py-3.5 px-6 text-sm sm:text-base cursor-pointer"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Sending Enquiry...
            </>
          ) : (
            <>
              Submit Enquiry
              <Send className="w-4 h-4" />
            </>
          )}
        </button>

        <p className="text-xs text-black">
          Protected against spam by human verification and rate limiting. Prefer a scheduled session?{" "}
          <Link href="/book-consultation" className="text-[#E40229] font-semibold underline">
            Book a consultation
          </Link>
          .
        </p>
      </form>
    </div>
  );
}
