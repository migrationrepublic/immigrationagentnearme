"use client";

import { useEffect, useState } from "react";
import { expandTemplate, SEPARATORS, type GeneralSettings, type SeparatorKey } from "@/modules/cms/core/settings";
import { api, errorText } from "../api-client";
import { fmtDate, Loading, PageHeader, Postbox, StatusNotice } from "../ui";

/** SEO Settings (spec §7.13). */

interface Impact {
  titles: number;
  descriptions: number;
  examples: { post_id: string; before: string; after: string }[];
}
interface History {
  id: number;
  changed_at: string;
  changed_by_email: string | null;
}

const lines = (v: string[]) => v.join("\n");
const split = (v: string) =>
  v
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);

export function SettingsScreen() {
  const [s, setS] = useState<GeneralSettings | null>(null);
  const [history, setHistory] = useState<History[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [impact, setImpact] = useState<Impact | null>(null);
  const [text, setText] = useState({ sameAs: "", trusted: "", brands: "" });

  const load = async () => {
    const r = await api<{ settings: GeneralSettings; history: History[] }>("settings/seo");
    if (!r.ok) return setMsg(errorText(r.message));
    setS(r.data.settings);
    setHistory(r.data.history ?? []);
    setText({ sameAs: lines(r.data.settings.organization.sameAs), trusted: lines(r.data.settings.trustedDomains), brands: lines(r.data.settings.brandAliases) });
  };
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data fetch
    void load();
  }, []);

  if (!s) {
    return (
      <>
        <PageHeader title="SEO Settings" />
        <StatusNotice message={msg} />
        <Loading />
      </>
    );
  }

  const up = (patch: Partial<GeneralSettings>) => setS({ ...s, ...patch });
  const org = (patch: Partial<GeneralSettings["organization"]>) => setS({ ...s, organization: { ...s.organization, ...patch } });

  async function save(confirm: boolean) {
    if (!s) return;
    setBusy(true);
    const settings = { ...s, organization: { ...s.organization, sameAs: split(text.sameAs) }, trustedDomains: split(text.trusted), brandAliases: split(text.brands) };
    const r = await api<{ settings: GeneralSettings; needsConfirmation?: boolean; impact?: Impact }>("settings/seo", { method: "PUT", body: { settings, confirm } });
    setBusy(false);
    if (r.status === 409 && r.data.needsConfirmation && r.data.impact) {
      setImpact(r.data.impact);
      return;
    }
    if (!r.ok) return setMsg(errorText(r.message));
    setImpact(null);
    setMsg(r.message);
    void load();
  }

  const preview = expandTemplate(s.titleTemplate, { title: "Sample post title", settings: s });
  const num = (v: string) => (v.trim() === "" ? 0 : Number(v));

  return (
    <>
      <PageHeader title="SEO Settings" subtitle="Site-wide values used for titles, social cards, organization schema and content rules. Manual values on a post always win." />
      <StatusNotice message={msg} onDismiss={() => setMsg(null)} />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save(false);
        }}
      >
        <Postbox title="Titles & descriptions">
          <div className="sa-kv">
            <label htmlFor="st-name">Site name</label>
            <input id="st-name" type="text" className="regular-text" value={s.siteName} onChange={(e) => up({ siteName: e.target.value })} />
            <label htmlFor="st-alt">Alternate site name</label>
            <input id="st-alt" type="text" className="regular-text" value={s.alternateName} onChange={(e) => up({ alternateName: e.target.value })} />
            <label htmlFor="st-sep">Title separator</label>
            <select id="st-sep" value={s.titleSeparator} onChange={(e) => up({ titleSeparator: e.target.value as SeparatorKey })}>
              {(Object.keys(SEPARATORS) as SeparatorKey[]).map((k) => (
                <option key={k} value={k}>
                  {SEPARATORS[k]}
                </option>
              ))}
            </select>
            <label htmlFor="st-tpl">Post title template</label>
            <div>
              <input id="st-tpl" type="text" className="large-text" value={s.titleTemplate} onChange={(e) => up({ titleTemplate: e.target.value })} />
              <p className="description">
                Variables: %title% %sep% %sitename%. Preview: <strong>{preview}</strong>
              </p>
            </div>
            <label htmlFor="st-desc">Default meta description template</label>
            <div>
              <input id="st-desc" type="text" className="large-text" value={s.descriptionTemplate} onChange={(e) => up({ descriptionTemplate: e.target.value })} />
              <p className="description">Optional; leaving it empty is recommended so every post gets its own description.</p>
            </div>
          </div>
        </Postbox>

        <Postbox title="Organization (schema)">
          <div className="sa-kv">
            <label htmlFor="st-org">Name</label>
            <input id="st-org" type="text" className="regular-text" value={s.organization.name} onChange={(e) => org({ name: e.target.value })} />
            <label htmlFor="st-logo">Logo URL</label>
            <div>
              <input id="st-logo" type="text" className="large-text" value={s.organization.logoUrl} onChange={(e) => org({ logoUrl: e.target.value })} />
              <p className="description">At least 112×112 pixels. May be relative to the site.</p>
            </div>
            <label htmlFor="st-sameas">Profile links (sameAs)</label>
            <div>
              <textarea id="st-sameas" className="large-text" rows={4} value={text.sameAs} onChange={(e) => setText({ ...text, sameAs: e.target.value })} />
              <p className="description">One URL per line (Facebook, LinkedIn, Google Business Profile…).</p>
            </div>
            <label htmlFor="st-email">Contact email</label>
            <input id="st-email" type="email" className="regular-text" value={s.organization.email} onChange={(e) => org({ email: e.target.value })} />
          </div>
        </Postbox>

        <Postbox title="Social & content defaults">
          <div className="sa-kv">
            <label htmlFor="st-social">Default social image</label>
            <div>
              <input id="st-social" type="text" className="large-text" value={s.defaultSocialImage} onChange={(e) => up({ defaultSocialImage: e.target.value })} />
              <p className="description">1200×630 pixels.</p>
            </div>
            <label htmlFor="st-x">X handle</label>
            <input id="st-x" type="text" className="regular-text" placeholder="@yourbrand" value={s.twitterSite} onChange={(e) => up({ twitterSite: e.target.value })} />
            <label htmlFor="st-toc">Automatic TOC when at least N H2s</label>
            <div>
              <input id="st-toc" type="number" min={0} max={20} value={s.autoTocMinH2} onChange={(e) => up({ autoTocMinH2: num(e.target.value) })} />
              <p className="description">0 turns it off.</p>
            </div>
            <label htmlFor="st-trash">Days to keep trashed posts</label>
            <input id="st-trash" type="number" min={7} max={365} value={s.trashRetentionDays} onChange={(e) => up({ trashRetentionDays: num(e.target.value) })} />
            <label htmlFor="st-words">Minimum words (thin content)</label>
            <input id="st-words" type="number" min={50} max={5000} value={s.minWords} onChange={(e) => up({ minWords: num(e.target.value) })} />
            <span />
            <label style={{ textAlign: "left" }}>
              <input type="checkbox" checked={s.requireFeaturedImage} onChange={(e) => up({ requireFeaturedImage: e.target.checked })} /> Warn before publishing a post without a featured image
            </label>
            <label htmlFor="st-trusted">Trusted source domains</label>
            <div>
              <textarea id="st-trusted" className="large-text" rows={4} value={text.trusted} onChange={(e) => setText({ ...text, trusted: e.target.value })} />
              <p className="description">One per line, for example homeaffairs.gov.au.</p>
            </div>
            <label htmlFor="st-brands">Brand name variants</label>
            <div>
              <textarea id="st-brands" className="large-text" rows={3} value={text.brands} onChange={(e) => setText({ ...text, brands: e.target.value })} />
              <p className="description">One per line.</p>
            </div>
          </div>
        </Postbox>

        {impact && (
          <div className="notice notice-warning">
            <div>
              <p>
                <strong>
                  This will change the title of {impact.titles} post(s){impact.descriptions ? ` and the description of ${impact.descriptions} post(s)` : ""} that do not have their own SEO title or description.
                </strong>
              </p>
              <ul>
                {impact.examples.map((e) => (
                  <li key={e.post_id}>
                    <span className="sa-muted">{e.before}</span> → <strong>{e.after}</strong>
                  </li>
                ))}
              </ul>
              <div className="sa-row" style={{ marginTop: 8 }}>
                <button type="button" className="button button-primary" disabled={busy} onClick={() => save(true)}>
                  Confirm and save
                </button>
                <button type="button" className="button" onClick={() => setImpact(null)}>
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )}
        <p>
          <button type="submit" className="button button-primary" disabled={busy}>
            {busy ? "Saving…" : "Save Changes"}
          </button>
        </p>
      </form>

      <Postbox title="Change history">
        {history.length === 0 ? (
          <p className="sa-muted">No changes recorded yet.</p>
        ) : (
          <ul className="sa-stack">
            {history.map((h) => (
              <li key={h.id}>
                {fmtDate(h.changed_at)} · {h.changed_by_email ?? "System"}
              </li>
            ))}
          </ul>
        )}
      </Postbox>
    </>
  );
}
