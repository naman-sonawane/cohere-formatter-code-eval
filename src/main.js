import "./style.css";
import { detectLanguage } from "./detect-language.js";
import { analyzeCode } from "./lint.js";

const LANG_OPTIONS = [
  { value: "auto", label: "Auto" },
  { value: "python", label: "Python" },
  { value: "javascript", label: "JS" },
  { value: "typescript", label: "TS" },
  { value: "html", label: "HTML" },
  { value: "css", label: "CSS" },
  { value: "sql", label: "SQL" },
  { value: "json", label: "JSON" },
];

function el(html) {
  const t = document.createElement("template");
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

const root = document.getElementById("app");
root.appendChild(
  el(`
  <div class="flex h-screen flex-col bg-[#fafafa]">
    <header class="flex items-center justify-between border-b border-slate-200 bg-white/80 backdrop-blur-md px-6 py-3 sticky top-0 z-10">
      <div class="flex items-center gap-3">
        <h1 class="text-sm font-light tracking-tight text-slate-900">Check Best Practices for Cohere CODE Eval</h1>
      </div>
      
      <div class="flex items-center gap-4">
        <div class="flex items-center bg-slate-100 rounded-lg px-2 py-1">
          <select id="lang" class="bg-transparent text-xs font-semibold text-slate-600 focus:outline-none cursor-pointer px-1">
            ${LANG_OPTIONS.map((o) => `<option value="${o.value}">${o.label}</option>`).join("")}
          </select>
          <div id="detected" class="text-[10px] font-bold text-indigo-600 px-2 border-l border-slate-200"></div>
        </div>
        <div id="status" class="text-[10px] font-bold uppercase tracking-widest text-slate-400">Ready</div>
      </div>
    </header>

    <main class="flex flex-1 overflow-hidden">
      <section class="flex flex-1 flex-col bg-white overflow-hidden">
        <div class="flex-1 editor-wrapper overflow-hidden relative">
          <div id="lineNumbers" class="line-numbers">1</div>
          <textarea id="input" spellcheck="false" class="flex-1 resize-none bg-[#0f172a] text-slate-100 focus:outline-none scrollbar-hide" placeholder="Paste code here..."></textarea>
        </div>
        <div class="border-t border-slate-100 px-4 py-2 flex justify-between items-center bg-white">
          <span id="wordCount" class="text-[10px] font-bold text-slate-400 uppercase tracking-tight"></span>
          <div id="sources" class="text-[10px] font-bold text-slate-400"></div>
        </div>
      </section>

      <section class="flex w-[380px] flex-col bg-[#fcfcfc] border-l border-slate-200">
        <div class="flex-1 overflow-y-auto p-5 custom-scrollbar">
          <div id="error" class="mb-4 hidden rounded-xl border border-red-100 bg-red-50/50 p-4 text-xs font-medium text-red-700"></div>
          <ul id="issuesList" class="space-y-4">
            <li class="h-full flex flex-col items-center justify-center opacity-40 py-20">
               <svg class="w-12 h-12 mb-4 text-slate-300" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10"></path></svg>
               <span class="text-xs font-semibold text-slate-400 uppercase tracking-widest">No issues detected</span>
            </li>
          </ul>
        </div>
      </section>
    </main>
  </div>
`)
);

const input = /** @type {HTMLTextAreaElement} */ (document.getElementById("input"));
const lineNumbersEl = document.getElementById("lineNumbers");
const langSel = /** @type {HTMLSelectElement} */ (document.getElementById("lang"));
const statusEl = document.getElementById("status");
const errorEl = document.getElementById("error");
const detectedEl = document.getElementById("detected");
const issuesList = document.getElementById("issuesList");
const wordCountEl = document.getElementById("wordCount");
const sourcesEl = document.getElementById("sources");

const SOURCE_LINKS = {
  python: { label: "PEP8", url: "https://peps.python.org/pep-0008/" },
  javascript: { label: "MDN", url: "https://developer.mozilla.org/en-US/docs/Web/JavaScript" },
  typescript: { label: "TS Handbook", url: "https://www.typescriptlang.org/docs/handbook/intro.html" },
  html: { label: "MDN", url: "https://developer.mozilla.org/en-US/docs/Web/HTML" },
  css: { label: "MDN", url: "https://developer.mozilla.org/en-US/docs/Web/CSS" },
  sql: { label: "SQL Guide", url: "https://www.sqlstyle.guide/" },
  json: { label: "JSON.org", url: "https://www.json.org/" }
};

function setError(msg) {
  if (!msg) {
    errorEl.classList.add("hidden");
    errorEl.textContent = "";
    return;
  }
  errorEl.classList.remove("hidden");
  errorEl.textContent = msg;
}

function updateStatsAndLines() {
  const text = input.value;
  const count = text.split(/\r\n|\r|\n/).length;
  wordCountEl.textContent = `${count} Lines`;
  let lineNumbersHtml = "";
  for (let i = 1; i <= count; i++) {
    lineNumbersHtml += `<div>${i}</div>`;
  }
  lineNumbersEl.innerHTML = lineNumbersHtml;
}

function labelFor(lang) {
  const o = LANG_OPTIONS.find((x) => x.value === lang);
  return o ? o.label : lang;
}

function issueStyles(sev) {
  if (sev === "error") return "border-l-4 border-l-red-500 text-red-900 bg-red-50/30";
  if (sev === "warning") return "border-l-4 border-l-amber-500 text-amber-900 bg-amber-50/30";
  return "border-l-4 border-l-indigo-500 text-indigo-900 bg-indigo-50/30";
}

function escapeHtml(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");
}

function showIssues(issues) {
  issuesList.innerHTML = "";
  if (!issues.length) {
    issuesList.innerHTML = `
      <li class="h-full flex flex-col items-center justify-center opacity-40 py-20 animate-in fade-in zoom-in duration-300">
         <svg class="w-12 h-12 mb-4 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>
         <span class="text-xs font-semibold text-slate-400 uppercase tracking-widest">Code is clean</span>
      </li>`;
    return;
  }
  for (const iss of issues) {
    const loc = iss.line != null ? `Line ${iss.line}` : "";
    const styleClass = issueStyles(iss.severity);
    const li = el(`
      <li class="issue-card rounded-xl p-4 ${styleClass}">
        <div class="flex items-center justify-between mb-2">
          <span class="text-[9px] font-bold uppercase tracking-widest opacity-60">${iss.severity}</span>
          <span class="text-[10px] font-bold opacity-40">${loc}</span>
        </div>
        <p class="text-xs font-medium leading-relaxed">${escapeHtml(iss.message)}</p>
        ${iss.docLink ? `<a href="${iss.docLink}" target="_blank" class="mt-3 inline-flex items-center gap-1.5 text-[10px] font-bold text-indigo-600 hover:text-indigo-800 uppercase tracking-tighter transition-colors">Documentation <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"></path></svg></a>` : ""}
      </li>
    `);
    issuesList.appendChild(li);
  }
}

function updateSources(lang) {
  const source = SOURCE_LINKS[lang];
  if (source) {
    sourcesEl.innerHTML = `<a href="${source.url}" target="_blank" class="hover:text-slate-600 transition-colors uppercase tracking-widest">${source.label}</a>`;
  } else {
    sourcesEl.innerHTML = "";
  }
}

let debounceTimer = null;

async function runAnalysis() {
  const raw = input.value;
  const mode = langSel.value;
  const effective = detectLanguage(raw, mode);
  
  detectedEl.textContent = mode === "auto" ? `Auto: ${labelFor(effective)}` : "";
  updateSources(effective);

  setError("");
  if (!raw.trim()) {
    issuesList.innerHTML = `
      <li class="h-full flex flex-col items-center justify-center opacity-40 py-20">
         <svg class="w-12 h-12 mb-4 text-slate-300" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10"></path></svg>
         <span class="text-xs font-semibold text-slate-400 uppercase tracking-widest">No issues detected</span>
      </li>`;
    statusEl.textContent = "Ready";
    return;
  }

  statusEl.textContent = "Analyzing";

  try {
    const issues = await analyzeCode(raw, effective);
    showIssues(issues);
    statusEl.textContent = "Sync";
  } catch (e) {
    statusEl.textContent = "Error";
    setError(e.message || String(e));
  }
}

function scheduleAnalysis() {
  clearTimeout(debounceTimer);
  statusEl.textContent = "Wait";
  debounceTimer = setTimeout(runAnalysis, 600);
}

input.addEventListener("input", () => {
  updateStatsAndLines();
  scheduleAnalysis();
});

input.addEventListener("scroll", () => {
  lineNumbersEl.scrollTop = input.scrollTop;
});

langSel.addEventListener("change", runAnalysis);
updateStatsAndLines();
scheduleAnalysis();
