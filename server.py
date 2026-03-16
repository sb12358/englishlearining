#!/usr/bin/env python3
import base64
import datetime
import html
import hashlib
import hmac
import json
import os
import re
import secrets
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib import error as urllib_error
from urllib import request as urllib_request
from urllib.parse import parse_qs, quote, urlparse

APP_DIR = Path(__file__).resolve().parent
PUBLIC_DIR = APP_DIR / "public"
DATA_DIR = APP_DIR / "data"
LESSONS_FILE = DATA_DIR / "lessons.json"
ADMINS_FILE = DATA_DIR / "admins.json"
SETTINGS_FILE = DATA_DIR / "settings.json"
VIDEOS_FILE = DATA_DIR / "videos.json"
PORT = int(os.environ.get("PORT", "8503"))
MAX_BODY_BYTES = 25 * 1024 * 1024
COOKIE_NAME = "kg_admin_session"
USERNAME_RE = re.compile(r"^[a-zA-Z0-9_]{4,32}$")
INITIAL_ADMIN_USERNAME = "sb12358"
INITIAL_ADMIN_PASSWORD = "q1w2e3r4t5"
ASR_ENDPOINT = "https://asr.tencentcloudapi.com"
ASR_HOST = "asr.tencentcloudapi.com"
ASR_ACTION = "SentenceRecognition"
ASR_VERSION = "2019-06-14"
ASR_SERVICE = "asr"
ASR_ENGINE_TYPE = "16k_zh"
ASR_MAX_AUDIO_BYTES = 4 * 1024 * 1024
ASR_ALLOWED_FORMATS = {"wav", "mp3", "amr", "m4a", "silk"}
TRANSLATE_MAX_CHARS = 120
TRANSLATE_CACHE_MAX = 600
LEXICON_FILE = PUBLIC_DIR / "zh_en_lexicon.json"
ENABLE_REMOTE_TRANSLATE = os.environ.get("ENABLE_REMOTE_TRANSLATE", "1") == "1"
DEFAULT_BLOCK_WIDTH = 8.0
DEFAULT_BLOCK_HEIGHT = 6.0
MIN_BLOCK_WIDTH = 3.0
MIN_BLOCK_HEIGHT = 3.0
INITIAL_VIDEO_URL = (
    "https://m.bilibili.com/video/BV16b4y1s79h?buvid=HWAFB0DACBB00FA4EF17208239EB3FA1D3236&from_spmid="
    "search.search-result.0.0&is_story_h5=false&mid=T9XZ98ZDi1hYigv9JS2BMA%3D%3D&p=1&plat_id=114&share_from="
    "ugc&share_medium=harmony&share_plat=harmony&share_session_id=c70ebc2e-bb06-4a6f-951a-2e27432447d6&share_"
    "source=WEIXIN&share_tag=s_i&timestamp=1773540224&unique_k=tp0MjnR&up_id=486841899"
)

SESSIONS = {}
TRANSLATE_CACHE: dict[str, str] = {}
LEXICON_MAP: dict[str, str] | None = None
LEXICON_MAX_KEY_LEN = 1


def hash_password(password: str, salt_hex: str | None = None) -> tuple[str, str]:
    salt_hex = salt_hex or secrets.token_hex(16)
    salt = bytes.fromhex(salt_hex)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 180000)
    return salt_hex, digest.hex()


def verify_password(password: str, salt_hex: str, digest_hex: str) -> bool:
    _salt, candidate = hash_password(password, salt_hex)
    return hmac.compare_digest(candidate, digest_hex)


def ensure_data_files() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)

    if not LESSONS_FILE.exists():
        LESSONS_FILE.write_text(json.dumps({"lessons": []}, ensure_ascii=False), encoding="utf-8")

    if not ADMINS_FILE.exists():
        salt_hex, digest_hex = hash_password(INITIAL_ADMIN_PASSWORD)
        now = int(time.time() * 1000)
        payload = {
            "users": [
                {
                    "username": INITIAL_ADMIN_USERNAME,
                    "salt": salt_hex,
                    "passwordHash": digest_hex,
                    "createdAt": now,
                    "updatedAt": now,
                }
            ]
        }
        ADMINS_FILE.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")

    if not SETTINGS_FILE.exists():
        payload = {"speechRate": 0.9, "preferredVoice": "", "updatedAt": int(time.time() * 1000)}
        SETTINGS_FILE.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")

    if not VIDEOS_FILE.exists():
        now = int(time.time() * 1000)
        initial = normalize_video_link(INITIAL_VIDEO_URL)
        videos = []
        if initial:
            videos.append(
                {
                    "id": f"video-{now}",
                    "title": "英文视频示例 1",
                    "sourceUrl": initial["sourceUrl"],
                    "embedUrl": initial["embedUrl"],
                    "platform": initial["platform"],
                    "bvid": initial["bvid"],
                    "page": initial["page"],
                    "createdAt": now,
                    "updatedAt": now,
                }
            )
        VIDEOS_FILE.write_text(json.dumps({"videos": videos}, ensure_ascii=False), encoding="utf-8")


def read_json_file(file_path: Path, fallback: dict) -> dict:
    try:
        payload = json.loads(file_path.read_text(encoding="utf-8"))
        if isinstance(payload, dict):
            return payload
    except (FileNotFoundError, json.JSONDecodeError):
        pass
    return fallback


def write_json_file(file_path: Path, payload: dict) -> None:
    temp = file_path.with_suffix(file_path.suffix + ".tmp")
    temp.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
    temp.replace(file_path)


def read_lessons_payload() -> dict:
    payload = read_json_file(LESSONS_FILE, {"lessons": []})
    lessons = payload.get("lessons")
    safe_lessons = []
    if isinstance(lessons, list):
        for lesson in lessons:
            sanitized = sanitize_lesson(lesson)
            if sanitized and sanitized["id"]:
                safe_lessons.append(sanitized)
    if not isinstance(lessons, list) or safe_lessons != lessons:
        write_lessons_payload({"lessons": safe_lessons})
    return {"lessons": safe_lessons}


def write_lessons_payload(payload: dict) -> None:
    write_json_file(LESSONS_FILE, payload)


def read_admins_payload() -> dict:
    payload = read_json_file(ADMINS_FILE, {"users": []})
    users = payload.get("users")
    if isinstance(users, list):
        return {"users": users}
    return {"users": []}


def write_admins_payload(payload: dict) -> None:
    write_json_file(ADMINS_FILE, payload)


def sanitize_settings(payload: dict | None) -> dict:
    payload = payload if isinstance(payload, dict) else {}

    try:
        speech_rate = float(payload.get("speechRate", 0.9))
    except (TypeError, ValueError):
        speech_rate = 0.9
    speech_rate = max(0.7, min(1.2, speech_rate))

    preferred_voice = str(payload.get("preferredVoice", "")).strip()
    if len(preferred_voice) > 120:
        preferred_voice = preferred_voice[:120]

    try:
        updated_at = int(payload.get("updatedAt", 0))
    except (TypeError, ValueError):
        updated_at = 0
    if updated_at <= 0:
        updated_at = int(time.time() * 1000)
    return {"speechRate": round(speech_rate, 2), "preferredVoice": preferred_voice, "updatedAt": updated_at}


def read_settings_payload() -> dict:
    payload = read_json_file(SETTINGS_FILE, {"speechRate": 0.9, "preferredVoice": "", "updatedAt": 0})
    return sanitize_settings(payload)


def write_settings_payload(payload: dict) -> None:
    merged = dict(payload) if isinstance(payload, dict) else {}
    merged["updatedAt"] = int(time.time() * 1000)
    safe_payload = sanitize_settings(merged)
    write_json_file(SETTINGS_FILE, safe_payload)


def read_videos_payload() -> dict:
    payload = read_json_file(VIDEOS_FILE, {"videos": []})
    videos = payload.get("videos")
    safe_videos = sanitize_videos_list(videos if isinstance(videos, list) else [])
    # Auto-heal historical records with outdated embed urls/fields.
    if not isinstance(videos, list) or safe_videos != videos:
        write_videos_payload({"videos": safe_videos})
    return {"videos": safe_videos}


def write_videos_payload(payload: dict) -> None:
    write_json_file(VIDEOS_FILE, payload)


def _clamp_percent(value: float) -> float:
    if value < 0:
        return 0.0
    if value > 100:
        return 100.0
    return value


def _normalize_hotspot(point: dict) -> dict | None:
    if not isinstance(point, dict):
        return None

    text = str(point.get("text", "")).strip()
    if not text:
        return None

    try:
        x = float(point.get("x", 0))
        y = float(point.get("y", 0))
    except (TypeError, ValueError):
        return None

    has_size = "w" in point and "h" in point
    try:
        width = float(point.get("w", DEFAULT_BLOCK_WIDTH))
        height = float(point.get("h", DEFAULT_BLOCK_HEIGHT))
    except (TypeError, ValueError):
        width = DEFAULT_BLOCK_WIDTH
        height = DEFAULT_BLOCK_HEIGHT

    width = max(MIN_BLOCK_WIDTH, _clamp_percent(width))
    height = max(MIN_BLOCK_HEIGHT, _clamp_percent(height))
    x = _clamp_percent(x)
    y = _clamp_percent(y)

    # Backward compatibility: old data uses x/y as center point.
    if not has_size:
        x -= width / 2
        y -= height / 2

    x = _clamp_percent(x)
    y = _clamp_percent(y)
    if x + width > 100:
        x = max(0.0, 100.0 - width)
    if y + height > 100:
        y = max(0.0, 100.0 - height)

    return {
        "x": round(x, 2),
        "y": round(y, 2),
        "w": round(width, 2),
        "h": round(height, 2),
        "text": text,
    }


def _safe_int(value, default: int = 0) -> int:
    try:
        return int(value or default)
    except (TypeError, ValueError):
        return default


def sanitize_lesson(lesson):
    if not isinstance(lesson, dict):
        return None

    points = lesson.get("points", [])
    safe_points = []
    if isinstance(points, list):
        for point in points:
            normalized = _normalize_hotspot(point)
            if normalized:
                safe_points.append(normalized)

    return {
        "id": str(lesson.get("id", "")).strip(),
        "name": str(lesson.get("name", "")).strip() or "未命名复习卡",
        "image": str(lesson.get("image", "")),
        "points": safe_points,
        "createdAt": _safe_int(lesson.get("createdAt", 0), 0),
        "updatedAt": _safe_int(lesson.get("updatedAt", 0), 0),
    }


def _extract_bvid(text: str) -> str:
    source = str(text or "")
    match = re.search(r"(BV[0-9A-Za-z]{10})", source, flags=re.IGNORECASE)
    if not match:
        return ""
    token = match.group(1)
    if len(token) < 2:
        return ""
    return "BV" + token[2:]


def _extract_page(parsed_url) -> int:
    query = parse_qs(parsed_url.query or "")
    raw_page = str((query.get("p") or ["1"])[0]).strip()
    try:
        page = int(raw_page)
    except (TypeError, ValueError):
        page = 1
    return max(1, min(99, page))


def _extract_iframe_src(text: str) -> str:
    raw = str(text or "").strip()
    if not raw:
        return ""
    if "<iframe" not in raw.lower():
        return raw

    match = re.search(r"""src\s*=\s*(['"])(.*?)\1""", raw, flags=re.IGNORECASE | re.DOTALL)
    if not match:
        return raw
    return html.unescape(str(match.group(2) or "").strip())


def _parse_int_value(value: str, minimum: int = 0, maximum: int = 2_147_483_647) -> int:
    try:
        out = int(str(value or "").strip())
    except (TypeError, ValueError):
        return 0
    if out < minimum:
        return minimum
    if out > maximum:
        return maximum
    return out


def _build_bilibili_embed_url(bvid: str, aid: int, cid: int, page: int) -> str:
    parts = ["isOutside=true"]
    if aid > 0:
        parts.append(f"aid={aid}")
    if bvid:
        parts.append(f"bvid={quote(bvid)}")
    if cid > 0:
        parts.append(f"cid={cid}")
    parts.append(f"p={page}")
    return "https://player.bilibili.com/player.html?" + "&".join(parts)


def normalize_video_link(url: str) -> dict | None:
    raw_input = str(url or "").strip()
    if not raw_input:
        return None

    source_url = _extract_iframe_src(raw_input)
    if not source_url:
        return None
    if source_url.startswith("//"):
        source_url = f"https:{source_url}"
    source_url = html.unescape(source_url).strip()

    parsed = urlparse(source_url)
    if parsed.scheme not in {"http", "https"}:
        return None
    host = (parsed.hostname or "").lower()
    if "bilibili.com" not in host and "b23.tv" not in host:
        return None

    query = parse_qs(parsed.query or "")
    bvid = _extract_bvid(source_url)
    if not bvid:
        from_query = str((query.get("bvid") or [""])[0]).strip()
        if re.match(r"^BV[0-9A-Za-z]{10}$", from_query, flags=re.IGNORECASE):
            bvid = "BV" + from_query[2:]

    aid = _parse_int_value((query.get("aid") or ["0"])[0], minimum=0)
    cid = _parse_int_value((query.get("cid") or ["0"])[0], minimum=0)
    if not bvid and aid <= 0:
        return None

    page = _extract_page(parsed)
    embed_url = _build_bilibili_embed_url(bvid, aid, cid, page)

    canonical_source = source_url
    if bvid:
        canonical_source = f"https://www.bilibili.com/video/{quote(bvid)}?p={page}"

    return {
        "sourceUrl": canonical_source,
        "embedUrl": embed_url,
        "platform": "bilibili",
        "bvid": bvid,
        "aid": aid,
        "cid": cid,
        "page": page,
    }


def sanitize_video(video: dict) -> dict | None:
    if not isinstance(video, dict):
        return None

    normalized = normalize_video_link(video.get("sourceUrl", ""))
    if not normalized:
        return None

    provided_aid = _parse_int_value(video.get("aid", 0), minimum=0)
    provided_cid = _parse_int_value(video.get("cid", 0), minimum=0)
    if provided_aid > 0:
        normalized["aid"] = provided_aid
    if provided_cid > 0:
        normalized["cid"] = provided_cid

    if (normalized.get("aid", 0) <= 0 or normalized.get("cid", 0) <= 0) and str(video.get("embedUrl", "")).strip():
        embed_norm = normalize_video_link(video.get("embedUrl", ""))
        if embed_norm:
            if normalized.get("aid", 0) <= 0 and embed_norm.get("aid", 0) > 0:
                normalized["aid"] = int(embed_norm["aid"])
            if normalized.get("cid", 0) <= 0 and embed_norm.get("cid", 0) > 0:
                normalized["cid"] = int(embed_norm["cid"])
            if not normalized.get("bvid") and embed_norm.get("bvid"):
                normalized["bvid"] = str(embed_norm["bvid"])

    normalized["embedUrl"] = _build_bilibili_embed_url(
        str(normalized.get("bvid", "")),
        int(normalized.get("aid", 0) or 0),
        int(normalized.get("cid", 0) or 0),
        int(normalized.get("page", 1) or 1),
    )

    title = str(video.get("title", "")).strip()
    if not title:
        video_name = normalized["bvid"] if normalized["bvid"] else f"aid{normalized['aid']}"
        title = f"B站英文视频 {video_name} P{normalized['page']}"
    if len(title) > 80:
        title = title[:80]

    now = int(time.time() * 1000)
    try:
        created_at = int(video.get("createdAt", 0) or 0)
    except (TypeError, ValueError):
        created_at = 0
    if created_at <= 0:
        created_at = now

    try:
        updated_at = int(video.get("updatedAt", 0) or 0)
    except (TypeError, ValueError):
        updated_at = 0
    if updated_at <= 0:
        updated_at = now

    video_id = str(video.get("id", "")).strip() or f"video-{now}-{secrets.token_hex(3)}"
    return {
        "id": video_id,
        "title": title,
        "sourceUrl": normalized["sourceUrl"],
        "embedUrl": normalized["embedUrl"],
        "platform": normalized["platform"],
        "bvid": normalized["bvid"],
        "aid": normalized["aid"],
        "cid": normalized["cid"],
        "page": normalized["page"],
        "createdAt": created_at,
        "updatedAt": updated_at,
    }


def sanitize_videos_list(videos: list) -> list:
    safe_videos = []
    if not isinstance(videos, list):
        return safe_videos
    for video in videos:
        sanitized = sanitize_video(video)
        if sanitized:
            safe_videos.append(sanitized)
    return safe_videos


def parse_cookies(cookie_header: str | None) -> dict:
    if not cookie_header:
        return {}
    pairs = cookie_header.split(";")
    out = {}
    for pair in pairs:
        if "=" not in pair:
            continue
        key, value = pair.strip().split("=", 1)
        out[key] = value
    return out


def build_session_cookie(session_id: str) -> str:
    return f"{COOKIE_NAME}={session_id}; HttpOnly; Path=/; SameSite=Lax"


def build_expired_session_cookie() -> str:
    return f"{COOKIE_NAME}=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax"


def find_admin_user(username: str):
    payload = read_admins_payload()
    users = payload.get("users", [])
    for user in users:
        if user.get("username") == username:
            return user
    return None


def _sha256_hex(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _hmac_sha256(key: bytes, msg: str) -> bytes:
    return hmac.new(key, msg.encode("utf-8"), hashlib.sha256).digest()


def tencent_sentence_recognize(audio_bytes: bytes, voice_format: str = "wav") -> tuple[str, str]:
    secret_id = os.environ.get("TENCENT_ASR_SECRET_ID", "").strip()
    secret_key = os.environ.get("TENCENT_ASR_SECRET_KEY", "").strip()
    if not secret_id or not secret_key:
        raise ValueError("ASR_NOT_CONFIGURED")

    voice_format = voice_format if voice_format in ASR_ALLOWED_FORMATS else "wav"
    timestamp = int(time.time())
    date = datetime.datetime.utcfromtimestamp(timestamp).strftime("%Y-%m-%d")
    audio_base64 = base64.b64encode(audio_bytes).decode("utf-8")

    payload_obj = {
        "ProjectId": 0,
        "SubServiceType": 2,
        "EngSerViceType": ASR_ENGINE_TYPE,
        "SourceType": 1,
        "VoiceFormat": voice_format,
        "UsrAudioKey": f"kg-{int(time.time() * 1000)}-{secrets.token_hex(4)}",
        "Data": audio_base64,
        "DataLen": len(audio_bytes),
        "FilterDirty": 0,
        "FilterModal": 0,
        "FilterPunc": 0,
        "WordInfo": 0,
    }
    payload = json.dumps(payload_obj, ensure_ascii=False, separators=(",", ":")).encode("utf-8")

    canonical_headers = (
        "content-type:application/json; charset=utf-8\n"
        f"host:{ASR_HOST}\n"
        f"x-tc-action:{ASR_ACTION.lower()}\n"
    )
    signed_headers = "content-type;host;x-tc-action"
    canonical_request = (
        "POST\n/\n\n"
        + canonical_headers
        + "\n"
        + signed_headers
        + "\n"
        + _sha256_hex(payload)
    )
    credential_scope = f"{date}/{ASR_SERVICE}/tc3_request"
    string_to_sign = (
        "TC3-HMAC-SHA256\n"
        + str(timestamp)
        + "\n"
        + credential_scope
        + "\n"
        + _sha256_hex(canonical_request.encode("utf-8"))
    )

    secret_date = _hmac_sha256(("TC3" + secret_key).encode("utf-8"), date)
    secret_service = _hmac_sha256(secret_date, ASR_SERVICE)
    secret_signing = _hmac_sha256(secret_service, "tc3_request")
    signature = hmac.new(secret_signing, string_to_sign.encode("utf-8"), hashlib.sha256).hexdigest()

    authorization = (
        "TC3-HMAC-SHA256 "
        f"Credential={secret_id}/{credential_scope}, "
        f"SignedHeaders={signed_headers}, "
        f"Signature={signature}"
    )

    request = urllib_request.Request(
        ASR_ENDPOINT,
        data=payload,
        headers={
            "Authorization": authorization,
            "Content-Type": "application/json; charset=utf-8",
            "Host": ASR_HOST,
            "X-TC-Action": ASR_ACTION,
            "X-TC-Timestamp": str(timestamp),
            "X-TC-Version": ASR_VERSION,
        },
        method="POST",
    )

    raw = b""
    try:
        with urllib_request.urlopen(request, timeout=18) as response:
            raw = response.read()
    except urllib_error.HTTPError as exc:
        raw = exc.read() if hasattr(exc, "read") else b""
        body = raw.decode("utf-8", errors="ignore")
        raise RuntimeError(f"HTTP_{exc.code}:{body[:240]}")
    except Exception as exc:
        raise RuntimeError(f"NETWORK_ERROR:{exc}")

    try:
        payload = json.loads(raw.decode("utf-8"))
    except Exception:
        raise RuntimeError("INVALID_ASR_RESPONSE")

    response_payload = payload.get("Response")
    if not isinstance(response_payload, dict):
        raise RuntimeError("INVALID_ASR_RESPONSE")

    asr_error = response_payload.get("Error")
    if isinstance(asr_error, dict):
        code = str(asr_error.get("Code", "ASR_ERROR"))
        message = str(asr_error.get("Message", ""))
        raise RuntimeError(f"{code}:{message}")

    result_text = str(response_payload.get("Result", "")).strip()
    request_id = str(response_payload.get("RequestId", "")).strip()
    return result_text, request_id


def sanitize_translate_text(text: str) -> str:
    out = str(text or "").strip()
    if len(out) > TRANSLATE_MAX_CHARS:
        out = out[:TRANSLATE_MAX_CHARS]
    return out


def parse_google_translate_response(raw: bytes) -> str:
    try:
        payload = json.loads(raw.decode("utf-8"))
    except Exception:
        return ""

    segments = payload[0] if isinstance(payload, list) and len(payload) > 0 else None
    if not isinstance(segments, list):
        return ""

    parts: list[str] = []
    for segment in segments:
        if isinstance(segment, list) and len(segment) > 0 and isinstance(segment[0], str):
            parts.append(segment[0])
    return "".join(parts).strip()


def cache_translate(key: str, value: str) -> None:
    TRANSLATE_CACHE[key] = value
    if len(TRANSLATE_CACHE) > TRANSLATE_CACHE_MAX:
        oldest_key = next(iter(TRANSLATE_CACHE))
        TRANSLATE_CACHE.pop(oldest_key, None)


def load_lexicon_map() -> dict[str, str]:
    global LEXICON_MAP, LEXICON_MAX_KEY_LEN
    if LEXICON_MAP is not None:
        return LEXICON_MAP

    mapping: dict[str, str] = {}
    try:
        payload = json.loads(LEXICON_FILE.read_text(encoding="utf-8"))
        if isinstance(payload, dict):
            for k, v in payload.items():
                key = str(k).strip()
                val = str(v).strip()
                if key and val:
                    mapping[key] = val
    except Exception:
        mapping = {}

    if mapping:
        LEXICON_MAX_KEY_LEN = max(len(key) for key in mapping.keys())
    else:
        LEXICON_MAX_KEY_LEN = 1
    LEXICON_MAP = mapping
    return LEXICON_MAP


def normalize_chinese_for_match(text: str) -> str:
    return re.sub(r"[，。！？、,.!?\s]+", "", str(text or "").strip())


def lookup_lexicon_exact(text: str) -> str:
    lexicon = load_lexicon_map()
    if not lexicon:
        return ""

    normalized = normalize_chinese_for_match(text)
    if not normalized:
        return ""

    return lexicon.get(normalized, "")


def translate_with_lexicon_segments(text: str) -> str:
    lexicon = load_lexicon_map()
    if not lexicon:
        return ""

    normalized = normalize_chinese_for_match(text)
    if not normalized:
        return ""

    # Longest-match segmentation for short Chinese phrases.
    tokens: list[str] = []
    i = 0
    matched_chars = 0
    max_len = min(max(LEXICON_MAX_KEY_LEN, 1), 8)
    n = len(normalized)
    while i < n:
        best = ""
        best_len = 0
        window = min(max_len, n - i)
        for length in range(window, 0, -1):
            part = normalized[i : i + length]
            translated = lexicon.get(part)
            if translated:
                best = translated
                best_len = length
                break
        if best:
            tokens.append(best)
            matched_chars += best_len
            i += best_len
            continue
        i += 1

    if not tokens:
        return ""
    if matched_chars / max(n, 1) < 0.6:
        return ""

    return " ".join(tokens).strip()


def translate_zh_to_en_remote(text: str) -> str:
    cleaned = sanitize_translate_text(text)
    if not cleaned:
        return ""

    url = f"https://api.mymemory.translated.net/get?q={quote(cleaned)}&langpair=zh-CN|en-US"
    request = urllib_request.Request(
        url,
        headers={
            "User-Agent": "Mozilla/5.0",
            "Accept": "application/json",
        },
        method="GET",
    )

    try:
        with urllib_request.urlopen(request, timeout=6) as response:
            raw = response.read()
    except Exception as exc:
        raise RuntimeError(f"TRANSLATE_NETWORK_ERROR:{exc}")

    try:
        payload = json.loads(raw.decode("utf-8"))
    except Exception:
        raise RuntimeError("TRANSLATE_PARSE_ERROR")

    response_data = payload.get("responseData") if isinstance(payload, dict) else None
    result = str(response_data.get("translatedText", "")).strip() if isinstance(response_data, dict) else ""
    result = html.unescape(result).strip()
    if not result:
        raise RuntimeError("TRANSLATE_EMPTY_RESULT")
    if result == cleaned:
        raise RuntimeError("TRANSLATE_SAME_AS_INPUT")
    return result


def translate_zh_to_en(text: str) -> str:
    cleaned = sanitize_translate_text(text)
    if not cleaned:
        return ""

    cached = TRANSLATE_CACHE.get(cleaned)
    if cached:
        return cached

    local_exact = lookup_lexicon_exact(cleaned)
    if local_exact:
        cache_translate(cleaned, local_exact)
        return local_exact

    if ENABLE_REMOTE_TRANSLATE:
        try:
            remote_result = translate_zh_to_en_remote(cleaned)
            if remote_result:
                cache_translate(cleaned, remote_result)
                return remote_result
        except RuntimeError:
            pass

    local_segments = translate_with_lexicon_segments(cleaned)
    if local_segments:
        cache_translate(cleaned, local_segments)
        return local_segments

    raise RuntimeError("TRANSLATE_LEXICON_MISS")


class AppHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(PUBLIC_DIR), **kwargs)

    def _send_json(self, status_code: int, payload: dict, headers: dict | None = None):
        data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        if headers:
            for key, value in headers.items():
                self.send_header(key, value)
        self.end_headers()
        self.wfile.write(data)

    def _read_json_body(self):
        content_length = int(self.headers.get("Content-Length", "0") or 0)
        if content_length <= 0:
            return None, "Empty body"
        if content_length > MAX_BODY_BYTES:
            return None, "Payload too large"

        raw = self.rfile.read(content_length)
        try:
            body = json.loads(raw.decode("utf-8"))
            if not isinstance(body, dict):
                return None, "Invalid JSON"
            return body, None
        except (UnicodeDecodeError, json.JSONDecodeError):
            return None, "Invalid JSON"

    def _get_auth_username(self):
        cookies = parse_cookies(self.headers.get("Cookie"))
        session_id = cookies.get(COOKIE_NAME)
        if not session_id:
            return None
        return SESSIONS.get(session_id)

    def _require_auth(self):
        username = self._get_auth_username()
        if not username:
            self._send_json(401, {"error": "Unauthorized"})
            return None
        return username

    def _serve_file(self, filename: str):
        file_path = PUBLIC_DIR / filename
        if not file_path.exists():
            self.send_error(404, "File not found")
            return
        self.path = f"/{filename}"
        return super().do_GET()

    def do_GET(self):
        parsed = urlparse(self.path)

        if parsed.path in ["/", "/index.html"]:
            self._serve_file("index.html")
            return
        if parsed.path in ["/admin", "/admin/"]:
            self._serve_file("admin.html")
            return

        if parsed.path == "/api/lessons":
            self._send_json(200, read_lessons_payload())
            return

        if parsed.path == "/api/settings":
            self._send_json(200, read_settings_payload())
            return

        if parsed.path == "/api/videos":
            self._send_json(200, read_videos_payload())
            return

        if parsed.path == "/api/admin/me":
            username = self._get_auth_username()
            if not username:
                self._send_json(200, {"authenticated": False})
            else:
                self._send_json(200, {"authenticated": True, "username": username})
            return

        if parsed.path == "/api/admin/users":
            username = self._require_auth()
            if not username:
                return
            payload = read_admins_payload()
            users = payload.get("users", [])
            safe_users = [
                {
                    "username": user.get("username"),
                    "createdAt": user.get("createdAt", 0),
                    "updatedAt": user.get("updatedAt", 0),
                }
                for user in users
                if isinstance(user, dict)
            ]
            self._send_json(200, {"current": username, "users": safe_users})
            return

        if parsed.path == "/api/admin/settings":
            username = self._require_auth()
            if not username:
                return
            self._send_json(200, read_settings_payload())
            return

        super().do_GET()

    def do_HEAD(self):
        parsed = urlparse(self.path)
        if parsed.path in ["/", "/index.html"]:
            self.path = "/index.html"
            return super().do_HEAD()
        if parsed.path in ["/admin", "/admin/"]:
            self.path = "/admin.html"
            return super().do_HEAD()
        return super().do_HEAD()

    def do_POST(self):
        parsed = urlparse(self.path)

        if parsed.path == "/api/translate":
            body, error = self._read_json_body()
            if error:
                self._send_json(400, {"error": error})
                return

            text = sanitize_translate_text(body.get("text", ""))
            if not text:
                self._send_json(400, {"error": "请输入要翻译的中文"})
                return

            try:
                english = translate_zh_to_en(text)
                self._send_json(200, {"english": english})
                return
            except RuntimeError:
                self._send_json(502, {"error": "在线词库暂时不可用，请稍后重试"})
                return

        if parsed.path == "/api/speech/recognize":
            body, error = self._read_json_body()
            if error:
                self._send_json(400, {"error": error})
                return

            audio_b64 = str(body.get("audioBase64", "")).strip()
            audio_format = str(body.get("audioFormat", "wav")).strip().lower()
            if audio_format not in ASR_ALLOWED_FORMATS:
                audio_format = "wav"

            if not audio_b64:
                self._send_json(400, {"error": "缺少音频数据"})
                return

            try:
                audio_bytes = base64.b64decode(audio_b64, validate=True)
            except Exception:
                self._send_json(400, {"error": "音频数据格式无效"})
                return

            if not audio_bytes:
                self._send_json(400, {"error": "音频数据为空"})
                return

            if len(audio_bytes) > ASR_MAX_AUDIO_BYTES:
                self._send_json(400, {"error": "音频过长，请缩短录音时间后重试"})
                return

            try:
                text, request_id = tencent_sentence_recognize(audio_bytes, audio_format)
                self._send_json(200, {"text": text, "requestId": request_id})
                return
            except ValueError as exc:
                if str(exc) == "ASR_NOT_CONFIGURED":
                    self._send_json(503, {"error": "语音识别服务未配置，请联系管理员配置腾讯云密钥", "code": "ASR_NOT_CONFIGURED"})
                    return
                self._send_json(500, {"error": "语音识别服务异常"})
                return
            except RuntimeError as exc:
                self._send_json(502, {"error": "语音识别服务暂时不可用，请稍后重试", "detail": str(exc)[:260]})
                return

        if parsed.path == "/api/admin/login":
            body, error = self._read_json_body()
            if error:
                self._send_json(400, {"error": error})
                return

            username = str(body.get("username", "")).strip()
            password = str(body.get("password", ""))
            admin = find_admin_user(username)
            if not admin:
                self._send_json(401, {"error": "用户名或密码错误"})
                return

            salt_hex = str(admin.get("salt", ""))
            digest_hex = str(admin.get("passwordHash", ""))
            if not salt_hex or not digest_hex or not verify_password(password, salt_hex, digest_hex):
                self._send_json(401, {"error": "用户名或密码错误"})
                return

            session_id = secrets.token_urlsafe(32)
            SESSIONS[session_id] = username
            self._send_json(200, {"ok": True, "username": username}, headers={"Set-Cookie": build_session_cookie(session_id)})
            return

        if parsed.path == "/api/admin/logout":
            cookies = parse_cookies(self.headers.get("Cookie"))
            session_id = cookies.get(COOKIE_NAME)
            if session_id and session_id in SESSIONS:
                SESSIONS.pop(session_id, None)
            self._send_json(200, {"ok": True}, headers={"Set-Cookie": build_expired_session_cookie()})
            return

        if parsed.path == "/api/admin/users":
            current_user = self._require_auth()
            if not current_user:
                return

            body, error = self._read_json_body()
            if error:
                self._send_json(400, {"error": error})
                return

            username = str(body.get("username", "")).strip()
            password = str(body.get("password", ""))

            if not USERNAME_RE.match(username):
                self._send_json(400, {"error": "账号格式需为4-32位字母/数字/下划线"})
                return
            if len(password) < 6:
                self._send_json(400, {"error": "密码至少6位"})
                return

            payload = read_admins_payload()
            users = payload.get("users", [])
            for user in users:
                if isinstance(user, dict) and user.get("username") == username:
                    self._send_json(400, {"error": "该管理员账号已存在"})
                    return

            salt_hex, digest_hex = hash_password(password)
            now = int(time.time() * 1000)
            users.append(
                {
                    "username": username,
                    "salt": salt_hex,
                    "passwordHash": digest_hex,
                    "createdAt": now,
                    "updatedAt": now,
                }
            )
            payload["users"] = users
            write_admins_payload(payload)
            self._send_json(200, {"ok": True})
            return

        if parsed.path == "/api/admin/change-password":
            current_user = self._require_auth()
            if not current_user:
                return

            body, error = self._read_json_body()
            if error:
                self._send_json(400, {"error": error})
                return

            username = str(body.get("username", "")).strip()
            new_password = str(body.get("newPassword", ""))
            if len(new_password) < 6:
                self._send_json(400, {"error": "新密码至少6位"})
                return

            payload = read_admins_payload()
            users = payload.get("users", [])
            found = False
            now = int(time.time() * 1000)
            for user in users:
                if isinstance(user, dict) and user.get("username") == username:
                    salt_hex, digest_hex = hash_password(new_password)
                    user["salt"] = salt_hex
                    user["passwordHash"] = digest_hex
                    user["updatedAt"] = now
                    found = True
                    break

            if not found:
                self._send_json(404, {"error": "管理员账号不存在"})
                return

            payload["users"] = users
            write_admins_payload(payload)
            self._send_json(200, {"ok": True})
            return

        if parsed.path == "/api/admin/settings":
            current_user = self._require_auth()
            if not current_user:
                return

            body, error = self._read_json_body()
            if error:
                self._send_json(400, {"error": error})
                return

            write_settings_payload(body)
            self._send_json(200, {"ok": True, "settings": read_settings_payload()})
            return

        if parsed.path == "/api/videos/validate":
            current_user = self._require_auth()
            if not current_user:
                return

            body, error = self._read_json_body()
            if error:
                self._send_json(400, {"error": error})
                return

            source_url = str(body.get("url", "")).strip()
            normalized = normalize_video_link(source_url)
            if not normalized:
                self._send_json(400, {"error": "链接无效，请粘贴 B 站视频链接或 iframe 嵌入代码"})
                return

            title = str(body.get("title", "")).strip()
            if not title:
                video_name = normalized["bvid"] if normalized["bvid"] else f"aid{normalized['aid']}"
                title = f"B站英文视频 {video_name} P{normalized['page']}"
            if len(title) > 80:
                title = title[:80]

            self._send_json(
                200,
                {
                    "ok": True,
                    "video": {
                        "title": title,
                        "sourceUrl": normalized["sourceUrl"],
                        "embedUrl": normalized["embedUrl"],
                        "platform": normalized["platform"],
                        "bvid": normalized["bvid"],
                        "aid": normalized["aid"],
                        "cid": normalized["cid"],
                        "page": normalized["page"],
                    },
                },
            )
            return

        if parsed.path == "/api/videos":
            current_user = self._require_auth()
            if not current_user:
                return

            body, error = self._read_json_body()
            if error:
                self._send_json(400, {"error": error})
                return

            videos = body.get("videos") if isinstance(body, dict) else None
            if not isinstance(videos, list):
                self._send_json(400, {"error": "Invalid videos"})
                return

            safe_videos = sanitize_videos_list(videos)

            write_videos_payload({"videos": safe_videos})
            self._send_json(200, {"ok": True, "count": len(safe_videos)})
            return

        if parsed.path == "/api/lessons":
            current_user = self._require_auth()
            if not current_user:
                return

            body, error = self._read_json_body()
            if error:
                self._send_json(400, {"error": error})
                return

            lessons = body.get("lessons") if isinstance(body, dict) else None
            if not isinstance(lessons, list):
                self._send_json(400, {"error": "Invalid lessons"})
                return

            safe_lessons = []
            for lesson in lessons:
                sanitized = sanitize_lesson(lesson)
                if sanitized and sanitized["id"]:
                    safe_lessons.append(sanitized)

            write_lessons_payload({"lessons": safe_lessons})
            self._send_json(200, {"ok": True, "count": len(safe_lessons)})
            return

        self._send_json(404, {"error": "Not found"})


def main():
    ensure_data_files()
    server = ThreadingHTTPServer(("0.0.0.0", PORT), AppHandler)
    print(f"Listening on http://0.0.0.0:{PORT}")
    server.serve_forever()


if __name__ == "__main__":
    main()
