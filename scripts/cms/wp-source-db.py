"""
Read-only: extracts the WordPress source of truth from the phpMyAdmin dump.
  python -I scripts/cms/wp-source-db.py <dump.sql> <out.json>
Keeps posts (all fields except content), every rank_math_* meta + _thumbnail_id,
and the options Rank Math and permalinks depend on. Writes only <out.json>.
"""
import json, re, sys

DUMP, OUT = sys.argv[1], sys.argv[2]
PREFIX = "wp_1x65qyvz9m_"
POST_COLS = ["ID", "post_author", "post_date", "post_date_gmt", "post_content", "post_title", "post_excerpt", "post_status", "comment_status", "ping_status", "post_password", "post_name", "to_ping", "pinged", "post_modified", "post_modified_gmt", "post_content_filtered", "post_parent", "guid", "menu_order", "post_type", "post_mime_type", "comment_count"]
FIELD = re.compile(r"'((?:[^'\\]|\\.)*)'|(NULL)|(-?\d+(?:\.\d+)?)", re.S)
ESC = {"0": "\0", "n": "\n", "r": "\r", "t": "\t", "Z": "\x1a", "b": "\b"}


def unesc(s):
    return re.sub(r"\\(.)", lambda m: ESC.get(m.group(1), m.group(1)), s, flags=re.S)


def fields(tup):
    out = []
    for m in FIELD.finditer(tup):
        if m.group(1) is not None:
            out.append(unesc(m.group(1)))
        elif m.group(2):
            out.append(None)
        else:
            out.append(m.group(3))
    return out


# Only settings: never tokens (rank_math_google_oauth_tokens, rank_math_connect_data, …).
KEEP_OPTIONS = re.compile(r"^(rank-math-options-(general|titles|sitemap)|rank_math_modules|rank_math_known_post_types|rank_math_version|rank_math_pro_version|blogname|blogdescription|siteurl|home|permalink_structure|show_on_front|page_on_front|page_for_posts|date_format|time_format|timezone_string|gmt_offset|WPLANG)$")
EXPECT = {"posts": len(POST_COLS), "postmeta": 4, "options": 4}
posts, meta, options, content = {}, {}, {}, {}
skipped = 0
table, buf = None, ""
with open(DUMP, encoding="utf-8") as f:
    for line in f:
        if line.startswith("INSERT INTO `"):
            name = line.split("`")[1]
            t = name[len(PREFIX):] if name.startswith(PREFIX) else None
            table = t if t in EXPECT else None
            buf = ""
            continue
        if table is None:
            continue
        if not buf and not line.startswith("("):
            continue
        buf += line
        s = buf.rstrip()
        if not (s.endswith("),") or s.endswith(");")):
            continue
        vals = fields(s[1:-2])
        if len(vals) != EXPECT[table]:
            if len(buf) > 50_000_000:
                skipped += 1
                buf = ""
            continue  # value holds a raw newline: keep reading
        buf = ""
        if table == "posts":
            row = dict(zip(POST_COLS, vals))
            body = row.pop("post_content") or ""
            row.pop("post_content_filtered", None)
            row["content_length"] = len(body)
            if row["post_type"] in ("post", "page") and row["post_status"] == "publish":
                content[row["ID"]] = body
            posts[row["ID"]] = row
        elif table == "postmeta":
            _, pid, key, val = vals
            if key and (key.startswith("rank_math") or key in ("_thumbnail_id", "_wp_page_template", "_elementor_edit_mode")):
                meta.setdefault(pid, {}).setdefault(key, []).append(val)
        elif table == "options":
            _, name, val, _a = vals
            if KEEP_OPTIONS.match(name or ""):
                options[name] = val
        if s.endswith(");"):
            table = None

json.dump({"source": DUMP, "posts": posts, "meta": meta, "options": options}, open(OUT, "w", encoding="utf-8"), ensure_ascii=False)
json.dump(content, open(OUT.replace(".json", "-content.json"), "w", encoding="utf-8"), ensure_ascii=False)
types = {}
for p in posts.values():
    k = (p["post_type"], p["post_status"])
    types[k] = types.get(k, 0) + 1
print("posts:", len(posts), "| with rank_math meta:", sum(1 for m in meta.values() if any(x.startswith("rank_math") for x in m)), "| options kept:", len(options), "| unparsed tuples:", skipped)
for k in sorted(types, key=lambda k: -types[k])[:14]:
    print("  ", k, types[k])
