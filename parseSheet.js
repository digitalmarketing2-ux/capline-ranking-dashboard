/**
 * parseSheet.js
 * Converts raw Google Sheet row data into structured report sections.
 *
 * Expected layout (repeating, stacked vertically in one tab):
 *   [Company Title]                 <- single non-empty cell, e.g. "Capline Dental Services"
 *   (blank row, optional)
 *   [Keyword/Section Title]         <- single non-empty cell, e.g. "Dental Billing and Collection"
 *   [Header Row]                    <- "S No.", "Website", "May 26", "Apr 26", ...
 *   [Data Row] [Data Row] ...       <- "1", "site.com", "2", "2", ...
 *   (blank row)
 *   [Keyword/Section Title]
 *   [Header Row]
 *   ...
 *   (blank row(s))
 *   [Next Company Title]
 *   ...
 */

function isRowEmpty(row) {
  return !row || row.every((c) => !c || String(c).trim() === "");
}

function nonEmptyCount(row) {
  if (!row) return 0;
  return row.filter((c) => c && String(c).trim() !== "").length;
}

function isHeaderRow(row) {
  if (!row || row.length < 2) return false;
  const first = String(row[0] || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z]/g, ""); // strip punctuation/spaces/periods
  const second = String(row[1] || "").trim().toLowerCase();
  const firstMatches = ["sno", "slno", "srno", "snumber", "no"].includes(first);
  const secondMatches = second === "website" || second.includes("website");
  return firstMatches || secondMatches;
}

function isTitleRow(row) {
  // Exactly one non-empty cell, and that cell is in the first column (or close to it)
  return nonEmptyCount(row) === 1 && row[0] && String(row[0]).trim() !== "";
}

function parseSheetRows(rows) {
  const companies = [];
  let currentCompany = null;
  let i = 0;

  while (i < rows.length) {
    const row = rows[i] || [];

    if (isRowEmpty(row)) {
      i++;
      continue;
    }

    if (isTitleRow(row)) {
      // Look ahead to figure out if this is a Company title or a Keyword/Section title.
      // A Keyword/Section title is immediately (skipping blank rows) followed by a Header row.
      // A Company title is followed by another title row (the first keyword section) eventually.
      let j = i + 1;
      while (j < rows.length && isRowEmpty(rows[j])) j++;

      if (j < rows.length && isHeaderRow(rows[j])) {
        // This title row is a KEYWORD/SECTION title
        const sectionTitle = String(row[0]).trim();
        const headerRow = rows[j];
        const months = headerRow.slice(2).map((m) => String(m || "").trim()).filter(Boolean);

        let k = j + 1;
        const dataRows = [];
        while (k < rows.length && !isRowEmpty(rows[k]) && !isTitleRow(rows[k]) && !isHeaderRow(rows[k])) {
          dataRows.push(rows[k]);
          k++;
        }

        const websites = dataRows.map((r) => {
          const sNo = String(r[0] || "").trim();
          const website = String(r[1] || "").trim();
          const values = {};
          months.forEach((month, idx) => {
            const val = r[2 + idx];
            values[month] = val === undefined || val === "" ? "-" : String(val).trim();
          });
          return { sNo, website, values };
        }).filter((w) => w.website);

        if (!currentCompany) {
          // No company title was found before this section; create a generic one
          currentCompany = { name: "Report", sections: [] };
          companies.push(currentCompany);
        }

        currentCompany.sections.push({
          title: sectionTitle,
          months,
          websites,
        });

        i = k;
        continue;
      } else {
        // This title row is a COMPANY title
        currentCompany = { name: String(row[0]).trim(), sections: [] };
        companies.push(currentCompany);
        i++;
        continue;
      }
    }

    // Fallback: unrecognized row, skip it
    i++;
  }

  return companies;
}

module.exports = { parseSheetRows };
