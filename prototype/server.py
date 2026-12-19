import base64
import html
import io
import json
import mimetypes
import os
import re
import time
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote, urlparse

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.environ.get("DATA_DIR", os.path.join(BASE_DIR, "data"))
UPLOAD_DIR = os.environ.get("UPLOAD_DIR", os.path.join(DATA_DIR, "uploads") if os.environ.get("DATA_DIR") else os.path.join(BASE_DIR, "uploads"))
ASSETS_DIR = os.path.join(BASE_DIR, "assets")
SEED_PATH = os.path.join(BASE_DIR, "data", "seed_state.json")
STATE_PATH = os.path.join(DATA_DIR, "state.json")
PIN_PATH = os.path.join(DATA_DIR, "pin.json")
VAPID_PATH = os.path.join(DATA_DIR, "vapid.json")
PUSH_SUBS_PATH = os.path.join(DATA_DIR, "push_subs.json")

SUPABASE_URL = os.environ.get("SUPABASE_URL", "").strip().rstrip("/")
SUPABASE_KEY = os.environ.get("SUPABASE_KEY", "").strip()
SUPABASE_BUCKET = os.environ.get("SUPABASE_BUCKET", "recipe-photos").strip()
SUPABASE_ENABLED = bool(SUPABASE_URL and SUPABASE_KEY)

os.makedirs(DATA_DIR, exist_ok=True)
os.makedirs(UPLOAD_DIR, exist_ok=True)


def _sb_request(method, path, body_bytes=None, content_type="application/json", extra_headers=None):
    headers = {
        "apikey": SUPABASE_KEY,
        "Content-Type": content_type,
        "User-Agent": "RecettesEnFamille/1.0",
    }
    # Legacy JWT keys (eyJ...) need Authorization: Bearer; new sb_secret_ keys must not send it as Bearer.
    if SUPABASE_KEY.startswith("eyJ"):
        headers["Authorization"] = f"Bearer {SUPABASE_KEY}"
    if extra_headers:
        headers.update(extra_headers)
    req = urllib.request.Request(f"{SUPABASE_URL}{path}", data=body_bytes, headers=headers, method=method)
    with urllib.request.urlopen(req, timeout=15) as resp:
        return resp.read()


def sb_get_doc(doc_id):
    raw = _sb_request("GET", f"/rest/v1/app_state?id=eq.{doc_id}&select=data")
    rows = json.loads(raw.decode("utf-8"))
    if rows and isinstance(rows, list):
        return rows[0].get("data")
    return None


def sb_set_doc(doc_id, data):
    payload = json.dumps({"id": doc_id, "data": data}, ensure_ascii=False).encode("utf-8")
    _sb_request(
        "POST",
        "/rest/v1/app_state?on_conflict=id",
        body_bytes=payload,
        extra_headers={"Prefer": "resolution=merge-duplicates,return=minimal"},
    )


def sb_upload_photo(filename, raw_bytes, content_type):
    _sb_request(
        "POST",
        f"/storage/v1/object/{SUPABASE_BUCKET}/{filename}",
        body_bytes=raw_bytes,
        content_type=content_type,
        extra_headers={"x-upsert": "true"},
    )
    return f"{SUPABASE_URL}/storage/v1/object/public/{SUPABASE_BUCKET}/{filename}"

try:
    from pywebpush import webpush, WebPushException
    from py_vapid import Vapid01
    from cryptography.hazmat.primitives import serialization
    PUSH_AVAILABLE = True
except ImportError:
    PUSH_AVAILABLE = False

ICON_RULES = [
    ("oeuf", "ðŸ¥š"), ("Å“uf", "ðŸ¥š"), ("blanc", "ðŸ¥š"), ("jaune", "ðŸ¥š"),
    ("chocolat", "ðŸ«"), ("cacao", "ðŸ«"), ("pralin", "ðŸ«"),
    ("beurre", "ðŸ§ˆ"),
    ("farine", "ðŸŒ¾"), ("maizena", "ðŸŒ½"), ("maÃ¯zena", "ðŸŒ½"),
    ("sucre", "ðŸš"), ("cassonade", "ðŸš"), ("miel", "ðŸ¯"), ("sirop", "ðŸ"),
    ("lait", "ðŸ¥›"), ("crÃ¨me", "ðŸ¥›"), ("creme", "ðŸ¥›"), ("mascarpone", "ðŸ§€"), ("fromage", "ðŸ§€"),
    ("amande", "ðŸŒ°"), ("noisette", "ðŸŒ°"), ("noix", "ðŸŒ°"), ("cacahu", "ðŸ¥œ"), ("arachide", "ðŸ¥œ"),
    ("fraise", "ðŸ“"), ("poire", "ðŸ"), ("pomme de terre", "ðŸ¥”"), ("pomme", "ðŸŽ"),
    ("carotte", "ðŸ¥•"), ("oignon", "ðŸ§…"), ("poireau", "ðŸ¥¬"), ("navet", "ðŸ¥¬"),
    ("crevette", "ðŸ¤"), ("poulet", "ðŸ—"), ("lard", "ðŸ¥“"), ("jambon", "ðŸ¥“"),
    ("levure", "âœ¨"), ("vanille", "ðŸŒ¿"), ("rhum", "ðŸ¥ƒ"), ("sel", "ðŸ§‚"), ("poivre", "ðŸ§‚"),
    ("huile", "ðŸŒ»"), ("eau", "ðŸ’§"), ("biscuit", "ðŸª"), ("pÃ¢te", "ðŸ¥§"), ("pate", "ðŸ¥§"),
]

EQUIPMENT_KEYWORDS = [
    ("moule Ã  cannelÃ©", "Moules Ã  cannelÃ©s"),
    ("moule Ã  mini", "Moules mini-formats"),
    ("moule en silicone", "Moule en silicone"),
    ("moule Ã  tarte", "Moule Ã  tarte"),
    ("moule", "Moule"),
    ("cercle", "Cercle Ã  pÃ¢tisserie"),
    ("batteur", "Batteur Ã©lectrique"),
    ("robot", "Robot pÃ¢tissier"),
    ("mixeur", "Mixeur"),
    ("maryse", "Maryse / spatule"),
    ("spatule", "Spatule"),
    ("fait-tout", "Grand fait-tout"),
    ("casserole", "Casserole"),
    ("bain-marie", "Bain-marie"),
    ("papier parchemin", "Papier sulfurisÃ©"),
    ("papier sulfurisÃ©", "Papier sulfurisÃ©"),
    ("emporte-piÃ¨ce", "Emporte-piÃ¨ces"),
    ("rouleau", "Rouleau Ã  pÃ¢tisserie"),
]


def load_state():
    with open(SEED_PATH, "r", encoding="utf-8") as f:
        seed = json.load(f)

    if SUPABASE_ENABLED:
        data = sb_get_doc("main")
        if data is None:
            initial = seed
            if os.path.exists(STATE_PATH):
                with open(STATE_PATH, "r", encoding="utf-8") as f:
                    initial = json.load(f)
            save_state(initial)
            return initial
    else:
        if not os.path.exists(STATE_PATH):
            save_state(seed)
            return seed
        with open(STATE_PATH, "r", encoding="utf-8") as f:
            data = json.load(f)

    seed_by_id = {r["id"]: r for r in seed.get("recipes", [])}
    changed = False
    if "labels" not in data:
        data["labels"] = list(seed.get("labels", ["Une tuerie", "Ã€ tester", "Classique famille", "Rapide", "Sans cuisson", "Festif"]))
        changed = True
    for r in data.get("recipes", []):
        srec = seed_by_id.get(r.get("id"), {})
        if "labels" not in r:
            r["labels"] = list(srec.get("labels", []))
            changed = True
        if "familyNotes" not in r:
            r["familyNotes"] = list(srec.get("familyNotes", []))
            changed = True
    if changed:
        save_state(data)
    return data


def save_state(data):
    if SUPABASE_ENABLED:
        sb_set_doc("main", data)
        return
    with open(STATE_PATH, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


def guess_icon(name):
    low = name.lower()
    for kw, icon in ICON_RULES:
        if kw in low:
            return icon
    return "ðŸ¥„"


def guess_key(name):
    low = name.lower()
    for key, kws in [
        ("oeuf", ["oeuf", "Å“uf"]),
        ("chocolat_noir", ["chocolat", "cacao"]),
        ("beurre", ["beurre"]),
        ("farine", ["farine"]),
        ("sucre", ["sucre"]),
        ("lait", ["lait"]),
        ("creme_liquide", ["crÃ¨me", "creme"]),
        ("poudre_amande", ["amande"]),
        ("fraise", ["fraise"]),
        ("poire", ["poire"]),
        ("pomme", ["pomme"]),
        ("mascarpone", ["mascarpone"]),
    ]:
        if any(k in low for k in kws):
            return key
    slug = re.sub(r"[^a-z0-9]+", "_", low).strip("_")
    return slug[:24] or "ingredient"


def parse_ingredient_line(line):
    clean = re.sub(r"^[-â€¢*\d.)\s]+", "", line).strip()
    m = re.match(
        r"^(\d+(?:[.,]\d+)?)\s*(kg|g|mg|cl|ml|l|c\.?\s*Ã \s*s\.?|c\.?\s*Ã \s*c\.?|cuillÃ¨res?\s*Ã \s*soupe|cuillÃ¨res?\s*Ã \s*cafÃ©|sachets?|paquets?|piÃ¨ces?|blancs?|jaunes?|tasses?|verres?)?\s*(?:de\s+|d'|dâ€™)?(.+)$",
        clean,
        re.IGNORECASE,
    )
    if m:
        qty = float(m.group(1).replace(",", "."))
        unit = (m.group(2) or "piÃ¨ce").strip()
        name = m.group(3).strip().capitalize()
    else:
        qty = 1
        unit = "q.s."
        name = clean.capitalize()
    is_egg = any(w in name.lower() or w in unit.lower() for w in ["oeuf", "Å“uf", "blancs d", "jaunes d"])
    return {
        "group": "IngrÃ©dients",
        "name": name,
        "key": guess_key(name),
        "qty": int(qty) if qty == int(qty) else qty,
        "unit": unit,
        "icon": guess_icon(name),
        "isEgg": is_egg,
    }


def detect_equipment(full_text):
    low = full_text.lower()
    found = []
    for kw, label in EQUIPMENT_KEYWORDS:
        if kw in low and label not in found:
            found.append(label)
    return found or ["Saladier & ustensiles de base"]


def parse_iso_duration(val):
    if not val or not isinstance(val, str):
        return 0
    h = re.search(r"(\d+)H", val, re.I)
    m = re.search(r"(\d+)M", val, re.I)
    return (int(h.group(1)) * 60 if h else 0) + (int(m.group(1)) if m else 0)


def parse_plain_recipe(text, default_title="Nouvelle recette importÃ©e", source_file="Import"):
    lines = [l.strip() for l in text.splitlines() if l.strip()]
    title = lines[0][:80] if lines else default_title
    body_lines = lines[1:] if len(lines) > 1 else []
    ingredients = []
    steps = []
    mode = "auto"
    for line in body_lines:
        low = line.lower()
        if any(h in low for h in ["ingrÃ©dient", "ingredient"]):
            mode = "ing"
            continue
        if any(h in low for h in ["prÃ©paration", "preparation", "recette", "Ã©tape", "etape", "dÃ©roulÃ©"]):
            mode = "step"
            continue
        if mode == "ing" or (mode == "auto" and re.match(r"^(\d+|[-â€¢*])", line) and len(line) < 65):
            ingredients.append(parse_ingredient_line(line))
        else:
            steps.append(re.sub(r"^\d+[.)\-\s]+", "", line))
    if not ingredients:
        ingredients = [{"group": "IngrÃ©dients", "name": "Ã€ complÃ©ter", "key": "autre", "qty": 1, "unit": "piÃ¨ce", "icon": "ðŸ¥„", "isEgg": False}]
    if not steps:
        steps = ["Suivre les Ã©tapes de prÃ©paration et ajuster selon la fiche d'origine."]
    egg_count = sum(i["qty"] for i in ingredients if i.get("isEgg"))
    return {
        "id": f"rec-{int(time.time() * 1000)}",
        "title": title,
        "category": "Desserts",
        "sourceFile": source_file,
        "photo": "",
        "emoji": "ðŸ½ï¸",
        "baseServings": 4,
        "servingsUnit": "personnes",
        "baseEggs": int(egg_count) if egg_count else 0,
        "eggLabel": "Å“ufs" if egg_count else "",
        "prepMinutes": 15,
        "restMinutes": 30 if "repos" in text.lower() or "frigo" in text.lower() else 0,
        "cookMinutes": 25 if "four" in text.lower() or "cuire" in text.lower() else 0,
        "equipment": detect_equipment(text),
        "ingredients": ingredients,
        "steps": steps,
        "notes": f"ImportÃ©e depuis : {source_file}",
        "labels": ["Ã€ tester"],
        "familyNotes": [],
    }


def extract_recipe_from_url(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"})
    with urllib.request.urlopen(req, timeout=12) as resp:
        raw = resp.read().decode("utf-8", errors="replace")

    scripts = re.findall(r'<script[^>]*type=["\']application/ld\+json["\'][^>]*>(.*?)</script>', raw, re.S | re.I)
    recipe_obj = None
    for s in scripts:
        try:
            parsed = json.loads(html.unescape(s.strip()))
        except Exception:
            continue
        candidates = parsed if isinstance(parsed, list) else parsed.get("@graph", [parsed])
        for item in candidates:
            if not isinstance(item, dict):
                continue
            t = item.get("@type", "")
            if t == "Recipe" or (isinstance(t, list) and "Recipe" in t):
                recipe_obj = item
                break
        if recipe_obj:
            break

    if recipe_obj:
        title = html.unescape(str(recipe_obj.get("name", "Recette du web")))
        ing_raw = recipe_obj.get("recipeIngredient") or []
        ingredients = [parse_ingredient_line(html.unescape(str(x))) for x in ing_raw]
        inst_raw = recipe_obj.get("recipeInstructions") or []
        steps = []
        if isinstance(inst_raw, str):
            steps = [html.unescape(inst_raw)]
        else:
            for st in inst_raw:
                if isinstance(st, str):
                    steps.append(html.unescape(st))
                elif isinstance(st, dict) and st.get("text"):
                    steps.append(html.unescape(str(st["text"])))
        full_txt = title + " " + " ".join(steps)
        egg_count = sum(i["qty"] for i in ingredients if i.get("isEgg"))
        yield_val = str(recipe_obj.get("recipeYield", "4"))
        m_yield = re.search(r"\d+", yield_val)
        servings = int(m_yield.group(0)) if m_yield else 4
        return {
            "id": f"rec-{int(time.time() * 1000)}",
            "title": title,
            "category": "Desserts",
            "sourceFile": url,
            "photo": "",
            "emoji": "ðŸŒ",
            "baseServings": servings,
            "servingsUnit": "personnes",
            "baseEggs": int(egg_count) if egg_count else 0,
            "eggLabel": "Å“ufs" if egg_count else "",
            "prepMinutes": parse_iso_duration(recipe_obj.get("prepTime")) or 15,
            "restMinutes": 0,
            "cookMinutes": parse_iso_duration(recipe_obj.get("cookTime")) or 20,
            "equipment": detect_equipment(full_txt),
            "ingredients": ingredients or [{"group": "IngrÃ©dients", "name": "Ã€ vÃ©rifier", "key": "autre", "qty": 1, "unit": "piÃ¨ce", "icon": "ðŸ¥„", "isEgg": False}],
            "steps": steps or ["Voir les instructions sur la page d'origine."],
            "notes": f"ImportÃ©e depuis le web : {url}",
            "labels": ["Ã€ tester"],
            "familyNotes": [],
        }

    m_title = re.search(r"<title>(.*?)</title>", raw, re.S | re.I)
    page_title = html.unescape(m_title.group(1).strip()) if m_title else "Recette web"
    clean_text = re.sub(r"<(script|style)[^>]*>.*?</\1>", " ", raw, flags=re.S | re.I)
    clean_text = re.sub(r"<[^>]+>", "\n", clean_text)
    return parse_plain_recipe(html.unescape(clean_text[:3000]), default_title=page_title, source_file=url)


def extract_text_from_uploaded_file(filename, raw_bytes):
    ext = os.path.splitext(filename)[1].lower()
    if ext == ".docx":
        ns = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
        with zipfile.ZipFile(io.BytesIO(raw_bytes)) as z:
            root = ET.fromstring(z.read("word/document.xml"))
            paras = []
            for p in root.findall(".//w:p", ns):
                t = "".join(x.text for x in p.findall(".//w:t", ns) if x.text).strip()
                if t:
                    paras.append(t)
            return "\n".join(paras)
    if ext in [".txt", ".md", ".csv"]:
        return raw_bytes.decode("utf-8", errors="replace")
    # Fallback readable text extraction for .doc / .pdf without external libs
    text = raw_bytes.decode("latin-1", errors="ignore")
    chunks = re.findall(r"[A-Za-zÃ€-Ã–Ã˜-Ã¶Ã¸-Ã¿0-9Â°'â€™.,;:!?()/\-\s]{6,}", text)
    return "\n".join(c.strip() for c in chunks[:120])


def get_family_pin():
    env_pin = os.environ.get("FAMILY_PIN", "").strip()
    if env_pin:
        return env_pin
    if SUPABASE_ENABLED:
        doc = sb_get_doc("pin")
        return str((doc or {}).get("pin", "")).strip()
    if os.path.exists(PIN_PATH):
        with open(PIN_PATH, "r", encoding="utf-8") as f:
            return str(json.load(f).get("pin", "")).strip()
    return ""


def set_family_pin(new_pin):
    pin_str = str(new_pin).strip()
    if SUPABASE_ENABLED:
        sb_set_doc("pin", {"pin": pin_str})
        return
    with open(PIN_PATH, "w", encoding="utf-8") as f:
        json.dump({"pin": pin_str}, f, ensure_ascii=False)


def ensure_vapid_keys():
    if not PUSH_AVAILABLE:
        return None
    env_pub = os.environ.get("VAPID_PUBLIC_KEY", "").strip()
    env_priv = os.environ.get("VAPID_PRIVATE_PEM", "").strip()
    if env_pub and env_priv:
        return {"publicKey": env_pub, "privatePem": env_priv}
    if SUPABASE_ENABLED:
        existing = sb_get_doc("vapid")
        if existing and existing.get("publicKey") and existing.get("privatePem"):
            return existing
    elif os.path.exists(VAPID_PATH):
        with open(VAPID_PATH, "r", encoding="utf-8") as f:
            return json.load(f)
    v = Vapid01()
    v.generate_keys()
    pub_bytes = v.public_key.public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
    keys = {
        "publicKey": base64.urlsafe_b64encode(pub_bytes).rstrip(b"=").decode("ascii"),
        "privatePem": v.private_pem().decode("utf-8"),
    }
    if SUPABASE_ENABLED:
        sb_set_doc("vapid", keys)
    else:
        with open(VAPID_PATH, "w", encoding="utf-8") as f:
            json.dump(keys, f, indent=2)
    return keys


def load_push_subs():
    if SUPABASE_ENABLED:
        doc = sb_get_doc("push_subs")
        return doc if isinstance(doc, list) else []
    if not os.path.exists(PUSH_SUBS_PATH):
        return []
    with open(PUSH_SUBS_PATH, "r", encoding="utf-8") as f:
        return json.load(f)


def save_push_subs(subs):
    if SUPABASE_ENABLED:
        sb_set_doc("push_subs", subs)
        return
    with open(PUSH_SUBS_PATH, "w", encoding="utf-8") as f:
        json.dump(subs, f, ensure_ascii=False, indent=2)


def send_web_push(to_profile_ids, title, body, recipe_id=""):
    keys = ensure_vapid_keys()
    if not keys:
        return {"sent": 0, "reason": "push_unavailable"}
    subs = load_push_subs()
    kept = []
    sent = 0
    payload = json.dumps({"title": title, "body": body, "recipeId": recipe_id}, ensure_ascii=False)
    claims = {"sub": os.environ.get("VAPID_SUBJECT", "mailto:famille@recettes-en-famille.app")}
    for entry in subs:
        if entry.get("profileId") not in to_profile_ids:
            kept.append(entry)
            continue
        try:
            webpush(
                subscription_info=entry["subscription"],
                data=payload,
                vapid_private_key=keys["privatePem"],
                vapid_claims=claims,
            )
            sent += 1
            kept.append(entry)
        except WebPushException as exc:
            status = getattr(getattr(exc, "response", None), "status_code", None)
            if status not in (404, 410):
                kept.append(entry)
        except Exception:
            kept.append(entry)
    if len(kept) != len(subs):
        save_push_subs(kept)
    return {"sent": sent}


class AppHandler(BaseHTTPRequestHandler):
    def _send_json(self, code, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _read_json(self):
        length = int(self.headers.get("Content-Length", "0"))
        raw = self.rfile.read(length) if length else b"{}"
        return json.loads(raw.decode("utf-8"))

    def _check_pin(self):
        pin = get_family_pin()
        if not pin:
            return True
        provided = self.headers.get("X-Family-Pin", "").strip()
        if provided == pin:
            return True
        self._send_json(401, {"error": "Code familial requis", "pinRequired": True})
        return False

    def do_GET(self):
        parsed = urlparse(self.path)
        path = unquote(parsed.path)

        if path == "/api/auth/status":
            return self._send_json(200, {
                "pinEnabled": bool(get_family_pin()),
                "envLocked": bool(os.environ.get("FAMILY_PIN", "").strip()),
                "storage": "supabase" if SUPABASE_ENABLED else "local",
            })

        if path == "/api/push/public-key":
            if not self._check_pin():
                return
            keys = ensure_vapid_keys()
            return self._send_json(200, {"enabled": bool(keys), "publicKey": keys["publicKey"] if keys else ""})

        if path == "/api/state":
            if not self._check_pin():
                return
            return self._send_json(200, load_state())

        if path == "/":
            path = "/index.html"

        rel = path.lstrip("/")
        if rel.startswith("uploads/"):
            fname = rel[len("uploads/"):]
            safe_path = os.path.normpath(os.path.join(UPLOAD_DIR, fname))
            root_dir = os.path.normpath(UPLOAD_DIR)
            if not safe_path.startswith(root_dir) or not os.path.isfile(safe_path):
                fallback_dir = os.path.normpath(os.path.join(BASE_DIR, "uploads"))
                fallback_path = os.path.normpath(os.path.join(fallback_dir, fname))
                if fallback_path.startswith(fallback_dir) and os.path.isfile(fallback_path):
                    safe_path = fallback_path
                    root_dir = fallback_dir
        else:
            safe_path = os.path.normpath(os.path.join(BASE_DIR, rel))
            root_dir = os.path.normpath(BASE_DIR)

        if not safe_path.startswith(root_dir) or not os.path.isfile(safe_path):
            self.send_error(404, "Not found")
            return

        ctype, _ = mimetypes.guess_type(safe_path)
        if safe_path.endswith(".webmanifest"):
            ctype = "application/manifest+json"
        with open(safe_path, "rb") as f:
            content = f.read()
        self.send_response(200)
        self.send_header("Content-Type", f"{ctype or 'application/octet-stream'}; charset=utf-8" if (ctype or "").startswith("text") or ctype in ("application/javascript", "application/manifest+json") else (ctype or "application/octet-stream"))
        if safe_path.endswith("sw.js"):
            self.send_header("Service-Worker-Allowed", "/")
            self.send_header("Cache-Control", "no-cache")
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        self.wfile.write(content)

    def do_POST(self):
        parsed = urlparse(self.path)
        try:
            if parsed.path == "/api/auth/verify":
                body = self._read_json()
                pin = get_family_pin()
                if not pin or str(body.get("pin", "")).strip() == pin:
                    return self._send_json(200, {"ok": True})
                return self._send_json(401, {"error": "Code incorrect"})

            if parsed.path == "/api/auth/set-pin":
                if not self._check_pin():
                    return
                if os.environ.get("FAMILY_PIN", "").strip():
                    return self._send_json(400, {"error": "Code gÃ©rÃ© par la variable serveur FAMILY_PIN"})
                body = self._read_json()
                new_pin = str(body.get("newPin", "")).strip()
                set_family_pin(new_pin)
                return self._send_json(200, {"ok": True, "pinEnabled": bool(new_pin)})

            if not self._check_pin():
                return

            if parsed.path == "/api/push/subscribe":
                body = self._read_json()
                profile_id = body.get("profileId", "")
                sub = body.get("subscription")
                if not profile_id or not sub or not sub.get("endpoint"):
                    return self._send_json(400, {"error": "Subscription invalide"})
                subs = [s for s in load_push_subs() if s.get("subscription", {}).get("endpoint") != sub["endpoint"]]
                subs.append({"profileId": profile_id, "subscription": sub, "updatedAt": time.time()})
                save_push_subs(subs)
                return self._send_json(200, {"ok": True})

            if parsed.path == "/api/push/send":
                body = self._read_json()
                res = send_web_push(
                    body.get("toProfileIds", []),
                    body.get("title", "Recettes en Famille"),
                    body.get("body", "Nouvelle recette partagÃ©e !"),
                    body.get("recipeId", ""),
                )
                return self._send_json(200, res)

            if parsed.path == "/api/state":
                data = self._read_json()
                save_state(data)
                return self._send_json(200, {"ok": True})

            if parsed.path == "/api/reset":
                with open(SEED_PATH, "r", encoding="utf-8") as f:
                    seed = json.load(f)
                save_state(seed)
                return self._send_json(200, seed)

            if parsed.path == "/api/upload-photo":
                body = self._read_json()
                data_url = body.get("dataUrl", "")
                filename = body.get("filename", "photo.jpg")
                if "," not in data_url:
                    return self._send_json(400, {"error": "Invalid image data"})
                header, b64 = data_url.split(",", 1)
                if "png" in header:
                    ext, ctype = ".png", "image/png"
                elif "webp" in header:
                    ext, ctype = ".webp", "image/webp"
                else:
                    ext, ctype = ".jpg", "image/jpeg"
                safe_name = f"photo_{int(time.time() * 1000)}_{re.sub(r'[^a-zA-Z0-9_-]', '', os.path.splitext(filename)[0])[:24]}{ext}"
                raw_bytes = base64.b64decode(b64)
                if SUPABASE_ENABLED:
                    public_url = sb_upload_photo(safe_name, raw_bytes, ctype)
                    return self._send_json(200, {"url": public_url})
                out_path = os.path.join(UPLOAD_DIR, safe_name)
                with open(out_path, "wb") as f:
                    f.write(raw_bytes)
                return self._send_json(200, {"url": f"/uploads/{safe_name}"})

            if parsed.path == "/api/import-url":
                body = self._read_json()
                url = body.get("url", "").strip()
                if not url.startswith(("http://", "https://")):
                    return self._send_json(400, {"error": "URL invalide (http:// ou https:// requis)"})
                recipe = extract_recipe_from_url(url)
                return self._send_json(200, {"recipe": recipe})

            if parsed.path == "/api/import-file":
                body = self._read_json()
                filename = body.get("filename", "recette.docx")
                b64 = body.get("dataBase64", "")
                raw_bytes = base64.b64decode(b64)
                text = extract_text_from_uploaded_file(filename, raw_bytes)
                recipe = parse_plain_recipe(text, default_title=os.path.splitext(filename)[0], source_file=filename)
                return self._send_json(200, {"recipe": recipe, "rawText": text[:1200]})

            self.send_error(404, "Endpoint unknown")
        except Exception as exc:
            self._send_json(500, {"error": str(exc)})

    def log_message(self, format, *args):
        pass


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "8765"))
    host = os.environ.get("HOST", "0.0.0.0")
    server = ThreadingHTTPServer((host, port), AppHandler)
    mode = f"Supabase ({SUPABASE_BUCKET})" if SUPABASE_ENABLED else "local disk"
    print(f"Recettes en Famille running at http://{host}:{port} | storage: {mode}", flush=True)
    server.serve_forever()
