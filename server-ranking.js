require("dotenv").config();
const express = require("express");
const basicAuth = require("express-basic-auth");
const { google } = require("googleapis");
const { parseRankingRows } = require("./parseRankingSheet");

const app = express();
const PORT = process.env.RANKING_PORT || 3001;
const CACHE_MS = (parseInt(process.env.CACHE_MINUTES, 10) || 10) * 60 * 1000;
const RANKING_TAB = process.env.RANKING_SHEET_TAB || "Capline Ranking";

// ---- Auth ----
app.use(
  basicAuth({
    users: { [process.env.AUTH_USER]: process.env.AUTH_PASS },
    challenge: true,
    realm: "Capline Keyword Ranking Report",
  })
);

// ---- Google Sheets client ----
const auth = new google.auth.GoogleAuth({
  keyFile: process.env.GOOGLE_APPLICATION_CREDENTIALS,
  scopes: ["https://www.googleapis.com/auth/spreadsheets.readonly"],
});

let cache = { data: null, fetchedAt: 0 };

async function fetchRankingData(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && cache.data && now - cache.fetchedAt < CACHE_MS) {
    return cache.data;
  }

  const client = await auth.getClient();
  const sheets = google.sheets({ version: "v4", auth: client });

  const range = `'${RANKING_TAB}'`;
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: process.env.SHEET_ID,
    range,
  });

  const rows = res.data.values || [];
  const companies = parseRankingRows(rows);

  cache = { data: companies, fetchedAt: now };
  return companies;
}

function analyzeRankingCompany(company) {
  const months = company.months;
  const keywordResults = company.keywords.map((kw) => {
    const latestMonth = months[0];
    const prevMonth = months.length > 1 ? months[1] : null;
    const latest = kw.values[latestMonth] === "-" ? null : kw.values[latestMonth];
    const previous = prevMonth ? (kw.values[prevMonth] === "-" ? null : kw.values[prevMonth]) : null;

    let status;
    if (latest === null && previous === null) status = "no-data";
    else if (latest !== null && previous === null) status = "new";
    else if (latest === null && previous !== null) status = "dropped";
    else if (latest < previous) status = "improved";
    else if (latest > previous) status = "declined";
    else status = "same";

    return { keyword: kw.keyword, status, latest, previous, latestMonth, prevMonth };
  });

  const improved = keywordResults.filter((k) => k.status === "improved" || k.status === "new").length;
  const declined = keywordResults.filter((k) => k.status === "declined" || k.status === "dropped").length;
  const same = keywordResults.filter((k) => k.status === "same").length;
  const total = keywordResults.length;

  let summary;
  if (total === 0) {
    summary = "No keyword data available.";
  } else {
    summary = `${improved} of ${total} keyword${total !== 1 ? "s" : ""} improved`;
    if (declined > 0) summary += `, ${declined} declined`;
    if (same > 0) summary += `, ${same} unchanged`;
    summary += " vs previous month.";
  }

  return { keywordResults, summary, improved, declined, same, total };
}

// ---- Routes ----
app.get("/", async (req, res) => {
  try {
    const companies = await fetchRankingData();
    res.send(renderRankingPage(companies, cache.fetchedAt));
  } catch (err) {
    console.error(err);
    res.status(500).send(
      `<pre style="padding:2rem;font-family:monospace;color:#b00">Error loading ranking sheet:\n\n${escapeHtml(
        err.message
      )}</pre>`
    );
  }
});

app.get("/refresh", async (req, res) => {
  try {
    await fetchRankingData(true);
    res.redirect("/");
  } catch (err) {
    console.error(err);
    res.status(500).send(`Error refreshing: ${escapeHtml(err.message)}`);
  }
});

app.get("/debug-raw", async (req, res) => {
  try {
    const client = await auth.getClient();
    const sheets = google.sheets({ version: "v4", auth: client });
    const range = `'${RANKING_TAB}'`;
    const result = await sheets.spreadsheets.values.get({
      spreadsheetId: process.env.SHEET_ID,
      range,
    });
    const rows = result.data.values || [];
    res.json({ rowCount: rows.length, rows: rows.slice(0, 40) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`Capline Ranking dashboard running on port ${PORT}`);
});

// ---- Rendering ----
function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function sharedStyles() {
  return `
  :root {
    --navy: #2e5496;
    --navy-dark: #1f3d72;
    --border: #222;
    --bg: #f4f6fa;
  }
  * { box-sizing: border-box; }
  body {
    font-family: "Segoe UI", Arial, sans-serif;
    background: var(--bg);
    margin: 0;
    padding: 0 0 4rem 0;
    color: #1a1a1a;
  }
  header.topbar {
    background: var(--navy-dark);
    color: #fff;
    padding: 1.25rem 2rem;
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
  header.topbar h1 { margin: 0; font-size: 1.4rem; font-weight: 700; }
  header.topbar .meta { font-size: 0.85rem; opacity: 0.85; text-align: right; }
  header.topbar a.refresh {
    color: #fff;
    background: rgba(255,255,255,0.15);
    border: 1px solid rgba(255,255,255,0.4);
    padding: 0.35rem 0.8rem;
    border-radius: 4px;
    text-decoration: none;
    font-size: 0.8rem;
    margin-left: 0.75rem;
  }
  header.topbar a.refresh:hover { background: rgba(255,255,255,0.3); }
  main { max-width: 1500px; margin: 2rem auto; padding: 0 2rem; }
  .company { margin-bottom: 3rem; }
  .company-title { font-size: 1.3rem; text-decoration: underline; margin: 0 0 1rem 0; font-weight: 700; }
  .analysis-box {
    background: #fff; border: 1px solid #d8dee9; border-left: 4px solid var(--navy);
    border-radius: 4px; padding: 1rem 1.25rem; margin-bottom: 1.5rem;
  }
  .analysis-summary { font-weight: 700; font-size: 1rem; margin-bottom: 0.85rem; color: var(--navy-dark); }
  .trend-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 0.6rem; }
  .trend-badge {
    display: flex; align-items: flex-start; gap: 0.6rem; padding: 0.5rem 0.7rem;
    border-radius: 4px; background: #f5f7fa; border: 1px solid #e3e7ee;
  }
  .trend-icon { font-size: 1.1rem; line-height: 1; margin-top: 0.1rem; }
  .trend-keyword { font-weight: 700; font-size: 0.85rem; }
  .trend-detail { font-size: 0.78rem; color: #555; margin-top: 0.1rem; }
  .trend-improved { border-color: #bfe6c4; background: #f0faf1; }
  .trend-improved .trend-icon { color: #1f8a3a; }
  .trend-declined { border-color: #f3c4c4; background: #fdf2f2; }
  .trend-declined .trend-icon { color: #c0392b; }
  .trend-same { border-color: #d9d9d9; background: #f7f7f7; }
  .trend-same .trend-icon { color: #777; }
  .trend-new { border-color: #bcdcf5; background: #f0f8fe; }
  .trend-new .trend-icon { color: #1565a8; }
  .trend-dropped { border-color: #f3c4c4; background: #fdf2f2; }
  .trend-dropped .trend-icon { color: #c0392b; }
  .trend-no-data { border-color: #e3e3e3; background: #fafafa; }
  .trend-no-data .trend-icon { color: #aaa; }
  .section-box { border: 1px solid var(--border); margin-bottom: 2.5rem; background: #fff; }
  .section-title-bar { font-weight: 700; font-size: 1.05rem; padding: 0.75rem 1rem; border-bottom: 1px solid var(--border); }
  table { border-collapse: collapse; width: 100%; }
  thead th {
    background: var(--navy); color: #fff; font-weight: 700; text-align: center;
    padding: 0.6rem 0.5rem; border: 1px solid var(--navy-dark); white-space: nowrap; font-size: 0.9rem;
  }
  thead th.website-col, tbody td.website-col { text-align: left; padding-left: 1rem; }
  tbody td { text-align: center; padding: 0.55rem 0.5rem; border: 1px solid #ccc; font-weight: 600; font-size: 0.9rem; }
  tbody tr:nth-child(even) { background: #fafafa; }
  tbody a { color: #1a55c5; text-decoration: underline; font-weight: 700; }
  tbody td.sno-col { font-weight: 700; }
  @media (max-width: 800px) {
    main { padding: 0 0.75rem; }
    header.topbar { padding: 1rem; }
    thead th, tbody td { font-size: 0.75rem; padding: 0.4rem 0.3rem; }
  }
  `;
}

function renderRankingPage(companies, fetchedAt) {
  const lastUpdated = new Date(fetchedAt).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });

  const reportMonthYear = new Date().toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
  });
  const reportTitle = `Monthly Status of Capline Healthcare Website Keyword Ranking Report - ${reportMonthYear}`;

  const companyBlocks = companies
    .map((company) => {
      const analysis = analyzeRankingCompany(company);
      return `
        <section class="company">
          <h2 class="company-title">${escapeHtml(company.name)}</h2>
          ${renderRankingAnalysis(analysis)}
          ${renderRankingTable(company)}
        </section>
      `;
    })
    .join("\n");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escapeHtml(reportTitle)}</title>
<style>${sharedStyles()}</style>
</head>
<body>
  <header class="topbar">
    <h1>${escapeHtml(reportTitle)}</h1>
    <div class="meta">
      Last updated: ${lastUpdated}
      <a class="refresh" href="/refresh">Refresh now</a>
    </div>
  </header>
  <main>
    ${companyBlocks || "<p>No data found in the sheet.</p>"}
  </main>
</body>
</html>`;
}

function renderRankingAnalysis(analysis) {
  const badges = analysis.keywordResults
    .map((k) => {
      const icon = { improved: "▲", declined: "▼", same: "●", new: "★", dropped: "✕", "no-data": "–" }[k.status];
      const label = {
        improved: "Improved",
        declined: "Declined",
        same: "No change",
        new: "Newly ranking",
        dropped: "Dropped out",
        "no-data": "No data",
      }[k.status];
      const detail =
        k.latest !== null && k.previous !== null
          ? `${escapeHtml(String(k.prevMonth))}: ${k.previous} → ${escapeHtml(String(k.latestMonth))}: ${k.latest}`
          : k.latest !== null
          ? `Now ranking at ${k.latest}`
          : k.previous !== null
          ? `Was ${k.previous}, now unranked`
          : "No ranking data";

      return `
        <div class="trend-badge trend-${k.status}">
          <span class="trend-icon">${icon}</span>
          <div class="trend-text">
            <div class="trend-keyword">${escapeHtml(k.keyword)}</div>
            <div class="trend-detail">${label} &middot; ${detail}</div>
          </div>
        </div>
      `;
    })
    .join("\n");

  return `
    <div class="analysis-box">
      <div class="analysis-summary">${escapeHtml(analysis.summary)}</div>
      <div class="trend-grid">${badges}</div>
    </div>
  `;
}

function renderRankingTable(company) {
  const headerCols = company.months.map((m) => `<th>${escapeHtml(m)}</th>`).join("");
  const rows = company.keywords
    .map((kw) => {
      const valueCells = company.months
        .map((m) => `<td>${escapeHtml(String(kw.values[m] ?? "-"))}</td>`)
        .join("");
      return `<tr><td class="sno-col">${escapeHtml(kw.sNo)}</td><td class="website-col">${escapeHtml(kw.keyword)}</td>${valueCells}</tr>`;
    })
    .join("\n");

  return `
    <div class="section-box">
      <table>
        <thead>
          <tr>
            <th>S.No</th>
            <th class="website-col">Keywords</th>
            ${headerCols}
          </tr>
        </thead>
        <tbody>
          ${rows}
        </tbody>
      </table>
    </div>
  `;
}
