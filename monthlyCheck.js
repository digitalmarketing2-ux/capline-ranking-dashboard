// Run this daily via cron. It only actually sends the report
// if today is the last calendar day of the month.
const { sendReports } = require("./sendReports");

function isLastDayOfMonth() {
  const today = new Date();
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);
  return tomorrow.getDate() === 1;
}

(async () => {
  if (!isLastDayOfMonth()) {
    console.log(`${new Date().toISOString()} - Not the last day of the month, skipping.`);
    process.exit(0);
  }

  console.log(`${new Date().toISOString()} - Last day of month, sending reports...`);
  try {
    await sendReports();
    console.log("Monthly reports sent successfully.");
    process.exit(0);
  } catch (err) {
    console.error("Failed to send monthly reports:", err);
    process.exit(1);
  }
})();
