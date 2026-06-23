import os
from flask import Flask, jsonify, send_from_directory
from flask_cors import CORS
import gspread
from google.oauth2.service_account import Credentials
from dotenv import load_dotenv

load_dotenv()
app = Flask(__name__, static_folder=".")
CORS(app)

SCOPES = [
    "https://www.googleapis.com/auth/spreadsheets.readonly",
    "https://www.googleapis.com/auth/drive.readonly"
]

MONTH_ORDER = [
    "Mar 23","Apr 23","May 23","Jun 23","Jul 23","Aug 23","Sep 23","Oct 23","Nov 23","Dec 23",
    "Jan 24","Feb 24","Mar 24","Apr 24","May 24","Jun 24","Jul 24","Aug 24","Sep 24","Oct 24","Nov 24","Dec 24",
    "Jan 25","Feb 25","Mar 25","Apr 25","May 25","Jun 25","Jul 25","Aug 25","Sep 25","Sept 25","Oct 25","Nov 25","Dec 25",
    "Jan 26","Feb 26","Mar 26","Apr 26","May 26","Jun 26"
]

def sort_months(months):
    def key(m):
        try: return MONTH_ORDER.index(m)
        except: return 999
    return sorted(months, key=key)

def is_header(row):
    f = row[0].strip().lower().replace(".","").replace(" ","")
    return f in ("sno","sns")

def is_data(row):
    try:
        int(row[0].strip())
        return True
    except:
        return False

def is_empty(row):
    return not any(c.strip() for c in row)

def parse_sheet(ws):
    all_rows = ws.get_all_values()
    sections = []
    current_section = None
    current_category = None
    current_months = []

    for row in all_rows:
        if is_empty(row):
            continue
        first = row[0].strip()
        second = row[1].strip() if len(row) > 1 else ""

        if is_header(row):
            current_months = []
            for cell in row[2:]:
                c = cell.strip()
                if c and c.lower() not in ("monthly avg rank","avg rank","average rank"):
                    current_months.append(c)
            if current_category is not None:
                current_category["months"] = current_months[:]
            continue

        if is_data(row):
            if current_category is not None:
                website = second
                ranks = {}
                mi = 0
                for cell in row[2:]:
                    if mi >= len(current_months):
                        break
                    c = cell.strip()
                    if c.lower() not in ("monthly avg rank","avg rank","average rank"):
                        ranks[current_months[mi]] = c if c else "-"
                        mi += 1
                current_category["rows"].append({
                    "s_no": int(first),
                    "website": website,
                    "ranks": ranks
                })
            continue

        non_empty = [c for c in row if c.strip()]
        if len(non_empty) == 1 and first:
            section_names = ["capline dental services","capline healthcare management","capline healthcare"]
            if first.lower() in section_names:
                if current_section:
                    sections.append(current_section)
                current_section = {"section": first, "categories": []}
                current_category = None
            else:
                if current_section is None:
                    current_section = {"section": "Capline Dental Services", "categories": []}
                current_category = {"name": first, "months": current_months[:], "rows": []}
                current_section["categories"].append(current_category)

    if current_section:
        sections.append(current_section)

    for section in sections:
        for cat in section["categories"]:
            cat["months"] = sort_months(cat["months"])

    return sections

@app.route("/api/rankings")
def rankings():
    try:
        creds = Credentials.from_service_account_file("credentials.json", scopes=SCOPES)
        client = gspread.authorize(creds)
        sheet = client.open_by_key(os.getenv("GOOGLE_SHEET_ID"))
        ws = sheet.worksheet("Competitor Benchmarking Report")
        data = parse_sheet(ws)
        return jsonify({"status": "ok", "data": data})
    except Exception as e:
        import traceback
        return jsonify({"status": "error", "message": str(e), "trace": traceback.format_exc()}), 500

@app.route("/")
def index():
    return send_from_directory(".", "dashboard.html")

if __name__ == "__main__":
    app.run(debug=True, port=5000)
