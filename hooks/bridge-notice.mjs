import { bridgeNoticeHint, bridgeSessionHint, closeLocalBridgeSession, readBridgeHookInput } from './agent-bridge-notices.mjs';
import { bridgeAutomaticSessionHint, bridgeStartupEnabled } from './agent-bridge-startup.mjs';

const input = readBridgeHookInput();
const session = input.session_id;
const event = input.hook_event_name;
let hint = '';
if (event === 'SessionEnd') {
  closeLocalBridgeSession('gemini-cli', session);
} else if (event === 'BeforeAgent') {
  hint = bridgeNoticeHint('gemini-cli', session);
} else if (event === 'SessionStart') {
  const parts = [];
  if (bridgeStartupEnabled(process.env)) {
    const sessionHint = bridgeSessionHint('gemini-cli', session);
    if (sessionHint) parts.push(sessionHint);
  }
  const autoHint = bridgeAutomaticSessionHint('gemini-cli', session, process.env);
  if (autoHint) parts.push(autoHint);
  hint = parts.join('\n\n');
}
process.stdout.write(JSON.stringify(hint ? {
  suppressOutput: true, hookSpecificOutput: {hookEventName: event, additionalContext: hint},
} : {suppressOutput: true}));
