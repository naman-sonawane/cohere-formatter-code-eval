/** @typedef {import('./detect-language.js').Lang} Lang */

/**
 * @typedef {{ line?: number; col?: number; message: string; severity: 'error' | 'warning' | 'info' }} Issue
 */

let pyodideLite = null;

async function loadPyodideLite() {
  if (pyodideLite) return pyodideLite;
  const { loadPyodide } = await import(
    /* webpackIgnore: true */ "https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide.mjs"
  );
  pyodideLite = await loadPyodide({
    indexURL: "https://cdn.jsdelivr.net/pyodide/v0.26.4/full/",
  });
  return pyodideLite;
}

/**
 * @param {string} code
 * @returns {Issue[]}
 */
function lintJson(code) {
  const t = code.trim();
  if (!t) return [];
  try {
    JSON.parse(t);
    return [];
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return [{ severity: "error", message: `JSON: ${msg}` }];
  }
}

/**
 * @param {string} code
 * @returns {Promise<Issue[]>}
 */
async function lintJavaScript(code) {
  if (!code.trim()) return [];
  const acorn = await import("acorn");
  /** @type {Issue[]} */
  const issues = [];
  try {
    acorn.parse(code, {
      ecmaVersion: "latest",
      sourceType: "module",
      locations: true,
    });
  } catch (e) {
    const err = /** @type {Error & { loc?: { line: number; column: number } }} */ (e);
    const line = err.loc?.line;
    const col = err.loc ? err.loc.column + 1 : undefined;
    issues.push({
      severity: "error",
      line,
      col,
      message: err.message || "Syntax error",
    });
  }

  const lines = code.split("\n");
  lines.forEach((line, i) => {
    const n = i + 1;
    if (/\beval\s*\(/.test(line)) {
      issues.push({ severity: "warning", line: n, message: "Avoid eval() — security and optimization risk." });
    }
    if (/\bdebugger\s*;?/.test(line)) {
      issues.push({ severity: "warning", line: n, message: "debugger statement — remove before production." });
    }
  });

  return issues;
}

/**
 * @param {string} code
 * @returns {Promise<Issue[]>}
 */
async function lintTypeScript(code) {
  if (!code.trim()) return [];
  const ts = await import("typescript");
  /** @type {Issue[]} */
  const issues = [];
  const result = ts.transpileModule(code, {
    reportDiagnostics: true,
    compilerOptions: {
      noEmit: true,
      target: ts.ScriptTarget.ESNext,
      module: ts.ModuleKind.ESNext,
      strict: true,
    },
    fileName: "snippet.ts",
  });
  if (result.diagnostics?.length) {
    for (const d of result.diagnostics) {
      const msg = ts.flattenDiagnosticMessageText(d.messageText, "\n");
      if (d.file && d.start !== undefined) {
        const pos = d.file.getLineAndCharacterOfPosition(d.start);
        issues.push({
          severity: "error",
          line: pos.line + 1,
          col: pos.character + 1,
          message: msg,
        });
      } else {
        issues.push({ severity: "error", message: msg });
      }
    }
  }
  return issues;
}

/**
 * @param {string} code
 * @returns {Promise<Issue[]>}
 */
async function lintCss(code) {
  if (!code.trim()) return [];
  const postcss = (await import("postcss")).default;
  /** @type {Issue[]} */
  const issues = [];
  try {
    const root = postcss.parse(code);
    let important = 0;
    root.walkDecls((decl) => {
      if (decl.important) important += 1;
    });
    root.walkRules((rule) => {
      if (!rule.nodes || rule.nodes.length === 0) {
        const start = rule.source?.start;
        issues.push({
          severity: "warning",
          line: start?.line,
          col: start?.column,
          message: "Empty rule block — remove or fill in.",
        });
      }
    });
    if (important > 5) {
      issues.push({
        severity: "info",
        message: `Many !important declarations (${important}) — hard to override and maintain.`,
      });
    }
  } catch (e) {
    const err = /** @type {Error & { line?: number; column?: number }} */ (e);
    issues.push({
      severity: "error",
      line: err.line,
      col: err.column,
      message: err.message || "CSS parse error",
    });
  }
  return issues;
}

/**
 * @param {string} code
 * @returns {Issue[]}
 */
function lintHtmlSyntax(code) {
  if (!code.trim()) return [];
  /** @type {Issue[]} */
  const issues = [];
  const doc = new DOMParser().parseFromString(code, "text/html");
  const pe = doc.querySelector("parsererror");
  if (pe?.textContent?.trim()) {
    issues.push({ severity: "error", message: pe.textContent.trim() });
  }
  return issues;
}

/**
 * @param {string} code
 * @returns {Issue[]}
 */
function lintHtmlRules(code) {
  if (!code.trim()) return [];
  /** @type {Issue[]} */
  const issues = [];
  const doc = new DOMParser().parseFromString(code, "text/html");

  // Check for mismatched/unclosed tags using regex (DOMParser auto-fixes them)
  const tagRegex = /<\/?([a-zA-Z1-6]+)(?:\s+[^>]*)?>/g;
  const selfClosing = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
  const stack = [];
  let match;
  const lines = code.split('\n');

  while ((match = tagRegex.exec(code)) !== null) {
    const tagName = match[1].toLowerCase();
    const isClosing = match[0].startsWith('</');
    const index = match.index;
    const lineNo = code.substring(0, index).split('\n').length;

    if (selfClosing.has(tagName)) continue;

    if (isClosing) {
      if (stack.length === 0) {
        issues.push({ severity: "error", line: lineNo, message: `Unexpected closing tag </${tagName}> without matching opening tag.` });
      } else {
        const last = stack.pop();
        if (last.name !== tagName) {
          issues.push({ severity: "error", line: lineNo, message: `Mismatched closing tag </${tagName}>. Expected </${last.name}> to match <${last.name}> on line ${last.line}.` });
        }
      }
    } else {
      stack.push({ name: tagName, line: lineNo });
    }
  }

  while (stack.length > 0) {
    const unclosed = stack.pop();
    issues.push({ severity: "error", line: unclosed.line, message: `Unclosed tag <${unclosed.name}>. Missing matching </${unclosed.name}>.` });
  }

  const ids = new Map();
  doc.querySelectorAll("[id]").forEach((el) => {
    const id = el.id;
    if (!id) return;
    ids.set(id, (ids.get(id) || 0) + 1);
  });
  for (const [id, count] of ids) {
    if (count > 1) {
      issues.push({ severity: "error", message: `Duplicate id "${id}" (${count} times).` });
    }
  }

  doc.querySelectorAll("img").forEach((img, idx) => {
    if (!img.hasAttribute("alt")) {
      issues.push({
        severity: "warning",
        message: `<img> without alt (image ${idx + 1}) — add alt="" for decorative images.`,
        docLink: "https://developer.mozilla.org/en-US/docs/Web/HTML/Element/img#alt"
      });
    }
  });

  doc.querySelectorAll("a").forEach((a, idx) => {
    const href = a.getAttribute("href");
    if (href === null || href === "") {
      issues.push({
        severity: "warning",
        message: `Link without href (anchor ${idx + 1}).`,
        docLink: "https://developer.mozilla.org/en-US/docs/Web/HTML/Element/a#href"
      });
    }
  });

  const htmlEl = doc.documentElement;
  if (htmlEl && !htmlEl.getAttribute("lang")) {
    issues.push({ severity: "info", message: "Add lang on <html> (e.g. lang=\"en\") for accessibility and SEO.", docLink: "https://developer.mozilla.org/en-US/docs/Web/HTML/Global_attributes/lang" });
  }
  if (!doc.querySelector('meta[name="viewport"]')) {
    issues.push({ severity: "info", message: "Consider a viewport meta tag for responsive layouts.", docLink: "https://developer.mozilla.org/en-US/docs/Web/HTML/Viewport_meta_tag" });
  }
  doc.querySelectorAll("script").forEach((script) => {
    const js = script.textContent;
    if (js && js.trim()) {
      // Find starting line of script content
      const before = code.substring(0, code.indexOf(js));
      const startLine = before.split('\n').length;
      lintJavaScript(js).then(jsIssues => {
        jsIssues.forEach(iss => {
          issues.push({ ...iss, line: (iss.line || 1) + startLine - 1, message: `[JS] ${iss.message}` });
        });
      });
      // Also check braces for the JS block
      checkBraces(js).forEach(iss => {
        issues.push({ ...iss, line: (iss.line || 1) + startLine - 1, message: `[JS] ${iss.message}` });
      });
    }
  });

  doc.querySelectorAll("style").forEach((style) => {
    const css = style.textContent;
    if (css && css.trim()) {
      const before = code.substring(0, code.indexOf(css));
      const startLine = before.split('\n').length;
      lintCss(css).then(cssIssues => {
        cssIssues.forEach(iss => {
          issues.push({ ...iss, line: (iss.line || 1) + startLine - 1, message: `[CSS] ${iss.message}` });
        });
      });
      // CSS also follows brace matching
      checkBraces(css).forEach(iss => {
        issues.push({ ...iss, line: (iss.line || 1) + startLine - 1, message: `[CSS] ${iss.message}` });
      });
    }
  });

  return issues;
}

/**
 * @param {string} code
 * @returns {Promise<Issue[]>}
 */
async function lintPython(code) {
  if (!code.trim()) return [];
  const pyodide = await loadPyodideLite();
  pyodide.globals.set("src", code);
  const raw = await pyodide.runPythonAsync(`
import ast, json
try:
    ast.parse(src)
    _out = json.dumps({"ok": True})
except SyntaxError as e:
    _out = json.dumps({"ok": False, "line": e.lineno, "offset": e.offset, "msg": str(e)})
_out
`);
  const parsed = JSON.parse(typeof raw === "string" ? raw : String(raw));
  /** @type {Issue[]} */
  const issues = [];
  if (!parsed.ok) {
    issues.push({
      severity: "error",
      line: parsed.line,
      col: parsed.offset,
      message: parsed.msg || "Python syntax error",
    });
    return issues;
  }

  const pr = await pyodide.runPythonAsync(`
import ast, json
issues = []
tree = ast.parse(src)
for node in ast.walk(tree):
    if isinstance(node, ast.ImportFrom) and any(a.name == '*' for a in (node.names or [])):
        issues.append({"severity": "warning", "line": node.lineno, "message": "import * — prefer explicit imports (PEP 8).", "docLink": "https://peps.python.org/pep-0008/#imports"})
    if isinstance(node, ast.ExceptHandler) and node.type is None:
        issues.append({"severity": "warning", "line": node.lineno, "message": "Bare except — catch specific exceptions (PEP 8).", "docLink": "https://peps.python.org/pep-0008/#programming-recommendations"})
json.dumps(issues)
`);
  const extra = JSON.parse(pr);
  for (const x of extra) {
    issues.push({
      severity: x.severity || "warning",
      line: x.line,
      message: x.message,
      docLink: x.docLink,
    });
  }

  const lines = code.split("\n");
  lines.forEach((line, i) => {
    const n = i + 1;
    // PEP 8: Limit all lines to a maximum of 79 characters.
    if (line.length > 79) {
      issues.push({
        severity: "info",
        line: n,
        message: `Line too long (${line.length} > 79 characters) — PEP 8 recommends 79 max.`,
        docLink: "https://peps.python.org/pep-0008/#maximum-line-length"
      });
    }

    // PEP 8: Use 4 spaces per indentation level.
    const indentMatch = line.match(/^(\s+)/);
    if (indentMatch) {
      const indent = indentMatch[1];
      if (indent.length % 4 !== 0 || indent.includes('\t')) {
        issues.push({
          severity: "warning",
          line: n,
          message: "Indentation should be exactly 4 spaces (no tabs) — PEP 8.",
          docLink: "https://peps.python.org/pep-0008/#indentation"
        });
      }
    }

    if (/^\s*except\s*:/.test(line)) {
      issues.push({ severity: "warning", line: n, message: "Bare except — prefer `except Exception:` or specific types." });
    }
    if (/\bimport\s+\*\s*$/.test(line.trim())) {
      issues.push({ severity: "warning", line: n, message: "import * can pollute namespace — import names explicitly." });
    }
  });

  return issues;
}

/**
 * @param {string} code
 * @returns {Issue[]}
 */
function lintSql(code) {
  if (!code.trim()) return [];
  /** @type {Issue[]} */
  const issues = [];
  const lines = code.split("\n");

  lines.forEach((line, i) => {
    const n = i + 1;
    // Check for lowercase keywords. Simon Holywell: uppercase keywords.
    const lowerKwMatches = line.match(/\b(select|insert|update|delete|create|drop|alter|from|where|join)\b/g);
    if (lowerKwMatches) {
      issues.push({ 
        severity: "warning", 
        line: n, 
        message: `Keyword '${lowerKwMatches[0]}' should be uppercase.`,
        docLink: "https://www.sqlstyle.guide/#reserved-words"
      });
    }

    // Check for SELECT *
    if (/\bSELECT\s+\*/i.test(line)) {
      issues.push({
        severity: "warning",
        line: n,
        message: "Avoid using SELECT *; explicitly define the columns you need.",
        docLink: "https://www.sqlstyle.guide/#select"
      });
    }
  });

  return issues;
}

/**
 * @param {string} code
 * @param {'javascript' | 'typescript' | 'css'} lang
 * @returns {Issue[]}
 */
function extraPractices(code, lang) {
  /** @type {Issue[]} */
  const issues = [];
  const lines = code.split("\n");
  if (lang === "javascript" || lang === "typescript") {
    lines.forEach((line, i) => {
      const n = i + 1;
      if (/\bvar\s+/.test(line)) {
        issues.push({ severity: "info", line: n, message: "Prefer let or const over var.", docLink: "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Statements/let" });
      }
      if (/\s==\s[^=]/.test(line) && !/\s===\s/.test(line) && !/==\s*=/.test(line)) {
        if (/\/\/.*\s==\s/.test(line)) return;
        issues.push({ severity: "info", line: n, message: "Consider === for strict equality (avoid ==).", docLink: "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Strict_equality" });
      }
    });
  }
  if (lang === "css") {
    lines.forEach((line, i) => {
      if (/^\s*\*\s*\{/.test(line)) {
        issues.push({ severity: "info", line: i + 1, message: "Universal selector * — scope or simplify if performance matters.", docLink: "https://developer.mozilla.org/en-US/docs/Web/CSS/Universal_selectors" });
      }
    });
  }
  return issues;
}

/**
 * @param {string} code
 * @returns {Issue[]}
 */
function checkBraces(code) {
  const stack = [];
  const issues = [];
  const pairs = { '}': '{', ')': '(', ']': '[' };
  const lines = code.split('\n');

  for (let l = 0; l < lines.length; l++) {
    const line = lines[l];
    for (let c = 0; c < line.length; c++) {
      const char = line[c];
      if (char === '{' || char === '(' || char === '[') {
        stack.push({ char, line: l + 1, col: c + 1 });
      } else if (char === '}' || char === ')' || char === ']') {
        if (stack.length === 0) {
          issues.push({ 
            severity: "error", 
            line: l + 1, 
            col: c + 1, 
            message: `Unexpected closing '${char}' without matching opening.` 
          });
        } else {
          const last = stack.pop();
          if (last.char !== pairs[char]) {
            issues.push({ 
              severity: "error", 
              line: l + 1, 
              col: c + 1, 
              message: `Mismatched closing '${char}'. Expected '${Object.keys(pairs).find(key => pairs[key] === last.char)}' to match '${last.char}' on line ${last.line}.` 
            });
          }
        }
      }
    }
  }

  while (stack.length > 0) {
    const unclosed = stack.pop();
    issues.push({ 
      severity: "error", 
      line: unclosed.line, 
      col: unclosed.col, 
      message: `Unclosed '${unclosed.char}'. Missing matching '${Object.keys(pairs).find(key => pairs[key] === unclosed.char)}'.` 
    });
  }

  return issues;
}

/**
 * @param {string} code
 * @param {Exclude<import('./detect-language.js').Lang, 'auto'>} lang
 * @returns {Promise<Issue[]>}
 */
export async function analyzeCode(code, lang) {
  if (!code.trim()) return [];

  /** @type {Issue[]} */
  let baseIssues = [];

  switch (lang) {
    case "json":
      baseIssues = lintJson(code);
      break;
    case "sql":
      baseIssues = lintSql(code);
      break;
    case "javascript": {
      const base = await lintJavaScript(code);
      baseIssues = [...base, ...extraPractices(code, "javascript")];
      break;
    }
    case "typescript": {
      const base = await lintTypeScript(code);
      baseIssues = [...base, ...extraPractices(code, "typescript")];
      break;
    }
    case "css": {
      const base = await lintCss(code);
      baseIssues = [...base, ...extraPractices(code, "css")];
      break;
    }
    case "html":
      baseIssues = [...lintHtmlSyntax(code), ...lintHtmlRules(code)];
      break;
    case "python":
      baseIssues = await lintPython(code);
      break;
    default:
      baseIssues = [];
  }

  // Bracket matching is a universal best practice/syntax check
  if (lang !== 'html') {
    const braceIssues = checkBraces(code);
    return [...baseIssues, ...braceIssues];
  }
  
  return baseIssues;
}
