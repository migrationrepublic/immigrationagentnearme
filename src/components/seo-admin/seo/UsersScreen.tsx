"use client";

import { useCallback, useEffect, useState } from "react";
import { api, errorText } from "../api-client";
import { fmtDate, Loading, PageHeader, StatusNotice } from "../ui";

/** Users & Roles (spec §7.14). */

interface User {
  id: string;
  email: string;
  name: string;
  status: "active" | "disabled";
  role: string | null;
  last_login_at: string | null;
}
interface RoleDef {
  id: string;
  name: string;
  help: string;
}

export function UsersScreen({ meId }: { meId: string }) {
  const [users, setUsers] = useState<User[] | null>(null);
  const [roles, setRoles] = useState<RoleDef[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await api<{ users: User[]; roles: RoleDef[] }>("users");
    if (!r.ok) return setMsg(errorText(r.message));
    setUsers(r.data.users);
    setRoles(r.data.roles);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data fetch
    void load();
  }, [load]);

  async function update(id: string, patch: { role?: string; status?: string }) {
    setBusy(id);
    const r = await api<{ user: User }>("users", { method: "PATCH", body: { id, ...patch } });
    setBusy(null);
    if (!r.ok) {
      setMsg(errorText(r.message));
      return load();
    }
    setMsg("User updated.");
    setUsers((list) => (list ?? []).map((u) => (u.id === id ? r.data.user : u)));
  }

  const help = (role: string | null) => roles.find((r) => r.id === role)?.help ?? "No access";
  return (
    <>
      <PageHeader title="Users & Roles" subtitle="People appear here the first time they open SEO Admin with their admin login. Each user has one role." />
      <StatusNotice message={msg} onDismiss={() => setMsg(null)} />
      {!users ? (
        <Loading />
      ) : (
        <div className="sa-table-scroll">
          <table className="widefat sa-fixed striped">
            <thead>
              <tr>
                <th>Email</th>
                <th style={{ width: "13em" }}>Role</th>
                <th>Can do</th>
                <th style={{ width: "11em" }}>Last seen</th>
                <th style={{ width: "11em" }}>Access</th>
              </tr>
            </thead>
            <tbody>
              {users.length === 0 && (
                <tr>
                  <td colSpan={5}>No users yet.</td>
                </tr>
              )}
              {users.map((u) => (
                <tr key={u.id}>
                  <td>
                    <strong>{u.email}</strong>
                    {u.id === meId && <span className="sa-muted"> (you)</span>}
                    <div className="sa-muted">{u.name}</div>
                  </td>
                  <td>
                    <select aria-label={`Role for ${u.email}`} value={u.role ?? ""} title={help(u.role)} disabled={busy === u.id} onChange={(e) => update(u.id, { role: e.target.value })}>
                      {!u.role && <option value="">— No role —</option>}
                      {roles.map((r) => (
                        <option key={r.id} value={r.id} title={r.help}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="sa-muted">{help(u.role)}</td>
                  <td>{fmtDate(u.last_login_at)}</td>
                  <td>
                    <button type="button" className={u.status === "active" ? "button" : "button button-danger"} disabled={busy === u.id} onClick={() => update(u.id, { status: u.status === "active" ? "disabled" : "active" })}>
                      {u.status === "active" ? "Active – disable" : "Disabled – enable"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
