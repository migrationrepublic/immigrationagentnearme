"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, errorText } from "./api-client";
import { ConfirmModal, Notice } from "./ui";

/** Row actions under a post title (spec §7.3): Edit | Trash | View, or Restore | Delete Permanently. */
export function PostRowActions({
  id,
  title,
  status,
  url,
  editHref,
  canTrash,
  canDeletePermanent,
}: {
  id: string;
  title: string;
  status: string;
  url: string;
  editHref: string;
  canTrash: boolean;
  canDeletePermanent: boolean;
}) {
  const router = useRouter();
  const [modal, setModal] = useState<"trash" | "delete" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(path: string, init: Parameters<typeof api>[1]) {
    setBusy(true);
    setError(null);
    const r = await api(path, init);
    setBusy(false);
    setModal(null);
    if (!r.ok) return setError(errorText(r.message));
    router.refresh();
  }

  const name = title || "(no title)";
  const trashed = status === "trashed";
  return (
    <>
      <div className="row-actions">
        {trashed ? (
          <>
            {canTrash && (
              <span>
                <button type="button" className="button-link" disabled={busy} onClick={() => run(`posts/${id}/restore`, { method: "POST" })}>
                  Restore
                </button>
              </span>
            )}
            {canDeletePermanent && (
              <span className="delete">
                <button type="button" className="button-link" onClick={() => setModal("delete")}>
                  Delete Permanently
                </button>
              </span>
            )}
          </>
        ) : (
          <>
            <span>
              <a href={editHref}>Edit</a>
            </span>
            {canTrash && (
              <span className="trash">
                <button type="button" className="button-link" onClick={() => setModal("trash")}>
                  Trash
                </button>
              </span>
            )}
            <span>
              {status === "published" ? (
                <a href={url} target="_blank" rel="noopener">
                  View
                </a>
              ) : (
                <a href={`/preview/${id}`} target="_blank" rel="noopener">
                  Preview
                </a>
              )}
            </span>
          </>
        )}
      </div>
      {error && <Notice type="error">{error}</Notice>}
      {modal === "trash" && (
        <ConfirmModal title="Move to Trash" danger confirmLabel="Move to Trash" busy={busy} onCancel={() => setModal(null)} onConfirm={() => run(`posts/${id}/trash`, { body: { behavior: "410" } })}>
          <p>
            Move &quot;{name}&quot; to the Trash? Its address will return 410 Gone.
          </p>
        </ConfirmModal>
      )}
      {modal === "delete" && (
        <ConfirmModal
          title="Delete Permanently"
          danger
          confirmLabel="Delete Permanently"
          requireWord="DELETE"
          busy={busy}
          onCancel={() => setModal(null)}
          onConfirm={() => run(`posts/${id}`, { method: "DELETE", body: { confirm: "DELETE" } })}
        >
          <p className="sa-red-text">
            <strong>&quot;{name}&quot; will be deleted forever. This cannot be undone.</strong>
          </p>
        </ConfirmModal>
      )}
    </>
  );
}
