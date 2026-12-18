"""Package the iOS sources without Git metadata, credentials, or build output."""
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile
import base64
import json
import sys

root = Path(__file__).resolve().parents[1]
destination = root.parent / "Blessroom-iOS-source.zip"
folders = ("dist", "ios", "tests", ".github")
files = [root / name for name in ("README.md", "package.json", ".gitignore", ".gitattributes", "server.cjs", "tools/package-ios-source.py", "tools/build-blessroom-icons.ps1", "tools/check-v23.cjs")]
for folder in folders:
    files.extend(p for p in (root / folder).rglob("*") if p.is_file()
                 and not any(part in ("build", "web", "xcuserdata", "__pycache__", "assets")
                             for part in p.relative_to(root / folder).parts)
                 and p.relative_to(root).as_posix() != "dist/styles.css")
if "--manifest" in sys.argv:
    print(json.dumps([{"path": p.relative_to(root).as_posix(),
                       "encoding": "base64" if p.suffix in (".png", ".ttf", ".woff2") else "utf-8",
                       "content": base64.b64encode(p.read_bytes()).decode("ascii") if p.suffix in (".png", ".ttf", ".woff2") else p.read_text(encoding="utf-8")}
                      for p in sorted(files)], ensure_ascii=True))
    raise SystemExit(0)
with ZipFile(destination, "w", ZIP_DEFLATED) as archive:
    for file in sorted(files):
        archive.write(file, "Blessroom/" + file.relative_to(root).as_posix())
with ZipFile(destination) as archive:
    assert archive.testzip() is None
    paths = set(archive.namelist())
    assert "Blessroom/ios/Ritm.xcodeproj/project.pbxproj" in paths
    assert "Blessroom/.github/workflows/ios-ipa.yml" in paths
    assert "Blessroom/ios/Ritm/Assets.xcassets/AppIcon.appiconset/icon-1024.png" in paths
    assert "Blessroom/dist/assets/winter-cabin.png" not in paths
    assert not any("/.git/" in path or "/.openai/" in path for path in paths)
print(f"Created {destination} ({destination.stat().st_size:,} bytes, {len(paths)} files)")
