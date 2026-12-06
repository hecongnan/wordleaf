"""Add a directly mappable DEX to an unsigned APK with deterministic ZIP metadata."""
import sys
from pathlib import Path
from zipfile import ZIP_STORED, ZipFile, ZipInfo

apk, dex = map(Path, sys.argv[1:])
target = apk.with_suffix(".packaged.apk")
with ZipFile(apk) as source, ZipFile(target, "w") as package:
    for item in sorted(source.infolist(), key=lambda entry: entry.filename):
        if item.filename == "resources.arsc" and item.compress_type != ZIP_STORED:
            raise ValueError("resources.arsc must be uncompressed")
        metadata = ZipInfo(item.filename)
        metadata.compress_type = item.compress_type
        package.writestr(metadata, source.read(item))
    package.writestr(ZipInfo("classes.dex"), dex.read_bytes(), compress_type=ZIP_STORED)
target.replace(apk)
