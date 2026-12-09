// Per-session switch for a webhook. In chat: `webhook on [n | url [key]]` / `webhook off` / `webhook status`.
// Env: SESSION_WEBHOOK_URL + SESSION_WEBHOOK_KEY (webhook 0), SESSION_WEBHOOK_URL_n + SESSION_WEBHOOK_KEY_n (webhook n).
// The key is sent as Authorization: Bearer <key>.
const fs = require('fs'), path = require('path'), os = require('os');
const { execFileSync } = require('child_process');

const HOME = path.join(os.homedir(), '.claude');
const STATE = process.env.SESSION_WEBHOOK_STATE_DIR || path.join(HOME, 'session-webhook');
const LOG = process.env.SESSION_WEBHOOK_LOG || path.join(HOME, 'session-webhook.log');
const DEBOUNCE_MS = 60_000;
const mode = process.argv[2];

const log = msg => { try { fs.appendFileSync(LOG, `${new Date().toISOString()} ${msg}\n`); } catch {} };

let raw = '';
process.stdin.on('data', d => (raw += d)).on('end', () =>
  main(JSON.parse(raw || '{}')).catch(e => log(`error: ${e.message}`)).finally(() => process.exit(0)));

async function main(input) {
  const id = String(input.session_id || '').replace(/[^\w-]/g, ''); // id becomes a filename
  if (!id) return;
  const flag = path.join(STATE, id);

  // Session file holds {profile?, url?, key?}. Profile n reads SESSION_WEBHOOK_URL_n / SESSION_WEBHOOK_KEY_n at send time,
  // so editing settings.json applies to running sessions. Anything missing falls back to SESSION_WEBHOOK_URL / SESSION_WEBHOOK_KEY.
  const env = process.env;
  const turnOn = cfg => { fs.mkdirSync(STATE, { recursive: true }); fs.writeFileSync(flag, JSON.stringify(cfg)); };
  const resolve = cfg => cfg.profile
    ? { url: env[`SESSION_WEBHOOK_URL_${cfg.profile}`] || env.SESSION_WEBHOOK_URL, key: env[`SESSION_WEBHOOK_KEY_${cfg.profile}`] }
    : { url: cfg.url || env.SESSION_WEBHOOK_URL, key: cfg.key || env.SESSION_WEBHOOK_KEY };
  const target = () => {
    if (!fs.existsSync(flag)) return null;
    let cfg = {};
    try { cfg = JSON.parse(fs.readFileSync(flag, 'utf8') || '{}'); } catch {}
    return { ...resolve(cfg), profile: cfg.profile };
  };

  // Launch: SESSION_WEBHOOK=<n> (0 = default webhook), or SESSION_WEBHOOK_LAUNCH_URL=<url> [SESSION_WEBHOOK_LAUNCH_KEY=<key>].
  if (mode === 'start') {
    const { SESSION_WEBHOOK: profile, SESSION_WEBHOOK_LAUNCH_URL: url, SESSION_WEBHOOK_LAUNCH_KEY: key } = env;
    if (/^[1-9]\d*$/.test(profile || '')) turnOn({ profile });
    else if (profile === '0' || url) turnOn({ url, key });
    return;
  }

  if (mode === 'prompt') {
    const block = reason => process.stdout.write(JSON.stringify({ decision: 'block', reason })); // line never reaches the model
    const m = /^\s*webhook\s+(on|off|status)\b(.*)$/is.exec(input.prompt || '');
    if (!m) return;
    const cmd = m[1].toLowerCase();
    const args = m[2].trim().split(/\s+/).filter(Boolean);
    const isIndex = /^\d+$/.test(args[0] || '');
    const valid = cmd === 'on'
      ? (isIndex ? args.length === 1 : args.length <= 2 && (!args[0] || /^https?:\/\/\S+$/i.test(args[0])))
      : !args.length;
    if (!valid) return block('Usage: webhook on [n | https://url [key]] | webhook off | webhook status');
    if (cmd === 'on') {
      const cfg = isIndex && args[0] !== '0' ? { profile: args[0] } : isIndex ? {} : { url: args[0], key: args[1] };
      if (cfg.profile && !env[`SESSION_WEBHOOK_KEY_${cfg.profile}`])
        return block(`No webhook ${cfg.profile}: add SESSION_WEBHOOK_KEY_${cfg.profile} (and SESSION_WEBHOOK_URL_${cfg.profile}) to settings.json env. Nothing changed.`);
      turnOn(cfg);
    }
    if (cmd === 'off') fs.rmSync(flag, { force: true });
    const t = target();
    const reason = !t ? `Webhook OFF for session ${id}`
      : `Webhook ${t.profile || 'default'} ON for session ${id} → ${t.url || '(no URL)'}` + (t.url && t.key ? '' : ' (URL or key missing, nothing will be sent)');
    return block(reason);
  }

  const t = target();
  if (!t || !t.url || !t.key) return;
  const { url, key } = t;

  const event = input.hook_event_name === 'Notification' ? 'Notification' : 'Stop';
  // Debounce Notification only: a second Stop inside 60s is a real new reply, not a duplicate.
  if (event === 'Notification') {
    const stamp = path.join(STATE, `${id}.notified`);
    try { if (Date.now() - fs.statSync(stamp).mtimeMs < DEBOUNCE_MS) return; } catch {}
    fs.writeFileSync(stamp, '');
  }

  const text = (event === 'Notification' ? input.message : input.last_assistant_message) || '';
  const body = {
    event,
    session_id: id,
    cwd: input.cwd,
    git_branch: branch(input.cwd),
    transcript_path: input.transcript_path,
    message: text.length > 2000 ? text.slice(0, 2000) + '…' : text,
    machine: os.userInfo().username,
    timestamp: new Date().toISOString(),
  };
  // One try, 5s cap, no retry; failures go to the log.
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) log(`${event} ${id}: HTTP ${res.status}`);
}

function branch(cwd) {
  try { return execFileSync('git', ['-C', cwd, 'branch', '--show-current'], { timeout: 2000, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() || null; }
  catch { return null; }
}
