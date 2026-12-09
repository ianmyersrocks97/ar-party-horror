import {readFileSync,writeFileSync,copyFileSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
const root='D:/AR-Party-Horror',destination='D:/outputs/haunt-room-384TGS-20261117',apk=join(root,'builds/android/haunt-v6-location-test.apk');
const hash=file=>createHash('sha256').update(readFileSync(file)).digest('hex');
const log=readFileSync(join(root,'gameplay-dev/location-play-20261117/unity-location-final-build.log'),'utf8');
if(!/LOCATION_BUILD_Succeeded bytes=\d+ errors=0\b/.test(log)||/error CS\d+/.test(log)||!log.includes('Smoke check PASS | checks=11 fails=0'))throw new Error('Final native build is not accepted.');
copyFileSync(apk,join(destination,'haunt-v6-location-test.apk'));
const sources=['phone/Assets/Scripts/Runtime/RoomLocationTracker.cs','phone/Assets/Scripts/Runtime/RoomMapperFlow.cs','phone/Assets/Plugins/Android/AndroidManifest.xml','phone/Assets/Editor/HorrorApkBuild.cs',
 'host/src/location-runtime.ts','host/src/location-routes.ts','host/src/location-alignment.ts','host/src/room-localizer.ts','reconstruction/localize_room.py'];
const report={base:'master 4e9c21f plus existing dirty work',package:'com.horror.party.test',versionCode:6,bytes:statSync(apk).size,sha256:hash(apk),
 signingCertificateSha256:'8cd664e6f34dbb8bf0560552a40f2eab661ea65c497a9ee970810acaeaefa753',
 compile:{buildSucceeded:true,buildErrors:0,editorApiAndMatrixChecks:11,burstCompilationDisabledForTestBuild:log.includes('LOCATION_TEST_BURST_DISABLED=True')},
 automatedVerification:{hostRegressionChecks:31,locationAndFrameRegressionChecks:10,headedBrowserJourneys:1,recordedLocalizerQueriesMatched:3,recordedLocalizerQueries:5},
 physicalPhoneQualified:false,devices:'Only a stopped Android emulator was listed; no physical phone was available.',publicReleaseChanged:false,
 nativeTestUrl:'http://192.168.0.7:61469/downloads/haunt-v6-location-test.apk',sourceHashes:Object.fromEntries(sources.map(file=>[file,hash(join(root,file))]))};
if(hash(apk)!==hash(join(destination,'haunt-v6-location-test.apk')))throw new Error('APK copy differs.');
writeFileSync(join(destination,'location-build-verification.json'),JSON.stringify(report,null,2));
const checksums=JSON.parse(readFileSync(join(destination,'checksums.json')));checksums['haunt-v6-location-test.apk']={bytes:report.bytes,sha256:report.sha256};
writeFileSync(join(destination,'checksums.json'),JSON.stringify(checksums,null,2));
writeFileSync(join(root,'builds/android/haunt-v6-location-test.apk.sha256'),report.sha256+'  haunt-v6-location-test.apk\n');
console.log(JSON.stringify({bytes:report.bytes,sha256:report.sha256,versionCode:6,buildErrors:0,physicalPhoneQualified:false}));
