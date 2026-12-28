importScripts("https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide.js");

let pyodide = null;

function syncFilesToFS(files) {
  const root = "/home/pyodide";
  for (const [relPath, content] of Object.entries(files || {})) {
    const parts = relPath.split("/");
    let cur = root;
    for (let i = 0; i < parts.length - 1; i++) {
      cur += "/" + parts[i];
      try {
        pyodide.FS.mkdir(cur);
      } catch (_) {}
    }
    pyodide.FS.writeFile(`${root}/${relPath}`, content, { encoding: "utf8" });
  }
}

async function prepareEnv(dirPath, files, reloadMods) {
  syncFilesToFS(files);
  const fullDir = dirPath ? `/home/pyodide/${dirPath}` : "/home/pyodide";
  pyodide.globals.set("_active_dir", fullDir);
  pyodide.globals.set("_reload_mods", Boolean(reloadMods));
  await pyodide.runPythonAsync(`
import os, sys, importlib
os.makedirs(_active_dir, exist_ok=True)
os.chdir(_active_dir)
if "/home/pyodide" not in sys.path:
    sys.path.insert(0, "/home/pyodide")
if _active_dir not in sys.path:
    sys.path.insert(0, _active_dir)
if _reload_mods:
    importlib.invalidate_caches()
    for _mod_name, _mod in list(sys.modules.items()):
        _mod_file = getattr(_mod, "__file__", None) or ""
        if _mod_file.startswith("/home/pyodide"):
            del sys.modules[_mod_name]
`);
}

async function boot() {
  try {
    pyodide = await loadPyodide({
      stdout: (text) => self.postMessage({ type: "stdout", text }),
      stderr: (text) => self.postMessage({ type: "stderr", text })
    });

    pyodide.globals.set("_worker_input", (msg) => {
      const promptText = msg ? String(msg) : "";
      const xhr = new XMLHttpRequest();
      xhr.open("GET", "./__stdin_wait?prompt=" + encodeURIComponent(promptText) + "&t=" + Date.now(), false);
      xhr.send(null);
      if (xhr.status === 200 && xhr.getResponseHeader("X-Stdin") === "1") {
        if (xhr.getResponseHeader("X-Stdin-Cancelled") === "1") {
          throw new Error("KeyboardInterrupt: Input cancelled");
        }
        return xhr.responseText;
      }
      throw new Error("Inline input requires Service Worker. Please refresh the page once.");
    });

    await pyodide.runPythonAsync(`
import builtins
def _custom_input(prompt=""):
    return _worker_input(prompt)
builtins.input = _custom_input
`);

    self.postMessage({ type: "ready" });
  } catch (err) {
    self.postMessage({ type: "boot-error", message: err.message });
  }
}

async function loadAllWorkspaceImports(primaryCode, files) {
  let combined = primaryCode || "";
  for (const [path, content] of Object.entries(files || {})) {
    if (path.toLowerCase().endsWith(".py")) {
      combined += "\n" + content;
    }
  }
  await pyodide.loadPackagesFromImports(combined, {
    messageCallback: (text) => self.postMessage({ type: "pkg-status", text })
  });
  // Patch matplotlib.pyplot.show() if matplotlib was loaded so charts render inline
  const hasMpl = pyodide.runPython("'matplotlib.pyplot' in sys.modules or 'matplotlib' in sys.modules");
  if (hasMpl) {
    pyodide.globals.set("_emit_plot_png", (b64) => {
      self.postMessage({ type: "image", dataUrl: "data:image/png;base64," + b64 });
    });
    await pyodide.runPythonAsync(`
import io, base64
try:
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as _plt
    def _mini_py_show(*args, **kwargs):
        for _num in _plt.get_fignums():
            _fig = _plt.figure(_num)
            _buf = io.BytesIO()
            _fig.savefig(_buf, format="png", bbox_inches="tight", dpi=130)
            _buf.seek(0)
            _emit_plot_png(base64.b64encode(_buf.read()).decode("ascii"))
        _plt.close("all")
    _plt.show = _mini_py_show
except Exception:
    pass
`);
  }
}

self.onmessage = async (e) => {
  const msg = e.data;
  if (!pyodide) return;

  if (msg.type === "run") {
    const start = performance.now();
    try {
      await prepareEnv(msg.dirPath, msg.files, true);
      await loadAllWorkspaceImports(msg.code, msg.files);
      await pyodide.runPythonAsync(msg.code);
      const elapsed = ((performance.now() - start) / 1000).toFixed(2);
      self.postMessage({ type: "run-done", id: msg.id, elapsed });
    } catch (err) {
      self.postMessage({ type: "error", id: msg.id, message: err.message });
    }
  } else if (msg.type === "repl") {
    try {
      syncFilesToFS(msg.files);
      await loadAllWorkspaceImports(msg.code, msg.files);
      const result = await pyodide.runPythonAsync(msg.code);
      let text = null;
      if (result !== undefined && result !== null) {
        const s = typeof result.toString === "function" ? result.toString() : String(result);
        if (s !== "None") text = s;
        if (typeof result.destroy === "function") result.destroy();
      }
      self.postMessage({ type: "repl-done", id: msg.id, result: text });
    } catch (err) {
      self.postMessage({ type: "error", id: msg.id, message: err.message });
    }
  } else if (msg.type === "chdir") {
    try {
      await prepareEnv(msg.dirPath, msg.files, false);
    } catch (_) {}
  } else if (msg.type === "pip") {
    try {
      await pyodide.loadPackage("micropip");
      const micropip = pyodide.pyimport("micropip");
      await micropip.install(msg.pkgs);
      self.postMessage({ type: "pip-done", id: msg.id, pkgs: msg.pkgs });
    } catch (err) {
      self.postMessage({ type: "error", id: msg.id, message: err.message });
    }
  } else if (msg.type === "globals") {
    try {
      const res = await pyodide.runPythonAsync("[k for k in globals().keys() if not k.startswith('_')]");
      const list = res.toJs();
      res.destroy();
      self.postMessage({ type: "globals-done", id: msg.id, list });
    } catch (_) {
      self.postMessage({ type: "globals-done", id: msg.id, list: [] });
    }
  }
};

boot();
