/** What a phone or laptop on the Wi-Fi sees at "/": where to get the app and how full the lobby is. */
export function lanPage(apk: string | undefined): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Haunt</title>
<style>
  :root { color-scheme: dark; }
  body { margin: 0; padding: 24px 16px; background: #0c0809; color: #eee4dc; font: 18px/1.5 system-ui, sans-serif; text-align: center; }
  h1 { font-size: 2.4rem; letter-spacing: .2em; margin: 0 0 12px; }
  a { display: inline-block; min-height: 48px; padding: 12px 20px; background: #7d1620; border: 1px solid #ff7a7a; border-radius: 8px; color: inherit; font-weight: 700; text-decoration: none; }
  code { font-size: 1.3rem; overflow-wrap: anywhere; }
  @media (prefers-reduced-motion: no-preference) {
    h1 { animation: flicker 4s infinite; }
    @keyframes flicker { 48% { opacity: 1; } 50% { opacity: .5; } 52% { opacity: 1; } }
  }
</style>
</head>
<body>
<h1>HAUNT</h1>
<p>Play on an Android phone on this Wi-Fi.</p>
<p>${apk ? `<a href="/downloads/${apk}">Download the app</a>` : 'The app is not available from this PC yet.'}</p>
<p>In the app, type this address:<br><code id="address"></code></p>
<p id="state" role="status">Checking the house...</p>
<script>
  document.getElementById('address').textContent = location.origin;
  const state = document.getElementById('state');
  async function poll() {
    try {
      const lobby = await (await fetch('/api/unified/lobby', { cache: 'no-store' })).json();
      state.textContent = 'House: ' + lobby.phase.replace(/_/g, ' ') + '. Phones in: ' + lobby.players + '.';
    } catch (error) {
      state.textContent = 'The host is not answering.';
    }
    setTimeout(poll, 2000);
  }
  poll();
</script>
</body>
</html>`;
}
