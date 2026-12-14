/**
 * Scopes and sanitizes page CSS that arrives with content (WordPress pages
 * imported in "exact" mode carry their own <style>). Browser-safe.
 *
 *  - every rule is prefixed with the page wrapper, so a page's CSS can never
 *    style anything outside that page; :root/html/body become the wrapper;
 *  - @media/@supports are scoped inside; @keyframes/@font-face are kept as-is;
 *  - @import is dropped; url() is kept only for data: URIs and the site's own
 *    images, so CSS cannot call out to other hosts;
 *  - expression()/behavior/javascript: are dropped; "<" is removed so the CSS
 *    can never close its <style> element.
 */

const BAD = /expression\s*\(|behavior\s*:|javascript:|-moz-binding/i;

function cleanDeclarations(body: string, allowUrl: (u: string) => boolean): string {
  return body
    .split(";")
    .filter((d) => {
      if (BAD.test(d)) return false;
      for (const m of d.matchAll(/url\(\s*(['"]?)([^'")]*)\1\s*\)/gi)) if (!allowUrl(m[2].trim())) return false;
      return true;
    })
    .join(";");
}

function blocks(css: string): { prelude: string; body: string | null }[] {
  const out: { prelude: string; body: string | null }[] = [];
  let i = 0;
  const n = css.length;
  while (i < n) {
    let j = i;
    while (j < n && css[j] !== "{" && css[j] !== ";") j++;
    if (j >= n) break;
    const prelude = css.slice(i, j).trim();
    if (css[j] === ";") {
      out.push({ prelude, body: null });
      i = j + 1;
      continue;
    }
    let depth = 1;
    let k = j + 1;
    while (k < n && depth) {
      if (css[k] === "{") depth++;
      else if (css[k] === "}") depth--;
      k++;
    }
    out.push({ prelude, body: css.slice(j + 1, k - 1) });
    i = k;
  }
  return out;
}

function scopeSelector(sel: string, wrap: string): string {
  const s = sel.trim();
  if (!s) return s;
  const m = /^(:root|html|body)\b(.*)$/i.exec(s);
  if (m) {
    let rest = m[2].trim();
    const again = /^(html|body)\b(.*)$/i.exec(rest);
    if (again) rest = again[2].trim();
    if (!rest) return wrap;
    return /^[:.[#]/.test(rest) ? `${wrap}${rest}` : `${wrap} ${rest}`;
  }
  return `${wrap} ${s}`;
}

function scope(css: string, wrap: string, allowUrl: (u: string) => boolean): string {
  const out: string[] = [];
  for (const { prelude, body } of blocks(css)) {
    if (body === null) continue; // @import / @charset / stray statements
    const at = prelude.toLowerCase();
    if (at.startsWith("@media") || at.startsWith("@supports") || at.startsWith("@container")) out.push(`${prelude}{${scope(body, wrap, allowUrl)}}`);
    else if (at.startsWith("@keyframes") || at.startsWith("@-webkit-keyframes")) out.push(`${prelude}{${body}}`);
    else if (at.startsWith("@font-face")) out.push(`${prelude}{${cleanDeclarations(body, allowUrl)}}`);
    else if (at.startsWith("@")) continue; // @page, @layer, … not needed
    else out.push(`${prelude.split(",").map((x) => scopeSelector(x, wrap)).join(",")}{${cleanDeclarations(body, allowUrl)}}`);
  }
  return out.join("\n");
}

/** url() targets a page's CSS may use: data: URIs and the site's own images. */
export function defaultCssUrlAllow(siteOrigins: string[]): (u: string) => boolean {
  return (u) => u.startsWith("data:image/") || u.startsWith("data:font/") || u.startsWith("data:application/font") || u.startsWith("/") || siteOrigins.some((o) => u.startsWith(o));
}

export function scopeCss(css: string, wrap: string, allowUrl: (u: string) => boolean = defaultCssUrlAllow([])): string {
  const clean = css
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/@import\s+(url\([^)]*\)|"[^"]*"|'[^']*')[^;]*;/gi, "") // URLs may contain ";"
    .replace(/</g, "");
  return scope(clean, wrap, allowUrl);
}
