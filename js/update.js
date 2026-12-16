// Registers the service worker and tells the page when a new version is waiting.
// No DOM here: the page passes in what to do.

// onReady(applyUpdate) is called when a new version is waiting; applyUpdate() switches to it
// and reloads the page. Returns nothing; every failure is swallowed (the app works without it).
export function watchForUpdate(onReady) {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  const hadController = Boolean(navigator.serviceWorker.controller);
  const reloadOnce = (() => {
    let done = false;
    return () => {
      if (done) return;
      done = true;
      window.location.reload();
    };
  })();
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) reloadOnce();
  });

  const announce = (worker) => {
    if (!worker || !hadController) return; // the first install is not an update
    onReady(() => worker.postMessage({ type: 'SKIP_WAITING' }));
  };

  navigator.serviceWorker
    .register('sw.js')
    .then((reg) => {
      if (reg.waiting) announce(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const worker = reg.installing;
        if (!worker) return;
        worker.addEventListener('statechange', () => {
          if (worker.state === 'installed') announce(worker);
        });
      });
    })
    .catch(() => {});
}
