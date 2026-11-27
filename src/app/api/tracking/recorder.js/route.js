import fs from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic';

let cachedRecorderScript = null;

function getRecorderScript() {
  if (cachedRecorderScript) return cachedRecorderScript;

  const rrwebPath = path.join(process.cwd(), 'node_modules', 'rrweb', 'dist', 'rrweb.umd.min.cjs');
  let rrwebCore = '';
  try {
    rrwebCore = fs.readFileSync(rrwebPath, 'utf8');
  } catch (err) {
    console.error('[recorder.js route] Failed to read rrweb.umd.min.cjs:', err);
  }

  const wrapper = `
;(function() {
  if (typeof window === 'undefined') return;
  if (window.__crmTrackingOptOut) return;
  try {
    if (document.cookie.includes('crm_optout=true') || localStorage.crm_optout === 'true') return;
  } catch(e) {}

  var sc = document.currentScript || document.querySelector('script[data-crm-recorder]') || document.getElementById('_crm_rs');
  var url = sc && sc.src ? new URL(sc.src, window.location.href) : null;
  var key = (url && url.searchParams.get('key')) || (document.querySelector('script[data-site-key]') && document.querySelector('script[data-site-key]').getAttribute('data-site-key'));
  var sid = (url && url.searchParams.get('sid')) || (function() {
    try { return sessionStorage.getItem('_crm_sid'); } catch(e) { return null; }
  })();

  if (!key || !sid) return;

  var endpoint = (url ? url.origin : '') + '/api/tracking/replay-events';
  var rr = window.rrweb;
  if (!rr || typeof rr.record !== 'function') return;

  var buffer = [];
  var chunkIndex = 0;
  var totalChunksSent = 0;
  var MAX_CHUNKS_PER_SESSION = 200;

  function flush(isBeacon) {
    if (buffer.length === 0 || totalChunksSent >= MAX_CHUNKS_PER_SESSION) return;
    var batch = buffer.splice(0, 50);
    var payload = JSON.stringify({
      trackingKey: key,
      sessionId: sid,
      chunkIndex: chunkIndex++,
      events: batch
    });
    totalChunksSent++;

    if (isBeacon && navigator.sendBeacon) {
      try {
        if (navigator.sendBeacon(endpoint, payload)) return;
      } catch (err) {}
    }

    if (window.fetch) {
      window.fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        keepalive: true
      }).catch(function() {
        try { navigator.sendBeacon(endpoint, payload); } catch(e) {}
      });
    } else {
      try { navigator.sendBeacon(endpoint, payload); } catch(e) {}
    }

    if (totalChunksSent >= MAX_CHUNKS_PER_SESSION && typeof stopFn === 'function') {
      stopFn();
    }
  }

  var stopFn = rr.record({
    emit: function(event) {
      buffer.push(event);
      if (buffer.length >= 50) {
        flush(false);
      }
    },
    maskAllInputs: true,
    maskInputOptions: {
      password: true,
      color: true,
      date: true,
      'datetime-local': true,
      email: true,
      month: true,
      number: true,
      range: true,
      search: true,
      tel: true,
      text: true,
      time: true,
      url: true,
      week: true,
      textarea: true,
      select: true
    },
    maskTextSelector: '.crm-mask, .rr-mask, [data-crm-mask]',
    maskTextFn: function(text, element) {
      if (element && element.closest && element.closest('.crm-mask, .rr-mask, [data-crm-mask]')) {
        return text.replace(/[^\\s]/g, '*');
      }
      return text;
    },
    blockSelector: '.crm-block, .rr-block, [data-crm-block], iframe, embed, object',
    sampling: {
      mousemove: true,
      mouseInteraction: true,
      scroll: 150,
      input: 'last'
    },
    checkoutEveryNms: 30000
  });

  setInterval(function() {
    flush(false);
  }, 5000);

  document.addEventListener('visibilitychange', function() {
    if (document.hidden) flush(true);
  });
  window.addEventListener('pagehide', function() {
    flush(true);
  });
})();
`;

  cachedRecorderScript = rrwebCore + '\n' + wrapper;
  return cachedRecorderScript;
}

export async function GET() {
  const script = getRecorderScript();
  return new Response(script, {
    status: 200,
    headers: {
      'Content-Type': 'application/javascript; charset=utf-8',
      'Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400',
    },
  });
}
