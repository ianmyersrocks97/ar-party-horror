"""Package only versioned lab sources and built players. Run after staging."""
from pathlib import Path
import argparse
import gzip
import hashlib
import json
import shutil
import subprocess
import tarfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'builds/visual-suite'
PACKAGE = ROOT / 'VisualSuite'
LAB = ROOT / 'VisualLab'
PRESET = json.loads((PACKAGE / 'package.json').read_text(encoding='utf-8'))


def tracked():
    result = subprocess.check_output(
        ['git', 'ls-files', '-z', '--', 'VisualSuite', 'VisualLab'], cwd=ROOT)
    files = [ROOT / p for p in result.decode('utf-8').split('\0') if p]
    for path in [LAB / 'Assets/Windmill Hollow.unity', LAB / 'Packages/manifest.json',
                 PACKAGE / 'Runtime/Resources/HauntSemanticCatalog.json', PACKAGE / 'package.json']:
        if path not in files:
            raise RuntimeError(f'Stage {path} before packaging')
    for path in files:
        if path.suffix == '.meta' or path.name.startswith('.'):
            continue
        if PACKAGE in path.parents or LAB / 'Assets' in path.parents:
            if Path(str(path) + '.meta') not in files:
                raise RuntimeError(f'No versioned metadata for {path}')
    return files


def upm(files):
    path = OUT / (PRESET['name'] + '-' + PRESET['version'] + '.tgz')
    with path.open('wb') as fp, gzip.GzipFile(filename='', mode='wb', fileobj=fp, mtime=0) as gz:
        with tarfile.open(fileobj=gz, mode='w', format=tarfile.GNU_FORMAT) as archive:
            for item in files:
                if PACKAGE not in item.parents or item.name.startswith('.'):
                    continue
                info = archive.gettarinfo(str(item), 'package/' + item.relative_to(PACKAGE).as_posix())
                info.mtime, info.mode = 0, 0o644
                info.uid = info.gid = 0
                info.uname = info.gname = ''
                with item.open('rb') as src:
                    archive.addfile(info, src)
    with tarfile.open(path) as archive:
        if json.load(archive.extractfile('package/package.json')) != PRESET:
            raise RuntimeError('Invalid UPM archive')
        for member in archive:
            ref = PACKAGE / member.name.removeprefix('package/')
            if archive.extractfile(member).read() != ref.read_bytes():
                raise RuntimeError(member.name)
    return path


def zipped(name, items):
    path = OUT / name
    with zipfile.ZipFile(path, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
        for item, key in items:
            archive.write(item, str(key).replace('\\', '/'))
    with zipfile.ZipFile(path, 'r') as archive:
        bad = archive.testzip()
        if bad:
            raise RuntimeError(f'Corrupt zip file {bad}')
    return path


def player():
    folder = OUT / 'Windows'
    entries = []
    for item in sorted(folder.rglob('*')):
        rel = item.relative_to(folder)
        if (not item.is_file() or item.suffix == '.pdb' or
                any('DoNotShip' in part or 'DontShip' in part or 'BackUpThisFolder' in part for part in rel.parts)):
            continue
        entries.append((item, rel))
    for name in ['Spellcraft.exe', 'UnityPlayer.dll', 'Spellcraft_Data/globalgamemanagers']:
        if not (folder / name).is_file():
            raise RuntimeError('Build the village first. Missing ' + name)
    entries.extend([(LAB / 'README.md', 'README.md'),
                    (PACKAGE / 'Third Party Notices.md', 'Third Party Notices.md')])
    return zipped('Spellcraft-Windows.zip', entries)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--windows', action='store_true')
    parser.add_argument('--apk', type=Path, help='Path to the built Android lab APK')
    args = parser.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    files = tracked()
    archives = [upm(files), zipped('Spellcraft-Unity-Source.zip', ((f, f.relative_to(ROOT)) for f in files))]
    if args.windows:
        archives.append(player())
    if args.apk:
        dest = OUT / 'Spellcraft-Lab.apk'
        if dest != args.apk.resolve():
            shutil.copy2(args.apk, dest)
        archives.append(dest)
    hashes = []
    for f in archives:
        digest = hashlib.sha256(f.read_bytes()).hexdigest()
        hashes.append(digest + '  ' + f.name)
        print(f.name, f.stat().st_size, 'bytes', digest)
    (OUT / 'SHA256SUMS').write_text('\n'.join(hashes) + '\n', encoding='utf-8', newline='\n')


if __name__ == '__main__':
    main()
