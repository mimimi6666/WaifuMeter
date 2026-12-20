"""Reproduce the WD28 end-user ZIP offline. This tool never accesses USB."""
from pathlib import Path
from hashlib import sha256
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
import argparse

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "downloads" / "WaifuMeter-WD28-First-Install.zip"
EXPECTED = {
    "downloads/DM40WD28.BIN": (634752, "5af2273b6aceea7486c24a91d18cfd2ffdd8b9ae3a28f33848031a99fffbba7e"),
    "work/WDANIM.DAT": (1024000, "e47451ac70623e85e0b1b049ae0ce47511ce4b3c1e9a8531ea6d4fcb92d881f4"),
    "work/wd28fw/firmware/src/WDLANG.DAT": (905216, "e9132939f830ef0d756bf41af26fe80852fa8be5de47a972f83e1bf7b57ff2ef"),
}

def digest(data):
    return sha256(data).hexdigest()

def inputs():
    data = {}
    for path, expected in EXPECTED.items():
        payload = (ROOT / path).read_bytes()
        if (len(payload), digest(payload)) != expected:
            raise ValueError(f"Not a verified WD28 asset: {path}")
        data[Path(path).name] = payload
    guide = (ROOT / "guide/FIRST-INSTALL.md").read_bytes()
    if any(name.encode() not in guide for name in data) or b"0.4.1-wd28" not in guide:
        raise ValueError("First-install guide does not match the WD28 payload")
    data["README.zh-TW.md"] = guide
    data["NOTICE.md"] = (ROOT / "NOTICE.md").read_bytes()
    data["LICENSE"] = (ROOT / "LICENSE").read_bytes()
    data["LICENSE-usbd-storage.txt"] = (ROOT / "work/wd28fw/firmware/vendor/usbd-storage/LICENSE").read_bytes()
    data["SHA256SUMS.txt"] = "".join(
        f"{digest(body)}  {name}\n" for name, body in data.items()
    ).encode()
    return data

def verify(path, data):
    with ZipFile(path) as archive:
        if archive.namelist() != list(data) or archive.testzip() is not None:
            raise ValueError("Unexpected entries or ZIP checksum failure")
        for name, payload in data.items():
            if archive.read(name) != payload:
                raise ValueError(f"Entry mismatch: {name}")

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--check", action="store_true", help="verify an existing ZIP without writing")
    check = p.parse_args().check
    data = inputs()
    if not check:
        tmp = OUT.with_suffix(".zip.tmp")
        with ZipFile(tmp, "w", compression=ZIP_DEFLATED) as archive:
            for name, payload in data.items():
                info = ZipInfo(name)
                info.create_system = 3
                info.external_attr = 0o100644 << 16
                archive.writestr(info, payload, compress_type=ZIP_DEFLATED, compresslevel=9)
        verify(tmp, data)
        tmp.replace(OUT)
    verify(OUT, data)
    files = [OUT, *(ROOT / path for path in EXPECTED), ROOT / "docs/index.html"]
    sums = "".join(
        f"{digest(p.read_bytes())}  {p.relative_to(ROOT).as_posix()}\n" for p in files
    ).encode()
    manifest = OUT.parent / "SHA256SUMS.txt"
    if check:
        if manifest.read_bytes() != sums:
            raise ValueError("Public checksums differ")
    else:
        manifest.write_bytes(sums)
    print(f"PASS {OUT.name} {digest(OUT.read_bytes())}")

if __name__ == "__main__":
    main()
