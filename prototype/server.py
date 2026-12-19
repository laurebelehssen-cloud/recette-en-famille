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
        "Authorization": f"Bearer {SUPABASE_KEY}",
        "Content-Type": content_type,
    }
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
