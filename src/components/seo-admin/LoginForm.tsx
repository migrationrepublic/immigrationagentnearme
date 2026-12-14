"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase/browser";

/** WordPress-style login (spec §7.1) against the host site's Supabase Auth. */
export function LoginForm({ next }: { next: string }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { error: err } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (err) {
        setError(err.status === 429 ? "Too many attempts. Wait a few minutes and try again." : "The email address or password is incorrect.");
        setBusy(false);
        return;
      }
      window.location.assign(next.startsWith("/seo-admin") ? next : "/seo-admin");
    } catch {
      setError("Network error. Check your connection and try again.");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      {error && (
        <div className="notice notice-error" role="alert">
          <p>{error}</p>
        </div>
      )}
      <label className="sa-label" htmlFor="sa-email">
        Email Address
      </label>
      <input id="sa-email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
      <label className="sa-label" htmlFor="sa-password">
        Password
      </label>
      <input id="sa-password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
      <div className="sa-row">
        <button type="submit" className="button button-primary" disabled={busy || !email || !password}>
          {busy ? "Logging in…" : "Log In"}
        </button>
      </div>
    </form>
  );
}
