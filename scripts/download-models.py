import argparse
import hashlib
import json
import os
import re
import shutil
import time
import sys
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ARGOS_REVISION = "ff90de60728f7c1338ff6b75974e4c89b2442d22"
COMMON = {
    "tokenizer.json": (2203239, "fb7b63191e9bb045082c79fd742a3106a12c99513ab30df4a0d47fa6cb6fd0ab"),
    "vocabulary.txt": (459861, "34ce3fe1c5041027b3f8d42912270993f986dbc4bb34cf27f951e34a1e453913"),
}
WHISPER = {
    "base": ("ebe41f70d5b6dfa9166e2c581c45c9c0cfc57b66", {
        "model.bin": (145217532, "d01c3014881c9c6f3133c182f3d2887eb6ca1c789a7538c5c007196857a0a6a9"),
        "config.json": (2309, "56a6d8110d311f19c8f0471e562832c7527f146b567275bfca59fcf7c184da9a"), **COMMON}),
    "small": ("536b0662742c02347bc0e980a01041f333bce120", {
        "model.bin": (483546902, "3e305921506d8872816023e4c273e75d2419fb89b24da97b4fe7bce14170d671"),
        "config.json": (2370, "b55496ac7940a7ae47d2c01eab40edfd8701feec1229d9cce3b40014383fb828"), **COMMON}),
}

def sha(path):
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()

def download(url, path, size=None, digest=None, limit=600 * 1024 * 1024):
    if path.exists() and digest and sha(path) == digest:
        print(f"Already verified: {path.name}", flush=True)
        return
    if not url.startswith("https://"):
        raise ValueError("Download requires HTTPS")
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + ".partial")
    request = urllib.request.Request(url, headers={"User-Agent": "LiveDub-Local-Setup/2.0"})
    count = 0
    with urllib.request.urlopen(request, timeout=60) as response, temporary.open("wb") as output:
        if not response.url.startswith("https://"):
            raise ValueError("Insecure redirect refused")
        total = size or int(response.headers.get("Content-Length", 0))
        if total > limit:
            raise ValueError("Download exceeds the configured size limit")
        for block in iter(lambda: response.read(1024 * 1024), b""):
            count += len(block)
            if count > limit:
                raise ValueError("Download exceeds the configured size limit")
            output.write(block)
            print(f"\r{path.name}: {count / 1e6:.1f} MB" + (f" / {total / 1e6:.1f} MB" if total else " / size unknown"), end="", flush=True)
    print()
    if size and count != size or digest and sha(temporary) != digest:
        raise ValueError("Size / SHA256 mismatch; incomplete file was not installed")
    temporary.replace(path)

def validate_archive(path):
    with zipfile.ZipFile(path) as archive:
        if sum(item.file_size for item in archive.infolist()) > 2 * 1024 ** 3:
            raise ValueError("Argos archive expands beyond 2 GiB")
        for item in archive.infolist():
            parts = item.filename.replace("\\", "/").split("/")
            if item.filename.startswith(("/", "\\")) or ".." in parts or ":" in item.filename or (item.external_attr >> 16) & 0o170000 == 0o120000:
                raise ValueError("Unsafe Argos archive entry")
        bad = archive.testzip()
        if bad:
            raise ValueError("Argos archive CRC validation failed")

def install_whisper(model):
    revision, files = WHISPER[model]
    destination = ROOT / "models" / f"whisper-{model}"
    if all((destination / name).is_file() and sha(destination / name) == digest for name, (_, digest) in files.items()):
        print("Whisper assets already match all pinned hashes.")
        return
    folder = ROOT / "models" / f".whisper-{model}.installing"
    folder.mkdir(parents=True, exist_ok=True)
    for name, (size, digest) in files.items():
        url = f"https://huggingface.co/Systran/faster-whisper-{model}/resolve/{revision}/{name}?download=true"
        existing = destination / name
        if existing.is_file() and sha(existing) == digest:
            shutil.copy2(existing, folder / name)
        download(url, folder / name, size, digest)
    (folder / "livedub-manifest.json").write_text(json.dumps({"repository": f"Systran/faster-whisper-{model}", "revision": revision, "license": "MIT model card", "files": files}, indent=2), encoding="utf-8")
    if destination.exists():
        destination.rename(destination.with_name(destination.name + f".previous-{time.time_ns()}"))
    folder.rename(destination)

def install_argos(sources):
    os.environ["ARGOS_PACKAGES_DIR"] = str(ROOT / "models" / "argos")
    from argostranslate import package
    cache = ROOT / "models" / "downloads"
    index_path = cache / f"argos-index-{ARGOS_REVISION}.json"
    download(f"https://raw.githubusercontent.com/argosopentech/argospm-index/{ARGOS_REVISION}/index.json", index_path, limit=5 * 1024 * 1024)
    index = json.loads(index_path.read_text(encoding="utf-8"))
    if not isinstance(index, list):
        raise ValueError("Unexpected Argos package index")
    pairs = {("en", "fa"), ("fa", "en")}
    pairs.update((code, "en") for code in sources if code not in ("en", "fa"))
    installed = {(p.from_code, p.to_code) for p in package.get_installed_packages()}
    records = []
    for source, target in sorted(pairs):
        if (source, target) in installed:
            print(f"Already installed: {source} -> {target}")
            continue
        candidates = [p for p in index if p.get("from_code") == source and p.get("to_code") == target]
        if not candidates:
            raise ValueError(f"No verified package in pinned index for {source} -> {target}; choose another source")
        selected = next((p for p in candidates if str(p.get("package_version")) == "1.5"), candidates[-1])
        links = selected.get("links", [])
        url = next((link for link in links if isinstance(link, str) and link.startswith("https://argos-net.com/")), None)
        if not url:
            raise ValueError("No allowed HTTPS publisher package URL")
        archive = cache / f"{source}-{target}.argosmodel"
        print(f"Explicit opt-in: {source} -> {target}. Publisher size/hash/model license unverified.")
        download(url, archive)
        validate_archive(archive)
        package.install_from_path(archive)
        if not any(p.from_code == source and p.to_code == target for p in package.get_installed_packages()):
            raise ValueError("Installed package direction did not match requested direction")
        records.append({"from": source, "to": target, "url": url, "downloadedBytes": archive.stat().st_size, "localSha256": sha(archive), "publisherHashVerified": False, "modelLicenseVerified": False})
    cache.mkdir(parents=True, exist_ok=True)
    (cache / "argos-install-record.json").write_text(json.dumps({"indexRevision": ARGOS_REVISION, "packages": records}, indent=2), encoding="utf-8")

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--whisper", choices=WHISPER)
    parser.add_argument("--argos", action="store_true")
    parser.add_argument("--sources", default="en,fa")
    parser.add_argument("--accept-downloads", action="store_true")
    parser.add_argument("--accept-unverified-argos-metadata", action="store_true")
    args = parser.parse_args()
    if not args.accept_downloads or args.argos and not args.accept_unverified_argos_metadata:
        parser.error("Explicit download / Argos metadata opt-in is required. No downloads started.")
    sources = [s.strip() for s in args.sources.split(",")]
    if any(not re.fullmatch("[a-z]{2,3}", s) for s in sources):
        parser.error("Source languages must be ISO language codes")
    if args.whisper:
        install_whisper(args.whisper)
    if args.argos:
        install_argos(sources)

if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print(f"Setup failed: {type(error).__name__}: {error}", file=sys.stderr)
        sys.exit(1)
