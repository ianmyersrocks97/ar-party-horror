"""Verify and stage the native mapper in the existing MOM Inc publication checkout."""
import hashlib
import json
import re
import shutil
import subprocess
import zipfile
from pathlib import Path

root = Path('D:/AR-Party-Horror')
evidence = root / 'gameplay-dev/native-mapper-apk-20261116'
apk = root / 'builds/android/haunt-v5.apk'
site = Path('C:/Users/ianmy/AppData/Local/Temp/haunt-mominc-publish-20261115')
destination = site / 'download/haunt'
sdk = Path('C:/Users/ianmy/Unity/Hub/Editor/2022.3.62f3/Editor/Data/PlaybackEngines/AndroidPlayer/SDK/build-tools/34.0.0')
assert json.loads((evidence / 'native-flow-verification.json').read_text())['pass'] is True
assert 'MAPPER_BUILD_Succeeded' in (root / 'builds/android/haunt-v5-build.log').read_text(errors='replace')
assert 1_000_000 < apk.stat().st_size < 100 * 1024 * 1024
# Include the reused libraries' license notices in the distributed APK itself.
notices = []
packages = root / 'phone/Library/PackageCache'
for pattern in ('com.yasirkula.nativecamera@*', 'com.yasirkula.nativegallery@*', 'com.yasirkula.nativeshare@*', 'com.unity.cloud.gltfast@*'):
    package = next(packages.glob(pattern))
    for notice in package.iterdir():
        if notice.is_file() and re.search(r'license|notice', notice.name, re.I) and notice.suffix != '.meta':
            notices.append(package.name + '\n' + notice.read_text(encoding='utf-8-sig'))
notice_text = '\n\n---\n\n'.join(notices)
assert len(notices) >= 4
notice_path = root / 'phone/Assets/StreamingAssets/RoomMapperThirdPartyNotices.txt'
notice_path.parent.mkdir(parents=True, exist_ok=True)
notice_path.write_text(notice_text, encoding='utf-8')
with zipfile.ZipFile(apk) as archive:
    already_bundled = 'assets/RoomMapperThirdPartyNotices.txt' in archive.namelist()
if not already_bundled:
    unsigned = apk.with_name('haunt-v5-with-notices-unaligned.apk')
    aligned = apk.with_name('haunt-v5-with-notices-aligned.apk')
    signed = apk.with_name('haunt-v5-with-notices-signed.apk')
    shutil.copyfile(apk, unsigned)
    with zipfile.ZipFile(unsigned, 'a') as archive:
        archive.writestr('assets/RoomMapperThirdPartyNotices.txt', notice_text, compress_type=zipfile.ZIP_DEFLATED)
    subprocess.run([str(sdk / 'zipalign.exe'), '-p', '-f', '4', str(unsigned), str(aligned)], check=True)
    subprocess.run(['D:/Tools/android-dance/jdk-17.0.20.1+1/bin/java.exe', '-jar', str(sdk / 'lib/apksigner.jar'), 'sign',
        '--ks', 'D:/Tools/Android/user/debug.keystore', '--ks-key-alias', 'androiddebugkey', '--ks-pass', 'pass:android',
        '--key-pass', 'pass:android', '--out', str(signed), str(aligned)], check=True)
    shutil.copyfile(signed, apk)
badging = subprocess.check_output([str(sdk / 'aapt.exe'), 'dump', 'badging', str(apk)], text=True)
assert "package: name='com.horror.party.test' versionCode='5' versionName='5'" in badging
assert "application-label:'Haunt Room Mapper'" in badging
certificate = subprocess.check_output(['D:/Tools/android-dance/jdk-17.0.20.1+1/bin/java.exe', '-jar', str(sdk / 'lib/apksigner.jar'), 'verify', '--print-certs', str(apk)], text=True)
signer = re.search(r'certificate SHA-256 digest: ([0-9a-f]+)', certificate).group(1)
assert signer == '8cd664e6f34dbb8bf0560552a40f2eab661ea65c497a9ee970810acaeaefa753', 'APK must update the existing v4 install with the same signing certificate'
digest = hashlib.sha256(apk.read_bytes()).hexdigest()
size = apk.stat().st_size
abis = re.search(r'^native-code:(.*)$', badging, re.M).group(1)
permissions = re.findall(r"^uses-permission: name='([^']+)'", badging, re.M)
metadata = dict(schema='release-metadata/v1', name='Haunt Room Mapper', filename=apk.name,
    bytes=size, sha256=digest, package='com.horror.party.test', versionCode=5, versionName='5',
    minSdk=24, targetSdk=34, abi=re.findall(r"'([^']+)'", abis), buildType='development-apk',
    permissions=permissions, signingCertificateSha256=signer,
    capabilities=dict(phoneVideoRecording=True, videoLibrarySelection=True, pcLocalMapReconstruction=True,
        native3DMapViewer=True, glbDownloadAndShare=True, manualAnchorsRequired=False,
        physicalRoomQualificationComplete=False),
    verification=dict(nativeUnityFlow=True, publicExampleVideo=True, androidPickerDeviceVerified=False),
    canonicalDownloadUrl='https://mominc.online/download/haunt/haunt-v5.apk',
    releaseUrl='https://mominc.online/download/haunt/release.json')
shutil.copyfile(apk, destination / apk.name)
(destination / 'release.json').write_text(json.dumps(metadata, indent=2) + '\n', encoding='utf-8')
(destination / 'haunt-v5.apk.sha256').write_text(f'{digest}  haunt-v5.apk\n', encoding='ascii')
(destination / 'THIRD-PARTY-NOTICES.txt').write_text(notice_text, encoding='utf-8')
page = (destination / 'index.html').read_text(encoding='utf-8').split('<body>')[0]
page = re.sub(r'<title>.*?</title>', '<title>Haunt Room Mapper — Android APK</title>', page)
page = re.sub(r'<meta name="description"[^>]+>', '<meta name="description" content="Record a room video and build a 3D map with the Haunt native Android app and your PC.">', page)
page += f'''<body>
  <a class="skip-link" href="#main">Skip to main content</a>
  <header><h1>Haunt Room Mapper</h1><p class="metadata">Native Android APK · video to 3D map</p></header>
  <main id="main">
    <div class="card">
      <p>Record or choose a room video, build the map on your PC, then view and share the 3D file from the app.</p>
      <a class="download-btn" href="./haunt-v5.apk" download="haunt-v5.apk">Download Haunt v5 APK ({size / 1024**2:.1f} MiB)</a>
      <div class="metadata">
        <p>Version: <code>v5</code> | Size: {size:,} bytes</p>
        <p>Package: <code>com.horror.party.test</code></p>
        <p>SHA-256: <code>{digest}</code></p>
        <p><a href="./release.json">Release details</a> | <a href="./haunt-v5.apk.sha256">SHA-256 checksum</a> | <a href="./THIRD-PARTY-NOTICES.txt">Open-source notices</a></p>
      </div>
    </div>
    <section><h2>Install and map your room</h2>
      <ol>
        <li>Download and install the APK on your Android phone. It updates Haunt v4.</li>
        <li>Keep Room Mapper running on the PC and put the phone on the same Wi-Fi.</li>
        <li>Scan the PC's room QR, or open your private phone link and tap <strong>Open in Haunt app</strong>.</li>
        <li>Tap <strong>Record video</strong> or <strong>Pick video</strong>. Walk slowly and capture overlapping room views.</li>
        <li>Tap <strong>Upload &amp; build map</strong>. When ready, view the map in the app and use <strong>Share 3D file</strong> to export it.</li>
      </ol>
      <p class="metadata">The PC reconstructs your recordings locally. Up to three videos per room, 512 MiB each. Geometry and measurements are estimates. Physical-phone room accuracy still needs verification.</p>
    </section>
  </main>
  <footer><a href="/">MOM Inc home</a></footer>
</body></html>
'''
(destination / 'index.html').write_text(page, encoding='utf-8')
source_hashes = {str(p.relative_to(root)): hashlib.sha256(p.read_bytes()).hexdigest()
    for p in (root / 'phone/Assets/Scripts/Runtime').glob('RoomMap*.cs')}
(evidence / 'release-verification.json').write_text(json.dumps(dict(pass_=True, release=metadata, sourceSha256=source_hashes,
    nativeFlow=json.loads((evidence / 'native-flow-verification.json').read_text()),
    sourceBase='4e9c21f6b79b7dc20f7c2d662908941a8d9cbf76', dirty=True), indent=2) + '\n')
print(json.dumps(dict(bytes=size, sha256=digest, version=5, sameSigningCertificateAsV4=True)))
