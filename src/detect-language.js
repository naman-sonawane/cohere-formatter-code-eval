/** @typedef {'auto' | 'python' | 'javascript' | 'typescript' | 'html' | 'css' | 'json' | 'sql'} Lang */

const HTML_TAG = /<\/?[a-zA-Z][\w-]*(\s[^>]*)?>/;
const PY_KW =
  /\b(def|class|elif|except|finally|from\s+[A-Za-z_]\w*\s+import|import\s+[A-Za-z_\d,\s]+|async\s+def|if\s+__name__|nonlocal|pass)\b/;
const JS_KW =
  /\b(const|let|var|function|=>|export\s+default|module\.exports|require\()\b/;
const TS_HINT = /\b(interface|type)\s+\w+|\bas\s+(const|assert)\b/;
const CSS_AT = /@(media|import|keyframes|font-face|supports|layer)\b/;
const SQL_KW = /\b(SELECT|INSERT\s+INTO|UPDATE|DELETE\s+FROM|CREATE\s+TABLE|ALTER\s+TABLE|DROP\s+TABLE|FROM|WHERE|JOIN|GROUP\s+BY|ORDER\s+BY|HAVING)\b/i;

/**
 * @param {string} code
 * @param {Lang} override
 * @returns {Exclude<Lang, 'auto'>}
 */
export function detectLanguage(code, override = "auto") {
  if (override !== "auto") return override;

  const t = code.trim();
  if (!t) return "javascript";

  const head = t.slice(0, 1200);
  const lines = head.split("\n");
  const firstLine = lines[0] ?? "";

  if (firstLine.startsWith("#!")) {
    if (/python3?(\s|$)/i.test(firstLine)) return "python";
    if (/node(\s|$)/i.test(firstLine)) return "javascript";
  }

  if (/^\s*\{[\s\S]*\}\s*$/.test(t)) {
    try {
      JSON.parse(t);
      return "json";
    } catch {
      /* ignore */
    }
  }

  if (/\bfrom\s+[A-Za-z_]\w*\s+import\b/.test(head) && !/\bfrom\s+['"][^'"]+['"]\s*;/.test(head))
    return "python";

  if (/<!DOCTYPE/i.test(head) || /<\s*html[\s>]/i.test(head)) return "html";

  if (HTML_TAG.test(head)) {
    const opens = (head.match(/</g) || []).length;
    if (opens >= 2 || /<\s*(script|style|div|span|section|main|body)\b/i.test(head)) return "html";
  }

  if (CSS_AT.test(head) && /\{[\s\S]*\}/.test(head) && !HTML_TAG.test(head)) return "css";

  if (/^[.#][a-zA-Z_-][\w-]*\s*\{/.test(t.trim()) || /^[a-zA-Z*][^{]*\{/.test(t.trim().split("\n")[0] || "")) {
    if (!JS_KW.test(head) && !PY_KW.test(head)) return "css";
  }

  if (TS_HINT.test(head) && !PY_KW.test(head)) return "typescript";

  let pyScore = 0;
  let jsScore = 0;
  let sqlScore = 0;
  if (PY_KW.test(head)) pyScore += 3;
  if (/\b(True|False|None|self|lambda|yield\s+from)\b/.test(head)) pyScore += 2;
  if (/:\s*(\n|\r)/.test(head) && /\b(def|class|if|else|elif|try|except|with|for|while)\b/.test(head)) pyScore += 1;
  if (JS_KW.test(head)) jsScore += 2;
  if (/\b(console\.|document\.|window\.|=>)\b/.test(head)) jsScore += 2;
  if (/;\s*$/.test(firstLine) && /[{}();]/.test(firstLine)) jsScore += 1;

  if (SQL_KW.test(head)) {
    sqlScore += (head.match(new RegExp(SQL_KW.source, 'gi')) || []).length;
  }

  if (sqlScore > pyScore && sqlScore > jsScore) return "sql";
  if (pyScore >= 3 && pyScore > jsScore) return "python";
  if (jsScore >= 2 && jsScore >= pyScore) return "javascript";

  if (PY_KW.test(head)) return "python";
  if (HTML_TAG.test(head)) return "html";
  if (SQL_KW.test(head)) return "sql";

  return "javascript";
}
