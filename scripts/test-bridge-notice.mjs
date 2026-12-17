import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
const hook = new URL('../hooks/bridge-notice.mjs', import.meta.url);
test('actual session consumes local hints; missing session and old CLI stay quiet', {skip: process.platform === 'win32'}, t => {
  const dir = mkdtempSync(join(tmpdir(), 'bridge-hook-'));
  t.after(() => rmSync(dir, {recursive:true, force:true}));
  const log = join(dir, 'argv.json');
  const cli = join(dir, 'nmem');
  writeFileSync(cli, `#!/bin/sh
printf '%s\\n' "$@" > "$BRIDGE_FIXTURE_LOG"
printf '%s' '{"notices":[{"hint":"Synthetic pending mail","args":["--agent-context=fixture","bridge","inbox"]}]}'
`, {mode:0o700});
  // Prepare the disposable executable before testing the bounded hook itself.
  assert.equal(spawnSync(cli, [], {env:{...process.env, BRIDGE_FIXTURE_LOG:log}}).status, 0);
  rmSync(log);
  const run = input => {
    const result = spawnSync(process.execPath, [hook.pathname], {input:JSON.stringify(input), encoding:'utf8', env:{...process.env, NMEM_CLI_PATH:cli, BRIDGE_FIXTURE_LOG:log, NMEM_NO_MAILBOX_NOTICE:'0', NMEM_BRIDGE_INBOX_ON_START:'0', NMEM_AGENT_CONTEXT:''}});
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  };
  assert.equal(run({hook_event_name:'BeforeAgent'}).hookSpecificOutput, undefined);
  assert.equal(existsSync(log), false);
  const session='opaque & "quoted"';
  assert.match(run({hook_event_name:'BeforeAgent',session_id:session}).hookSpecificOutput.additionalContext, /Synthetic pending mail/);
  assert.deepEqual(readFileSync(log,'utf8').trim().split('\n'), ['--json','bridge','notices','check','--host=gemini-cli','--session-id='+session]);
  writeFileSync(cli, '#!/bin/sh\nexit 2\n', {mode:0o700});
  assert.equal(run({hook_event_name:'BeforeAgent',session_id:session}).hookSpecificOutput, undefined);
});

const configuredHooks = JSON.parse(readFileSync(new URL('../hooks/hooks.json', import.meta.url), 'utf8')).hooks;
for (const event of ['SessionStart', 'SessionEnd', 'BeforeAgent']) {
  const bridge = configuredHooks[event].flatMap(group => group.hooks).find(hook => hook.name.startsWith('bridge-'));
  assert.equal(bridge.timeout, 5000);
}

import { bridgeStartupHint } from '../hooks/agent-bridge-startup.mjs';

test('Bridge startup check is enabled by default with NMEM_AGENT_CONTEXT and respects opt-out', () => {
  assert.match(bridgeStartupHint({ NMEM_AGENT_CONTEXT: 'approved-role' }), /--resolved-space-id/);
  assert.match(bridgeStartupHint({ NMEM_BRIDGE_INBOX_ON_START: '', NMEM_AGENT_CONTEXT: 'approved-role' }), /--resolved-space-id/);
  assert.match(bridgeStartupHint({ NMEM_BRIDGE_INBOX_ON_START: '1', NMEM_AGENT_CONTEXT: 'approved-role' }), /--resolved-space-id/);
  for (const disabled of ['0', 'false', 'FALSE', 'no', 'off']) {
    assert.equal(bridgeStartupHint({ NMEM_BRIDGE_INBOX_ON_START: disabled, NMEM_AGENT_CONTEXT: 'approved-role' }), '');
  }
  assert.equal(bridgeStartupHint({ NMEM_AGENT_CONTEXT: '   ' }), '');
  assert.equal(bridgeStartupHint({}), '');

  const runStart = envOverrides => {
    const env = { ...process.env, ...envOverrides };
    if (envOverrides.NMEM_BRIDGE_INBOX_ON_START === undefined) delete env.NMEM_BRIDGE_INBOX_ON_START;
    const result = spawnSync(process.execPath, [hook.pathname], {
      input: JSON.stringify({ hook_event_name: 'SessionStart', session_id: 'session-123' }),
      encoding: 'utf8',
      env,
    });
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  };
  assert.match(runStart({ NMEM_BRIDGE_INBOX_ON_START: undefined, NMEM_AGENT_CONTEXT: 'approved-role' }).hookSpecificOutput.additionalContext, /"session_id":"session-123"/);
  assert.equal(runStart({ NMEM_BRIDGE_INBOX_ON_START: '0', NMEM_AGENT_CONTEXT: 'approved-role' }).hookSpecificOutput, undefined);
});

test('the configured context preserves role mailbox delivery boundaries', () => {
  const manifest = JSON.parse(readFileSync(new URL('../gemini-extension.json', import.meta.url), 'utf8'));
  const guide = readFileSync(new URL('../' + manifest.contextFileName, import.meta.url), 'utf8');
  assert.match(guide, /one inbox page.*before completion, even without a notice/);
  assert.match(guide, /opening records a read/);
  assert.match(guide, /explicit request/);
  assert.match(guide, /inspect the original operation/);
});
