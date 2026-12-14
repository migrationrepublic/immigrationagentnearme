"""
Extracts the <style> CSS from the design HTML files and scopes every rule under
a wrapper class, so the designs can never leak into the rest of the website.

  python scripts/cms/scope-design-css.py

  subclass.html     -> src/components/website/cms-templates/pv.css     (.tpl-pv)
  visasolution.html -> src/components/website/cms-templates/story.css  (.tpl-story)

- :root, html, body  -> the wrapper itself
- *, a, h2, .x, ...  -> ".tpl-x <selector>"
- @media / @supports -> scoped inside; @keyframes / @font-face untouched
- @import            -> dropped (fonts come from next/font)
- font names         -> CSS variables set by the template (next/font)
"""
import re, sys, pathlib

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / "src/components/website/cms-templates"
FONTS = {"'Inter'": "var(--tpl-font-inter), 'Inter'", "'Montserrat'": "var(--tpl-font-montserrat), 'Montserrat'",
         "'Open Sans'": "var(--tpl-font-opensans), 'Open Sans'", "'Poppins'": "var(--tpl-font-poppins), 'Poppins'"}


def blocks(css):
    """Yields (prelude, body) for each top-level rule; body None for statements."""
    i, n = 0, len(css)
    while i < n:
        j = i
        while j < n and css[j] not in "{;": j += 1
        if j >= n: break
        prelude = css[i:j].strip()
        if css[j] == ";":
            yield prelude, None; i = j + 1; continue
        depth, k = 1, j + 1
        while k < n and depth:
            if css[k] == "{": depth += 1
            elif css[k] == "}": depth -= 1
            k += 1
        yield prelude, css[j + 1:k - 1]
        i = k


def scope_selector(sel, wrap):
    sel = sel.strip()
    if not sel: return sel
    m = re.match(r"^(:root|html|body)\b(.*)$", sel)
    if m:
        rest = m.group(2).strip()
        if rest.startswith(("html", "body")): rest = rest.split(None, 1)[1] if " " in rest else ""
        return (wrap + " " + rest).strip() if rest and not rest.startswith((":", ".", "[")) else wrap + rest
    return f"{wrap} {sel}"


def scope(css, wrap):
    out = []
    for prelude, body in blocks(css):
        if body is None:
            if prelude.startswith("@import") or prelude.startswith("@charset"): continue
            out.append(prelude + ";"); continue
        if prelude.startswith(("@media", "@supports", "@container")):
            out.append(f"{prelude} {{\n{scope(body, wrap)}\n}}")
        elif prelude.startswith("@"):
            out.append(f"{prelude} {{{body}}}")
        else:
            sels = ", ".join(scope_selector(s, wrap) for s in prelude.split(","))
            out.append(f"{sels} {{{body}}}")
    return "\n".join(out)


def build(src, wrap, dest, extra=""):
    html = (ROOT / src).read_text(encoding="utf-8", errors="replace")
    css = "\n".join(re.findall(r"<style[^>]*>(.*?)</style>", html, re.S))
    css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
    css = re.sub(r"@import\s+url\((.*?)\)\s*;", "", css, flags=re.S)
    for k, v in FONTS.items():
        css = css.replace(k, v).replace(k.replace("'", '"'), v)
    scoped = scope(css, wrap)
    scoped = re.sub(r"[ \t]+", " ", scoped)
    scoped = re.sub(r"\n\s*\n+", "\n", scoped)
    header = f"/* GENERATED from {src} by scripts/cms/scope-design-css.py; edit the design there or append overrides below the marker. */\n"
    (OUT / dest).write_text(header + scoped + "\n" + extra, encoding="utf-8", newline="\n")
    print(dest, len(scoped), "chars")


build("subclass.html", ".tpl-pv", "pv.css")
build("visasolution.html", ".tpl-story", "story.css")
