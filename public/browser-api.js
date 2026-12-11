// Page side of the browser build: asks the worker (Relate WASM) the same questions the Node server answers.
(function () {
  const worker = new Worker("/worker.js", { type: "module" });
  const pending = new Map();
  let next = 0;
  worker.onmessage = (e) => {
    const { id, result, error } = e.data;
    const p = pending.get(id);
    pending.delete(id);
    error ? p.reject(new Error(error)) : p.resolve(result);
  };
  worker.onerror = (e) => { for (const p of pending.values()) p.reject(new Error("worker failed: " + e.message)); };
  const call = (fn, args) => new Promise((resolve, reject) => {
    const id = next++;
    pending.set(id, { resolve, reject });
    worker.postMessage({ id, fn, args });
  });
  window.DeadlockAPI = {
    mode: "browser",
    overview: () => call("overview", []),
    analyze: (held, want) => call("analyze", [held, want]),
  };
})();
