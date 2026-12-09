// End-to-end check: node send-test.js [n]  (webhook n; no n = SESSION_WEBHOOK_URL + SESSION_WEBHOOK_KEY)
const n = process.argv[2];
const sfx = n && n !== '0' ? `_${n}` : '';
const url = process.env[`SESSION_WEBHOOK_URL${sfx}`] || process.env.SESSION_WEBHOOK_URL;
const key = process.env[`SESSION_WEBHOOK_KEY${sfx}`];
if (!url || !key) { console.error(`Set SESSION_WEBHOOK_URL${sfx} and SESSION_WEBHOOK_KEY${sfx} first.`); process.exit(1); }

const body = {
  event: 'Stop', session_id: 'test-session', cwd: process.cwd(), git_branch: null,
  transcript_path: null, message: 'Test payload from send-test.js', machine: require('os').userInfo().username,
  timestamp: new Date().toISOString(),
};
fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` }, body: JSON.stringify(body), signal: AbortSignal.timeout(5000) })
  .then(async r => { console.log(`HTTP ${r.status}`, await r.text()); process.exit(r.ok ? 0 : 1); })
  .catch(e => { console.error('Failed:', e.message); process.exit(1); });
