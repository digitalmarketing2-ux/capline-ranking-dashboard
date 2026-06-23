require("dotenv").config();
const fetch = require("node-fetch");
const nodemailer = require("nodemailer");

const AUTH_USER = process.env.AUTH_USER;
const AUTH_PASS = process.env.AUTH_PASS;
const authHeader = "Basic " + Buffer.from(`${AUTH_USER}:${AUTH_PASS}`).toString("base64");

const GMAIL_USER = process.env.GMAIL_USER;
const GMAIL_APP_PASSWORD = process.env.GMAIL_APP_PASSWORD;

const RECIPIENTS = (process.env.REPORT_RECIPIENTS || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

function monthYear() {
  return new Date().toLocaleDateString("en-US", { month: "short", year: "numeric" });
}

async function fetchHtml(url) {
  const res = await fetch(url, { headers: { Authorization: authHeader } });
  if (!res.ok) {
    throw new Error(`Failed to fetch ${url}: ${res.status} ${res.statusText}`);
  }
  return res.text();
}

async function sendReports() {
  if (!GMAIL_USER || !GMAIL_APP_PASSWORD) {
    throw new Error("GMAIL_USER / GMAIL_APP_PASSWORD not set in .env");
  }
  if (RECIPIENTS.length === 0) {
    throw new Error("No recipients set in REPORT_RECIPIENTS (.env)");
  }

  const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: { user: GMAIL_USER, pass: GMAIL_APP_PASSWORD },
  });

  const my = monthYear();

  const benchmarkingHtml = await fetchHtml("http://localhost:3000/");
  const rankingHtml = await fetchHtml("http://localhost:3001/");

  const benchmarkingSubject = `Monthly Report on Benchmarking Capline Dental Website & Capline Healthcare Website with Competitors on Google Ranking - ${my}`;
  const rankingSubject = `Monthly Status of Capline Healthcare Website Keyword Ranking Report - ${my}`;

  await transporter.sendMail({
    from: GMAIL_USER,
    to: RECIPIENTS.join(", "),
    subject: benchmarkingSubject,
    html: benchmarkingHtml,
  });
  console.log("Sent:", benchmarkingSubject);

  await transporter.sendMail({
    from: GMAIL_USER,
    to: RECIPIENTS.join(", "),
    subject: rankingSubject,
    html: rankingHtml,
  });
  console.log("Sent:", rankingSubject);
}

// Allow running directly: `node sendReports.js`
if (require.main === module) {
  sendReports()
    .then(() => {
      console.log("Done.");
      process.exit(0);
    })
    .catch((err) => {
      console.error("Error sending reports:", err);
      process.exit(1);
    });
}

module.exports = { sendReports };
