"""
Read-only: extracts posts + postmeta from the WordPress export (WXR) and compares
every rank_math_* value with the database extract.
  python -I scripts/cms/wp-source-wxr.py <export.xml> <db-source.json> <out.json>
"""
import json, sys
import xml.etree.ElementTree as ET

XML, DB, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
WP = "{http://wordpress.org/export/1.2/}"
items = {}
for _, el in ET.iterparse(XML, events=("end",)):
    if el.tag != "item":
        continue
    pid = el.findtext(WP + "post_id")
    meta = {}
    for m in el.findall(WP + "postmeta"):
        k = m.findtext(WP + "meta_key") or ""
        if k.startswith("rank_math") or k in ("_thumbnail_id", "_wp_page_template"):
            meta.setdefault(k, []).append(m.findtext(WP + "meta_value") or "")
    items[pid] = {
        "post_type": el.findtext(WP + "post_type"),
        "status": el.findtext(WP + "status"),
        "post_name": el.findtext(WP + "post_name"),
        "title": el.findtext("title") or "",
        "post_date_gmt": el.findtext(WP + "post_date_gmt"),
        "post_modified_gmt": el.findtext(WP + "post_modified_gmt"),
        "link": el.findtext("link"),
        "meta": meta,
    }
    el.clear()

db = json.load(open(DB, encoding="utf-8"))
live = [pid for pid, p in db["posts"].items() if p["post_type"] in ("post", "page") and p["post_status"] == "publish"]
diffs, missing = [], []
for pid in live:
    w = items.get(pid)
    if not w:
        missing.append(pid)
        continue
    p = db["posts"][pid]
    for f_db, f_wxr in (("post_name", "post_name"), ("post_type", "post_type"), ("post_title", "title"), ("post_date_gmt", "post_date_gmt"), ("post_modified_gmt", "post_modified_gmt")):
        if (p[f_db] or "") != (w[f_wxr] or ""):
            diffs.append((pid, f_db, p[f_db], w[f_wxr]))
    dm, wm = db["meta"].get(pid, {}), w["meta"]
    for k in sorted(set(dm) | set(wm)):
        if k in ("rank_math_internal_links_processed", "_elementor_edit_mode"):
            continue
        if dm.get(k) != wm.get(k):
            diffs.append((pid, k, dm.get(k), wm.get(k)))
json.dump({"items": items}, open(OUT, "w", encoding="utf-8"), ensure_ascii=False)
print(f"WXR items: {len(items)} | live posts/pages in DB: {len(live)} | missing from WXR: {len(missing)} | field differences DB vs WXR: {len(diffs)}")
for d in diffs[:25]:
    print("  DIFF", d[0], db["posts"][d[0]]["post_name"], d[1], repr(d[2])[:90], "| wxr:", repr(d[3])[:90])
for m in missing[:10]:
    print("  MISSING", m, db["posts"][m]["post_name"])
