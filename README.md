# ApplyPilot AI

A local-first job application tracker with built-in AI-style analysis for parsing job postings, tracking your pipeline, and recommending which resume version to use for each role. Everything runs entirely in your browser — there's no backend, no account, and no data ever leaves your machine.

Built for job seekers who are applying to a high volume of roles (new grads, interns, career switchers) and want a single place to track status, surface insights from a pasted job description, and see their pipeline at a glance.

---

## Features

**Quick Add Job**
Click "Quick Add Job" and either paste a job posting URL or paste the full job description text. ApplyPilot AI scans the pasted text and automatically extracts:
- Company name
- Job title
- Location (including detection of Remote / Hybrid roles)
- A short job summary
- Required skills
- Preferred skills

All extracted fields are shown in an editable preview before saving, so you can correct anything the heuristics get wrong before it's added to your tracker.

**Application Tracker**
Every application stores Company, Job Title, Job Link, Date Applied, Location, Status, and Notes. You can add applications manually via the standard "Add Application" form, or generate them automatically with Quick Add.

**Nine-Stage Status Pipeline**
Wishlist → Applied → Online Assessment → Recruiter Screen → Interview → Final Round → Offer, plus Rejected and Withdrawn as terminal states. The "Pipeline Strip" on the dashboard visualizes how many applications are sitting in each stage — click any stage to filter your table down to it instantly.

**AI Analysis per Application**
Every application that was created (or later analyzed) from a job description gets an AI Analysis panel: a generated summary of the role, a list of required skills, a list of preferred skills, and a recommended resume version with a short rationale.

**Resume Recommendation Engine**
Based on the skills and title detected in a job posting, ApplyPilot AI suggests which resume to send: Software Engineer Resume, Software Developer Resume, or Data Science/Analytics Resume — useful if you maintain multiple tailored resume versions for different role types.

**Dashboard Analytics**
At-a-glance counters for Total Applications, Wishlist, Applied, Interviews, Offers, and Rejections, plus a secondary row showing Active applications and your overall Response Rate.

**Search, Filter, and Sort**
Search across company/title/notes, filter by status, and sort by date applied (ascending or descending) from the Applications table.

**Light & Dark Mode**
Toggle between a dark and light theme; your preference is remembered between visits.

**Fully Responsive**
Works on desktop, tablet, and mobile, with a collapsible sidebar and a card-based layout on small screens in place of the data table.

**Local-First & Private**
All data is stored in your browser's `localStorage`. Nothing is sent to a server. Clearing your browser data for the site will clear your tracker, so it's worth occasionally exporting/backing up if you rely on it heavily (see Notes below).

---

## Technologies Used

- **HTML5** — semantic, single-page markup
- **CSS3** — custom properties (CSS variables) for theming, flexbox/grid layout, no CSS framework
- **Vanilla JavaScript (ES6+)** — no frameworks, no build step, no bundler, no dependencies
- **Browser `localStorage` API** — all persistence, no backend or database

The "AI" features are a deterministic, rule-based heuristic engine (keyword and pattern matching) that runs entirely client-side. This means extraction is instant and works offline, but it is not a true machine-learning model — always review extracted fields before saving, especially for postings with unusual formatting.

---

## Local Setup Instructions

You don't need Node.js, npm, or any build tools. ApplyPilot AI is three static files.

### Option 1: Just open it
1. Download or clone this repository.
2. Double-click `index.html`, or right-click it and choose "Open with" your browser.
3. That's it — the app is running.

### Option 2: Run a local static server (recommended for development)
Some browsers restrict certain behaviors when opening `index.html` directly via `file://`. A local server avoids that entirely.

If you have Python installed:
```bash
cd applypilot-ai
python3 -m http.server 8000
```
Then open `http://localhost:8000` in your browser.

If you have Node.js installed:
```bash
cd applypilot-ai
npx serve
```
Then open the URL it prints (typically `http://localhost:3000`).

---

## GitHub Pages Deployment Instructions

These steps assume you're starting from zero — no existing GitHub repository required. Total time: about 5 minutes.

### Step 1: Create a GitHub account (skip if you already have one)
Go to [github.com](https://github.com) and sign up for a free account.

### Step 2: Create a new repository
1. Click the **+** icon in the top-right corner of GitHub, then click **New repository**.
2. Name it something like `applypilot-ai`.
3. Set it to **Public** (GitHub Pages on the free tier requires a public repo, unless you have GitHub Pro/Team/Enterprise).
4. Do **not** check "Add a README file" — you already have one.
5. Click **Create repository**.

### Step 3: Upload your files
On the new repository's page, GitHub will show you a "Quick setup" screen.
1. Click the link that says **uploading an existing file**.
2. Drag and drop all four files into the upload box: `index.html`, `styles.css`, `script.js`, `README.md`.
3. Scroll down and click **Commit changes**.

(Alternative, if you're comfortable with Git command line:)
```bash
git init
git add index.html styles.css script.js README.md
git commit -m "Initial commit: ApplyPilot AI"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/applypilot-ai.git
git push -u origin main
```

### Step 4: Enable GitHub Pages
1. In your repository, click the **Settings** tab (top of the repo page).
2. In the left sidebar, click **Pages**.
3. Under "Build and deployment," find **Source** and select **Deploy from a branch**.
4. Under "Branch," select **main** and keep the folder set to **/ (root)**.
5. Click **Save**.

### Step 5: Access your live site
1. Wait about 1–2 minutes for GitHub to build and deploy your site.
2. Refresh the Settings → Pages screen. A green banner will appear with your live URL, in the form:
   ```
   https://YOUR-USERNAME.github.io/applypilot-ai/
   ```
3. Click it — ApplyPilot AI is now live and accessible from any device with a browser.

### Updating your site later
Any time you want to change something, either upload new versions of the files through the GitHub web UI (repository → "Add file" → "Upload files," it will overwrite files with matching names) or, if using Git locally, commit and `git push` your changes. GitHub Pages automatically redeploys within a minute or two of any push to the configured branch.

---

## Notes & Limitations

- **Data lives in your browser only.** Using the app in a different browser, a different device, or an incognito/private window will show an empty tracker, since `localStorage` is scoped per-browser-per-device. There is no sync or cloud backup.
- **The job-description parser is heuristic, not a real AI model.** It uses keyword lists and pattern matching tuned against common formats (LinkedIn, Greenhouse, Lever, Workday postings). It works well on typical postings but can occasionally mis-extract company name, title, or location on unusually formatted text — always check the preview before saving.
- **Quick Add via "Paste Job URL"** stores the link as your Job Link field but does not fetch or read the page content (the app has no backend and makes no network requests). For automatic field extraction, paste the job description text instead.
