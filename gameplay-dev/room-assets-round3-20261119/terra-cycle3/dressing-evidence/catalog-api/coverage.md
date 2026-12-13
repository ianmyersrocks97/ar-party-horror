Catalog API HTTP test evidence

Command: node --test gameplay-dev/minotaur-scene/sandbox/content/dressing/catalog-api.test.cjs
Result: 5 tests passed, 0 failed (Node v24.19.0).
Largest ready-local source exercised: ice+block+3d+model; 67,289,824 bytes; SHA-256 a34454bf5bdbf233c33bf6fde622022bc2d2b13ee841b82585148010231d6e9b.
Test source SHA-256: dbe6b244f745a47a868642fcf01ca141e5de3c13abcc46ae74cbb432c5515fc5

Coverage includes 647 total rows (646 ready-local, 1 requires-conversion); page boundaries and search beyond page one; safe stable public metadata and no private filesystem paths in metadata/error bodies; malformed query and method rejection; ID-only GET and HEAD with exact length, ETag, content type, and SHA-256; unsupported OBJ, unknown ID, and traversal rejection; missing source and same-length changed-content hash drift; rejection of an outside-root Windows junction; and large stream concurrency (second >32 MiB request receives 503) with aborted-response slot cleanup. Test-owned injected rows and files are restored/removed. The direct symlink assertion is present but skipped because Windows returned EPERM creating a file symlink; junction escape coverage ran successfully.

The test did not modify runtime modules, catalog manifests, or original model files. No API assertions remain unresolved.
