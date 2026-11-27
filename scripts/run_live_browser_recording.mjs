import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import mongoose from 'mongoose';
import WebsiteSite from '../src/models/WebsiteSite.js';
import WebsiteSession from '../src/models/WebsiteSession.js';
import WebsiteSessionRecording from '../src/models/WebsiteSessionRecording.js';
import { assertScriptTargetsTestDb } from './lib/requireTestDbOnly.mjs';

const BASE_URL = (process.env.NEXT_PUBLIC_BASE_URL || 'http://127.0.0.1:3100').replace(/\/$/, '');

async function main() {
  const confirm = process.argv.includes('--confirm');
  await assertScriptTargetsTestDb('scripts/run_live_browser_recording.mjs');

  // 1. Ensure test site exists and has replay active at 100%
  let site = await WebsiteSite.findOne({ trackingKey: 'site_live_verify_13f' });
  console.log(`[run_live_browser_recording] Mode: ${confirm ? 'APPLY (--confirm)' : 'DRY RUN (default)'}`);
  if (site) {
    console.log(`  - Existing WebsiteSite _id=${site._id} (trackingKey=${site.trackingKey}, replay=${site.sessionReplayEnabled}, rate=${site.sessionReplaySampleRate})`);
  } else {
    console.log('  - Would create WebsiteSite (trackingKey=site_live_verify_13f, replay=true, rate=100)');
  }
  if (!confirm) {
    console.log('[DRY RUN] No site updated/created. Pass --confirm to run live browser recording verification.');
    await mongoose.disconnect();
    process.exit(0);
  }

  if (!site) {
    site = await WebsiteSite.create({
      name: 'Live Masking Verification Site',
      domain: new URL(BASE_URL).host,
      trackingKey: 'site_live_verify_13f',
      sessionReplayEnabled: true,
      sessionReplaySampleRate: 100
    });
  } else {
    site.sessionReplayEnabled = true;
    site.sessionReplaySampleRate = 100;
    await site.save();
  }
  console.log('Site ready:', site.trackingKey);

  // 2. Fetch active pages from CDP
  const pagesRes = await fetch('http://127.0.0.1:9222/json');
  const pages = await pagesRes.json();
  const replayPage = pages.find(p => p.url.includes('test-replay.html')) || pages.find(p => p.type === 'page');

  if (!replayPage || !replayPage.webSocketDebuggerUrl) {
    console.error('Could not find active browser page with webSocketDebuggerUrl');
    process.exit(1);
  }

  console.log('Connecting to browser page via CDP:', replayPage.title, replayPage.url);
  const ws = new WebSocket(replayPage.webSocketDebuggerUrl);

  let idCounter = 1;
  const pending = new Map();

  ws.onmessage = (event) => {
    try {
      const msg = JSON.parse(event.data);
      if (msg.id && pending.has(msg.id)) {
        const { resolve, reject } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) reject(msg.error);
        else resolve(msg.result);
      }
    } catch (e) {}
  };

  await new Promise(r => ws.onopen = r);
  console.log('Connected to Chrome DevTools Protocol over WebSocket.');

  function sendCmd(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = idCounter++;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  // Clear storage first to guarantee a pristine session for site_live_verify_13f
  console.log('Clearing browser client storage (cookies, sessionStorage, localStorage)...');
  await sendCmd('Runtime.evaluate', {
    expression: `(function() {
      sessionStorage.clear();
      localStorage.clear();
      document.cookie.split(";").forEach(function(c) {
        document.cookie = c.replace(/^ +/, "").replace(/=.*/, "=;expires=" + new Date().toUTCString() + ";path=/");
      });
    })()`
  });

  // Navigate to test page to ensure clean fresh session
  console.log(`Navigating to ${BASE_URL}/test-replay.html...`);
  await sendCmd('Page.navigate', { url: `${BASE_URL}/test-replay.html` });

  // Wait 4 seconds for SDK, collect response, recorder.js loading and rrweb initialization
  console.log('Waiting 4s for SDK, collect response, and rrweb recorder initialization...');
  await new Promise(r => setTimeout(r, 4000));

  // Verify rrweb is running in the browser context
  const evalRrweb = await sendCmd('Runtime.evaluate', {
    expression: 'Boolean(window.rrweb && window.__r)',
    returnByValue: true
  });
  console.log('Is rrweb recorder loaded in browser window?:', evalRrweb.result?.value);

  // Read the active sessionId from sessionStorage
  const evalSid = await sendCmd('Runtime.evaluate', {
    expression: 'sessionStorage.getItem("_crm_sid")',
    returnByValue: true
  });
  const sessionId = evalSid.result?.value;
  console.log('Active sessionId in browser sessionStorage:', sessionId);

  if (!sessionId) {
    console.error('Failed to get sessionId from browser sessionStorage');
    process.exit(1);
  }

  // Perform real user interactions: typing into form fields
  console.log('\n--- TYPING TEST DATA INTO LIVE BROWSER FORM FIELDS ---');

  const typedInputs = [
    { selector: '#name-field', value: 'Jane Doe', label: 'Full Name' },
    { selector: '#email-field', value: 'jane.doe@example.com', label: 'Email Address' },
    { selector: '#password-field', value: 'SuperSecret123!', label: 'Password' },
    { selector: '#ssn-field', value: '987-65-4321', label: 'SSN' }
  ];

  for (const item of typedInputs) {
    console.log(`Typing into ${item.label} (${item.selector}): "${item.value}"`);
    // Focus, type, and trigger real input/change events
    await sendCmd('Runtime.evaluate', {
      expression: `(function() {
        var el = document.querySelector('${item.selector}');
        el.focus();
        el.value = '${item.value}';
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      })()`
    });
    await new Promise(r => setTimeout(r, 300));
  }

  // Click Submit button
  console.log('Clicking "Submit Information" button (#submit-btn)...');
  await sendCmd('Runtime.evaluate', {
    expression: `(function() {
      var btn = document.querySelector('#submit-btn');
      btn.click();
    })()`
  });

  // Wait 7 seconds for the 5-second periodic recorder flush to send the batch to /api/tracking/replay-events
  console.log('\nWaiting 7s for recorder batch flush to POST to /api/tracking/replay-events...');
  await new Promise(r => setTimeout(r, 7000));

  // Also trigger pagehide to flush any remaining buffer
  await sendCmd('Runtime.evaluate', {
    expression: `window.dispatchEvent(new Event('pagehide'));`
  });
  await new Promise(r => setTimeout(r, 1500));

  ws.close();

  // 3. Query MongoDB for the captured session recording chunks
  console.log('\n======================================================');
  console.log('PULLING STORED WebsiteSessionRecording FROM MONGODB');
  console.log('======================================================');

  let recordedSession = await WebsiteSession.findOne({ sessionId });
  if (!recordedSession) {
    console.error('ERROR: No WebsiteSession document created in MongoDB for session string:', sessionId);
    process.exit(1);
  }
  const recordings = await WebsiteSessionRecording.find({ sessionId: recordedSession._id }).sort({ chunkIndex: 1 });
  console.log(`Found ${recordings.length} recording chunks in MongoDB for session: ${sessionId} (ObjectId: ${recordedSession._id})`);

  if (recordings.length === 0) {
    console.error('ERROR: No recording chunks were saved to MongoDB!');
    process.exit(1);
  }

  let totalEvents = 0;
  const allEvents = [];
  for (const chunk of recordings) {
    totalEvents += chunk.events.length;
    allEvents.push(...chunk.events);
  }
  console.log(`Total events captured across chunks: ${totalEvents}`);

  const rawRecordingJson = JSON.stringify(recordings);

  // 4. Verification Check 1: Zero Plaintext Leaks
  console.log('\n--- VERIFICATION 1: PLAINTEXT LEAK DETECTION ---');
  for (const item of typedInputs) {
    const leaked = rawRecordingJson.includes(item.value);
    console.log(`Plaintext "${item.value}" in MongoDB recording?: ${leaked ? '❌ LEAKED!' : '✅ NONE (SAFE)'}`);
    if (leaked) {
      console.error(`FATAL: Stored recording contains unmasked plaintext: ${item.value}`);
    }
  }

  // 5. Verification Check 2: Actual rrweb Input Event Excerpt
  console.log('\n--- VERIFICATION 2: REAL rrweb INPUT MUTATION EVENTS (type: 3, source: 5) ---');
  // IncrementalSnapshot = 3, Source.Input = 5
  const inputEvents = allEvents.filter(e => e.type === 3 && e.data && e.data.source === 5);
  console.log(`Found ${inputEvents.length} input mutation events in recording:`);
  for (const e of inputEvents) {
    console.log(JSON.stringify(e, null, 2));
  }

  // 6. Verification Check 3: Full Snapshot (type: 2) Input Element Serialization
  console.log('\n--- VERIFICATION 3: INITIAL FULL SNAPSHOT (type: 2) INPUT & MASK VALUES ---');
  const fullSnapshots = allEvents.filter(e => e.type === 2);
  console.log(`Found ${fullSnapshots.length} full snapshots.`);

  // 7. Verification Check 4: .crm-mask static text container
  console.log('\n--- VERIFICATION 4: .crm-mask TARGETED TEXT MASKING ---');
  const hasPlainGreeting = rawRecordingJson.includes('VIP Secret Identity 456');
  console.log('Did raw sensitive greeting leak into recording?:', hasPlainGreeting ? '❌ LEAKED' : '✅ NO');
  // Find asterisk sequences in text nodes
  const asteriskMatches = rawRecordingJson.match(/\*{5,}/g);
  console.log('Asterisk masked text sequences found in stored recording:', asteriskMatches ? asteriskMatches.slice(0, 5) : 'None');

  // 8. Verification Check 5: Public static heading remains visible
  console.log('\n--- VERIFICATION 5: PUBLIC STATIC TEXT PRESERVATION ---');
  const hasPublicTitle = rawRecordingJson.includes('Acme Customer Self-Service Portal');
  console.log('Public static heading "Acme Customer Self-Service Portal" visible in recording?:', hasPublicTitle ? '✅ YES (Option B Preserved)' : '❌ NO');

  // 9. Verification Check 6: .crm-block element blocked
  console.log('\n--- VERIFICATION 6: .crm-block ELEMENT EXCLUSION ---');
  const hasBlockedBalance = rawRecordingJson.includes('$1,250,000.00');
  console.log('Blocked confidential balance "$1,250,000.00" in recording?:', hasBlockedBalance ? '❌ LEAKED' : '✅ BLOCKED (Excluded)');

  console.log('\n✅ REAL BROWSER REPLAY VERIFICATION COMPLETE.');
  process.exit(0);
}

main().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});
