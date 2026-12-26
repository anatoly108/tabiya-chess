// The first page a new phone sees. It comes over a plain connection, as the phone does not trust this Mac yet,
// and explains how to change that. As soon as it does, the page goes on to the app by itself.
import { TITLE } from './certificate.ts';

const STYLE = `
:root { color-scheme: light dark; --bg: #dbe6e1; --panel: #f6f7f3; --raised: #e7eee8; --line: #c1cec8; --ink: #132b2b; --muted: #49605e; --wood: #583224; --on: #f8f5ec; --good: #196632; }
@media (prefers-color-scheme: dark) { :root { --bg: #0f1f1f; --panel: #182b2b; --raised: #233837; --line: #354a49; --ink: #f0efe6; --muted: #a4b4ad; --wood: #e7d2a6; --on: #0c2424; --good: #76c788; } }
* { box-sizing: border-box; margin: 0; }
body { background: var(--bg); color: var(--ink); font: 17px/1.45 -apple-system, system-ui, sans-serif; -webkit-text-size-adjust: 100%; padding: 1.5rem 1.1rem calc(2rem + env(safe-area-inset-bottom)); }
main { max-width: 27rem; margin: 0 auto; display: grid; gap: 0.9rem; }
header { display: flex; align-items: center; gap: 0.8rem; margin-bottom: 0.2rem; }
header svg { width: 3rem; height: 3rem; flex: none; }
h1 { font-size: 1.4rem; line-height: 1.2; }
section { background: var(--panel); border-radius: 14px; padding: 1.1rem; display: grid; gap: 0.7rem; }
h2 { font-size: 1.06rem; display: flex; align-items: center; gap: 0.6rem; }
h2 i { flex: none; display: grid; place-items: center; width: 1.65rem; height: 1.65rem; border-radius: 50%; background: var(--wood); color: var(--on); font: 700 0.9rem/1 -apple-system, system-ui, sans-serif; }
p { text-wrap: pretty; }
small, .quiet, details { font-size: 0.87rem; color: var(--muted); }
summary { padding: 0.35rem 0; text-decoration: underline; text-underline-offset: 0.2em; }
details p { margin-top: 0.45rem; }
#stuck a { color: var(--ink); }
.button { display: block; text-align: center; padding: 0.8rem 1rem; border-radius: 11px; background: var(--wood); color: var(--on); font-weight: 650; text-decoration: none; }
.path { display: flex; flex-wrap: wrap; gap: 0.15rem 0.45rem; font-weight: 600; }
.path span:not(:last-child)::after { content: '›'; color: var(--muted); font-weight: 400; margin-left: 0.45rem; }
.like { display: flex; align-items: center; justify-content: space-between; gap: 1rem; background: var(--raised); border-radius: 11px; padding: 0.75rem 0.9rem; }
.like b { font-weight: 500; }
.like .on { flex: none; width: 3rem; height: 1.8rem; border-radius: 1rem; background: #34c759; position: relative; }
.like .on::after { content: ''; position: absolute; top: 0.14rem; right: 0.14rem; width: 1.52rem; height: 1.52rem; border-radius: 50%; background: #fff; }
.like .more { color: var(--muted); }
#state { display: flex; align-items: center; gap: 0.7rem; background: none; border: 1.5px solid var(--line); }
#state::before { content: ''; flex: none; width: 0.8rem; height: 0.8rem; border-radius: 50%; background: var(--wood); animation: wait 1.6s ease-in-out infinite; }
#state.done { border-color: var(--good); } #state.done::before { background: var(--good); animation: none; }
#other { border: 1.5px solid var(--wood); }
@keyframes wait { 50% { opacity: 0.25; } }
[hidden] { display: none !important; }
`;

const ICON =
  '<svg viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="14" fill="#1d3130"/><path d="M12 12h20v20H12zM32 32h20v20H32z" fill="#5f8a82"/><path d="M32 12h20v20H32zM12 32h20v20H12z" fill="#e9dfc6"/><path d="M32 17a6.500 6.500 0 0 1 3.700 11.900c.6 6 2.400 9.600 5.800 13.100H22.500c3.400-3.500 5.200-7.100 5.800-13.100A6.500 6.500 0 0 1 32 17zM20 44h24v5H20z" fill="#1d2b2a" stroke="#e9dfc6" stroke-width="2" stroke-linejoin="round"/></svg>';

export const PROFILE = '/tabiya.mobileconfig';

/** `app` is where the app itself is found, over a connection that has to be trusted. */
export const startPage = (app: string, code: string) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<title>Tabiya on your iPhone</title>
<link rel="icon" href="data:," />
<style>${STYLE}</style>
</head>
<body>
<main>
  <header>${ICON}<h1>Tabiya on your iPhone</h1></header>
  <p>First, your iPhone has to know your Mac. That takes three steps, and you do them only once.</p>
  <section id="other" hidden>
    <p><b>Please open this page in Safari.</b> Other browsers cannot do the first step. Type this address there:</p>
    <div class="like"><b id="address"></b></div>
  </section>
  <section>
    <h2><i>1</i> Get the certificate</h2>
    <p>That is a small file by which your iPhone recognises your Mac.</p>
    <a class="button" href="${PROFILE}">Download it from your Mac</a>
    <p>Safari asks whether to allow it. Tap <b>Allow</b>, then <b>Close</b>.</p>
  </section>
  <section>
    <h2><i>2</i> Install it</h2>
    <p>Open the <b>Settings</b> app. Near the top there is a new line:</p>
    <div class="like"><b>Profile Downloaded</b><span class="more">›</span></div>
    <p>Tap it, then <b>Install</b> at the top right. Your iPhone asks for its passcode. Then tap <b>Install</b> again, until it says <b>Profile Installed</b>.</p>
    <small>A red note says that nobody has signed or verified it. It comes from your own Mac and not from a company, so that is right.</small>
    <details>
      <summary>If something is different</summary>
      <p>The line is not there: download it once more. Your iPhone throws it away after eight minutes.</p>
      <p>It refuses because of Stolen Device Protection: turn that off in Settings, Face ID &amp; Passcode, and on again afterwards.</p>
    </details>
  </section>
  <section>
    <h2><i>3</i> Trust it</h2>
    <p>Still in <b>Settings</b>, go to:</p>
    <p class="path"><span>General</span><span>About</span><span>Certificate Trust Settings</span></p>
    <small>That is the very last line of About.</small>
    <p>Turn this on, and tap <b>Continue</b>:</p>
    <div class="like"><b>${TITLE}</b><span class="on"></span></div>
    <small>The switch is only there once step 2 is done.</small>
  </section>
  <section id="state" role="status"><p>Then come back here. This page goes on by itself.</p></section>
  <p id="stuck" class="quiet" hidden>It does not go on? See whether step 3 is switched on. If it is, <a href="${app}/?c=${code}">go on by hand</a>.</p>
  <p class="quiet">The certificate is good for one name in your home, ${new URL(app).hostname}, and for no website. You can remove it at any time in Settings, General, VPN &amp; Device Management.</p>
</main>
<script>
const app = ${JSON.stringify(app)};
const agent = navigator.userAgent;
document.getElementById('address').textContent = location.origin;
if (navigator.brave || /CriOS|FxiOS|EdgiOS|OPiOS|OPT\\/|DuckDuckGo|GSA/.test(agent)) document.getElementById('other').hidden = false;
let going = false;
async function look() {
  if (going || document.visibilityState === 'hidden') return;
  try {
    // Only works once the certificate is trusted.
    await fetch(app + '/api/hello?new', { mode: 'no-cors', cache: 'no-store', signal: AbortSignal.timeout(4000) });
  } catch {
    return;
  }
  if (going) return;
  going = true;
  const state = document.getElementById('state');
  state.className = 'done';
  state.firstElementChild.textContent = 'Your iPhone knows your Mac now.';
  setTimeout(() => location.replace(app + '/?c=${code}'), 900);
}
// Back from the settings, it should be a matter of seconds. Safari may have loaded the page anew in the meantime.
const back = () => setTimeout(() => (document.getElementById('stuck').hidden = going), 8000);
if (sessionStorage.getItem('been')) back();
sessionStorage.setItem('been', '1');
look();
setInterval(look, 2500);
document.addEventListener('visibilitychange', () => {
  look();
  if (document.visibilityState === 'visible') back();
});
</script>
</body>
</html>
`;
