/**
 * parseRankingSheet.js
 * Parses the "Capline Ranking" tab layout:
 *
 *   [Company Title]                          <- single non-empty cell
 *   [Header Row 1: months]                   <- "S.No","Keywords","Jun 26",(blank,blank,blank for merged span),"May 26","Apr 26",...
 *   [Header Row 2: week sub-labels]          <- "","","26 Jun","19 Jun","12 Jun","5 Jun","","","",...  (blank under direct months)
 *   [Keyword Row] [Keyword Row] ...
 *   (blank row)
 *   [Next Company Title]
 *   ...
 *
 * Any month whose columns carry week sub-labels gets averaged into a single
 * monthly value. Months with a single direct column are used as-is.
 */

function isRowEmpty(row) {
  return !row || row.every((c) => !c || String(c).trim() === "");
}

function nonEmptyCount(row) {
  if (!row) return 0;
  return row.filter((c) => c && String(c).trim() !== "").length;
}

function isTitleRow(row) {
  return nonEmptyCount(row) === 1 && row[0] && String(row[0]).trim() !== "";
}

function isHeaderRow1(row) {
  if (!row || row.length < 2) return false;
  const first = String(row[0] || "").trim().toLowerCase().replace(/[^a-z]/g, "");
  const second = String(row[1] || "").trim().toLowerCase();
  return ["sno", "slno", "srno"].includes(first) || second === "keywords" || second.includes("keyword");
}

// Row 2 (week sub-header) always has empty S.No and Keywords columns,
// but data rows always have a value in S.No. This distinguishes them.
function isSubHeaderRow(row) {
  if (!row) return false;
  const first = String(row[0] || "").trim();
  const second = String(row[1] || "").trim();
  return first === "" && second === "";
}

function normalizeNum(val) {
  if (val === undefined || val === null) return null;
  const trimmed = String(val).trim();
  if (trimmed === "" || trimmed === "-") return null;
  const num = parseFloat(trimmed.replace(/[^\d.]/g, ""));
  return isNaN(num) ? null : num;
}

function average(nums) {
  const valid = nums.filter((n) => n !== null);
  if (valid.length === 0) return null;
  const avg = valid.reduce((a, b) => a + b, 0) / valid.length;
  return Math.round(avg * 10) / 10; // round to 1 decimal
}

function buildColumnMonthMap(headerRow1, headerRow2, totalCols) {
  const colInfo = [];
  let currentMonth = null;
  for (let col = 2; col < totalCols; col++) {
    const monthCell = String((headerRow1 && headerRow1[col]) || "").trim();
    if (monthCell !== "") currentMonth = monthCell;
    const weekCell = String((headerRow2 && headerRow2[col]) || "").trim();
    colInfo.push({ col, month: currentMonth, hasWeekLabel: weekCell !== "" });
  }
  return colInfo;
}

function parseRankingRows(rows) {
  const companies = [];
  let i = 0;

  while (i < rows.length) {
    const row = rows[i] || [];

    if (isRowEmpty(row)) {
      i++;
      continue;
    }

    if (isTitleRow(row)) {
      const companyName = String(row[0]).trim();
      let j = i + 1;
      while (j < rows.length && isRowEmpty(rows[j])) j++;

      if (j < rows.length && isHeaderRow1(rows[j])) {
        const headerRow1 = rows[j];
        let k = j + 1;
        let headerRow2 = null;

        if (k < rows.length && isSubHeaderRow(rows[k])) {
          headerRow2 = rows[k];
          k++;
        }

        const maxCols = Math.max(
          headerRow1 ? headerRow1.length : 0,
          headerRow2 ? headerRow2.length : 0
        );
        const colInfo = buildColumnMonthMap(headerRow1, headerRow2, maxCols);

        const months = [];
        colInfo.forEach((c) => {
          if (c.month && !months.includes(c.month)) months.push(c.month);
        });

        const dataRows = [];
        while (k < rows.length && !isRowEmpty(rows[k]) && !isTitleRow(rows[k]) && !isHeaderRow1(rows[k])) {
          dataRows.push(rows[k]);
          k++;
        }

        const keywords = dataRows
          .map((r) => {
            const sNo = String(r[0] || "").trim();
            const keyword = String(r[1] || "").trim();
            const values = {};

            months.forEach((month) => {
              const colsForMonth = colInfo.filter((c) => c.month === month);
              const nums = colsForMonth.map((c) => normalizeNum(r[c.col]));
              const hasMultiple = colsForMonth.length > 1;
              if (hasMultiple) {
                const avg = average(nums);
                values[month] = avg === null ? "-" : avg;
              } else {
                values[month] = nums[0] === null ? "-" : nums[0];
              }
            });

            return { sNo, keyword, values };
          })
          .filter((kw) => kw.keyword);

        companies.push({ name: companyName, months, keywords });
        i = k;
        continue;
      } else {
        i++;
        continue;
      }
    }

    i++;
  }

  return companies;
}

module.exports = { parseRankingRows };
