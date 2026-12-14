import Link from "next/link";
import type { Metadata } from "next";
import { can } from "@/modules/cms/core/permissions";
import type { PostStatus } from "@/modules/cms/core/types";
import { dashboardData } from "@/modules/cms/services/dashboard";
import { seoPageUser } from "@/modules/cms/services/page-auth";
import { Notice } from "@/components/seo-admin/ui";

export const metadata: Metadata = { title: "Dashboard" };

const GLANCE: { status: PostStatus; label: string }[] = [
  { status: "published", label: "Published" },
  { status: "draft", label: "Drafts" },
  { status: "pending_review", label: "Pending review" },
  { status: "scheduled", label: "Scheduled" },
  { status: "unpublished", label: "Unpublished" },
  { status: "trashed", label: "Trash" },
];

function Box({ title, children, full }: { title: string; children: React.ReactNode; full?: boolean }) {
  return (
    <div className="postbox" style={full ? { gridColumn: "1 / -1" } : undefined}>
      <div className="postbox-header">
        <h2 className="hndle">{title}</h2>
      </div>
      <div className="inside">{children}</div>
    </div>
  );
}

function Pill({ n, kind }: { n: number; kind: "problem" | "advisory" }) {
  const cls = n === 0 ? "" : kind === "problem" ? " red" : " amber";
  return <span className={`sa-pill${cls}`}>{n}</span>;
}

export default async function DashboardPage() {
  const user = await seoPageUser("/seo-admin");
  const header = (
    <>
      <h1 className="wp-heading-inline">Dashboard</h1>
      <Link className="page-title-action" href="/seo-admin/blog/new">
        Add New Post
      </Link>
      <hr className="wp-header-end" />
    </>
  );
  if (!can(user, "seo.reports")) {
    return (
      <>
        {header}
        <Notice type="info">
          <p>
            Welcome, {user.name || user.email}. Go to <Link href="/seo-admin/blog">Posts</Link> to write and manage your drafts.
          </p>
        </Notice>
      </>
    );
  }

  const d = await dashboardData();
  const tile = (label: string, v: number | null) => (
    <div className="sa-tile">
      {label}
      <strong>{v === null ? "—" : `${v}/100`}</strong>
    </div>
  );
  const issues: { label: string; n: number; href: string; kind: "problem" | "advisory" }[] = [
    { label: "Missing meta description", n: d.issues.missingMeta, href: "/seo-admin/blog?missing=meta_description", kind: "problem" },
    { label: "Missing focus keyword", n: d.issues.missingKeyword, href: "/seo-admin/blog?missing=focus_keyword", kind: "problem" },
    { label: "Missing featured image", n: d.issues.missingFeatured, href: "/seo-admin/blog?missing=featured_image", kind: "problem" },
    { label: "Non-indexable posts (noindex)", n: d.issues.noindex, href: "/seo-admin/blog?robots_index=false", kind: "advisory" },
    { label: "Orphan posts (0 inbound links)", n: d.issues.orphans, href: "/seo-admin/blog?orphans=true", kind: "problem" },
    { label: "Low SEO score (<60)", n: d.issues.lowScore, href: "/seo-admin/blog?score_band=poor", kind: "problem" },
  ];

  return (
    <>
      {header}
      <div className="sa-grid2">
        <Box title="At a Glance">
          <ul className="sa-stack">
            {GLANCE.map((g) => (
              <li key={g.status}>
                <a href={`/seo-admin/blog?status=${g.status}`}>
                  <strong>{(d.statusCounts as Record<string, number>)[g.status] ?? 0}</strong> {g.label}
                </a>
              </li>
            ))}
          </ul>
        </Box>
        <Box title="Average Scores (Published Posts)">
          <div className="sa-tiles">
            {tile("SEO score", d.averages.seo)}
            {tile("Readability", d.averages.readability)}
            {tile("GEO score", d.averages.geo)}
            {tile("AEO score", d.averages.aeo)}
          </div>
        </Box>
        <Box title="SEO Quality Distribution">
          <Link className="sa-bar good" href="/seo-admin/blog?score_band=good">
            <span>High quality (80–100)</span>
            <strong>{d.distribution.good}</strong>
          </Link>
          <Link className="sa-bar ok" href="/seo-admin/blog?score_band=ok">
            <span>Needs improvement (60–79)</span>
            <strong>{d.distribution.ok}</strong>
          </Link>
          <Link className="sa-bar poor" href="/seo-admin/blog?score_band=poor">
            <span>Poor / high risk (0–59)</span>
            <strong>{d.distribution.poor}</strong>
          </Link>
        </Box>
        <Box title="Indexing Submissions (IndexNow / GSC)">
          <div className="sa-tiles">
            <div className="sa-tile">
              Queued<strong>{d.indexing.queued}</strong>
            </div>
            <div className="sa-tile">
              Submitted<strong>{d.indexing.submitted}</strong>
            </div>
            <div className="sa-tile">
              Accepted<strong>{d.indexing.accepted}</strong>
            </div>
            <div className="sa-tile">
              Failed<strong>{d.indexing.failed}</strong>
            </div>
          </div>
          <p className="description">Last 90 days. Statuses follow verified evidence only: Submitted → Accepted → Crawled → Indexed.</p>
        </Box>
        <Box title="SEO & Crawlability Issues" full>
          <table className="widefat striped">
            <tbody>
              {issues.map((i) => (
                <tr key={i.label}>
                  <td>{i.label}</td>
                  <td style={{ textAlign: "right", width: "6em" }}>
                    <a href={i.href} aria-label={`${i.n} — ${i.label}`}>
                      <Pill n={i.n} kind={i.kind} />
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Box>
        <Box title="Recent 404 URLs (last 30 days)">
          {d.recent404.length === 0 ? (
            <p className="sa-muted">No recent 404s captured.</p>
          ) : (
            <ul className="sa-stack">
              {d.recent404.map((r) => (
                <li key={r.path} className="sa-row" style={{ justifyContent: "space-between" }}>
                  <code>{r.path}</code>
                  <span className="sa-muted">
                    {r.hits} hit{r.hits === 1 ? "" : "s"}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p>
            <Link href="/seo-admin/seo/redirects">Create a redirect →</Link>
          </p>
        </Box>
      </div>
    </>
  );
}
