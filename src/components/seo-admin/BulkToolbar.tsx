"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, errorText } from "./api-client";
import { ConfirmModal, StatusNotice } from "./ui";

/** Bulk actions with a dry run + signed confirm (spec §7.3.1). */

const ACTIONS: { id: string; label: string; permission: string; danger?: boolean; trashOnly?: boolean; notTrash?: boolean }[] = [
  { id: "trash", label: "Move to Trash", permission: "post.delete", danger: true, notTrash: true },
  { id: "restore", label: "Restore", permission: "post.delete", trashOnly: true },
  { id: "index", label: "Set to index", permission: "seo.edit_advanced", notTrash: true },
  { id: "noindex", label: "Set to noindex", permission: "seo.edit_advanced", notTrash: true },
  { id: "sitemap_include", label: "Include in sitemap", permission: "seo.edit_advanced", notTrash: true },
  { id: "sitemap_exclude", label: "Exclude from sitemap", permission: "seo.edit_advanced", notTrash: true },
  { id: "delete_permanent", label: "Delete Permanently", permission: "post.delete_permanent", danger: true },
];

interface DryRun {
  dryRun: true;
  count: number;
  affected: { id: string; title: string; status: string }[];
  token: string;
}

export function BulkToolbar({ permissions, trashView, position }: { permissions: string[]; trashView: boolean; position: "top" | "bottom" }) {
  const router = useRouter();
  const [action, setAction] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [plan, setPlan] = useState<{ action: string; ids: string[]; dry: DryRun } | null>(null);
  const [busy, setBusy] = useState(false);
  const available = ACTIONS.filter((a) => permissions.includes(a.permission) && (trashView ? !a.notTrash : !a.trashOnly));

  const selected = () => Array.from(document.querySelectorAll<HTMLInputElement>('input[name="sel"]:checked')).map((i) => i.value);

  async function apply() {
    setMsg(null);
    if (!action) return setMsg("Error: Choose a bulk action.");
    const ids = selected();
    if (!ids.length) return setMsg("Error: Select at least one post first.");
    setBusy(true);
    const r = await api<DryRun>("posts/bulk", { body: { action, ids } });
    setBusy(false);
    if (!r.ok) return setMsg(errorText(r.message));
    setPlan({ action, ids, dry: r.data });
  }

  async function confirm(typed: string) {
    if (!plan) return;
    setBusy(true);
    const r = await api<{ updated: number; failed: string[] }>("posts/bulk", {
      body: { action: plan.action, ids: plan.ids, token: plan.dry.token, confirm: typed || undefined },
    });
    setBusy(false);
    setPlan(null);
    if (!r.ok) return setMsg(errorText(r.message));
    const nothing = (r.data.updated ?? 0) === 0 && (r.data.failed ?? []).length > 0;
    setMsg(nothing ? errorText(r.message) : r.message);
    document.querySelectorAll<HTMLInputElement>('input[name="sel"], input[data-select-all]').forEach((i) => (i.checked = false));
    router.refresh();
  }

  if (!available.length) return null;
  const def = ACTIONS.find((a) => a.id === plan?.action);
  return (
    <>
      <div className="sa-row">
        <label className="sa-sr" htmlFor={`bulk-${position}`}>
          Select bulk action
        </label>
        <select id={`bulk-${position}`} value={action} onChange={(e) => setAction(e.target.value)}>
          <option value="">Bulk actions</option>
          {available.map((a) => (
            <option key={a.id} value={a.id}>
              {a.label}
            </option>
          ))}
        </select>
        <button type="button" className="button" onClick={apply} disabled={busy}>
          Apply
        </button>
      </div>
      {msg && (
        <div style={{ flexBasis: "100%" }}>
          <StatusNotice message={msg} onDismiss={() => setMsg(null)} />
        </div>
      )}
      {plan && def && (
        <ConfirmModal
          title={`${def.label}: ${plan.dry.count} post(s)`}
          danger={def.danger}
          confirmLabel={def.label}
          requireWord={plan.action === "delete_permanent" ? "DELETE" : undefined}
          busy={busy}
          onCancel={() => setPlan(null)}
          onConfirm={confirm}
        >
          <ul style={{ listStyle: "disc", paddingLeft: "1.4em" }}>
            {plan.dry.affected.slice(0, 15).map((a) => (
              <li key={a.id}>{a.title || "(no title)"}</li>
            ))}
          </ul>
          {plan.dry.affected.length > 15 && <p>…and {plan.dry.affected.length - 15} more</p>}
          {plan.action === "delete_permanent" && (
            <p className="sa-red-text">
              <strong>This cannot be undone. Type DELETE to confirm.</strong>
            </p>
          )}
        </ConfirmModal>
      )}
    </>
  );
}

/** Head/foot select-all checkbox (toggles every row and the other select-all). */
export function SelectAll() {
  return (
    <input
      type="checkbox"
      data-select-all=""
      aria-label="Select all"
      onChange={(e) => {
        const on = e.currentTarget.checked;
        document.querySelectorAll<HTMLInputElement>('input[name="sel"], input[data-select-all]').forEach((i) => (i.checked = on));
      }}
    />
  );
}
