"""Build the standalone desktop app with lazily parsed, embedded dictionaries."""
import base64
import hashlib
import json
import re
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def insert(page, marker, value):
    if page.count(marker) != 1:
        raise ValueError(f"Expected exactly one {marker!r} in index.html")
    return page.replace(marker, value)


def utf8(path):
    return path.read_text(encoding="utf-8")


def embedded_json(path):
    text = json.dumps(json.loads(utf8(path)), ensure_ascii=False, separators=(",", ":"))
    return text.translate({ord(c): rf"\u{ord(c):04x}" for c in "<>&\u2028\u2029"})


def build(web):
    page = utf8(web / "index.html")
    css = utf8(web / "style.css")
    def embed_wallpaper(match):
        data = base64.b64encode((web / match[1]).read_bytes()).decode("ascii")
        return f"url(data:image/webp;base64,{data})"

    css = re.sub(r"url\((?:\.{0,2}/)?([A-Za-z]+\.webp)\)", embed_wallpaper, css)
    if re.search(r"url\((?!data:)", css):
        raise ValueError("Unbundled CSS asset")
    if re.search(r"</style", css, re.I):
        raise ValueError("Unexpected HTML style terminator")
    page = insert(page, '<link rel="stylesheet" href="style.css">', f"<style>{css}</style>")
    hashes = []
    for name in re.findall(r'<script src="([\w.-]+\.js)"></script>', page):
        body = utf8(web / name)
        if re.search(r"</script", body, re.I):
            raise ValueError(f"Unexpected HTML script terminator in {name}")
        digest = base64.b64encode(hashlib.sha256(body.encode("utf-8")).digest()).decode("ascii")
        hashes.append(f"'sha256-{digest}'")
        page = insert(page, f'<script src="{name}"></script>', f"<script>{body}</script>")
    if not hashes:
        raise ValueError("No application scripts found")
    page = insert(page, "script-src 'self'", "script-src " + " ".join(hashes))
    page = insert(page, "connect-src 'self'", "connect-src")
    ids = ("CET4_T", "CET6_T", "KaoYan_3_T", "Level4luan_2_T", "Level8luan_2_T", "XDF_CET6_Luan", "HongBao_2026")
    dictionaries = "\n".join(
        f'<script type="application/json" id="dict-{name}">{embedded_json(web / (name + ".json"))}</script>'
        for name in ids
    )
    page = insert(page, "<!-- WORDLEAF_DICTIONARIES -->", dictionaries)
    license_text = "\n".join(utf8(web / name) for name in ("examples-LICENSE.txt", "licenses.txt"))
    page = insert(page, "</html>", "<!-- Licenses\n" + license_text.replace("--", "—").replace("<", "&lt;") + "\n-->\n</html>")
    target = ROOT / "build" / "Wordleaf-Desktop.html"
    target.parent.mkdir(exist_ok=True)
    target.write_text(page, encoding="utf-8", newline="\n")


if __name__ == "__main__":
    (ROOT / "build").mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=ROOT / "build") as temp:
        subprocess.run(["npm", "run", "build", "--", "--outDir", temp], cwd=ROOT, check=True)
        build(Path(temp))
