# anujfulari-plugins

A Claude Code plugin marketplace with one plugin, `session-webhook`.

## session-webhook

Turn it on in a Claude Code session, and the session POSTs to a webhook every time it finishes a reply or waits for your input. Each POST carries the session ID, so one webhook can serve many sessions.

It is off in every session until you turn it on. Needs Node 18 or later. Works on Windows, macOS and Linux.

**In short:** once it's installed and set up, type these straight into the Claude Code prompt, in the terminal or the desktop app:

```
webhook status      # is this session sending, and where?
webhook on          # start sending to your default webhook
webhook on 1        # start sending to webhook 1
webhook off         # stop
```

Claude Code shows the answer as "blocked by hook". That's expected: the plugin answers these itself, so they never reach the model and cost nothing.

### Install

```
claude plugin marketplace add anujfulari/claude-plugins
claude plugin install session-webhook@anujfulari-plugins
```

Restart any open sessions.

### Set up your webhooks

Add them to the `env` block of `~/.claude/settings.json`:

```json
{
  "env": {
    "SESSION_WEBHOOK_URL": "https://example.com/hook",
    "SESSION_WEBHOOK_KEY": "your-key",
    "SESSION_WEBHOOK_URL_1": "https://example.com/other-hook",
    "SESSION_WEBHOOK_KEY_1": "your-other-key"
  }
}
```

`SESSION_WEBHOOK_URL` and `SESSION_WEBHOOK_KEY` are webhook 0, the default. Add `_1`, `_2` and so on for more. The key is sent as `Authorization: Bearer <key>`. Edits apply to running sessions at the next send.

Check a webhook works with `node send-test.js` (webhook 0) or `node send-test.js 1`, run from the plugin folder.

### Turn it on in a session

Type these in the session. They never reach the model.

| Command | Effect |
|---|---|
| `webhook on` | Send to webhook 0 |
| `webhook on 1` | Send to webhook 1 |
| `webhook on https://url [key]` | Send to this URL. Without a key, uses `SESSION_WEBHOOK_KEY` |
| `webhook off` | Stop sending |
| `webhook status` | Show what this session sends to |

Claude Code shows the reply as "blocked by hook". That is expected.

### Turn it on when you start a session

PowerShell:

```powershell
$env:SESSION_WEBHOOK=1; claude
```

bash or zsh:

```bash
SESSION_WEBHOOK=1 claude
```

`SESSION_WEBHOOK=0` uses the default webhook. For a one-off URL, set `SESSION_WEBHOOK_LAUNCH_URL` and optionally `SESSION_WEBHOOK_LAUNCH_KEY` instead. In PowerShell, `$env:` values stay set for the rest of that window. Clear one with `Remove-Item Env:SESSION_WEBHOOK`.

### What is sent

```json
{
  "event": "Stop",
  "session_id": "3b9d2c71-…",
  "cwd": "/path/to/project",
  "git_branch": "main",
  "transcript_path": "/home/you/.claude/projects/…/3b9d2c71-….jsonl",
  "message": "the last reply, up to 2,000 characters",
  "machine": "your OS username",
  "timestamp": "2026-12-10T09:00:00.000Z"
}
```

- `event` is `Stop` when a reply finishes and `Notification` when the session waits for you, such as a permission prompt. For `Notification`, `message` is Claude Code's notice text.
- `Notification` is sent at most once a minute per session. Every `Stop` is sent.

**Privacy:** the payload includes the start of Claude's last reply and your OS username. Only point it at a webhook you trust with that.

### Failures

Each POST is one try with a 5-second limit. It never blocks or slows the session. Failures go to `~/.claude/session-webhook.log`. Per-session state lives in `~/.claude/session-webhook/`.

`SESSION_WEBHOOK_LOG` and `SESSION_WEBHOOK_STATE_DIR` override those paths.

## License

MIT. See [LICENSE](LICENSE).
