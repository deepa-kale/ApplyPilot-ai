/* ============================================================
   ApplyPilot AI — script.js
   All application logic: data layer, AI heuristics engine,
   rendering, and event wiring. No external dependencies —
   runs entirely client-side, data persisted via localStorage.
   ============================================================ */
(function(){
"use strict";

/* ============================================================
   Constants
   ============================================================ */
const STORAGE_KEY = "applypilot_applications_v1";
const RESUME_STORAGE_KEY = "applypilot_resumes_v1";
const THEME_KEY = "applypilot_theme_v1";

const STATUSES = [
  "Wishlist","Applied","Online Assessment","Recruiter Screen",
  "Interview","Final Round","Offer","Rejected","Withdrawn"
];

const STATUS_META = {
  "Wishlist":          { color:"var(--ink-300)",  bg:"var(--ink-700)" },
  "Applied":           { color:"var(--violet)",   bg:"var(--violet-dim)" },
  "Online Assessment": { color:"var(--gold)",      bg:"var(--gold-dim)" },
  "Recruiter Screen":  { color:"var(--sky)",       bg:"var(--sky-dim)" },
  "Interview":         { color:"var(--signal)",    bg:"var(--signal-dim)" },
  "Final Round":       { color:"#ff9a3d",          bg:"#ff9a3d22" },
  "Offer":             { color:"var(--teal)",      bg:"var(--teal-dim)" },
  "Rejected":          { color:"var(--rose)",      bg:"var(--rose-dim)" },
  "Withdrawn":         { color:"var(--ink-400)",   bg:"var(--ink-700)" }
};

const ACTIVE_STATUSES = ["Wishlist","Applied","Online Assessment","Recruiter Screen","Interview","Final Round"];
const INTERVIEW_STATUSES = ["Online Assessment","Recruiter Screen","Interview","Final Round"];

function uid(){ return 'app_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2,8); }

/* ============================================================
   Data layer
   ============================================================ */
function loadApps(){
  try{
    const raw = localStorage.getItem(STORAGE_KEY);
    if(!raw) return seedData();
    const parsed = JSON.parse(raw);
    if(!Array.isArray(parsed)) return [];
    return parsed;
  }catch(e){
    console.error("Failed to load applications", e);
    return [];
  }
}

function saveApps(){
  try{
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.apps));
  }catch(e){
    console.error("Failed to save applications", e);
    showToast("Couldn't save — storage may be full.", "error");
  }
}

/* ============================================================
   Resume data layer
   Each resume entry: { id, name, type, filename, ext, uploadDate, fileData }
   fileData is base64 (data URI) of the uploaded file. This is
   stored in its own key so the main apps list stays lean.
   Practical limit: localStorage is ~5-10MB per origin. A typical
   PDF resume is 100-300KB raw → ~135-400KB base64. We cap
   individual files at 3MB (base64) and warn if total > 8MB.
   ============================================================ */
function loadResumes(){
  try{
    const raw = localStorage.getItem(RESUME_STORAGE_KEY);
    if(!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  }catch(e){
    console.error("Failed to load resumes", e);
    return [];
  }
}
function saveResumes(){
  try{
    localStorage.setItem(RESUME_STORAGE_KEY, JSON.stringify(state.resumes));
  }catch(e){
    console.error("Failed to save resumes", e);
    if(e.name === "QuotaExceededError"){
      showToast("Storage full — delete an old resume file before adding a new one.", "error");
    } else {
      showToast("Couldn't save resume — storage error.", "error");
    }
  }
}

function seedData(){
  const today = new Date();
  const daysAgo = (n)=>{ const d = new Date(today); d.setDate(d.getDate()-n); return d.toISOString().slice(0,10); };
  return [
    {
      id: uid(), company:"Atlassian", title:"Software Engineer, New Grad",
      link:"https://www.atlassian.com/careers", dateApplied: daysAgo(18),
      location:"Austin, TX", status:"Interview",
      notes:"Referred by TTU alum on LinkedIn. First-round behavioral done, waiting on technical loop scheduling.",
      resume:"Software Engineer Resume",
      description:"",
      ai:{
        summary:"Atlassian is hiring a New Grad Software Engineer to join a product team building collaboration tools used by millions of teams. The role involves shipping full-stack features, writing tests, and participating in code review within an agile team.",
        required:["Java","Data Structures & Algorithms","Git","REST APIs","SQL"],
        preferred:["React","Kubernetes","CI/CD","Distributed Systems"],
        resumeRec:"Software Engineer Resume",
        resumeWhy:"Posting emphasizes core CS fundamentals and backend systems work over pure data tooling."
      }
    },
    {
      id: uid(), company:"Capital One", title:"Data Analyst, Technology Development Program",
      link:"https://www.capitalonecareers.com", dateApplied: daysAgo(9),
      location:"Plano, TX", status:"Online Assessment",
      notes:"HackerRank SQL + Python assessment due in 5 days.",
      resume:"Data Science/Analytics Resume",
      description:"",
      ai:{
        summary:"Capital One's Technology Development Program for Data Analysts focuses on using SQL, Python, and visualization tools to extract insights that drive product and risk decisions across the bank's technology org.",
        required:["SQL","Python","Statistics","Data Visualization"],
        preferred:["Tableau","A/B Testing","Cloud Platforms (AWS)"],
        resumeRec:"Data Science/Analytics Resume",
        resumeWhy:"Posting is centered on analytics, statistics, and reporting rather than software architecture."
      }
    },
    {
      id: uid(), company:"Dell Technologies", title:"Frontend Engineer Intern",
      link:"https://jobs.dell.com", dateApplied: daysAgo(31),
      location:"Round Rock, TX", status:"Rejected",
      notes:"Got the auto-reject email after 3 weeks of silence.",
      resume:"Software Developer Resume",
      description:"",
      ai:null
    }
  ];
}

const state = {
  apps: [],
  resumes: [],
  view: "dashboard",
  search:"",
  statusFilter:"all",
  sort:"date-desc",
  editingId:null,
  deleteTargetId:null,
  resumeDeleteTargetId:null,
  resumeRenameTargetId:null,
  pendingUploadFiles:[]
};

/* ============================================================
   AI Engine (heuristic, offline simulation)
   Runs entirely in the browser — no network call, no API key,
   fully deterministic. Parses pasted job description text to
   pull out company, title, location, a summary, required vs.
   preferred skills, and a resume recommendation.
   ============================================================ */
const SKILL_LEXICON = {
  "javascript":1,"typescript":1,"react":1,"vue":1,"angular":1,"node.js":1,"node":1,
  "html":1,"css":1,"next.js":1,"redux":1,"tailwind":1,"webpack":1,
  "java":1,"c++":1,"c#":1,".net":1,"go":1,"golang":1,"rust":1,"kotlin":1,"swift":1,
  "python":1,"sql":1,"r programming":1,"scala":1,
  "data structures":1,"algorithms":1,"data structures & algorithms":1,
  "git":1,"rest apis":1,"rest":1,"graphql":1,"microservices":1,"distributed systems":1,
  "docker":1,"kubernetes":1,"ci/cd":1,"jenkins":1,"terraform":1,
  "aws":1,"azure":1,"gcp":1,"cloud":1,
  "machine learning":1,"deep learning":1,"tensorflow":1,"pytorch":1,"scikit-learn":1,"nlp":1,
  "pandas":1,"numpy":1,"statistics":1,"a/b testing":1,"data visualization":1,"tableau":1,"power bi":1,
  "excel":1,"etl":1,"data pipelines":1,"big data":1,"spark":1,"hadoop":1,
  "agile":1,"scrum":1,"unit testing":1,"testing":1,"debugging":1,"object-oriented design":1,
  "system design":1,"linux":1,"api design":1,"database design":1,"nosql":1,"mongodb":1,"postgresql":1,"mysql":1
};

const REQUIRED_MARKERS = ["required","must have","minimum qualifications","you have","requirements","need to have","basic qualifications"];
const PREFERRED_MARKERS = ["preferred","nice to have","bonus","plus","ideally","desired qualifications","a plus if"];

// Escapes regex special characters so multi-word/punctuated skill keys (e.g. "c++", "ci/cd")
// can be safely dropped into a RegExp.
function escapeRegex(str){
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Matches each lexicon entry as a whole word/phrase rather than a raw substring, so
// "java" doesn't false-positive inside "javascript" and "go" doesn't match inside "ongoing".
function extractSkillsFromText(text){
  const lower = text.toLowerCase();
  const found = new Set();
  Object.keys(SKILL_LEXICON).forEach(skill=>{
    const escaped = escapeRegex(skill);
    // Word-boundary on the outer edges; \b doesn't work well with leading/trailing punctuation
    // like "c++" or "ci/cd", so we use a manual boundary check instead of relying on \b alone.
    const pattern = new RegExp("(^|[^a-z0-9+#.])" + escaped + "($|[^a-z0-9+#.])", "i");
    if(pattern.test(" " + lower + " ")) found.add(skill);
  });
  // Suppress redundant shorter matches that are wholly contained in a longer match already
  // found (e.g. once "rest apis" matches, drop the separately-matched bare "rest" — both are
  // valid lexicon entries but showing both for the same mention reads as duplicated noise).
  const all = Array.from(found);
  const deduped = all.filter(skill=>{
    return !all.some(other=>other!==skill && other.length>skill.length && other.includes(skill));
  });
  return deduped;
}

function splitRequiredPreferred(text){
  const lower = text.toLowerCase();
  let splitIdx = -1;
  for(const marker of PREFERRED_MARKERS){
    const idx = lower.indexOf(marker);
    if(idx !== -1 && (splitIdx === -1 || idx < splitIdx)) splitIdx = idx;
  }
  let requiredText = text, preferredText = "";
  if(splitIdx !== -1){
    requiredText = text.slice(0, splitIdx);
    preferredText = text.slice(splitIdx);
  }
  const requiredSkills = extractSkillsFromText(requiredText);
  let preferredSkills = preferredText ? extractSkillsFromText(preferredText) : [];
  preferredSkills = preferredSkills.filter(s=>!requiredSkills.includes(s));

  if(splitIdx === -1){
    const all = extractSkillsFromText(text);
    const cut = Math.max(1, Math.ceil(all.length * 0.65));
    return { required: all.slice(0, cut), preferred: all.slice(cut) };
  }
  return { required: requiredSkills, preferred: preferredSkills };
}

function titleCaseSkill(s){
  const map = {"sql":"SQL","html":"HTML","css":"CSS","aws":"AWS","gcp":"GCP","api design":"API Design",
    "rest apis":"REST APIs","rest":"REST","graphql":"GraphQL","ci/cd":"CI/CD","nlp":"NLP","etl":"ETL",
    "nosql":"NoSQL","a/b testing":"A/B Testing",".net":".NET","node.js":"Node.js","next.js":"Next.js",
    "c++":"C++","c#":"C#","r programming":"R","go":"Go","power bi":"Power BI"};
  if(map[s]) return map[s];
  return s.replace(/\b\w/g, c=>c.toUpperCase());
}

function generateSummary(text, title, company){
  const clean = text.replace(/\s+/g," ").trim();
  if(!clean){
    return `${title || "This role"} at ${company || "this company"} — paste the full job description to generate an AI summary.`;
  }
  const sentences = clean.split(/(?<=[.!?])\s+/).filter(s=>s.length > 25);
  const picked = sentences.slice(0, 3).join(" ");
  const trimmed = picked.length > 420 ? picked.slice(0,417) + "…" : picked;
  return trimmed || clean.slice(0,300);
}

function suggestResume(requiredSkills, preferredSkills, title){
  const all = [...requiredSkills, ...preferredSkills].map(s=>s.toLowerCase());
  const titleLower = (title||"").toLowerCase();

  const dsSignals = ["python","sql","r programming","statistics","machine learning","pandas","numpy","tableau","power bi","data visualization","a/b testing","etl","big data","spark","scikit-learn","deep learning","nlp"];
  const seSignals = ["data structures","algorithms","system design","distributed systems","microservices","object-oriented design","c++","java","go","rust","kubernetes"];
  const sdSignals = ["javascript","typescript","react","vue","angular","html","css","node","rest","api design","frontend","full stack","full-stack"];

  let dsScore = all.filter(s=>dsSignals.includes(s)).length;
  let seScore = all.filter(s=>seSignals.includes(s)).length;
  let sdScore = all.filter(s=>sdSignals.includes(s)).length;

  if(/data scien|data analy|analytics|machine learning|\bml\b/.test(titleLower)) dsScore += 3;
  if(/frontend|front-end|front end|web developer/.test(titleLower)) sdScore += 3;
  if(/software engineer|backend|back-end|systems engineer/.test(titleLower)) seScore += 2;
  if(/software developer|developer\b/.test(titleLower)) sdScore += 2;

  const scores = [
    { key:"Software Engineer Resume", score:seScore, why:"The posting leans on core CS fundamentals, system design, or backend/distributed systems work." },
    { key:"Software Developer Resume", score:sdScore, why:"The posting emphasizes web technologies, full-stack development, or application-level engineering." },
    { key:"Data Science/Analytics Resume", score:dsScore, why:"The posting centers on data analysis, statistics, or machine learning tooling." }
  ];
  scores.sort((a,b)=>b.score-a.score);
  if(scores[0].score === 0){
    return { key:"Software Engineer Resume", why:"No strong signal detected yet — defaulting to your general Software Engineer resume. Add more detail to the job description for a sharper recommendation." };
  }
  return { key: scores[0].key, why: scores[0].why };
}

function runAIAnalysis(description, title, company){
  const { required, preferred } = splitRequiredPreferred(description);
  const requiredTitled = required.map(titleCaseSkill);
  const preferredTitled = preferred.map(titleCaseSkill);
  const summary = generateSummary(description, title, company);
  const rec = suggestResume(required, preferred, title);
  return {
    summary,
    required: requiredTitled.length ? requiredTitled : ["No required skills detected — try pasting more of the listing"],
    preferred: preferredTitled.length ? preferredTitled : ["None explicitly listed"],
    resumeRec: rec.key,
    resumeWhy: rec.why
  };
}

/* ------------------------------------------------------------
   Quick Add extraction: company / title / location guessing
   from raw pasted job-description text. This is a heuristic
   parser (pattern + keyword based) designed to work on the
   common shapes of text copied from LinkedIn, Greenhouse,
   Lever, Workday, and similar job boards — it is not a true
   NLP model, so results are always shown for user review
   before saving.
   ------------------------------------------------------------ */
const US_STATE_ABBR = ["AL","AK","AZ","AR","CA","CO","CT","DE","FL","GA","HI","ID","IL","IN","IA","KS","KY","LA",
  "ME","MD","MA","MI","MN","MS","MO","MT","NE","NV","NH","NJ","NM","NY","NC","ND","OH","OK","OR","PA","RI","SC",
  "SD","TN","TX","UT","VT","VA","WA","WV","WI","WY","DC"];

const TITLE_KEYWORDS = [
  "software engineer","software developer","frontend engineer","front-end engineer","front end developer",
  "backend engineer","back-end engineer","full stack engineer","full-stack developer","data analyst",
  "data scientist","machine learning engineer","ml engineer","data engineer","product manager",
  "engineering intern","software engineering intern","swe intern","intern","new grad","developer",
  "qa engineer","devops engineer","site reliability engineer","sre","systems engineer",
  "applications engineer","platform engineer","mobile engineer","ios engineer","android engineer",
  "research scientist","business analyst","analytics engineer"
];

function guessCompanyFromUrl(url){
  try{
    const u = new URL(url);
    let host = u.hostname.replace(/^www\./,"");
    // Strip common ATS/job-board subdomains so "boards.greenhouse.io" doesn't become the company
    const atsHosts = ["greenhouse.io","lever.co","myworkdayjobs.com","icims.com","jobvite.com","smartrecruiters.com","taleo.net","ashbyhq.com","bamboohr.com","workable.com"];
    const isAts = atsHosts.some(h=>host.endsWith(h));
    if(isAts){
      // For ATS platforms, the company is often the first path segment or a subdomain prefix,
      // e.g. company.greenhouse.io, jobs.lever.co/company, company.wd1.myworkdayjobs.com
      const sub = host.split(".")[0];
      if(sub && !["boards","jobs","apply","careers","www"].includes(sub)){
        return titleCaseWords(sub.replace(/[-_]/g," "));
      }
      const pathParts = u.pathname.split("/").filter(Boolean);
      if(pathParts.length){
        return titleCaseWords(pathParts[0].replace(/[-_]/g," "));
      }
      return "";
    }
    const parts = host.split(".");
    // Drop common subdomains like "careers", "jobs", "apply"
    const meaningful = parts.filter(p=>!["careers","jobs","apply","www","boards"].includes(p));
    const base = meaningful.length ? meaningful[0] : parts[0];
    return titleCaseWords(base.replace(/[-_]/g," "));
  }catch(e){
    return "";
  }
}

function titleCaseWords(str){
  return str.split(" ").filter(Boolean).map(w=>w.charAt(0).toUpperCase()+w.slice(1)).join(" ");
}

function guessTitleFromText(text){
  const lines = text.split("\n").map(l=>l.trim()).filter(Boolean);
  const lower = text.toLowerCase();

  // Strategy 1: one of the first 6 non-empty lines exactly matches a known title pattern
  for(let i=0;i<Math.min(6, lines.length);i++){
    const line = lines[i];
    const lineLower = line.toLowerCase();
    if(line.length < 80 && TITLE_KEYWORDS.some(k=>lineLower.includes(k))){
      return cleanTitleLine(line);
    }
  }
  // Strategy 2: look for "Job Title:" or "Position:" style labels anywhere
  const labelMatch = text.match(/(?:job title|position|role)\s*[:\-]\s*([^\n]{3,80})/i);
  if(labelMatch) return cleanTitleLine(labelMatch[1]);

  // Strategy 3: find the first sentence containing a title keyword
  for(const keyword of TITLE_KEYWORDS){
    const idx = lower.indexOf(keyword);
    if(idx !== -1){
      // expand a little to the left to capture qualifiers like "Senior" or "Junior"
      const start = Math.max(0, idx-25);
      const snippet = text.slice(start, idx + keyword.length + 20);
      const words = snippet.split(/\s+/).filter(Boolean);
      return cleanTitleLine(words.slice(Math.max(0,words.length-8)).join(" "));
    }
  }
  return "";
}

function cleanTitleLine(line){
  return line.replace(/[•\-–|]+$/,"").replace(/^[•\-–|]+/,"").trim().slice(0,90);
}

function guessCompanyFromText(text){
  const lines = text.split("\n").map(l=>l.trim()).filter(Boolean);
  // Strategy 1: "Company:" / "Employer:" / "At <Company>," labels
  const labelMatch = text.match(/(?:company|employer|organization)\s*[:\-]\s*([^\n]{2,60})/i);
  if(labelMatch) return cleanTitleLine(labelMatch[1]);

  // Case-insensitive so "At Capital One, we..." matches even though "At" starts the sentence.
  // Comma is intentionally excluded from the captured class so the match stops at the first
  // comma instead of swallowing the rest of the sentence.
  // Restricted to the first ~600 chars: company self-intros ("At Acme, we...") almost always
  // appear in the opening paragraph. Scanning the full text caused false positives like
  // "experience at scale" inside later Qualifications sections.
  const introWindow = text.slice(0, 600);
  const atMatch = introWindow.match(/\bat\s+([A-Z][A-Za-z0-9&.'\- ]{1,40}?)(?:[.,!\n]| is | we | are | located| in )/i);
  const COMMON_FALSE_POSITIVES = new Set(["scale","least","a time","first","once","all times","any time","work","home","times"]);
  if(atMatch){
    const candidate = cleanTitleLine(atMatch[1]);
    if(!COMMON_FALSE_POSITIVES.has(candidate.toLowerCase())) return candidate;
  }

  // Strategy 2: short early line that looks like a company name (Title Case, no verbs, <=4 words)
  for(let i=0;i<Math.min(5, lines.length);i++){
    const line = lines[i];
    if(line.length>0 && line.length<=40 && /^[A-Z]/.test(line)){
      const words = line.split(/\s+/);
      if(words.length<=4 && !/\d{2,}/.test(line) && !TITLE_KEYWORDS.some(k=>line.toLowerCase().includes(k))){
        return cleanTitleLine(line);
      }
    }
  }
  return "";
}

function guessLocationFromText(text){
  // Strategy 1: explicit "Location:" label
  const labelMatch = text.match(/location\s*[:\-]\s*([^\n]{2,60})/i);
  if(labelMatch) return cleanTitleLine(labelMatch[1]);

  // Strategy 2: "Remote" anywhere near the top
  const lower = text.toLowerCase();
  const first2000 = lower.slice(0,2000);
  if(/\bremote\b/.test(first2000) && /\bhybrid\b/.test(first2000) === false){
    // check it's not just "no remote work" type negation — good enough heuristic for this scope
    if(!/no remote|not remote|remote work is not/.test(first2000)){
      const cityMatch = text.match(/([A-Z][a-zA-Z]+(?:\s[A-Z][a-zA-Z]+)?,\s?[A-Z]{2})\s*(?:\(?Remote\)?|\/\s*Remote)/);
      if(cityMatch) return cleanTitleLine(cityMatch[1]) + " (Remote)";
      return "Remote";
    }
  }
  // Strategy 3: "City, ST" pattern. Tightened to at most 3 capitalized words immediately
  // before the comma+state, separated only by spaces/tabs (not newlines) — the previous
  // version allowed a long run of words/spaces (including across line breaks) and would
  // capture an entire preceding clause or even a separate line (e.g. "Meta\nMenlo Park, CA"
  // became one match instead of just "Menlo Park, CA").
  const cityStateRegex = new RegExp("((?:[A-Z][a-zA-Z.\\-]*[ \\t]){0,2}[A-Z][a-zA-Z.\\-]*,\\s?(" + US_STATE_ABBR.join("|") + "))\\b");
  const cityMatch2 = text.match(cityStateRegex);
  if(cityMatch2) return cleanTitleLine(cityMatch2[1]);

  if(/\bhybrid\b/.test(first2000)) return "Hybrid";
  return "";
}

function extractJobDetails(text){
  const company = guessCompanyFromText(text);
  const title = guessTitleFromText(text);
  const location = guessLocationFromText(text);
  const ai = runAIAnalysis(text, title, company);
  return { company, title, location, ai };
}

/* ============================================================
   Toasts
   ============================================================ */
function showToast(message, type="info"){
  const stack = document.getElementById("toastStack");
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.innerHTML = `<span class="dot"></span><span>${escapeHtml(message)}</span>`;
  stack.appendChild(el);
  setTimeout(()=>{
    el.style.opacity = "0";
    el.style.transition = "opacity .25s ease";
    setTimeout(()=>el.remove(), 260);
  }, 2800);
}

function escapeHtml(str){
  const div = document.createElement("div");
  div.textContent = str ?? "";
  return div.innerHTML;
}
function escapeAttr(str){
  return (str||"").replace(/"/g,"&quot;");
}

/* ============================================================
   Theme
   ============================================================ */
function initTheme(){
  const saved = localStorage.getItem(THEME_KEY) || "dark";
  document.body.setAttribute("data-theme", saved);
  document.getElementById("themeLabel").textContent = saved === "dark" ? "Dark mode" : "Light mode";
}
document.getElementById("themeToggle").addEventListener("click", ()=>{
  const current = document.body.getAttribute("data-theme");
  const next = current === "dark" ? "light" : "dark";
  document.body.setAttribute("data-theme", next);
  document.getElementById("themeLabel").textContent = next === "dark" ? "Dark mode" : "Light mode";
  localStorage.setItem(THEME_KEY, next);
});

/* ============================================================
   Mobile sidebar
   ============================================================ */
const sidebar = document.getElementById("sidebar");
const overlay = document.getElementById("sidebarOverlay");
document.getElementById("hamburgerBtn").addEventListener("click", ()=>{
  sidebar.classList.add("open");
  overlay.classList.add("show");
});
overlay.addEventListener("click", closeSidebar);
function closeSidebar(){
  sidebar.classList.remove("open");
  overlay.classList.remove("show");
}
document.querySelectorAll(".nav-item[data-view]").forEach(btn=>{
  btn.addEventListener("click", ()=>{
    switchView(btn.dataset.view);
    closeSidebar();
  });
});

function switchView(view){
  state.view = view;
  document.querySelectorAll(".nav-item[data-view]").forEach(b=>b.classList.remove("active"));
  const active = document.querySelector(`.nav-item[data-view="${view}"]`);
  if(active) active.classList.add("active");

  const vDash = document.getElementById("viewDashboard");
  const vRes  = document.getElementById("viewResumes");
  const hTitle = document.getElementById("headerTitle");
  const hSub   = document.getElementById("headerSub");
  const hActions = document.getElementById("dashboardHeaderActions");

  if(view === "resumes"){
    vDash.style.display = "none";
    vRes.style.display  = "block";
    hTitle.textContent  = "Resume Manager";
    hSub.textContent    = "Upload and manage your resume files. Attach them to applications to track which version performs best.";
    hActions.style.display = "none";
    renderResumeGrid();
  } else {
    vDash.style.display = "block";
    vRes.style.display  = "none";
    hTitle.textContent  = "Application Pipeline";
    hSub.textContent    = "Track every application from wishlist to offer.";
    hActions.style.display = "flex";
    if(view === "applications"){
      document.querySelector(".table-card").scrollIntoView({behavior:"smooth", block:"start"});
    } else {
      window.scrollTo({top:0, behavior:"smooth"});
    }
  }
}

/* ============================================================
   Populate status selects
   ============================================================ */
function populateStatusSelects(){
  [document.getElementById("statusFilter"), document.getElementById("fStatus"), document.getElementById("qaStatus")].forEach(sel=>{
    if(!sel) return;
    STATUSES.forEach(s=>{
      const opt = document.createElement("option");
      opt.value = s; opt.textContent = s;
      sel.appendChild(opt);
    });
  });
}

/* ============================================================
   Populate resume selects (dynamic — called after any resume change)
   ============================================================ */
const RESUME_TYPES = ["Software Engineer","Software Developer","Frontend Engineer","Data Science"];
const RESUME_TYPE_CLASS = {
  "Software Engineer":"t-se",
  "Software Developer":"t-sd",
  "Frontend Engineer":"t-fe",
  "Data Science":"t-ds"
};
function resumeTypeIcon(type){
  const icons = {
    "Software Engineer":`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>`,
    "Software Developer":`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/></svg>`,
    "Frontend Engineer":`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/></svg>`,
    "Data Science":`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4.03 3-9 3S3 13.66 3 12"/><path d="M3 5v14c0 1.66 4.03 3 9 3s9-1.34 9-3V5"/></svg>`
  };
  return icons[type] || icons["Software Developer"];
}

function populateResumeSelects(){
  const resumes = state.resumes;
  [document.getElementById("fResume"), document.getElementById("qaResume")].forEach(sel=>{
    if(!sel) return;
    // Save current value, rebuild options, restore
    const prev = sel.value;
    sel.innerHTML = `<option value="">— Not set —</option>`;
    resumes.forEach(r=>{
      const opt = document.createElement("option");
      opt.value = r.id;
      opt.textContent = r.name + " (" + r.type + ")";
      sel.appendChild(opt);
    });
    if(prev && resumes.some(r=>r.id===prev)) sel.value = prev;
  });
  // Update the hint link inside the edit modal
  const hint = document.getElementById("fResumeHint");
  if(hint){
    if(resumes.length === 0){
      hint.innerHTML = `No resumes uploaded yet. <button type="button" class="inline-link" id="hintGoResumes">Go to Resume Manager →</button>`;
      const btn = hint.querySelector("#hintGoResumes");
      if(btn) btn.addEventListener("click", ()=>{ closeFormModal(); switchView("resumes"); });
    } else {
      hint.innerHTML = "";
    }
  }
}

/* ============================================================
   Rendering
   ============================================================ */
function computeStats(){
  const apps = state.apps;
  const total = apps.length;
  const wishlist = apps.filter(a=>a.status === "Wishlist").length;
  const appliedCount = apps.filter(a=>a.status === "Applied").length;
  const active = apps.filter(a=>ACTIVE_STATUSES.includes(a.status)).length;
  const rejected = apps.filter(a=>a.status === "Rejected").length;
  const interviews = apps.filter(a=>INTERVIEW_STATUSES.includes(a.status) || a.status === "Offer").length;
  const offers = apps.filter(a=>a.status === "Offer").length;
  const responded = apps.filter(a=>a.status !== "Wishlist" && a.status !== "Applied").length;
  const eligibleForResponse = apps.filter(a=>a.status !== "Wishlist").length;
  const responseRate = eligibleForResponse > 0 ? Math.round((responded/eligibleForResponse)*100) : 0;
  return { total, wishlist, appliedCount, active, rejected, interviews, offers, responseRate };
}

function renderStats(){
  const s = computeStats();
  document.getElementById("statTotal").textContent = s.total;
  document.getElementById("statWishlist").textContent = s.wishlist;
  document.getElementById("statApplied").textContent = s.appliedCount;
  document.getElementById("statActive").textContent = s.active;
  document.getElementById("statInterviews").textContent = s.interviews;
  document.getElementById("statOffers").textContent = s.offers;
  document.getElementById("statRejected").textContent = s.rejected;
  document.getElementById("statResponse").textContent = s.responseRate + "%";
}

function renderPipeline(){
  const track = document.getElementById("pipelineTrack");
  track.innerHTML = "";
  const counts = {};
  STATUSES.forEach(s=> counts[s] = state.apps.filter(a=>a.status===s).length);
  const max = Math.max(1, ...Object.values(counts));

  STATUSES.forEach(status=>{
    const meta = STATUS_META[status];
    const count = counts[status];
    const pct = Math.round((count/max)*100);
    const stage = document.createElement("button");
    stage.className = "pipeline-stage" + (state.statusFilter === status ? " is-filtered" : "");
    stage.type = "button";
    stage.innerHTML = `
      <span class="count" style="color:${meta.color}">${count}</span>
      <div class="pipeline-bar-track"><div class="pipeline-bar-fill" style="width:${count>0?Math.max(pct,6):0}%; background:${meta.color};"></div></div>
      <span class="label">${status}</span>
    `;
    stage.addEventListener("click", ()=>{
      state.statusFilter = state.statusFilter === status ? "all" : status;
      document.getElementById("statusFilter").value = state.statusFilter;
      renderAll();
    });
    track.appendChild(stage);
  });
}

function getFilteredSortedApps(){
  let apps = [...state.apps];
  const q = state.search.trim().toLowerCase();
  if(q){
    apps = apps.filter(a =>
      (a.company||"").toLowerCase().includes(q) ||
      (a.title||"").toLowerCase().includes(q) ||
      (a.location||"").toLowerCase().includes(q)
    );
  }
  if(state.statusFilter !== "all"){
    apps = apps.filter(a => a.status === state.statusFilter);
  }
  switch(state.sort){
    case "date-asc":
      apps.sort((a,b)=> (a.dateApplied||"").localeCompare(b.dateApplied||"")); break;
    case "date-desc":
      apps.sort((a,b)=> (b.dateApplied||"").localeCompare(a.dateApplied||"")); break;
    case "company-asc":
      apps.sort((a,b)=> (a.company||"").localeCompare(b.company||"")); break;
    case "company-desc":
      apps.sort((a,b)=> (b.company||"").localeCompare(a.company||"")); break;
  }
  return apps;
}

function formatDate(iso){
  if(!iso) return "—";
  const d = new Date(iso + "T00:00:00");
  if(isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", {month:"short", day:"numeric", year:"numeric"});
}

function statusPillHtml(status){
  const meta = STATUS_META[status] || STATUS_META["Wishlist"];
  return `<span class="status-pill" style="color:${meta.color};background:${meta.bg};">
    <span style="display:inline-block;width:6px;height:6px;border-radius:50%;background:${meta.color};"></span>${status}
  </span>`;
}

function renderTable(){
  const apps = getFilteredSortedApps();
  const tbody = document.getElementById("tableBody");
  const cardList = document.getElementById("cardList");
  const emptyState = document.getElementById("emptyState");
  tbody.innerHTML = "";
  cardList.innerHTML = "";

  if(apps.length === 0){
    emptyState.style.display = "block";
    document.getElementById("emptyTitle").textContent = state.apps.length === 0 ? "No applications yet" : "No matches found";
    document.getElementById("emptyMsg").textContent = state.apps.length === 0
      ? "Start tracking your job search — use Quick Add Job to paste a posting, or add one manually."
      : "Try a different search term or clear the status filter.";
    document.getElementById("emptyAddBtn").style.display = state.apps.length === 0 ? "inline-flex" : "none";
    return;
  }
  emptyState.style.display = "none";

  apps.forEach(app=>{
    const tr = document.createElement("tr");
    const linkIcon = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><path d="M15 3h6v6"/><path d="M10 14L21 3"/></svg>`;
    const titleHtml = app.link
      ? `<a class="title-link" href="${escapeAttr(app.link)}" target="_blank" rel="noopener noreferrer">${escapeHtml(app.title||"Untitled role")}${linkIcon}</a>`
      : `<span class="title-link" style="cursor:default;">${escapeHtml(app.title||"Untitled role")}</span>`;

    const resumeName = app.resume ? (getResumeNameById(app.resume) || "—") : "—";
    const resumeBadge = app.resume
      ? `<span class="resume-used-badge" title="${escapeAttr(resumeName)}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>${escapeHtml(resumeName)}</span>`
      : `<span class="resume-used-badge none">—</span>`;

    tr.innerHTML = `
      <td><div class="company-cell"><span class="co">${escapeHtml(app.company||"—")}</span></div></td>
      <td>${titleHtml}</td>
      <td>${escapeHtml(app.location||"—")}</td>
      <td class="date-cell">${formatDate(app.dateApplied)}</td>
      <td>${statusPillHtml(app.status)}</td>
      <td>${resumeBadge}</td>
      <td>
        <div class="row-actions" style="justify-content:flex-end;">
          <button class="ai" data-action="ai" data-id="${app.id}" aria-label="View AI insights" title="AI insights">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/><circle cx="12" cy="12" r="3.2"/></svg>
          </button>
          <button data-action="edit" data-id="${app.id}" aria-label="Edit application" title="Edit">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
          </button>
          <button class="danger" data-action="delete" data-id="${app.id}" aria-label="Delete application" title="Delete">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>
          </button>
        </div>
      </td>
    `;
    tbody.appendChild(tr);

    const card = document.createElement("div");
    card.className = "app-card";
    const cardResumeName = app.resume ? (getResumeNameById(app.resume) || null) : null;
    card.innerHTML = `
      <div class="top-row">
        <div>
          <div class="co">${escapeHtml(app.company||"—")}</div>
          <div class="role">${escapeHtml(app.title||"Untitled role")}</div>
        </div>
        ${statusPillHtml(app.status)}
      </div>
      <div class="meta">
        <span>${escapeHtml(app.location||"—")}</span>
        <span>${formatDate(app.dateApplied)}</span>
      </div>
      ${cardResumeName ? `<div class="meta" style="margin-top:4px;"><span class="resume-used-badge" style="max-width:100%;"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>${escapeHtml(cardResumeName)}</span></div>` : ""}
      <div class="bottom-row">
        <div class="row-actions">
          <button class="ai" data-action="ai" data-id="${app.id}" aria-label="View AI insights"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/><circle cx="12" cy="12" r="3.2"/></svg></button>
          <button data-action="edit" data-id="${app.id}" aria-label="Edit"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg></button>
          <button class="danger" data-action="delete" data-id="${app.id}" aria-label="Delete"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg></button>
        </div>
        ${app.link ? `<a href="${escapeAttr(app.link)}" target="_blank" rel="noopener noreferrer" style="font-size:11.5px;color:var(--text-tertiary);">View posting →</a>` : ""}
      </div>
    `;
    cardList.appendChild(card);
  });

  tbody.querySelectorAll("button[data-action]").forEach(btn=>btn.addEventListener("click", handleRowAction));
  cardList.querySelectorAll("button[data-action]").forEach(btn=>btn.addEventListener("click", handleRowAction));
}

function handleRowAction(e){
  const btn = e.currentTarget;
  const id = btn.dataset.id;
  const action = btn.dataset.action;
  if(action === "edit") openEditModal(id);
  else if(action === "delete") openConfirmDelete(id);
  else if(action === "ai") openAiViewModal(id);
}

function renderAll(){
  renderStats();
  renderPipeline();
  renderResumeAnalytics();
  renderTable();
}

/* ============================================================
   Resume analytics (dashboard section)
   ============================================================ */
function getResumeNameById(id){
  const r = state.resumes.find(r=>r.id===id);
  if(r) return r.name;
  // Fall back: old apps stored a string label before we had real files
  if(id && !id.startsWith("app_")) return id;
  return null;
}
function getResumeTypeById(id){
  const r = state.resumes.find(r=>r.id===id);
  return r ? r.type : null;
}

function renderResumeAnalytics(){
  const grid = document.getElementById("resumeAnalyticsGrid");
  if(!grid) return;
  grid.innerHTML = "";

  // Group applications by resume type (via the linked resume's type, or legacy string matching)
  const byType = {};
  RESUME_TYPES.forEach(t=>{ byType[t]={total:0,interviews:0,offers:0}; });

  state.apps.forEach(app=>{
    let type = null;
    if(app.resume){
      type = getResumeTypeById(app.resume);
      // Legacy: old apps stored display names like "Software Engineer Resume" —
      // map them gracefully
      if(!type){
        if(/data\s*(science|analyst)/i.test(app.resume)) type = "Data Science";
        else if(/frontend/i.test(app.resume)) type = "Frontend Engineer";
        else if(/developer/i.test(app.resume)) type = "Software Developer";
        else if(/engineer/i.test(app.resume)) type = "Software Engineer";
      }
    }
    if(!type || !byType[type]) return;
    byType[type].total++;
    if(INTERVIEW_STATUSES.includes(app.status) || app.status === "Offer" || app.status === "Final Round")
      byType[type].interviews++;
    if(app.status === "Offer") byType[type].offers++;
  });

  const activeTypes = RESUME_TYPES.filter(t=>byType[t].total>0);
  if(activeTypes.length === 0){
    grid.innerHTML = `<div class="resume-analytics-empty">No data yet — attach resumes to applications to see performance by resume type.</div>`;
    return;
  }

  activeTypes.forEach(type=>{
    const d = byType[type];
    const intRate = d.total>0 ? Math.round((d.interviews/d.total)*100) : 0;
    const offRate = d.total>0 ? Math.round((d.offers/d.total)*100)    : 0;
    const cls = RESUME_TYPE_CLASS[type] || "t-se";
    const card = document.createElement("div");
    card.className = "resume-analytics-card";
    card.innerHTML = `
      <div class="ra-head">
        <span class="ra-type">${escapeHtml(type)}</span>
        <span class="ra-count">${d.total} app${d.total!==1?"s":""}</span>
      </div>
      <div class="ra-rows">
        <div class="ra-row">
          <div class="ra-row-top">
            <span>Interview Rate</span>
            <strong>${intRate}%</strong>
          </div>
          <div class="ra-bar-track"><div class="ra-bar-fill interview" style="width:${intRate}%"></div></div>
        </div>
        <div class="ra-row">
          <div class="ra-row-top">
            <span>Offer Rate</span>
            <strong>${offRate}%</strong>
          </div>
          <div class="ra-bar-track"><div class="ra-bar-fill offer" style="width:${offRate}%"></div></div>
        </div>
      </div>
    `;
    grid.appendChild(card);
  });
}

/* ============================================================
   Resume Manager grid
   ============================================================ */
function resumeExtIcon(ext){
  if(ext==="pdf") return `<div class="rc-icon pdf"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 3v4a1 1 0 0 0 1 1h4"/><path d="M17 21H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7l5 5v11a2 2 0 0 1-2 2z"/><line x1="9" y1="13" x2="15" y2="13"/><line x1="9" y1="17" x2="13" y2="17"/></svg></div>`;
  if(ext==="docx") return `<div class="rc-icon docx"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 3v4a1 1 0 0 0 1 1h4"/><path d="M17 21H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7l5 5v11a2 2 0 0 1-2 2z"/><path d="M9 13h6M9 17h6"/></svg></div>`;
  return `<div class="rc-icon other"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 3v4a1 1 0 0 0 1 1h4"/><path d="M17 21H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7l5 5v11a2 2 0 0 1-2 2z"/></svg></div>`;
}

function resumeUsageCount(resumeId){
  return state.apps.filter(a=>a.resume===resumeId).length;
}

function renderResumeGrid(){
  const grid = document.getElementById("resumeGrid");
  const empty = document.getElementById("resumeEmptyState");
  if(!grid) return;
  grid.innerHTML = "";
  const resumes = state.resumes;

  if(resumes.length === 0){
    empty.style.display = "block";
    return;
  }
  empty.style.display = "none";

  resumes.forEach(r=>{
    const cls = RESUME_TYPE_CLASS[r.type] || "t-se";
    const usage = resumeUsageCount(r.id);
    const card = document.createElement("div");
    card.className = "resume-card";
    card.dataset.id = r.id;
    card.innerHTML = `
      <div class="rc-top">
        ${resumeExtIcon(r.ext)}
        <div>
          <div class="rc-name">${escapeHtml(r.name)}</div>
          <div class="rc-filename">${escapeHtml(r.filename)}</div>
        </div>
      </div>
      <div class="rc-meta">
        <span class="resume-type-pill ${cls}">${escapeHtml(r.type)}</span>
        <span class="rc-date">${formatDate(r.uploadDate)}</span>
      </div>
      <div class="rc-usage">Used in ${usage} application${usage!==1?"s":""}</div>
      <div class="rc-actions">
        <button data-action="view" data-id="${r.id}" title="View / Download">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>View
        </button>
        <button data-action="rename" data-id="${r.id}" title="Rename or retype">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>Edit
        </button>
        <button data-action="delete" data-id="${r.id}" title="Delete resume" class="danger">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>Delete
        </button>
      </div>
    `;
    grid.appendChild(card);
  });

  grid.querySelectorAll("button[data-action]").forEach(btn=>{
    btn.addEventListener("click", handleResumeCardAction);
  });
}

function handleResumeCardAction(e){
  const btn = e.currentTarget;
  const id = btn.dataset.id;
  const action = btn.dataset.action;
  if(action==="view")   openResumeViewModal(id);
  if(action==="rename") openResumeRenameModal(id);
  if(action==="delete") openResumeDeleteModal(id);
}

/* ============================================================
   Add / Edit Modal
   ============================================================ */
const formModalOverlay = document.getElementById("formModalOverlay");
const appForm = document.getElementById("appForm");
let pendingAiResult = null;

function openAddModal(){
  state.editingId = null;
  pendingAiResult = null;
  document.getElementById("formModalTitle").textContent = "Add Application";
  document.getElementById("formSaveBtn").textContent = "Save Application";
  appForm.reset();
  document.getElementById("editId").value = "";
  document.getElementById("fDate").value = new Date().toISOString().slice(0,10);
  document.getElementById("fStatus").value = "Applied";
  populateResumeSelects();
  resetAiBox();
  formModalOverlay.classList.add("show");
  document.getElementById("fCompany").focus();
}

function openEditModal(id){
  const app = state.apps.find(a=>a.id===id);
  if(!app) return;
  state.editingId = id;
  pendingAiResult = app.ai || null;
  document.getElementById("formModalTitle").textContent = "Edit Application";
  document.getElementById("formSaveBtn").textContent = "Save Changes";
  document.getElementById("editId").value = id;
  document.getElementById("fCompany").value = app.company || "";
  document.getElementById("fTitle").value = app.title || "";
  document.getElementById("fLink").value = app.link || "";
  document.getElementById("fLocation").value = app.location || "";
  document.getElementById("fDate").value = app.dateApplied || "";
  document.getElementById("fStatus").value = app.status || "Applied";
  // Populate the resume select then restore the saved value (which is a resume id or legacy string)
  populateResumeSelects();
  const resumeSel = document.getElementById("fResume");
  if(app.resume){
    // Try exact match first (id-based), then check if it's a legacy label
    if([...resumeSel.options].some(o=>o.value===app.resume)){
      resumeSel.value = app.resume;
    }
    // If it doesn't match any option, leave at "— Not set —"
  }
  document.getElementById("fNotes").value = app.notes || "";
  document.getElementById("fDescription").value = app.description || "";
  if(app.ai){
    renderAiResultInBox(app.ai, document.getElementById("aiContent"));
  } else {
    resetAiBox();
  }
  formModalOverlay.classList.add("show");
}

function closeFormModal(){
  formModalOverlay.classList.remove("show");
}

document.getElementById("addAppBtn").addEventListener("click", openAddModal);
document.getElementById("emptyAddBtn").addEventListener("click", openAddModal);
document.getElementById("formModalClose").addEventListener("click", closeFormModal);
document.getElementById("formCancelBtn").addEventListener("click", closeFormModal);
formModalOverlay.addEventListener("click", (e)=>{ if(e.target === formModalOverlay) closeFormModal(); });

function resetAiBox(){
  document.getElementById("aiContent").innerHTML = `<div class="ai-empty">Paste a job description above and click "Analyze with AI" to get a summary, extracted skills, and a resume recommendation.</div>`;
}

function renderAiResultInBox(result, container){
  container.innerHTML = `
    <div class="ai-result">
      <div>
        <h4>Job Summary</h4>
        <p class="summary-text">${escapeHtml(result.summary)}</p>
      </div>
      <div>
        <h4>Required Skills</h4>
        <div class="tag-row">${result.required.map(s=>`<span class="tag required">${escapeHtml(s)}</span>`).join("")}</div>
      </div>
      <div>
        <h4>Preferred Skills</h4>
        <div class="tag-row">${result.preferred.map(s=>`<span class="tag preferred">${escapeHtml(s)}</span>`).join("")}</div>
      </div>
      <div>
        <h4>Suggested Resume</h4>
        <div class="resume-suggestion">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>
          <span><strong>${escapeHtml(result.resumeRec)}</strong><span class="why">${escapeHtml(result.resumeWhy)}</span></span>
        </div>
      </div>
    </div>
  `;
}

document.getElementById("analyzeBtn").addEventListener("click", ()=>{
  const description = document.getElementById("fDescription").value.trim();
  const title = document.getElementById("fTitle").value.trim();
  const company = document.getElementById("fCompany").value.trim();

  if(!description){
    showToast("Paste a job description first.", "error");
    return;
  }

  const box = document.getElementById("aiContent");
  box.innerHTML = `<div class="ai-loading"><span class="spinner"></span> Analyzing job posting…</div>`;

  setTimeout(()=>{
    const result = runAIAnalysis(description, title, company);
    pendingAiResult = result;
    renderAiResultInBox(result, box);
    // Try to auto-select a resume whose type matches the recommendation
    const resumeSel = document.getElementById("fResume");
    if(!resumeSel.value){
      // Map old resumeRec strings to our type labels
      const recTypeMap = {
        "Software Engineer Resume":"Software Engineer",
        "Software Developer Resume":"Software Developer",
        "Data Science/Analytics Resume":"Data Science"
      };
      const targetType = recTypeMap[result.resumeRec] || result.resumeRec;
      const match = state.resumes.find(r=>r.type===targetType);
      if(match) resumeSel.value = match.id;
    }
    showToast("AI analysis complete.", "success");
  }, 650);
});

appForm.addEventListener("submit", (e)=>{
  e.preventDefault();
  const company = document.getElementById("fCompany").value.trim();
  const title = document.getElementById("fTitle").value.trim();
  if(!company || !title){
    showToast("Company and Job Title are required.", "error");
    return;
  }
  const payload = {
    company,
    title,
    link: document.getElementById("fLink").value.trim(),
    location: document.getElementById("fLocation").value.trim(),
    dateApplied: document.getElementById("fDate").value,
    status: document.getElementById("fStatus").value,
    resume: document.getElementById("fResume").value,
    notes: document.getElementById("fNotes").value.trim(),
    description: document.getElementById("fDescription").value.trim(),
    ai: pendingAiResult
  };

  if(state.editingId){
    const idx = state.apps.findIndex(a=>a.id===state.editingId);
    if(idx !== -1){
      state.apps[idx] = { ...state.apps[idx], ...payload };
      showToast("Application updated.", "success");
    }
  } else {
    state.apps.unshift({ id: uid(), ...payload });
    showToast("Application added.", "success");
  }
  saveApps();
  closeFormModal();
  renderAll();
});

document.getElementById("formSaveBtn").addEventListener("click", ()=>{
  appForm.requestSubmit();
});

/* ============================================================
   Quick Add Job modal
   ============================================================ */
const quickAddOverlay = document.getElementById("quickAddOverlay");
const qaPreview = document.getElementById("qaPreview");
const qaEmptyHint = document.getElementById("qaEmptyHint");
const quickAddSaveBtn = document.getElementById("quickAddSaveBtn");
let qaExtracted = null; // { company, title, location, ai, link, description }

function openQuickAddModal(){
  quickAddOverlay.classList.add("show");
  document.getElementById("qaUrlInput").value = "";
  document.getElementById("qaUrlDescription").value = "";
  document.getElementById("qaDescInput").value = "";
  qaPreview.classList.remove("show");
  qaEmptyHint.style.display = "block";
  quickAddSaveBtn.disabled = true;
  qaExtracted = null;
  setQaTab("url");
  populateResumeSelects();
}
function closeQuickAddModal(){
  quickAddOverlay.classList.remove("show");
}
document.getElementById("quickAddBtn").addEventListener("click", openQuickAddModal);
document.getElementById("quickAddClose").addEventListener("click", closeQuickAddModal);
document.getElementById("quickAddCancelBtn").addEventListener("click", closeQuickAddModal);
quickAddOverlay.addEventListener("click", (e)=>{ if(e.target === quickAddOverlay) closeQuickAddModal(); });

function setQaTab(tab){
  document.getElementById("qaTabUrl").classList.toggle("active", tab==="url");
  document.getElementById("qaTabDesc").classList.toggle("active", tab==="desc");
  document.getElementById("qaPanelUrl").classList.toggle("active", tab==="url");
  document.getElementById("qaPanelDesc").classList.toggle("active", tab==="desc");
}
document.getElementById("qaTabUrl").addEventListener("click", ()=>setQaTab("url"));
document.getElementById("qaTabDesc").addEventListener("click", ()=>setQaTab("desc"));

document.getElementById("qaExtractBtn").addEventListener("click", ()=>{
  const activeTab = document.getElementById("qaPanelUrl").classList.contains("active") ? "url" : "desc";
  const url = document.getElementById("qaUrlInput").value.trim();
  const description = activeTab === "url"
    ? document.getElementById("qaUrlDescription").value.trim()
    : document.getElementById("qaDescInput").value.trim();

  if(activeTab === "url" && !url && !description){
    showToast("Paste a job URL or a job description first.", "error");
    return;
  }
  if(activeTab === "desc" && !description){
    showToast("Paste a job description first.", "error");
    return;
  }

  quickAddSaveBtn.disabled = true;
  qaPreview.classList.remove("show");
  qaEmptyHint.style.display = "block";
  qaEmptyHint.innerHTML = `<div class="ai-loading" style="justify-content:center;"><span class="spinner"></span> Extracting job details…</div>`;

  setTimeout(()=>{
    let details;
    if(description){
      details = extractJobDetails(description);
    } else {
      details = { company:"", title:"", location:"", ai: runAIAnalysis("", "", "") };
    }
    // If URL provided and text-based company guess came up empty, fall back to domain guess
    if(url && !details.company){
      details.company = guessCompanyFromUrl(url);
    }

    qaExtracted = {
      company: details.company,
      title: details.title,
      location: details.location,
      link: url,
      description: description,
      ai: details.ai
    };

    document.getElementById("qaCompany").value = details.company;
    document.getElementById("qaTitle").value = details.title;
    document.getElementById("qaLocation").value = details.location;
    document.getElementById("qaDate").value = new Date().toISOString().slice(0,10);
    document.getElementById("qaStatus").value = "Applied";
    // Auto-select a resume matching the AI-recommended type, if available
    if(details.ai && details.ai.resumeRec){
      const recTypeMap = {
        "Software Engineer Resume":"Software Engineer",
        "Software Developer Resume":"Software Developer",
        "Data Science/Analytics Resume":"Data Science"
      };
      const targetType = recTypeMap[details.ai.resumeRec] || details.ai.resumeRec;
      const match = state.resumes.find(r=>r.type===targetType);
      document.getElementById("qaResume").value = match ? match.id : "";
    }

    renderAiResultInBox(details.ai, document.getElementById("qaAiContent"));

    qaEmptyHint.style.display = "none";
    qaPreview.classList.add("show");
    quickAddSaveBtn.disabled = false;

    if(!details.company && !details.title){
      showToast("Couldn't auto-detect company or title — please fill them in below.", "info");
    } else {
      showToast("Job details extracted. Review before saving.", "success");
    }
  }, 700);
});

quickAddSaveBtn.addEventListener("click", ()=>{
  const company = document.getElementById("qaCompany").value.trim();
  const title = document.getElementById("qaTitle").value.trim();
  if(!company || !title){
    showToast("Company and Job Title are required before saving.", "error");
    return;
  }
  const link = document.getElementById("qaUrlInput").value.trim();
  const payload = {
    company,
    title,
    link,
    location: document.getElementById("qaLocation").value.trim(),
    dateApplied: document.getElementById("qaDate").value,
    status: document.getElementById("qaStatus").value,
    resume: document.getElementById("qaResume").value,
    notes:"",
    description: qaExtracted ? qaExtracted.description : "",
    ai: qaExtracted ? qaExtracted.ai : null
  };
  state.apps.unshift({ id: uid(), ...payload });
  saveApps();
  closeQuickAddModal();
  renderAll();
  showToast(`${company} added to your pipeline.`, "success");
});

/* ============================================================
   AI quick-view modal (from table row action)
   ============================================================ */
const aiViewOverlay = document.getElementById("aiViewOverlay");
function openAiViewModal(id){
  const app = state.apps.find(a=>a.id===id);
  if(!app) return;
  document.getElementById("aiViewTitle").textContent = `${app.title || "Role"} · ${app.company || ""}`;
  const body = document.getElementById("aiViewBody");
  if(app.ai){
    renderAiResultInBox(app.ai, body);
  } else {
    body.innerHTML = `
      <div class="ai-empty" style="padding:20px 0;">No AI analysis yet for this application.</div>
      <button class="btn btn-primary btn-block" id="aiViewAnalyzeNow">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/><circle cx="12" cy="12" r="3.2"/></svg>
        Add a job description & analyze
      </button>
    `;
    document.getElementById("aiViewAnalyzeNow").addEventListener("click", ()=>{
      closeAiViewModal();
      openEditModal(id);
    });
  }
  aiViewOverlay.classList.add("show");
}
function closeAiViewModal(){ aiViewOverlay.classList.remove("show"); }
document.getElementById("aiViewClose").addEventListener("click", closeAiViewModal);
document.getElementById("aiViewCloseBtn").addEventListener("click", closeAiViewModal);
aiViewOverlay.addEventListener("click",(e)=>{ if(e.target===aiViewOverlay) closeAiViewModal(); });

/* ============================================================
   Delete confirm modal
   ============================================================ */
const confirmOverlay = document.getElementById("confirmOverlay");
function openConfirmDelete(id){
  const app = state.apps.find(a=>a.id===id);
  if(!app) return;
  state.deleteTargetId = id;
  document.getElementById("confirmText").textContent =
    `This will permanently remove your application to ${app.company} (${app.title}) and its AI insights. This can't be undone.`;
  confirmOverlay.classList.add("show");
}
function closeConfirmModal(){
  confirmOverlay.classList.remove("show");
  state.deleteTargetId = null;
}
document.getElementById("confirmClose").addEventListener("click", closeConfirmModal);
document.getElementById("confirmCancelBtn").addEventListener("click", closeConfirmModal);
confirmOverlay.addEventListener("click",(e)=>{ if(e.target===confirmOverlay) closeConfirmModal(); });
document.getElementById("confirmDeleteBtn").addEventListener("click", ()=>{
  if(!state.deleteTargetId) return;
  state.apps = state.apps.filter(a=>a.id !== state.deleteTargetId);
  saveApps();
  closeConfirmModal();
  renderAll();
  showToast("Application deleted.", "success");
});

/* ============================================================
   Toolbar: search / filter / sort
   ============================================================ */
document.getElementById("searchInput").addEventListener("input", (e)=>{
  state.search = e.target.value;
  renderTable();
});
document.getElementById("statusFilter").addEventListener("change", (e)=>{
  state.statusFilter = e.target.value;
  renderAll();
});
document.getElementById("sortSelect").addEventListener("change", (e)=>{
  state.sort = e.target.value;
  renderTable();
});
document.getElementById("thDate").addEventListener("click", ()=>{
  state.sort = state.sort === "date-desc" ? "date-asc" : "date-desc";
  document.getElementById("sortSelect").value = state.sort;
  const ind = document.querySelector("#thDate .sort-ind");
  ind.textContent = state.sort === "date-desc" ? "↓" : "↑";
  renderTable();
});

/* ============================================================
   Keyboard: Esc closes any open modal
   ============================================================ */
document.addEventListener("keydown", (e)=>{
  if(e.key === "Escape"){
    if(formModalOverlay.classList.contains("show")) closeFormModal();
    if(aiViewOverlay.classList.contains("show")) closeAiViewModal();
    if(confirmOverlay.classList.contains("show")) closeConfirmModal();
    if(quickAddOverlay.classList.contains("show")) closeQuickAddModal();
    if(document.getElementById("resumeSaveOverlay").classList.contains("show")) closeResumeSaveModal();
    if(document.getElementById("resumeRenameOverlay").classList.contains("show")) closeResumeRenameModal();
    if(document.getElementById("resumeViewOverlay").classList.contains("show")) closeResumeViewModal();
    if(document.getElementById("resumeDeleteOverlay").classList.contains("show")) closeResumeDeleteModal();
  }
});

/* ============================================================
   Resume Manager — Upload flow
   ============================================================ */
const resumeFileInput = document.getElementById("resumeFileInput");
let pendingUploadFile = null; // single File object pending save-details modal

document.getElementById("uploadResumeBtn").addEventListener("click", ()=>{
  resumeFileInput.value = "";
  resumeFileInput.click();
});
document.getElementById("resumeEmptyUploadBtn").addEventListener("click", ()=>{
  resumeFileInput.value = "";
  resumeFileInput.click();
});

resumeFileInput.addEventListener("change", ()=>{
  const files = Array.from(resumeFileInput.files);
  if(!files.length) return;
  // Process one at a time — open save-details modal for each sequentially
  pendingUploadFile = files[0];
  openResumeSaveModal(pendingUploadFile);
});

function openResumeSaveModal(file){
  const ext = file.name.split(".").pop().toLowerCase();
  if(!["pdf","docx"].includes(ext)){
    showToast("Only PDF and DOCX files are supported.", "error");
    return;
  }
  // 3MB base64 limit — file itself must be < ~2.25MB raw
  if(file.size > 2.25 * 1024 * 1024){
    showToast("File is too large. Keep resume files under 2 MB for reliable localStorage storage.", "error");
    return;
  }
  document.getElementById("rsFileLabel").textContent = file.name;
  // Pre-fill name from filename (strip extension)
  const baseName = file.name.replace(/\.[^.]+$/, "").replace(/[-_]/g," ").trim();
  document.getElementById("rsName").value = baseName;
  document.getElementById("rsType").value = "";
  document.getElementById("resumeSaveOverlay").classList.add("show");
}
function closeResumeSaveModal(){
  document.getElementById("resumeSaveOverlay").classList.remove("show");
  pendingUploadFile = null;
}
document.getElementById("resumeSaveClose").addEventListener("click", closeResumeSaveModal);
document.getElementById("resumeSaveCancelBtn").addEventListener("click", closeResumeSaveModal);
document.getElementById("resumeSaveOverlay").addEventListener("click", (e)=>{ if(e.target===document.getElementById("resumeSaveOverlay")) closeResumeSaveModal(); });

document.getElementById("resumeSaveBtn").addEventListener("click", ()=>{
  const name = document.getElementById("rsName").value.trim();
  const type = document.getElementById("rsType").value;
  if(!name){ showToast("Please enter a resume name.", "error"); return; }
  if(!type){ showToast("Please select a resume type.", "error"); return; }
  if(!pendingUploadFile){ closeResumeSaveModal(); return; }

  const btn = document.getElementById("resumeSaveBtn");
  btn.disabled = true;
  btn.textContent = "Saving…";

  const reader = new FileReader();
  reader.onload = (ev)=>{
    const fileData = ev.target.result; // data URI (base64)
    const ext = pendingUploadFile.name.split(".").pop().toLowerCase();
    const newResume = {
      id: "res_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2,7),
      name,
      type,
      filename: pendingUploadFile.name,
      ext,
      uploadDate: new Date().toISOString().slice(0,10),
      fileData
    };
    state.resumes.unshift(newResume);
    saveResumes();
    populateResumeSelects();
    renderResumeGrid();
    renderResumeAnalytics();
    closeResumeSaveModal();
    showToast(`"${name}" uploaded successfully.`, "success");
    btn.disabled = false;
    btn.textContent = "Save Resume";
  };
  reader.onerror = ()=>{
    showToast("Failed to read file.", "error");
    btn.disabled = false;
    btn.textContent = "Save Resume";
  };
  reader.readAsDataURL(pendingUploadFile);
});

/* ============================================================
   Resume Manager — Rename modal
   ============================================================ */
function openResumeRenameModal(id){
  const r = state.resumes.find(r=>r.id===id);
  if(!r) return;
  state.resumeRenameTargetId = id;
  document.getElementById("renameNameInput").value = r.name;
  document.getElementById("renameTypeInput").value = r.type;
  document.getElementById("resumeRenameOverlay").classList.add("show");
  document.getElementById("renameNameInput").focus();
}
function closeResumeRenameModal(){
  document.getElementById("resumeRenameOverlay").classList.remove("show");
  state.resumeRenameTargetId = null;
}
document.getElementById("resumeRenameClose").addEventListener("click", closeResumeRenameModal);
document.getElementById("resumeRenameCancelBtn").addEventListener("click", closeResumeRenameModal);
document.getElementById("resumeRenameOverlay").addEventListener("click", (e)=>{ if(e.target===document.getElementById("resumeRenameOverlay")) closeResumeRenameModal(); });

document.getElementById("resumeRenameSaveBtn").addEventListener("click", ()=>{
  const name = document.getElementById("renameNameInput").value.trim();
  const type = document.getElementById("renameTypeInput").value;
  if(!name){ showToast("Name can't be empty.", "error"); return; }
  const idx = state.resumes.findIndex(r=>r.id===state.resumeRenameTargetId);
  if(idx === -1){ closeResumeRenameModal(); return; }
  state.resumes[idx].name = name;
  state.resumes[idx].type = type;
  saveResumes();
  populateResumeSelects();
  renderResumeGrid();
  renderResumeAnalytics();
  closeResumeRenameModal();
  showToast("Resume updated.", "success");
});

/* ============================================================
   Resume Manager — View modal
   ============================================================ */
function openResumeViewModal(id){
  const r = state.resumes.find(r=>r.id===id);
  if(!r) return;
  document.getElementById("resumeViewTitle").textContent = r.name;
  const body = document.getElementById("resumeViewBody");
  const dl = document.getElementById("resumeViewDownloadBtn");
  dl.href = r.fileData;
  dl.download = r.filename;
  if(r.ext === "pdf"){
    body.innerHTML = `<iframe src="${r.fileData}" title="${escapeAttr(r.name)}"></iframe>`;
  } else {
    // DOCX can't be rendered inline in a browser — offer download instead
    body.innerHTML = `
      <div class="resume-view-fallback">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 3v4a1 1 0 0 0 1 1h4"/><path d="M17 21H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7l5 5v11a2 2 0 0 1-2 2z"/></svg>
        <p><strong>${escapeHtml(r.filename)}</strong></p>
        <p>DOCX files can't be previewed in the browser.<br>Use the Download button below to open it in Word or Google Docs.</p>
      </div>
    `;
  }
  document.getElementById("resumeViewOverlay").classList.add("show");
}
function closeResumeViewModal(){
  document.getElementById("resumeViewOverlay").classList.remove("show");
  // Clear the iframe src to stop the PDF renderer
  document.getElementById("resumeViewBody").innerHTML = "";
}
document.getElementById("resumeViewClose").addEventListener("click", closeResumeViewModal);
document.getElementById("resumeViewCloseBtn").addEventListener("click", closeResumeViewModal);
document.getElementById("resumeViewOverlay").addEventListener("click", (e)=>{ if(e.target===document.getElementById("resumeViewOverlay")) closeResumeViewModal(); });

/* ============================================================
   Resume Manager — Delete modal
   ============================================================ */
function openResumeDeleteModal(id){
  const r = state.resumes.find(r=>r.id===id);
  if(!r) return;
  state.resumeDeleteTargetId = id;
  const usage = resumeUsageCount(id);
  document.getElementById("resumeDeleteText").textContent =
    `Delete "${r.name}"? ` +
    (usage > 0
      ? `It's currently linked to ${usage} application${usage!==1?"s":""} — those applications will keep showing its name, but the file can no longer be viewed or downloaded. `
      : "") +
    `This can't be undone.`;
  document.getElementById("resumeDeleteOverlay").classList.add("show");
}
function closeResumeDeleteModal(){
  document.getElementById("resumeDeleteOverlay").classList.remove("show");
  state.resumeDeleteTargetId = null;
}
document.getElementById("resumeDeleteClose").addEventListener("click", closeResumeDeleteModal);
document.getElementById("resumeDeleteCancelBtn").addEventListener("click", closeResumeDeleteModal);
document.getElementById("resumeDeleteOverlay").addEventListener("click", (e)=>{ if(e.target===document.getElementById("resumeDeleteOverlay")) closeResumeDeleteModal(); });
document.getElementById("resumeDeleteConfirmBtn").addEventListener("click", ()=>{
  const id = state.resumeDeleteTargetId;
  if(!id) return;
  const r = state.resumes.find(r=>r.id===id);
  const name = r ? r.name : "Resume";
  state.resumes = state.resumes.filter(r=>r.id!==id);
  // Applications that referenced this resume by id keep a stale id (not harmful —
  // getResumeNameById will return null, badge shows "—"). This preserves the historical
  // record without pointing to a deleted file.
  saveResumes();
  populateResumeSelects();
  renderResumeGrid();
  renderResumeAnalytics();
  renderTable(); // refresh badges
  closeResumeDeleteModal();
  showToast(`"${name}" deleted.`, "success");
});

/* ============================================================
   Init
   ============================================================ */
function init(){
  initTheme();
  populateStatusSelects();
  state.apps = loadApps();
  state.resumes = loadResumes();
  if(localStorage.getItem(STORAGE_KEY) === null){
    saveApps();
  }
  populateResumeSelects();
  renderAll();
}
init();

})();
