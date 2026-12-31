"""Ship the component documentation in a single native download."""
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

root = Path(__file__).resolve().parent.parent
guides = sorted((root / "design-system/components").glob("*/README.md"))
with ZipFile(root / "site/dist/tight-surface-components.zip", "w") as archive:
    for guide in guides:
        archive.writestr(ZipInfo(guide.parent.name + ".md"), guide.read_bytes(), ZIP_DEFLATED)
    for name in ("LICENSE", "LICENSE-DOCS.md"):
        archive.writestr(ZipInfo(name), (root / name).read_bytes(), ZIP_DEFLATED)
    assert len(guides) == 28 and len(set(archive.namelist())) == 30
