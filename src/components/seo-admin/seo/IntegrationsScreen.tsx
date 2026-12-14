"use client";

import { useCallback, useEffect, useState } from "react";
import { api, errorText } from "../api-client";
import { ConfirmModal, fmtDate, Loading, PageHeader, Postbox, StatusNotice } from "../ui";

/** Google Search Console and IndexNow (spec §7.12). */

interface Status {
  configured: boolean;
  connected: boolean;
  expired: boolean;
  email: string | null;
  access: "full" | "readonly" | null;
  siteUrl: string | null;
  redirectUri: string;
}
interface Property {
  siteUrl: string;
  permissionLevel: string;
  coversSite: boolean;
}

export function IntegrationsScreen({ notice }: { notice: string | null }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [props, setProps] = useState<Property[] | null>(null);
  const [indexnow, setIndexnow] = useState<{ enabled: boolean; keyUrl: string } | null>(null);
  const [sitemap, setSitemap] = useState<{ lastDownloaded: string | null; errors: number; warnings: number; isPending: boolean } | null>(null);
  const [msg, setMsg] = useState<string | null>(notice);
  const [busy, setBusy] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);

  const load = useCallback(async () => {
    const [s, i] = await Promise.all([api<{ status: Status }>("integrations/gsc"), api<{ enabled: boolean; keyUrl: string }>("integrations/indexnow")]);
    if (s.ok) {
      setStatus(s.data.status);
      if (s.data.status.connected) {
        const p = await api<{ properties: Property[] }>("integrations/gsc/properties");
        if (p.ok) setProps(p.data.properties);
        else setMsg(errorText(p.message));
      }
    } else setMsg(errorText(s.message));
    if (i.ok) setIndexnow(i.data);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data fetch
    void load();
  }, [load]);

  async function act(fn: () => Promise<{ ok: boolean; message: string }>) {
    setBusy(true);
    const r = await fn();
    setBusy(false);
    setMsg(r.ok ? r.message : errorText(r.message));
    void load();
  }

  const statusLine = !status
    ? null
    : status.expired
      ? "Access expired — reconnect"
      : status.connected
        ? `Connected as ${status.email ?? "your Google account"} · ${status.access === "full" ? "full access (can submit sitemaps)" : "read-only"}`
        : "Not connected";

  return (
    <>
      <PageHeader title="Integrations" />
      <StatusNotice message={msg} onDismiss={() => setMsg(null)} />
      <Postbox title="Google Search Console">
        {!status ? (
          <Loading />
        ) : !status.configured ? (
          <>
            <p>Search Console is not configured yet. To set it up:</p>
            <ol style={{ listStyle: "decimal", paddingLeft: "1.6em" }}>
              <li>In Google Cloud, create an OAuth client of type &quot;Web application&quot;.</li>
              <li>Enable the Search Console API for that project.</li>
              <li>
                Add the redirect URI <code>{status.redirectUri}</code>.
              </li>
              <li>
                Set <code>GOOGLE_CLIENT_ID</code>, <code>GOOGLE_CLIENT_SECRET</code> and <code>SEO_ENCRYPTION_KEY</code>, then redeploy.
              </li>
            </ol>
          </>
        ) : (
          <>
            <p>
              <strong>Status:</strong> <span className={status.expired ? "sa-red-text" : undefined}>{statusLine}</span>
            </p>
            <div className="sa-row">
              {/* OAuth must be a full-page navigation (redirects to Google). */}
              <button type="button" className="button button-primary" onClick={() => window.location.assign("/api/v1/integrations/gsc/oauth/start?access=full")}>
                Connect (full access)
              </button>
              <button type="button" className="button" onClick={() => window.location.assign("/api/v1/integrations/gsc/oauth/start?access=readonly")}>
                Connect read-only
              </button>
            </div>
            {status.connected && (
              <div style={{ marginTop: 14 }}>
                <label className="sa-label" htmlFor="gsc-prop">
                  Property
                </label>
                {!props ? (
                  <Loading />
                ) : (
                  <select id="gsc-prop" value={status.siteUrl ?? ""} disabled={busy} onChange={(e) => act(() => api("integrations/gsc/properties", { method: "PUT", body: { siteUrl: e.target.value } }))}>
                    <option value="">— Choose a property —</option>
                    {props.map((p) => (
                      <option key={p.siteUrl} value={p.siteUrl}>
                        {p.siteUrl} ({p.permissionLevel}){p.coversSite ? "" : " – does not cover this site"}
                      </option>
                    ))}
                  </select>
                )}
                <div className="sa-row" style={{ marginTop: 10 }}>
                  <button type="button" className="button" disabled={busy || status.access !== "full"} onClick={() => act(() => api("sitemaps/submit", { method: "POST" }))}>
                    Submit sitemap now
                  </button>
                  <button
                    type="button"
                    className="button"
                    disabled={busy}
                    onClick={async () => {
                      const r = await api<{ status: NonNullable<typeof sitemap> }>("sitemaps/submit");
                      if (r.ok) setSitemap(r.data.status);
                      else setMsg(errorText(r.message));
                    }}
                  >
                    Refresh sitemap status
                  </button>
                  <button type="button" className="button button-danger" disabled={busy} onClick={() => setConfirmDisconnect(true)}>
                    Disconnect
                  </button>
                </div>
                {sitemap && (
                  <p className="sa-muted">
                    Last downloaded {fmtDate(sitemap.lastDownloaded)} · {sitemap.errors} errors · {sitemap.warnings} warnings{sitemap.isPending ? " · pending" : ""}
                  </p>
                )}
              </div>
            )}
          </>
        )}
      </Postbox>
      <Postbox title="IndexNow">
        <p>IndexNow notifies Bing and other participating engines. It is not used by Google.</p>
        {!indexnow ? (
          <Loading />
        ) : (
          <>
            <p>
              Key file:{" "}
              <a href={indexnow.keyUrl} target="_blank" rel="noopener">
                {indexnow.keyUrl}
              </a>
            </p>
            <label>
              <input type="checkbox" checked={indexnow.enabled} disabled={busy} onChange={(e) => act(() => api("integrations/indexnow", { method: "PUT", body: { enabled: e.target.checked } }))} /> Send changed URLs to IndexNow when I request indexing
            </label>
          </>
        )}
      </Postbox>
      {confirmDisconnect && (
        <ConfirmModal
          title="Disconnect Search Console"
          danger
          confirmLabel="Disconnect"
          busy={busy}
          onCancel={() => setConfirmDisconnect(false)}
          onConfirm={() => {
            setConfirmDisconnect(false);
            void act(() => api("integrations/gsc", { method: "DELETE" }));
            setProps(null);
          }}
        >
          <p>The stored Google tokens will be deleted. Index status checks and sitemap submissions stop until you connect again.</p>
        </ConfirmModal>
      )}
    </>
  );
}
