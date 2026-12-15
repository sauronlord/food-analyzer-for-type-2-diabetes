"""Build data/foods.json from the food guide spreadsheet.

Usage:  python3 scripts/build_data.py path/to/type2-diabetes-food-guide.xlsx

Adds, on top of the sheet's columns:
  swaps  - ids of tier-1 foods to suggest instead (hand-curated below)
  role   - plate role used by the plate builder (carb, protein, veg, fruit, drink, sweet, snack, extra)
  form   - home / packaged / street ... from the master CSV when available
"""
import json, re, sys, csv, os
import openpyxl

SRC = sys.argv[1] if len(sys.argv) > 1 else "type2-diabetes-food-guide.xlsx"
CSV = sys.argv[2] if len(sys.argv) > 2 else None
OUT = os.path.join(os.path.dirname(__file__), "..", "data", "foods.json")

# ---- hand-curated healthier swaps (ids point at tier-1 foods) ----
G = {
  "drink":   ["P092", "P144", "P134", "P152", "P091"],
  "milky":   ["P155", "B011", "P088", "P092"],
  "coffee":  ["P136", "P134", "P128"],
  "tea":     ["P134", "P152", "P153", "P128"],
  "juice":   ["P164", "P165", "P166", "P174"],
  "mithai":  ["P174", "P164", "P122", "P282"],
  "milksweet": ["P089", "P174", "P155", "P122"],
  "choc":    ["P122", "B023", "P282", "P174"],
  "ice":     ["B044", "P089", "P174"],
  "biscuit": ["B047", "P250", "P249", "P059", "P282"],
  "sugar":   ["P128", "P130"],
  "cereal":  ["P016", "P046", "P242", "P038"],
  "rice":    ["P003", "P005", "B050", "P054x"],
  "bread":   ["P023", "P013", "P012", "P019", "P060"],
  "tiffin":  ["P038", "P033", "P243", "P242", "P079"],
  "upma":    ["B050", "P016", "P242", "P079"],
  "pasta":   ["P049", "B050", "P073"],
  "ricedish": ["P003", "P081", "P065", "P209"],
  "chicken": ["P216", "P215", "P209"],
  "fish":    ["P211", "P220", "P216"],
  "paneer":  ["P095", "P093", "P214"],
  "dal":     ["P068", "P070", "P069"],
  "veg":     ["P203", "P188", "P206", "P205"],
  "fried":   ["P056", "P242", "P249", "P057", "P250"],
  "chaat":   ["P073", "P075", "P249"],
  "pav":     ["P066", "P023", "P073", "P231"],
  "crunch":  ["P250", "P249", "P251", "P252", "P083"],
  "sauce":   ["P277", "P276", "P281"],
  "creamy":  ["P089", "P271", "P277"],
  "oil":     ["P269", "P271"],
  "fat":     ["P271", "P089", "P282"],
  "fruit":   ["P164", "P165", "P174", "P168", "P166"],
  "dryfruit": ["P282", "P283", "P288"],
  "starch":  ["P188", "P176", "P181", "P195"],
  "meat":    ["P213", "P216", "P076"],
  "ready":   ["P242", "P081", "P209", "P056"],
  "soup":    ["P082", "P081"],
}
G["rice"] = ["P003", "P005", "B050", "B054"]

S = {
  # beverages
  "P139": "juice", "B009": ["P141", "P144", "P092"], "P156": ["P089", "B011", "P073", "P077"],
  "B012": ["B011", "P088"], "B018": ["P141", "P144"], "P135": "coffee", "B017": "coffee",
  "B016": "tea", "P133": "tea", "P142": ["P144", "P092", "P141"], "B013": ["P152", "B015", "P144"],
  "B005": "drink", "P148": ["P136", "P152", "P144"], "B057": "milky", "B006": "drink", "B014": "milky",
  "P147": ["P144", "P092", "P141"], "P151": "milky", "P143": ["P144", "P092"], "P137": ["P136", "B011"],
  "P138": "juice", "B010": ["P157x", "P164", "P144"], "B058": ["P091", "P092", "P089"], "P145": ["P146", "P144", "P092"],
  "P149": ["P144", "P092", "B015"], "P140": ["P144", "P141", "P092"], "P150": ["P155", "B011", "P282"],
  "P090": ["P091", "P092", "P089"], "B007": ["P144", "B015", "P146"],
  # cereal
  "P044": "cereal", "P045": "cereal", "B052": "cereal", "P017": ["P016", "P046", "B050"],
  # bakery
  "P257": "biscuit", "B046": "biscuit", "P259": ["P059", "B047", "P250"], "P255": "biscuit",
  "P064": "biscuit", "P260": ["P174", "P122", "P089"], "P264": "biscuit", "P265": "biscuit", "P258": "biscuit",
  "P263": ["P174", "P122", "P250"], "P256": "biscuit", "B049": "biscuit", "P262": ["P016", "P174", "P282"],
  "P254": "biscuit", "P261": ["P174", "P122", "P089"],
  # condiments
  "B039": "sauce", "P270": "oil", "B038": "creamy", "P273": "creamy", "B032": ["P191", "P277"], "B034": ["B035"],
  "P275": ["P277", "P281"], "B037": ["P191", "B040"], "P268": "oil", "B041": ["B040", "P281", "P277"],
  "P280": "sauce", "P279": ["P281", "P277"], "P278": ["P277", "P276"], "P274": ["P277", "P191", "P281"],
  "B036": ["P169", "P174"], "B033": ["B035", "P174"],
  # dairy
  "P098": "fat", "B059": ["P087", "P088", "B011"], "P097": ["P269", "P271"], "P099": ["P093", "P089"], "P096": ["P093", "P089"],
  # fruit
  "P158": "fruit", "P159": "fruit", "P160": "fruit", "P131": "dryfruit", "P171": "dryfruit", "P161": ["P174", "P168", "P164"],
  "P170": "fruit", "P157": ["P164", "P174", "P167"], "P132": "dryfruit",
  # grains
  "P025": ["P060", "P058", "P013"], "P036": "tiffin", "P002": "rice", "P028": "bread", "P030": "tiffin",
  "P004": "rice", "P020": "bread", "P021": "bread", "P024": ["P023", "P058", "P060"], "P048": ["P049", "B050"],
  "P006": "upma", "P037": ["B050", "P038", "P068"], "P031": "tiffin", "P051": "pasta", "P008": "upma",
  "P007": "upma", "P035": "tiffin", "P050": "upma", "P001": "rice", "P027": "bread", "P022": "bread",
  "P040": "bread", "P009": ["P010", "P011", "B054"], "P026": ["P023", "P012", "P013"], "P041": ["P250", "B050", "P073"],
  "P018": ["P019", "P023", "P242"],
  # ice cream
  "P100": "ice", "B045": "ice", "P101": "ice", "B043": "ice",
  # instant
  "B028": "soup", "B029": "ready", "B027": "meat", "B026": "fried", "P047": "pasta", "B031": ["P174", "P089"],
  # mixed
  "P201": "veg", "P234": ["P242", "P056", "P188"], "P236": "chaat", "P228": ["P081", "P003", "P068"],
  "P219": "chicken", "P063": "pav", "P244": ["P066", "P023"], "P102": ["P089", "P103", "P003"],
  "P239": "chaat", "P072": "dal", "P212": "fish", "P204": ["P182", "P203", "P188"], "P227": "ricedish",
  "P034": ["P243", "P033", "P038"], "P055": ["P073", "P023"], "P210": ["P209", "P211"], "P222": ["P209", "P214", "P076"],
  "P235": "fried", "P094": "paneer", "P237": "chaat", "P226": "ricedish", "P229": ["P065", "P003", "P023"],
  "P217": ["P216", "P215"], "P238": "chaat", "P240": ["P216", "P242", "P206"], "P225": ["P003", "P207", "P081"],
  "P052": "fried", "P218": "chicken", "P224": ["P209", "P003", "P215"], "P221": "chicken", "P241": ["P240", "P216", "P242"],
  "P053": ["P066", "P023", "P206"], "P042": ["P073", "P079", "P250"], "P043": "fried", "P233": "fried",
  "P054": "fried", "P230": ["P066", "P023", "P013"],
  # nonveg
  "B063": ["P216", "P209", "P213"], "B061": "meat",
  # nuts
  "P291": ["P290", "P282"],
  # snacks
  "B001": "crunch", "P247": "crunch", "B053": ["P282", "P283", "P288"], "P253": ["P252", "P250"], "P084": ["P083", "P250"],
  "B003": "crunch", "P085": ["P083", "P073"], "P248": "crunch", "B002": "crunch", "P246": "crunch",
  "P267": ["P252", "P059", "P249"], "P245": "crunch",
  # sweets
  "P111": "mithai", "B021": "choc", "B022": "choc", "P109": ["P174", "P164", "P122"], "P113": "mithai",
  "P118": "milksweet", "B019": "choc", "B020": "choc", "P114": "mithai", "P123": ["P122", "P282"],
  "P121": "milksweet", "P110": "mithai", "P112": "mithai", "P116": "mithai", "P117": "milksweet",
  "P115": "mithai", "P119": "milksweet", "P120": "milksweet", "P108": "mithai", "P104": "mithai",
  "B025": ["B023", "P129"], "P107": "mithai", "P105": "milksweet", "P106": "milksweet",
  # sweeteners
  "P126": "sugar", "P127": "sugar", "P125": "sugar", "P124": "sugar",
  # veg
  "P175": "starch", "P180": ["P179", "P164"], "P196": ["P195", "P073", "P188"],
}

PROTEIN = re.compile(r"dal|chana|chole|chhole|rajma|lobia|egg|chicken|fish|prawn|mutton|keema|kebab|paneer|tofu|soya|sprout|moong|besan|pesarattu|chilla|kadhi|sambar|rasam|kootu|tikka|meat|sattu|curd|dahi|raita|lassi|chaas|buttermilk|milk|khandvi|dhokla", re.I)
CARB_MIX = re.compile(r"rice|biryani|pulao|bath|pav|kulche|bhature|dosa|idli|puttu|litti|momos|puri|vada|samosa|pakora|tikki|sabudana|pongal|uttapam|makki", re.I)
STARCHY = {"P175", "P176", "P177", "P178", "P198", "P195", "P196", "P180", "P193", "P194"}


def role(r):
    t, name, fid = r["type"], r["name"], r["id"]
    if t in ("grain", "cereal"): return "carb"
    if t in ("pulse", "nonveg"): return "protein"
    if t == "vegetable": return "carb" if fid in STARCHY else "veg"
    if t == "fruit": return "fruit"
    if t == "beverage": return "drink"
    if t in ("sweet", "ice", "bakery", "sweetener"): return "sweet"
    if t in ("snack", "nuts"): return "snack"
    if t == "condiment": return "extra"
    if t == "dairy": return "extra" if fid in ("P098", "B059", "P097", "P099") else "protein"
    if t == "instant": return "carb"
    if t == "mixed":
        if CARB_MIX.search(name) and not re.search(r"sambar|kadala|chana|saag", name, re.I): return "carb"
        if PROTEIN.search(name): return "protein"
        return "veg"
    return "extra"


def main():
    wb = openpyxl.load_workbook(SRC, read_only=True)
    rows = list(wb["Food list"].iter_rows(min_row=2, values_only=True))
    forms = {}
    if CSV and os.path.exists(CSV):
        for x in csv.DictReader(open(CSV, encoding="utf-8")):
            forms[x["id"]] = (x["form"], x["primary_concern"])
    foods = []
    for name, cat, sev, why, todo, swap, best, typ, cuisine, fid in rows:
        if not fid: continue
        f = {"id": fid, "name": name, "tier": int(sev), "type": typ, "cuisine": cuisine,
             "why": why, "todo": todo, "swapText": swap or "", "best": best == "Yes",
             "form": forms.get(fid, ("", ""))[0], "concern": forms.get(fid, ("", ""))[1]}
        foods.append(f)
    ids = {f["id"]: f for f in foods}
    for f in foods:
        s = S.get(f["id"], [])
        if isinstance(s, str): s = G[s]
        s = [x for x in s if x in ids and ids[x]["tier"] == 1 and x != f["id"]]
        if f["id"] == "P241": s = ["P240"] + s  # steamed momos are tier 2 but still a step down
        f["swaps"] = list(dict.fromkeys(s))
        f["role"] = role(f)
    missing = [f["name"] for f in foods if f["tier"] >= 2 and not f["swaps"]]
    if missing: print("no swaps for:", missing, file=sys.stderr)
    foods.sort(key=lambda f: f["name"].lower())
    with open(OUT, "w", encoding="utf-8") as fh:
        fh.write("[\n" + ",\n".join(json.dumps(f, ensure_ascii=False, separators=(",", ":")) for f in foods) + "\n]\n")
    print(len(foods), "foods ->", OUT)


if __name__ == "__main__":
    main()
