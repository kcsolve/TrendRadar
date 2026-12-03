#!/usr/bin/env python3
"""
TrendRadar Static Site Data Builder for GitHub Pages.

Reads TrendRadar's configuration (config/config.yaml, config/frequency_words.txt)
and historical crawl snapshots (output/<date>/txt/*.txt), then compiles
lightweight static JSON datasets into docs/data/ for the GitHub Pages dashboard.
"""

from __future__ import annotations

import json
import os
import re
import sys
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from html import unescape
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

try:
    import yaml  # type: ignore
except ImportError:  # pragma: no cover - fallback for bare stdlib Python
    yaml = None


PROJECT_ROOT = Path(__file__).resolve().parent.parent
CONFIG_PATH = PROJECT_ROOT / "config" / "config.yaml"
FREQ_WORDS_PATH = PROJECT_ROOT / "config" / "frequency_words.txt"
VERSION_PATH = PROJECT_ROOT / "version"
OUTPUT_DIR = PROJECT_ROOT / "output"
ROOT_INDEX_HTML = PROJECT_ROOT / "index.html"
DOCS_DIR = PROJECT_ROOT / "docs"
DOCS_DATA_DIR = DOCS_DIR / "data"
DOCS_DAYS_DIR = DOCS_DATA_DIR / "days"

MAX_DAYS_RETENTION = 90
BEIJING_TZ = timezone(timedelta(hours=8))


def get_beijing_now() -> datetime:
    return datetime.now(BEIJING_TZ)


def clean_title(title: str) -> str:
    cleaned = str(title).replace("\n", " ").replace("\r", " ")
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned


def load_version() -> str:
    if VERSION_PATH.exists():
        return VERSION_PATH.read_text(encoding="utf-8").strip()
    return "3.0.3"


def _parse_config_fallback(text: str) -> Dict[str, Any]:
    """Minimal stdlib YAML reader for TrendRadar's config.yaml subset."""
    report: Dict[str, Any] = {}
    weight: Dict[str, Any] = {}
    platforms: List[Dict[str, str]] = []

    section: Optional[str] = None
    current_platform: Optional[Dict[str, str]] = None

    for raw_line in text.splitlines():
        line_no_comment = raw_line.split("#", 1)[0].rstrip()
        if not line_no_comment.strip():
            continue

        indent = len(line_no_comment) - len(line_no_comment.lstrip(" "))
        stripped = line_no_comment.strip()

        if indent == 0 and stripped.endswith(":"):
            if current_platform:
                platforms.append(current_platform)
                current_platform = None
            section = stripped[:-1].strip()
            continue

        if section == "report" and ":" in stripped:
            k, v = [p.strip() for p in stripped.split(":", 1)]
            report[k] = v.strip('"').strip("'")
        elif section == "weight" and ":" in stripped:
            k, v = [p.strip() for p in stripped.split(":", 1)]
            try:
                weight[k] = float(v)
            except ValueError:
                pass
        elif section == "platforms":
            if stripped.startswith("- "):
                if current_platform:
                    platforms.append(current_platform)
                current_platform = {}
                rest = stripped[2:].strip()
                if ":" in rest:
                    k, v = [p.strip() for p in rest.split(":", 1)]
                    current_platform[k] = v.strip('"').strip("'")
            elif current_platform is not None and ":" in stripped:
                k, v = [p.strip() for p in stripped.split(":", 1)]
                current_platform[k] = v.strip('"').strip("'")

    if current_platform:
        platforms.append(current_platform)

    return {"report": report, "weight": weight, "platforms": platforms}


def load_config() -> Dict[str, Any]:
    if not CONFIG_PATH.exists():
        raise FileNotFoundError(f"Configuration file not found: {CONFIG_PATH}")

    text = CONFIG_PATH.read_text(encoding="utf-8")
    if yaml is not None:
        raw = yaml.safe_load(text) or {}
    else:
        raw = _parse_config_fallback(text)

    weight_cfg = raw.get("weight", {})
    report_cfg = raw.get("report", {})
    platforms = raw.get("platforms", [])

    return {
        "mode": report_cfg.get("mode", "daily"),
        "rank_threshold": int(report_cfg.get("rank_threshold", 5)),
        "weights": {
            "rank": float(weight_cfg.get("rank_weight", 0.6)),
            "frequency": float(weight_cfg.get("frequency_weight", 0.3)),
            "hotness": float(weight_cfg.get("hotness_weight", 0.1)),
        },
        "platforms": [
            {"id": str(p["id"]), "name": str(p.get("name", p["id"]))}
            for p in platforms
            if isinstance(p, dict) and p.get("id")
        ],
    }


def load_frequency_words() -> Tuple[List[Dict[str, Any]], List[str]]:
    if not FREQ_WORDS_PATH.exists():
        return [], []

    content = FREQ_WORDS_PATH.read_text(encoding="utf-8")
    raw_groups = [g.strip() for g in content.split("\n\n") if g.strip()]

    word_groups: List[Dict[str, Any]] = []
    filter_words: List[str] = []

    for group in raw_groups:
        words = [w.strip() for w in group.split("\n") if w.strip()]
        required: List[str] = []
        normal: List[str] = []

        for word in words:
            if word.startswith("!"):
                if word[1:]:
                    filter_words.append(word[1:])
            elif word.startswith("+"):
                if word[1:]:
                    required.append(word[1:])
            else:
                normal.append(word)

        if required or normal:
            group_key = " ".join(normal) if normal else " ".join(required)
            word_groups.append(
                {
                    "group_key": group_key,
                    "normal": normal,
                    "required": required,
                }
            )

    return word_groups, filter_words


def match_title_to_groups(
    title: str, word_groups: List[Dict[str, Any]], filter_words: List[str]
) -> List[str]:
    if not word_groups:
        return ["全部熱點"]

    title_lower = title.lower()
    if any(fw.lower() in title_lower for fw in filter_words):
        return []

    matched: List[str] = []
    for group in word_groups:
        req = group["required"]
        norm = group["normal"]

        if req and not all(w.lower() in title_lower for w in req):
            continue
        if norm and not any(w.lower() in title_lower for w in norm):
            continue

        matched.append(group["group_key"])

    return matched


def calculate_news_weight(
    ranks: List[int],
    count: int,
    rank_threshold: int,
    weights: Dict[str, float],
) -> float:
    if not ranks:
        return 0.0

    rank_scores = [11 - min(r, 10) for r in ranks]
    rank_weight = sum(rank_scores) / len(ranks)
    frequency_weight = min(count, 10) * 10
    high_rank_count = sum(1 for r in ranks if r <= rank_threshold)
    hotness_weight = (high_rank_count / len(ranks)) * 100

    total = (
        rank_weight * weights["rank"]
        + frequency_weight * weights["frequency"]
        + hotness_weight * weights["hotness"]
    )
    return round(total, 2)


def format_rank_display(ranks: List[int]) -> str:
    if not ranks:
        return "-"
    min_r = min(ranks)
    max_r = max(ranks)
    return str(min_r) if min_r == max_r else f"{min_r}-{max_r}"


def format_time_label(raw_stem: str) -> str:
    m = re.match(r"^(\d{1,2})时(\d{1,2})分$", raw_stem)
    if m:
        return f"{int(m.group(1)):02d}:{int(m.group(2)):02d}"
    return raw_stem


def parse_date_folder_name(folder_name: str) -> Optional[datetime]:
    m = re.match(r"^(\d{4})年(\d{1,2})月(\d{1,2})日$", folder_name)
    if m:
        return datetime(int(m.group(1)), int(m.group(2)), int(m.group(3)))
    m_iso = re.match(r"^(\d{4})-(\d{2})-(\d{2})$", folder_name)
    if m_iso:
        return datetime(int(m_iso.group(1)), int(m_iso.group(2)), int(m_iso.group(3)))
    return None


def parse_txt_file(file_path: Path) -> Tuple[Dict[str, Dict[str, Dict[str, Any]]], Dict[str, str]]:
    titles_by_id: Dict[str, Dict[str, Dict[str, Any]]] = {}
    id_to_name: Dict[str, str] = {}

    content = file_path.read_text(encoding="utf-8")
    sections = content.split("\n\n")

    for section in sections:
        if not section.strip() or "==== 以下ID请求失败 ====" in section:
            continue

        lines = section.strip().split("\n")
        if len(lines) < 2:
            continue

        header_line = lines[0].strip()
        if " | " in header_line:
            source_id, name = [p.strip() for p in header_line.split(" | ", 1)]
            id_to_name[source_id] = name
        else:
            source_id = header_line
            id_to_name[source_id] = source_id

        titles_by_id.setdefault(source_id, {})

        for line in lines[1:]:
            if not line.strip():
                continue

            title_part = line.strip()
            rank: Optional[int] = None

            if ". " in title_part and title_part.split(". ", 1)[0].isdigit():
                rank_str, title_part = title_part.split(". ", 1)
                rank = int(rank_str)

            mobile_url = ""
            if " [MOBILE:" in title_part:
                title_part, mobile_part = title_part.rsplit(" [MOBILE:", 1)
                if mobile_part.endswith("]"):
                    mobile_url = mobile_part[:-1]

            url = ""
            if " [URL:" in title_part:
                title_part, url_part = title_part.rsplit(" [URL:", 1)
                if url_part.endswith("]"):
                    url = url_part[:-1]

            title = clean_title(title_part)
            if not title:
                continue

            titles_by_id[source_id][title] = {
                "ranks": [rank] if rank is not None else [1],
                "url": url,
                "mobileUrl": mobile_url,
            }

    return titles_by_id, id_to_name


def load_day_from_output(
    date_folder: Path,
    date_dt: datetime,
    config: Dict[str, Any],
    word_groups: List[Dict[str, Any]],
    filter_words: List[str],
) -> Optional[Dict[str, Any]]:
    txt_dir = date_folder / "txt"
    if not txt_dir.exists():
        return None

    txt_files = sorted(f for f in txt_dir.iterdir() if f.suffix == ".txt")
    if not txt_files:
        return None

    configured_platforms = {p["id"]: p["name"] for p in config["platforms"]}
    platform_filter = set(configured_platforms.keys())

    # Track aggregated titles per platform
    aggregated: Dict[str, Dict[str, Dict[str, Any]]] = defaultdict(dict)
    id_to_name: Dict[str, str] = dict(configured_platforms)
    batches: List[str] = []

    historical_titles_before_latest: Dict[str, set] = defaultdict(set)
    latest_batch_titles: Dict[str, set] = defaultdict(set)

    for idx, file_path in enumerate(txt_files):
        time_label = format_time_label(file_path.stem)
        batches.append(time_label)
        is_latest = idx == len(txt_files) - 1

        parsed_titles, parsed_names = parse_txt_file(file_path)

        for source_id, source_name in parsed_names.items():
            if source_id not in id_to_name or id_to_name[source_id] == source_id:
                id_to_name[source_id] = source_name

        for source_id, items in parsed_titles.items():
            if platform_filter and source_id not in platform_filter:
                continue

            for title, data in items.items():
                if not is_latest:
                    historical_titles_before_latest[source_id].add(title)
                else:
                    latest_batch_titles[source_id].add(title)

                ranks = data.get("ranks", [])
                url = data.get("url", "")
                mobile_url = data.get("mobileUrl", "")

                if title not in aggregated[source_id]:
                    aggregated[source_id][title] = {
                        "ranks": list(ranks),
                        "first_time": time_label,
                        "last_time": time_label,
                        "count": 1,
                        "url": url,
                        "mobile_url": mobile_url,
                    }
                else:
                    entry = aggregated[source_id][title]
                    for r in ranks:
                        if r not in entry["ranks"]:
                            entry["ranks"].append(r)
                    entry["last_time"] = time_label
                    entry["count"] += 1
                    if not entry["url"] and url:
                        entry["url"] = url
                    if not entry["mobile_url"] and mobile_url:
                        entry["mobile_url"] = mobile_url

    new_titles_by_platform: Dict[str, set] = defaultdict(set)
    if len(txt_files) > 1:
        for source_id, titles in latest_batch_titles.items():
            new_titles_by_platform[source_id] = titles - historical_titles_before_latest[source_id]

    return build_day_payload(
        date_str=date_dt.strftime("%Y-%m-%d"),
        date_label=date_dt.strftime("%Y年%m月%d日"),
        batches=batches,
        aggregated=aggregated,
        id_to_name=id_to_name,
        new_titles_by_platform=new_titles_by_platform,
        config=config,
        word_groups=word_groups,
        filter_words=filter_words,
        is_sample=False,
    )


def load_fallback_sample_from_root_html(
    config: Dict[str, Any],
    word_groups: List[Dict[str, Any]],
    filter_words: List[str],
) -> Optional[Dict[str, Any]]:
    """
    When output/ has no crawled files yet (e.g., fresh fork before first
    GitHub Actions run), parse the bundled sample snapshot in root index.html
    so the GitHub Pages site renders real structured data immediately.
    """
    if not ROOT_INDEX_HTML.exists():
        return None

    html = ROOT_INDEX_HTML.read_text(encoding="utf-8")
    name_to_id = {p["name"]: p["id"] for p in config["platforms"]}
    id_to_name = {p["id"]: p["name"] for p in config["platforms"]}

    item_pattern = re.compile(
        r'<div class="news-item[^"]*">.*?'
        r'<span class="source-name">(.*?)</span>.*?'
        r'<span class="rank-num[^"]*">(.*?)</span>.*?'
        r'(?:<span class="time-info">(.*?)</span>)?.*?'
        r'(?:<span class="count-info">(\d+)次</span>)?.*?'
        r'<div class="news-title">\s*(?:<a href="(.*?)"[^>]*>(.*?)</a>|(.*?))\s*</div>',
        re.S,
    )

    aggregated: Dict[str, Dict[str, Dict[str, Any]]] = defaultdict(dict)
    for m in item_pattern.finditer(html):
        source_name = unescape(m.group(1).strip())
        rank_raw = unescape(m.group(2).strip())
        time_raw = unescape((m.group(3) or "08:00").strip())
        count_val = int(m.group(4)) if m.group(4) else 1
        url = unescape((m.group(5) or "").strip())
        title = clean_title(unescape((m.group(6) or m.group(7) or "").strip()))
        if not title:
            continue

        # Map source name to configured ID if possible
        source_id = name_to_id.get(source_name, source_name.lower())
        if source_id not in id_to_name:
            id_to_name[source_id] = source_name

        ranks = [int(x) for x in re.findall(r"\d+", rank_raw)] or [1]
        if "~" in time_raw:
            first_t, last_t = [t.strip() for t in time_raw.split("~", 1)]
        else:
            first_t = last_t = time_raw

        if title not in aggregated[source_id]:
            aggregated[source_id][title] = {
                "ranks": ranks,
                "first_time": first_t,
                "last_time": last_t,
                "count": count_val,
                "url": url,
                "mobile_url": "",
            }

    if not aggregated:
        return None

    # Extract date from html header if present
    date_match = re.search(r"(\d{2})-(\d{2})\s+\d{2}:\d{2}", html)
    now = get_beijing_now()
    if date_match:
        date_str = now.strftime("%Y-%m-%d")
        date_label = f"{now.strftime('%Y年%m月%d日')}（範例預覽）"
    else:
        date_str = now.strftime("%Y-%m-%d")
        date_label = f"{now.strftime('%Y年%m月%d日')}（範例預覽）"

    return build_day_payload(
        date_str=date_str,
        date_label=date_label,
        batches=["範例快照"],
        aggregated=aggregated,
        id_to_name=id_to_name,
        new_titles_by_platform={},
        config=config,
        word_groups=word_groups,
        filter_words=filter_words,
        is_sample=True,
    )


def build_day_payload(
    date_str: str,
    date_label: str,
    batches: List[str],
    aggregated: Dict[str, Dict[str, Dict[str, Any]]],
    id_to_name: Dict[str, str],
    new_titles_by_platform: Dict[str, set],
    config: Dict[str, Any],
    word_groups: List[Dict[str, Any]],
    filter_words: List[str],
    is_sample: bool = False,
) -> Dict[str, Any]:
    rank_threshold = config["rank_threshold"]
    weights = config["weights"]

    all_news: List[Dict[str, Any]] = []
    group_items_map: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    platform_stats_map: Dict[str, Dict[str, Any]] = {}

    for source_id, titles in aggregated.items():
        platform_name = id_to_name.get(source_id, source_id)
        p_matched = 0
        p_top = 0
        p_weight_sum = 0.0

        for title, info in titles.items():
            ranks = sorted(info["ranks"]) if info["ranks"] else [1]
            best_rank = min(ranks)
            count = int(info.get("count", 1))
            weight = calculate_news_weight(ranks, count, rank_threshold, weights)
            matched_groups = match_title_to_groups(title, word_groups, filter_words)
            is_new = title in new_titles_by_platform.get(source_id, set())

            first_time = info.get("first_time", "")
            last_time = info.get("last_time", "")
            time_display = (
                first_time
                if not last_time or first_time == last_time
                else f"{first_time} ~ {last_time}"
            )

            news_obj = {
                "title": title,
                "platform_id": source_id,
                "platform_name": platform_name,
                "ranks": ranks,
                "best_rank": best_rank,
                "rank_display": format_rank_display(ranks),
                "count": count,
                "first_time": first_time,
                "last_time": last_time,
                "time_display": time_display,
                "weight": weight,
                "is_new": is_new,
                "is_high_rank": best_rank <= rank_threshold,
                "matched_groups": matched_groups,
                "url": info.get("url", ""),
                "mobile_url": info.get("mobile_url", ""),
            }

            all_news.append(news_obj)
            p_weight_sum += weight
            if best_rank <= rank_threshold:
                p_top += 1
            if matched_groups:
                p_matched += 1
                # Assign to first matched group (matches main.py behavior)
                group_items_map[matched_groups[0]].append(news_obj)

        total_p = len(titles)
        platform_stats_map[source_id] = {
            "id": source_id,
            "name": platform_name,
            "total_count": total_p,
            "matched_count": p_matched,
            "high_rank_count": p_top,
            "avg_weight": round(p_weight_sum / total_p, 2) if total_p else 0.0,
        }

    # Sort all news by composite weight desc, then best_rank asc
    all_news.sort(key=lambda x: (-x["weight"], x["best_rank"], -x["count"]))

    # Build ordered word group list following config/frequency_words.txt order
    group_meta = {g["group_key"]: g for g in word_groups}
    ordered_group_keys = [g["group_key"] for g in word_groups if g["group_key"] in group_items_map]
    for k in group_items_map:
        if k not in ordered_group_keys:
            ordered_group_keys.append(k)

    word_groups_payload: List[Dict[str, Any]] = []
    for key in ordered_group_keys:
        items = sorted(
            group_items_map[key],
            key=lambda x: (-x["weight"], x["best_rank"], -x["count"]),
        )
        meta = group_meta.get(key, {"normal": [key], "required": []})
        platforms_hit = sorted({i["platform_name"] for i in items})
        word_groups_payload.append(
            {
                "group_key": key,
                "normal_words": meta.get("normal", []),
                "required_words": meta.get("required", []),
                "count": len(items),
                "new_count": sum(1 for i in items if i["is_new"]),
                "platforms": platforms_hit,
                "avg_weight": round(sum(i["weight"] for i in items) / len(items), 2),
                "items": items,
            }
        )

    # Sort groups by count desc while keeping config order on ties
    word_groups_payload.sort(key=lambda g: (-g["count"], -g["avg_weight"]))

    # Cross-platform topics (keyword groups appearing on >= 2 platforms)
    cross_platform_topics: List[Dict[str, Any]] = []
    for grp in word_groups_payload:
        if len(grp["platforms"]) >= 2:
            cross_platform_topics.append(
                {
                    "topic": grp["group_key"],
                    "platform_count": len(grp["platforms"]),
                    "platforms": grp["platforms"],
                    "news_count": grp["count"],
                    "top_title": grp["items"][0]["title"],
                    "top_url": grp["items"][0]["url"] or grp["items"][0]["mobile_url"],
                }
            )
    cross_platform_topics.sort(key=lambda x: (-x["platform_count"], -x["news_count"]))

    platforms_payload = sorted(
        platform_stats_map.values(),
        key=lambda p: (-p["matched_count"], -p["total_count"]),
    )

    matched_news_count = sum(1 for n in all_news if n["matched_groups"])
    new_news_count = sum(1 for n in all_news if n["is_new"])

    return {
        "date": date_str,
        "date_label": date_label,
        "is_sample": is_sample,
        "batches": batches,
        "summary": {
            "total_news": len(all_news),
            "matched_news": matched_news_count,
            "new_news": new_news_count,
            "active_platforms": len(platforms_payload),
            "batch_count": len(batches),
            "matched_groups_count": len(word_groups_payload),
            "top_group": word_groups_payload[0]["group_key"] if word_groups_payload else None,
        },
        "platforms": platforms_payload,
        "word_groups": word_groups_payload,
        "cross_platform_topics": cross_platform_topics[:12],
        "all_news": all_news,
    }


def build_all() -> None:
    config = load_config()
    word_groups, filter_words = load_frequency_words()
    version = load_version()

    DOCS_DAYS_DIR.mkdir(parents=True, exist_ok=True)
    # Create .nojekyll so GitHub Pages serves static files directly
    (DOCS_DIR / ".nojekyll").write_text("", encoding="utf-8")

    # Discover date directories in output/
    discovered: List[Tuple[datetime, Path]] = []
    if OUTPUT_DIR.exists():
        for entry in OUTPUT_DIR.iterdir():
            if not entry.is_dir():
                continue
            dt = parse_date_folder_name(entry.name)
            if dt is not None:
                discovered.append((dt, entry))

    discovered.sort(key=lambda pair: pair[0], reverse=True)
    discovered = discovered[:MAX_DAYS_RETENTION]

    day_payloads: List[Dict[str, Any]] = []
    for dt, folder in discovered:
        payload = load_day_from_output(folder, dt, config, word_groups, filter_words)
        if payload and payload["summary"]["total_news"] > 0:
            day_payloads.append(payload)

    is_sample = False
    if not day_payloads:
        sample_payload = load_fallback_sample_from_root_html(config, word_groups, filter_words)
        if sample_payload:
            day_payloads.append(sample_payload)
            is_sample = True

    # Clean stale day files before writing current set
    valid_filenames = {f"{p['date']}.json" for p in day_payloads}
    for existing in DOCS_DAYS_DIR.glob("*.json"):
        if existing.name not in valid_filenames:
            existing.unlink()

    for payload in day_payloads:
        out_path = DOCS_DAYS_DIR / f"{payload['date']}.json"
        out_path.write_text(
            json.dumps(payload, ensure_ascii=False, separators=(",", ":")),
            encoding="utf-8",
        )

    # Aggregate 7-day top keyword groups
    recent_keyword_counter: Counter = Counter()
    recent_keyword_days: Dict[str, int] = defaultdict(int)
    for payload in day_payloads[:7]:
        for grp in payload["word_groups"]:
            recent_keyword_counter[grp["group_key"]] += grp["count"]
            recent_keyword_days[grp["group_key"]] += 1

    top_keywords_recent = [
        {
            "group_key": key,
            "total_count": count,
            "days_appeared": recent_keyword_days[key],
        }
        for key, count in recent_keyword_counter.most_common(12)
    ]

    # Build ascending 14-day trend series for charts
    trend_series = [
        {
            "date": p["date"],
            "short_date": p["date"][5:],
            "total_news": p["summary"]["total_news"],
            "matched_news": p["summary"]["matched_news"],
            "new_news": p["summary"]["new_news"],
            "active_platforms": p["summary"]["active_platforms"],
        }
        for p in reversed(day_payloads[:14])
    ]

    now = get_beijing_now()
    manifest = {
        "generated_at": now.isoformat(),
        "generated_at_display": now.strftime("%Y-%m-%d %H:%M:%S (UTC+8)"),
        "version": version,
        "is_sample": is_sample,
        "config": {
            **config,
            "word_group_count": len(word_groups),
            "filter_word_count": len(filter_words),
        },
        "dates": [
            {
                "date": p["date"],
                "date_label": p["date_label"],
                "total_news": p["summary"]["total_news"],
                "matched_news": p["summary"]["matched_news"],
                "new_news": p["summary"]["new_news"],
                "active_platforms": p["summary"]["active_platforms"],
                "batch_count": p["summary"]["batch_count"],
                "is_sample": p["is_sample"],
            }
            for p in day_payloads
        ],
        "trend_series": trend_series,
        "top_keywords_recent": top_keywords_recent,
    }

    manifest_path = DOCS_DATA_DIR / "manifest.json"
    manifest_path.write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

    mode_note = "sample preview" if is_sample else f"{len(day_payloads)} real day(s)"
    print(f"✅ Built GitHub Pages dataset ({mode_note}) -> {DOCS_DATA_DIR}")


if __name__ == "__main__":
    build_all()
