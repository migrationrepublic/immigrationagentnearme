"use client";

/**
 * The one browser client for /api/v1 (spec §3.3). Every call resolves to
 * `{ ok, status, data, message }`; it never throws. A 401 sends the user to the
 * login page with `next` set. Messages are always plain sentences.
 */

export interface ApiResult<T = Record<string, unknown>> {
  ok: boolean;
  status: number;
  data: T;
  message: string;
}

type Init = { method?: string; body?: unknown; form?: FormData; keepalive?: boolean };

export async function api<T = Record<string, unknown>>(path: string, init: Init = {}): Promise<ApiResult<T>> {
  const method = init.method ?? (init.body !== undefined || init.form ? "POST" : "GET");
  let res: Response;
  try {
    res = await fetch(path.startsWith("/") ? path : `/api/v1/${path}`, {
      method,
      credentials: "same-origin",
      cache: "no-store",
      keepalive: init.keepalive,
      headers: init.form ? undefined : init.body !== undefined ? { "content-type": "application/json" } : undefined,
      body: init.form ?? (init.body !== undefined ? JSON.stringify(init.body) : undefined),
    });
  } catch {
    return { ok: false, status: 0, data: {} as T, message: "Network error. Check your connection and try again." };
  }
  let data = {} as T;
  try {
    const text = await res.text();
    if (text) data = JSON.parse(text) as T;
  } catch {
    /* non-JSON body */
  }
  if (res.status === 401 && typeof window !== "undefined") {
    const next = window.location.pathname + window.location.search;
    window.location.assign(`/seo-admin/login?next=${encodeURIComponent(next)}`);
  }
  const msg = (data as { message?: unknown }).message;
  const message =
    typeof msg === "string" && msg
      ? msg
      : res.ok
        ? "Done."
        : res.status === 403
          ? "You do not have permission to do that."
          : "Something went wrong. Please try again.";
  return { ok: res.ok, status: res.status, data, message };
}

/** "Error: …" prefix the StatusNotice uses to pick the error style (spec §5.2). */
export const errorText = (message: string) => (message.startsWith("Error") ? message : `Error: ${message}`);
