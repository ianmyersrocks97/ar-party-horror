# AR Party Horror - House Test Setup

## Quick Start

```powershell
# 1. Run preflight checks
.\Test-House.ps1

# 2. Launch services (idempotent - reuses healthy owners if present)
.\Start-House.ps1
```

## Public APK

- **Download**: https://mominc.online/download/haunt/ (Native UnityAPK v4 LIVE)
- **LAN APK endpoint**: http://192.168.0.7:3219/haunt-v4.apk

## Network Requirements

- **Same WiFi LAN**: All devices must be on the same local network as the host
- **Host URL**: http://192.168.0.7:3000
- **Host health check**: GET http://192.168.0.7:3000/health (returns 200 JSON)

## Physical Tags (5 tags, no Minotaur mapping invented)

| Tag     | Description       |
|---------|-------------------|
| door    | Entryway door     |
| window  | Window            |
| mirror  | Mirror surface    |
| vent    | Vent/airflow      |
| corner  | Corner location   |

**Do not invent mappings between these five physical tags and the isolated Minotaur graph.** This is explicitly constrained.

## QR Code Workflow

- QR codes generated at `http://192.168.0.7:3000/party/<CODE>/qr` contain the actual LAN address `192.168.0.7`
- **Do not claim shared AR frame/tracking/realphone qualified** - QR uses the actual LAN address only
- Join flow: scan QR → enter party code → ready → PLAY/STOP

## Phase 1 Flow (Bootstrap / Done)

1. **Scan** QR code from host at http://192.168.0.7:3000
2. **Enter** party code when prompted
3. **Ready** - player joins the phase1 session
4. **Play** - gameplay begins with physical tags (door/window/mirror/vent/corner)
5. **Stop** - exit gracefully, PIDs 38028/11832 must remain unchanged

## Preflight & Launchers

- `Test-House.ps1` - Read-only verification: APK SHA256/bytes, host /health HTTP 200, LAN APK HEAD, listening ports 3000/3219, PID continuity (38028/11832)
- `Start-House.ps1` - Safe repeatable launcher: reuses healthy expected owners; never kill/restart/reset; only starts if absent; hidden Start-Process with logs/PIDs; Python serves ONLY the prepared APK download directory on LAN 3219

## PID continuity requirements

- **Host PID 38028**: Must remain unchanged - do not kill, restart, or duplicate
- **Download PID 11832**: Must remain unchanged - do not kill, restart, or duplicate

## Constraints (from prepared context)

- Reuse healthy known service owners; do not kill, restart, duplicate or reset parties/data
- Host SQLite data path is relative to process CWD
- LAN address is 192.168.0.7 - services bind LAN specifically; loopback failure does not prove absence
- No installs, Git changes, public deployment, firewall, DNS, tunnel, device automation or monitoring
- Do not invent mappings between five physical tags and the isolated Minotaur graph
- Native APK download versus installable browser app is a pending user choice - prepare only the common house host checks