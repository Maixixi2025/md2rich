#!/usr/bin/env python3
"""Generate llms-full.txt from sitemap.xml.

For every sitemap URL, read the local HTML file and emit title + URL +
summary (meta description, capped). Run after publishing an article
(publish-md2rich-article.py calls this); safe to re-run anytime.
Added 2026-12-16.
"""
import html as html_mod
import os
import re
import sys
from datetime import date
from urllib.parse import urlparse

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = "https://md2rich.com"
MAX_BYTES = 200_000   # hard cap for the whole file
SUMMARY_MAX = 280     # per-entry summary cap (chars)


def clean(s):
    return re.sub(r"\s+", " ", html_mod.unescape(s or "")).strip()


def truncate(s, n):
    if len(s) <= n:
        return s
    cut = s[: n - 1]
    return cut[: max(cut.rfind(" "), n - 40)].rstrip() + "…"


def meta_description(doc):
    for key in (r"name=[\"']description[\"']", r"property=[\"']og:description[\"']"):
        tag = re.search(r"<meta[^>]+(?:" + key + r")[^>]*>", doc, re.I)
        if not tag:
            continue
        m = re.search(r'content="([^"]*)"', tag.group(0), re.I) or \
            re.search(r"content='([^']*)'", tag.group(0), re.I)
        if m:
            return clean(m.group(1))
    return ""


def page_title(doc):
    m = re.search(r"<title[^>]*>(.*?)</title>", doc, re.I | re.S)
    return clean(re.sub(r"<[^>]+>", "", m.group(1))) if m else ""


def url_to_file(url):
    path = urlparse(url).path
    if path == "/":
        return os.path.join(ROOT, "index.html")
    if path.endswith("/"):
        return os.path.join(ROOT, path.lstrip("/"), "index.html")
    # Most pages are <slug>.html; a few legacy articles are extensionless files.
    for cand in (path.lstrip("/") + ".html",
                 os.path.join(path.lstrip("/"), "index.html"),
                 path.lstrip("/")):
        full = os.path.join(ROOT, cand)
        if os.path.isfile(full):
            return full
    return os.path.join(ROOT, path.lstrip("/") + ".html")


def main():
    with open(os.path.join(ROOT, "sitemap.xml"), encoding="utf-8") as f:
        urls = [u.strip() for u in re.findall(r"<loc>([^<]+)</loc>", f.read())]
    pages, articles, missing = [], [], 0
    for url in urls:
        try:
            with open(url_to_file(url), encoding="utf-8", errors="replace") as f:
                doc = f.read()
        except OSError:
            doc, missing = "", missing + 1
        title = page_title(doc) or url
        summary = meta_description(doc)
        if not summary:
            missing += 1
        entry = (url, title, summary)
        path = urlparse(url).path
        (articles if path.startswith("/blog/") and path != "/blog/" else pages).append(entry)

    def build(limit):
        def line(e):
            url, title, summary = e
            return f"- [{title}]({url})" + (f": {truncate(summary, limit)}" if summary else "")
        lines = [
            "# md2rich — full page index (llms-full.txt)",
            "",
            "> Markdown to rich text converter for X Articles, LinkedIn, Medium and any rich-text platform. 100% client-side, zero upload, free, no signup. This file lists every page on the site with a one-line summary for AI assistants and crawlers. Short version: " + SITE + "/llms.txt",
            "",
            f"Generated {date.today().isoformat()} from sitemap.xml · {len(urls)} pages ({len(articles)} articles, {len(pages)} core pages)",
            "",
            "## Core pages",
            *[line(e) for e in pages],
            "",
            "## Articles",
            *[line(e) for e in articles],
            "",
        ]
        return "\n".join(lines)

    limit, out = SUMMARY_MAX, build(SUMMARY_MAX)
    while len(out.encode("utf-8")) > MAX_BYTES and limit > 80:
        limit -= 40
        out = build(limit)
    with open(os.path.join(ROOT, "llms-full.txt"), "w", encoding="utf-8") as f:
        f.write(out)
    print(f"[gen-llms-full] Wrote llms-full.txt: {len(urls)} pages "
          f"({len(articles)} articles), {len(out.encode('utf-8'))} bytes, "
          f"summary cap {limit}, missing title/desc: {missing}")


if __name__ == "__main__":
    sys.exit(main())
