// MediaPipe Tasks, loaded for on-device body tracking only.
//
// The library sends usage counters (task name, timings; no images) to Google's odml logging endpoint and has no
// option to switch that off. Camera features here promise that nothing leaves the device, so that one host is
// refused; the library treats it as a network failure and stops trying. Every MediaPipe load goes through here.
const BLOCKED = 'odml.pa.googleapis.com';
let guarded = false;

function blockMediapipeLogging() {
  if (guarded || typeof window === 'undefined') return;
  guarded = true;
  const real = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    try {
      if (new URL(url, location.href).hostname === BLOCKED) return Promise.reject(new TypeError('blocked: on-device only'));
    } catch { /* not a URL we can read: let it through */ }
    return real(input, init);
  };
}

export async function loadVision() {
  blockMediapipeLogging();
  return import('@mediapipe/tasks-vision');
}
