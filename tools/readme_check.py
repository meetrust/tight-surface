"""Check a GitHub README offline. Usage: python3 -IB tools/readme_check.py README.md"""
import json
import re
import sys
from functools import lru_cache
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlsplit

try:
    from markdown_it import MarkdownIt
except ImportError:
    sys.exit("ERROR install the pinned Markdown parser from tools/surface/requirements.txt with this Python")

ROOT = Path(__file__).resolve().parents[1]
MARK = "site/public/favicon.svg"
DEMO = "docs/readme-contract/assets/surface-gap.gif"
NPM_VERSION = "3.0.0"
NPM_ALT = f"npm v{NPM_VERSION}"
NPM_BADGE = f"https://img.shields.io/badge/npm-v{NPM_VERSION}-ffb347?style=flat-square&labelColor=111723"
BADGES = {
    NPM_BADGE: "https://www.npmjs.com/package/@meetrust/tight-surface",
    "docs/readme-contract/assets/code-mit.svg": "LICENSE",
    "docs/readme-contract/assets/docs-cc-by-4.0.svg": "LICENSE-DOCS.md",
}
HOME_IMAGES = (MARK, *BADGES, DEMO)

MD = MarkdownIt("commonmark", {"html": True}).enable("table")
CJK = '\u4e00-\u9fff\u3400-\u4dbf'
TAGS = {
    "div": {"align"}, "a": {"href", "name"}, "img": {"src", "alt"},
    "td": {"align", "rowspan", "colspan"}, "th": {"align", "rowspan", "colspan"},
    **dict.fromkeys("table thead tbody tr details summary sub br b code kbd".split(), set()),
}


class Tags(HTMLParser):
    def __init__(self):
        super().__init__()
        self.items = []

    def handle_starttag(self, tag, attrs):
        self.items.append((self.getpos()[0], tag, {k: v or "" for k, v in attrs}))

    def handle_endtag(self, tag):
        if tag in ("a", "div"):
            self.items.append((self.getpos()[0], "/" + tag, {}))


def elements(tokens, *, ends=False):
    for block in tokens:
        line = block.map[0] + 1 if block.map else 1
        for item in block.children or [block]:
            if item.type == "link_open":
                yield line, "a", item.attrs
            elif ends and item.type == "link_close":
                yield line, "/a", {}
            elif item.type == "image":
                yield line, "img", {**item.attrs, "alt": item.content}
            elif item.type in ("html_inline", "html_block"):
                tags = Tags()
                tags.feed(item.content)
                for offset, tag, attrs in tags.items:
                    if ends or not tag.startswith("/"):
                        yield line + offset - 1, tag, attrs
            elif item.type in ("softbreak", "hardbreak"):
                line += 1


def headings(tokens):
    for block, title in zip(tokens, tokens[1:]):
        if block.type == "heading_open":
            label = "".join(t.content for t in title.children if t.type in ("text", "code_inline", "image"))
            yield block.map[0] + 1, block.tag, label.strip()


@lru_cache(maxsize=None)
def anchors(path):
    text = path.read_text(encoding="utf-8")
    ids = set()
    if path.suffix.lower() in (".html", ".htm"):
        tags = Tags()
        tags.feed(text)
        items = tags.items
    else:
        tokens = MD.parse(text)
        for _, _, title in headings(tokens):
            slug = re.sub(r"[^\w\- ]", "", title.lower()).replace(" ", "-")
            name = slug
            i = 0
            while name in ids:
                i += 1
                name = f"{slug}-{i}"
            ids.add(name)
        items = elements(tokens)
    for _, tag, attrs in items:
        if attrs.get("id"):
            ids.add(attrs["id"])
        if tag == "a" and attrs.get("name"):
            ids.add(attrs["name"])
    return ids


def link_error(doc, href, root):
    try:
        url = urlsplit(href)
        if url.scheme or url.netloc:
            host = (url.hostname or "").rstrip(".")
            if url.scheme != "https" or not host or host == "invalid" or host.endswith(".invalid") or re.search(r"\s", host):
                return "use a valid external HTTPS destination"
            return
        path = unquote(url.path, errors="strict")
        fragment = unquote(url.fragment, errors="strict")
        if not path and not fragment:
            return "supply a path or anchor"
        target = doc.parent / path if path else doc
        if path.startswith("/") or not target.resolve().is_relative_to(root):
            return "use a relative path inside the project"
        if not (target.is_file() or target.is_dir()):
            return "missing relative target; check from the document directory"
        if fragment:
            if target.suffix.lower() not in (".md", ".markdown", ".html", ".htm"):
                return "use a document with a verifiable fragment"
            if fragment not in anchors(target):
                return "broken anchor; check the heading slug or named target"
    except (OSError, ValueError, RuntimeError) as exc:
        return f"unreadable link or target ({exc})"


def check(doc):
    src = doc.read_text(encoding="utf-8")
    tokens = MD.parse(src)
    heads = list(headings(tokens))
    errors, warnings = [], []
    root = next((p for p in doc.parents if (p / ".git").exists()), doc.parent)
    if sum(h == "h1" for _, h, _ in heads) != 1:
        errors.append("need exactly one H1")
    sections = [(line, title) for line, h, title in heads if h == "h2"]
    lines = src.splitlines()
    for i, (line, title) in enumerate(sections):
        if not re.fullmatch(rf"[^·]*[{CJK}][^·]* · [^·{CJK}]*[A-Za-z][^·{CJK}]*", title):
            errors.append(f'line {line}: H2 must be "中文 · English": {title}')
        end = sections[i + 1][0] - 1 if i + 1 < len(sections) else len(lines)
        rest = "\n".join(lines[line:end])
        if not re.search(rf"[{CJK}]", rest) or not re.search(r"\b[A-Za-z]{3,}\b.*\b[A-Za-z]{3,}\b", rest):
            errors.append(f"line {line}: section not bilingual: {title}")

    first_section = sections[0][0] if sections else len(lines) + 1
    navigation = 0
    badges = []
    package = ROOT / "package.json"
    home = (doc == ROOT / "README.md" and package.is_file()
            and json.loads(package.read_bytes()).get("name") == "tight-surface")
    if home:
        table = next((t.map for t in tokens if t.type == "table_open"), None)
        note = next((t for t in tokens if t.type == "inline" and table and t.map[0] >= table[1]), None)
        images = []
        if not any(h == "h1" and title == "Tight Surface" for _, h, title in heads):
            errors.append("use the text H1 Tight Surface")
    in_title = False
    link = None
    for line, tag, attrs in elements(tokens, ends=home):
        if tag == "/div":
            in_title = False
            continue
        if tag == "/a":
            link = None
            continue
        if tag not in TAGS:
            errors.append(f"line {line}: disallowed tag <{tag}>; use native Markdown")
        elif extra := attrs.keys() - TAGS[tag]:
            errors.append(f"line {line}: remove disallowed <{tag}> attributes {sorted(extra)}")
        if tag == "div":
            in_title = line < first_section and attrs.get("align") == "center"
            if not in_title:
                errors.append(f"line {line}: use a centered div only for the title")
        if tag == "a" and "href" in attrs:
            href = attrs["href"].strip()
            link = href
            if line < first_section and href.partition("#")[0] in ("", doc.name, "./" + doc.name) and "#" in href:
                navigation += 1
                if navigation == 6:
                    errors.append(f"line {line}: limit title navigation to five section links")
            if reason := link_error(doc, href, root):
                errors.append(f"line {line}: {reason}: {href}")
        if tag == "img":
            url = attrs.get("src", "")
            if not attrs.get("alt", "").strip():
                errors.append(f"line {line}: add descriptive badge alt text: {url}")
            if home:
                images.append(url)
                if url in HOME_IMAGES:
                    if url != NPM_BADGE and not (ROOT / url).is_file():
                        errors.append(f"line {line}: missing image: {url}")
                    if url == DEMO:
                        if not (note and note.content.startswith("<sub>") and note.map[1] < line < first_section and not in_title):
                            errors.append(f"line {line}: place the demo after the task table and note, before Overview")
                    elif not in_title or not table or line > table[0]:
                        errors.append(f"line {line}: put the mark and badges in the title")
                    if url in BADGES:
                        badges.append(line)
                        if url == NPM_BADGE and attrs.get("alt") != NPM_ALT:
                            errors.append(f"line {line}: npm badge alt must be {NPM_ALT}")
                        if link != BADGES[url]:
                            errors.append(f"line {line}: badge must link to {BADGES[url]}: {url}")
                    continue
            if url.startswith("https://img.shields.io/"):
                query = parse_qs(urlsplit(url).query)
                if query.get("style") != ["flat-square"] or query.get("labelColor") != ["111723"]:
                    errors.append(f"line {line}: badge needs style=flat-square&labelColor=111723: {url}")
            elif not re.fullmatch(r"https://github\.com/[^/]+/[^/]+/actions/workflows/[^/]+/badge\.svg(?:\?.*)?", url):
                errors.append(f"line {line}: image is not a badge; replace with text or a table: {url}")
                continue
            if not re.search(r"/badge/[^/]+-%20-[a-fA-F0-9]{6}\?", url):
                badges.append(line)
    if home and tuple(images) != HOME_IMAGES:
        errors.append("expected one mark, npm/code/docs badges and one demo in order")
    if len(badges) > 3 or len(set(badges)) > 1 or any(n >= first_section for n in badges):
        errors.append(f"lines {badges}: keep at most three functional badges on one title line")

    for t in tokens:
        if t.type == "fence" and re.match(r"mermaid\b", t.info.strip(), re.I):
            errors.append(f"line {t.map[0]+1}: replace Mermaid with a table or list")

    # Check visible prose, keeping code boundaries without linting example markup.
    text = []
    for block in tokens:
        if block.type == "html_block":
            text.append(re.sub(r"<[^>]*>", "\n", block.content))
        if block.type == "inline":
            text.append("".join(
                t.content if t.type == "text" else "\x02C\x02" if t.type == "code_inline"
                else "\n" if t.type in ("softbreak", "hardbreak") or t.content.startswith("<br") else ""
                for t in block.children))
    txt = re.sub(r"[ \t]*·[ \t]*", "·", "\n".join(text))
    if re.search(r"\$(?:\x02C\x02)?\$", txt):
        errors.append("math: replace $$ with native text")
    FW = '\uff0c\u3002\u3001\uff1b\uff1a\uff01\uff1f\uff09\u300d\u201d\u300b'          # ，。、；：！？）」”》
    FO = '\uff08\u300c\u201c\u300a'                                       # （「“《
    for pat, why in [(rf'[{CJK}]\x02?[A-Za-z0-9]|[A-Za-z0-9]\x02?[{CJK}]', 'missing CJK-Latin space'),
                     (rf'[{CJK}][ \u00a0\u3000]+[{CJK}]', 'space between CJK characters'),
                     (rf'[^\s{FW}][ \u00a0]+[{FW}]|[{FW}][ \u00a0]+[^\s{FW}{FO}]|[{FO}][ \u00a0]+\S|[^\s{FO}{FW}\x02][ \u00a0]+[{FO}]', 'space next to full-width punctuation'),
                     (r'\u3000', 'ideographic space'),
                     (rf'[{CJK}][,;:!?()]|[,;:!?()][{CJK}]', 'half-width punctuation in Chinese'),
                     (rf'[{CJK}]"|"[{CJK}]', 'ASCII quote in Chinese'),
                     (r'[\U0001F000-\U0001FAFF\u2600-\u27BF\u2B00-\u2BFF\uFE0F]', 'emoji or glyph icon')]:
        for m in re.finditer(pat, txt):
            errors.append(f'{why}: …' + txt[max(0, m.start() - 8):m.end() + 8].replace(chr(10), ' ').replace(chr(2), '').strip() + '…')
    if src.count("\n") > 150:
        warnings.append(f'{src.count(chr(10))} lines; keep the README under about 150')
    return errors, warnings


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    try:
        errors, warnings = check(Path(sys.argv[1]).resolve())
    except (OSError, UnicodeError, json.JSONDecodeError) as exc:
        sys.exit(f"ERROR {exc}")
    for error in errors:
        print("ERROR", error)
    for warning in warnings:
        print("WARN ", warning)
    print(f"{sys.argv[1]}: {len(errors)} errors, {len(warnings)} warnings")
    sys.exit(1 if errors else 0)
