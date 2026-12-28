const LEGACY_STORAGE_KEY = "pypocket_saved_code";
const WORKSPACE_KEY = "mini_python_workspace_v1";
const ALLOWED_EXTS = [".py", ".txt", ".csv", ".json"];
const MAX_LOCAL_FILE_BYTES = 5 * 1024 * 1024; // 5 MB max cloud-syncable file
const MAX_DEVICE_ONLY_BYTES = 200 * 1024 * 1024; // 200 MB max local-only file (e.g. 101 MB CSV on PC)
const LARGE_WARN_BYTES = 500 * 1024; // 500 KB threshold for showing large-file tips popup
const MAX_FILE_BYTES = 200 * 1024; // 200 KB max per file for cloud sync
const MAX_WORKSPACE_BYTES = 800 * 1024; // 800 KB total cloud workspace limit
const MAX_CLOUD_LARGE_TOTAL_BYTES = 10 * 1024 * 1024; // 10 MB raw per-user cloud cap for large files
const CHUNK_CHAR_SIZE = 500000; // ~500 KB per Firestore chunk doc (safely under 1 MB limit)
const IGNORED_DIRS = new Set(["node_modules", ".git", "__pycache__", ".venv", "venv", ".idea", ".vscode"]);

function isAllowedFileName(name) {
  const lower = (name || "").toLowerCase();
  return ALLOWED_EXTS.some((ext) => lower.endsWith(ext));
}

// Paste your Firebase config object here (from Firebase Console -> Project Settings)
const FIREBASE_CONFIG = {
  apiKey: "AIzaSyDrb4MV90Oeo5NJ_4Maxe4zGFQLMN6Avos",
  authDomain: "vi-mini-python.firebaseapp.com",
  projectId: "vi-mini-python",
  storageBucket: "vi-mini-python.firebasestorage.app",
  messagingSenderId: "851913085058",
  appId: "1:851913085058:web:d16424107cf3a60fffe49b"
};

const EXAMPLES = {
  hello: `# Welcome to mini-PYthon!
# Runs real Python 3 in your browser (Desktop & Android).

def greet(name):
    return f"Hello, {name}! Welcome to Python."

print(greet("World"))
for i in range(1, 4):
    print(f"Step {i}: Ready to code!")
`,
  input: `# Interactive input() example
name = input("What is your name? ")
age = input("How old are you? ")

print(f"Nice to meet you, {name}!")
if age.isdigit():
    print(f"In 5 years, you will be {int(age) + 5}.")
`,
  fibonacci: `# Generate Fibonacci sequence
def fibonacci(n):
    seq = []
    a, b = 0, 1
    for _ in range(n):
        seq.append(a)
        a, b = b, a + b
    return seq

print("First 12 Fibonacci numbers:")
print(fibonacci(12))
`,
  datastructures: `# Lists, Dictionaries & Comprehensions
students = [
    {"name": "Alice", "score": 92},
    {"name": "Bob", "score": 78},
    {"name": "Charlie", "score": 95},
]

top_students = [s["name"] for s in students if s["score"] >= 90]
avg = sum(s["score"] for s in students) / len(students)

print("Top students:", top_students)
print(f"Class average: {avg:.1f}")
`,
  math: `import math
import statistics

data = [12, 15, 18, 22, 25, 30, 35]
print("Mean:", statistics.mean(data))
print("Median:", statistics.median(data))
print("Std Dev:", round(statistics.stdev(data), 2))
print("Pi:", round(math.pi, 6))
`
};

// DOM Elements
const statusPill = document.getElementById("runtime-status");
const statusText = statusPill.querySelector(".status-text");
const btnRun = document.getElementById("btn-run");
const btnStop = document.getElementById("btn-stop");
const btnClearOutput = document.getElementById("btn-clear-output");
const btnExplainError = document.getElementById("btn-explain-error");
const btnAiKey = document.getElementById("btn-ai-key");
const btnManualSave = document.getElementById("btn-manual-save");
const btnSave = document.getElementById("btn-save");
const btnOpen = document.getElementById("btn-open");
const fileInput = document.getElementById("file-input");
const examplesSelect = document.getElementById("examples-select");
const consoleOutput = document.getElementById("console-output");
const mobileTabs = document.querySelectorAll(".mobile-tab");
const paneEditor = document.getElementById("pane-editor");
const paneOutput = document.getElementById("pane-output");
const outputBadge = document.getElementById("output-badge");
const terminalForm = document.getElementById("terminal-form");
const terminalInput = document.getElementById("terminal-input");
const terminalPromptEl = terminalForm.querySelector(".terminal-prompt");
const btnTerminalRun = document.getElementById("btn-terminal-run");

// Sidebar Elements
const btnToggleSidebar = document.getElementById("btn-toggle-sidebar");
const fileSidebar = document.getElementById("file-sidebar");
const fileTreeEl = document.getElementById("file-tree");
const btnNewFile = document.getElementById("btn-new-file");
const btnNewFolder = document.getElementById("btn-new-folder");
const btnImportFolder = document.getElementById("btn-import-folder");
const btnLinkPc = document.getElementById("btn-link-pc");
const folderInput = document.getElementById("folder-input");
const activeFilePathEl = document.getElementById("active-file-path");

// Custom Dialog Modal Elements
const dialogModal = document.getElementById("dialog-modal");
const dialogTitle = document.getElementById("dialog-title");
const dialogMessage = document.getElementById("dialog-message");
const dialogForm = document.getElementById("dialog-form");
const dialogInput = document.getElementById("dialog-input");
const btnDialogClose = document.getElementById("btn-dialog-close");
const btnDialogCancel = document.getElementById("btn-dialog-cancel");
const btnDialogConfirm = document.getElementById("btn-dialog-confirm");

let activeDialogResolve = null;

function showDialogModal({ title, message, inputDefault = null, confirmText = "Confirm", danger = false, hideCancel = false }) {
  return new Promise((resolve) => {
    activeDialogResolve = resolve;
    dialogTitle.textContent = title;
    dialogMessage.textContent = message;
    btnDialogConfirm.textContent = confirmText;
    btnDialogConfirm.className = "btn " + (danger ? "btn-danger" : "btn-primary");
    btnDialogCancel.classList.toggle("hidden", hideCancel);

    if (inputDefault !== null) {
      dialogInput.classList.remove("hidden");
      dialogInput.value = inputDefault;
      dialogInput.required = true;
    } else {
      dialogInput.classList.add("hidden");
      dialogInput.value = "";
      dialogInput.required = false;
    }

    dialogModal.classList.remove("hidden");
    if (inputDefault !== null) {
      setTimeout(() => {
        dialogInput.focus();
        dialogInput.select();
      }, 20);
    }
  });
}

function closeDialogModal(result) {
  dialogModal.classList.add("hidden");
  if (activeDialogResolve) {
    const res = activeDialogResolve;
    activeDialogResolve = null;
    res(result);
  }
}

dialogForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const val = dialogInput.classList.contains("hidden") ? true : dialogInput.value;
  closeDialogModal(val);
});

btnDialogCancel.addEventListener("click", () => closeDialogModal(null));
btnDialogClose.addEventListener("click", () => closeDialogModal(null));
dialogModal.addEventListener("click", (e) => {
  if (e.target === dialogModal) closeDialogModal(null);
});

// ==========================================
// Workspace State (Multi-File + Offline Queue)
// ==========================================
function loadWorkspace() {
  try {
    const raw = localStorage.getItem(WORKSPACE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.files && Object.keys(parsed.files).length > 0) {
        return {
          activePath: parsed.activePath && parsed.files[parsed.activePath]
            ? parsed.activePath
            : Object.keys(parsed.files)[0],
          folders: Array.isArray(parsed.folders) ? parsed.folders : [],
          files: parsed.files,
          needsSync: Boolean(parsed.needsSync)
        };
      }
    }
  } catch (_) {}

  const legacy = localStorage.getItem(LEGACY_STORAGE_KEY);
  return {
    activePath: "main.py",
    folders: [],
    files: { "main.py": legacy || EXAMPLES.hello },
    needsSync: false
  };
}

let workspace = loadWorkspace();
let selectedFolder = "";
const collapsedFolders = new Set();
const deviceLargeFiles = new Map(); // path -> { size, fileHandle?, bytes? }
let remoteDeviceOnlyMeta = {}; // path -> { size } from another device via Firestore

function formatByteSize(bytes) {
  if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  if (bytes >= 1024) return Math.round(bytes / 1024) + " KB";
  return bytes + " B";
}

function getLocalDeviceOnlyMeta() {
  const out = {};
  for (const [p, entry] of deviceLargeFiles.entries()) {
    out[p] = { size: entry.size };
  }
  return out;
}

async function getDeviceBinaryFilesMap() {
  const out = {};
  for (const [p, entry] of deviceLargeFiles.entries()) {
    if (entry.bytes) {
      out[p] = entry.bytes;
    } else if (entry.fileHandle) {
      try {
        const f = await entry.fileHandle.getFile();
        out[p] = new Uint8Array(await f.arrayBuffer());
      } catch (_) {}
    }
  }
  return out;
}

async function writeLinkedPcFile(relPath, content) {
  try {
    if (linkedFileHandles.has(relPath)) {
      const fileHandle = linkedFileHandles.get(relPath);
      const writable = await fileHandle.createWritable();
      await writable.write(content);
      await writable.close();
      return;
    }
    if (!linkedDirHandle) return;
    let localPath = relPath;
    if (linkedDirPrefix && localPath.startsWith(linkedDirPrefix + "/")) {
      localPath = localPath.slice(linkedDirPrefix.length + 1);
    }
    const parts = localPath.split("/");
    let dir = linkedDirHandle;
    for (let i = 0; i < parts.length - 1; i++) {
      dir = await dir.getDirectoryHandle(parts[i], { create: true });
    }
    const fileHandle = await dir.getFileHandle(parts[parts.length - 1], { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(content);
    await writable.close();
  } catch (_) {}
}

async function ingestWorkerOutputs(outputs, binaryOutputs) {
  let changed = false;
  const createdNames = [];
  for (const [relPath, text] of Object.entries(outputs || {})) {
    if (workspace.files[relPath] !== text) {
      workspace.files[relPath] = text;
      deviceLargeFiles.delete(relPath);
      await writeLinkedPcFile(relPath, text);
      changed = true;
      createdNames.push(relPath);
    }
  }
  for (const [relPath, u8] of Object.entries(binaryOutputs || {})) {
    if (!u8) continue;
    deviceLargeFiles.set(relPath, { size: u8.byteLength, bytes: u8 });
    await writeLinkedPcFile(relPath, u8);
    changed = true;
    createdNames.push(relPath);
  }
  if (changed) {
    workspace.needsSync = Boolean(fbDb && currentUser);
    persistWorkspaceLocally();
    refreshSaveButtonUI();
    renderFileTree();
    if (fbDb && currentUser) scheduleCloudSave();
    appendConsole(`Saved output file(s): ${createdNames.join(", ")}\n`, "log-info");
  }
}

function openLargeFilesDB() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) return reject(new Error("No IndexedDB"));
    const req = indexedDB.open("mini_python_large_files", 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains("files")) {
        req.result.createObjectStore("files");
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function saveLargeFilesToIDB(largeFilesMap) {
  try {
    const db = await openLargeFilesDB();
    const tx = db.transaction("files", "readwrite");
    const store = tx.objectStore("files");
    store.clear();
    for (const [k, v] of Object.entries(largeFilesMap)) {
      store.put(v, k);
    }
  } catch (_) {}
}

function hydrateLargeFilesFromIDB() {
  return new Promise((resolve) => {
    openLargeFilesDB().then((db) => {
      try {
        const tx = db.transaction("files", "readonly");
        const store = tx.objectStore("files");
        const req = store.openCursor();
        let added = false;
        req.onsuccess = (e) => {
          const cursor = e.target.result;
          if (cursor) {
            if (!workspace.files.hasOwnProperty(cursor.key)) {
              workspace.files[cursor.key] = cursor.value;
              added = true;
            }
            cursor.continue();
          } else {
            if (added) {
              renderFileTree();
              if (workspace.files[workspace.activePath]) {
                activeFilePathEl.textContent = workspace.activePath;
                setEditorValueSilently(workspace.files[workspace.activePath]);
              }
            }
            resolve();
          }
        };
        req.onerror = () => resolve();
      } catch (_) {
        resolve();
      }
    }).catch(() => resolve());
  });
}

function persistWorkspaceLocally() {
  const smallFiles = {};
  const largeFiles = {};
  for (const [path, content] of Object.entries(workspace.files)) {
    if (new Blob([content]).size <= MAX_FILE_BYTES) {
      smallFiles[path] = content;
    } else {
      largeFiles[path] = content;
    }
  }
  try {
    localStorage.setItem(WORKSPACE_KEY, JSON.stringify({
      activePath: workspace.activePath,
      folders: workspace.folders,
      files: smallFiles,
      needsSync: workspace.needsSync
    }));
  } catch (_) {
    // Fallback if localStorage quota is tight: save metadata + active file only
    try {
      localStorage.setItem(WORKSPACE_KEY, JSON.stringify({
        activePath: workspace.activePath,
        folders: workspace.folders,
        files: { [workspace.activePath]: workspace.files[workspace.activePath] || "" },
        needsSync: workspace.needsSync
      }));
    } catch (_) {}
  }
  saveLargeFilesToIDB(largeFiles);
}

const idbHydrationPromise = hydrateLargeFilesFromIDB();

function getWorkspaceByteSize(filesObj = workspace.files) {
  let total = 0;
  for (const content of Object.values(filesObj)) {
    total += new Blob([content]).size;
  }
  return total;
}

// Start with sidebar collapsed on mobile screens
if (window.innerWidth <= 768) {
  fileSidebar.classList.add("collapsed");
}

btnToggleSidebar.addEventListener("click", () => {
  fileSidebar.classList.toggle("collapsed");
  editor.refresh();
});

// Initialize CodeMirror
const editor = CodeMirror.fromTextArea(document.getElementById("code-editor"), {
  mode: "python",
  theme: "material-darker",
  lineNumbers: true,
  indentUnit: 4,
  tabSize: 4,
  indentWithTabs: false,
  autoCloseBrackets: true,
  matchBrackets: true,
  lineWrapping: true,
  extraKeys: {
    "Ctrl-Enter": () => runPythonCode(),
    "Cmd-Enter": () => runPythonCode(),
    Tab: (cm) => {
      if (cm.somethingSelected()) {
        cm.indentSelection("add");
      } else {
        cm.replaceSelection("    ", "end");
      }
    }
  }
});

let isRemoteUpdate = false;
function setEditorValueSilently(code, { readOnly = false } = {}) {
  isRemoteUpdate = true;
  const path = (workspace.activePath || "").toLowerCase();
  const isPython = !readOnly && path.endsWith(".py");
  const isHuge = (code || "").length > 250 * 1024;
  editor.setOption("readOnly", readOnly);
  editor.setOption("mode", isPython ? "python" : null);
  editor.setOption("lineWrapping", !isHuge);
  const cursor = editor.getCursor();
  editor.setValue(code);
  editor.setCursor(cursor);
  isRemoteUpdate = false;
}

setEditorValueSilently(workspace.files[workspace.activePath] || "");
activeFilePathEl.textContent = workspace.activePath;

function refreshSaveButtonUI() {
  if (!btnManualSave) return;
  btnManualSave.classList.remove("is-saved", "needs-save");
  if (workspace.needsSync) {
    btnManualSave.classList.add("needs-save");
    btnManualSave.title = navigator.onLine
      ? "Unsaved cloud changes — tap to save now"
      : "Offline — saved locally. Tap to retry cloud sync.";
  } else {
    btnManualSave.classList.add("is-saved");
    btnManualSave.title = "All changes saved";
  }
}

refreshSaveButtonUI();

editor.on("change", () => {
  if (isRemoteUpdate || editor.getOption("readOnly")) return;
  workspace.files[workspace.activePath] = editor.getValue();
  workspace.needsSync = Boolean(fbDb && currentUser);
  persistWorkspaceLocally();
  refreshSaveButtonUI();
  writeLinkedPcFile(workspace.activePath, workspace.files[workspace.activePath]);
  if (fbDb && currentUser) {
    scheduleCloudSave();
  }
});

// ==========================================
// VS Code-style File Tree Rendering & Actions
// ==========================================
async function switchActiveFile(path) {
  if (deviceLargeFiles.has(path)) {
    const entry = deviceLargeFiles.get(path);
    workspace.activePath = path;
    const slashIdx = path.lastIndexOf("/");
    selectedFolder = slashIdx !== -1 ? path.slice(0, slashIdx) : "";
    activeFilePathEl.textContent = `${path} (${formatByteSize(entry.size)} • local only)`;
    let preview = "";
    try {
      if (entry.fileHandle) {
        const f = await entry.fileHandle.getFile();
        preview = await f.slice(0, 32768).text();
      } else if (entry.bytes) {
        preview = new TextDecoder().decode(entry.bytes.subarray(0, 32768));
      }
    } catch (_) {}
    setEditorValueSilently(
      preview + `\n\n--- Preview truncated (${formatByteSize(entry.size)} local-only file; read-only in editor, available to Python) ---`,
      { readOnly: true }
    );
    renderFileTree();
    if (window.innerWidth <= 768) {
      fileSidebar.classList.add("collapsed");
      switchMobilePane("editor");
    }
    return;
  }

  if (remoteDeviceOnlyMeta.hasOwnProperty(path)) {
    const meta = remoteDeviceOnlyMeta[path];
    const sizeText = formatByteSize(meta.size || 0);
    activeFilePathEl.textContent = `${path} (${sizeText} • local on another device)`;
    setEditorValueSilently(
      `# "${path}" (${sizeText}) is a large file saved locally on another device.\n# It cannot be viewed or synced here, though your Python scripts remain synced.`,
      { readOnly: true }
    );
    await showDialogModal({
      title: "Large File on Another Device",
      message: `Since "${path}" is a large file (${sizeText}), it is available locally on another device and cannot be viewed here.`,
      confirmText: "OK",
      hideCancel: true
    });
    return;
  }

  if (!workspace.files.hasOwnProperty(path)) return;
  workspace.activePath = path;
  const slashIdx = path.lastIndexOf("/");
  selectedFolder = slashIdx !== -1 ? path.slice(0, slashIdx) : "";
  activeFilePathEl.textContent = path;
  setEditorValueSilently(workspace.files[path], { readOnly: false });
  persistWorkspaceLocally();
  renderFileTree();

  if (window.innerWidth <= 768) {
    fileSidebar.classList.add("collapsed");
    switchMobilePane("editor");
  }
}

function renderFileTree() {
  fileTreeEl.innerHTML = "";
  const allFilePaths = new Set([
    ...Object.keys(workspace.files),
    ...deviceLargeFiles.keys(),
    ...Object.keys(remoteDeviceOnlyMeta)
  ]);

  const folderSet = new Set(workspace.folders);
  for (const path of allFilePaths) {
    const parts = path.split("/");
    for (let i = 1; i < parts.length; i++) {
      folderSet.add(parts.slice(0, i).join("/"));
    }
  }

  const allFolders = Array.from(folderSet).sort();
  const rootFiles = Array.from(allFilePaths)
    .filter((p) => !p.includes("/"))
    .sort();

  function createFileRow(path, depth) {
    const isDeviceLarge = deviceLargeFiles.has(path);
    const isRemoteOnly = !isDeviceLarge && !workspace.files.hasOwnProperty(path) && remoteDeviceOnlyMeta.hasOwnProperty(path);

    const row = document.createElement("div");
    row.className = "tree-item" + (path === workspace.activePath ? " active" : "") + (isRemoteOnly ? " tree-item-remote" : "");
    row.style.paddingLeft = `${12 + depth * 14}px`;

    const name = path.includes("/") ? path.slice(path.lastIndexOf("/") + 1) : path;
    const label = document.createElement("span");
    label.className = "tree-label";
    if (isRemoteOnly) {
      label.textContent = `💻 ${name} (${formatByteSize(remoteDeviceOnlyMeta[path].size || 0)})`;
      row.title = "Large file available locally on another device";
    } else if (isDeviceLarge) {
      label.textContent = `💾 ${name} (${formatByteSize(deviceLargeFiles.get(path).size)})`;
      row.title = "Large local-only file on this device";
    } else {
      const icon = name.toLowerCase().endsWith(".py") ? "🐍" : "📄";
      label.textContent = `${icon} ${name}`;
    }
    row.appendChild(label);

    if (!isRemoteOnly && (Object.keys(workspace.files).length > 1 || isDeviceLarge)) {
      const del = document.createElement("button");
      del.className = "tree-delete";
      del.title = `Delete ${name}`;
      del.textContent = "×";
      del.addEventListener("click", async (e) => {
        e.stopPropagation();
        const confirmed = await showDialogModal({
          title: "Delete File",
          message: `Are you sure you want to remove "${path}" from workspace?`,
          confirmText: "Delete",
          danger: true
        });
        if (!confirmed) return;
        delete workspace.files[path];
        deviceLargeFiles.delete(path);
        linkedFileHandles.delete(path);
        updateLinkPcButtonState();
        if (workspace.activePath === path) {
          workspace.activePath = Object.keys(workspace.files)[0] || "main.py";
          activeFilePathEl.textContent = workspace.activePath;
          setEditorValueSilently(workspace.files[workspace.activePath] || "", { readOnly: false });
        }
        workspace.needsSync = Boolean(fbDb && currentUser);
        persistWorkspaceLocally();
        refreshSaveButtonUI();
        renderFileTree();
        if (fbDb && currentUser) scheduleCloudSave();
      });
      row.appendChild(del);
    }

    row.addEventListener("click", () => switchActiveFile(path));
    return row;
  }

  // Render folders and their files
  for (const folder of allFolders) {
    const depth = folder.split("/").length - 1;
    const isCollapsed = collapsedFolders.has(folder);
    const folderRow = document.createElement("div");
    folderRow.className = "tree-item" + (selectedFolder === folder ? " folder-selected" : "");
    folderRow.style.paddingLeft = `${10 + depth * 14}px`;

    const folderName = folder.includes("/") ? folder.slice(folder.lastIndexOf("/") + 1) : folder;
    const label = document.createElement("span");
    label.className = "tree-label";
    label.textContent = `${isCollapsed ? "▸" : "▾"} 📁 ${folderName}`;
    folderRow.appendChild(label);

    const del = document.createElement("button");
    del.className = "tree-delete";
    del.title = `Delete folder ${folderName}`;
    del.textContent = "×";
    del.addEventListener("click", async (e) => {
      e.stopPropagation();
      const confirmed = await showDialogModal({
        title: "Delete Folder",
        message: `Are you sure you want to delete folder "${folder}" and all .py files inside it?`,
        confirmText: "Delete",
        danger: true
      });
      if (!confirmed) return;
      workspace.folders = workspace.folders.filter((f) => f !== folder && !f.startsWith(folder + "/"));
      for (const p of Object.keys(workspace.files)) {
        if (p.startsWith(folder + "/")) delete workspace.files[p];
      }
      for (const p of Array.from(deviceLargeFiles.keys())) {
        if (p.startsWith(folder + "/")) deviceLargeFiles.delete(p);
      }
      for (const p of Array.from(linkedFileHandles.keys())) {
        if (p.startsWith(folder + "/")) linkedFileHandles.delete(p);
      }
      if (linkedDirHandle && (folder === linkedDirPrefix || linkedDirPrefix.startsWith(folder + "/"))) {
        linkedDirHandle = null;
        linkedDirPrefix = "";
      }
      updateLinkPcButtonState();
      if (Object.keys(workspace.files).length === 0) {
        workspace.files["main.py"] = EXAMPLES.hello;
      }
      if (!workspace.files[workspace.activePath]) {
        workspace.activePath = Object.keys(workspace.files)[0];
        activeFilePathEl.textContent = workspace.activePath;
        setEditorValueSilently(workspace.files[workspace.activePath]);
      }
      if (selectedFolder === folder) selectedFolder = "";
      workspace.needsSync = Boolean(fbDb && currentUser);
      persistWorkspaceLocally();
      refreshSaveButtonUI();
      renderFileTree();
      if (fbDb && currentUser) scheduleCloudSave();
    });
    folderRow.appendChild(del);

    folderRow.addEventListener("click", () => {
      selectedFolder = folder;
      if (collapsedFolders.has(folder)) {
        collapsedFolders.delete(folder);
      } else {
        collapsedFolders.add(folder);
      }
      renderFileTree();
    });
    fileTreeEl.appendChild(folderRow);

    if (!isCollapsed) {
      const folderFiles = Array.from(allFilePaths)
        .filter((p) => p.startsWith(folder + "/") && !p.slice(folder.length + 1).includes("/"))
        .sort();
      for (const fPath of folderFiles) {
        fileTreeEl.appendChild(createFileRow(fPath, depth + 1));
      }
    }
  }

  // Render root files
  for (const rPath of rootFiles) {
    fileTreeEl.appendChild(createFileRow(rPath, 0));
  }
}

renderFileTree();

function getAllFolderSet() {
  const set = new Set(workspace.folders);
  for (const path of Object.keys(workspace.files)) {
    const parts = path.split("/");
    for (let i = 1; i < parts.length; i++) {
      set.add(parts.slice(0, i).join("/"));
    }
  }
  return set;
}

function getUniqueFolderName(baseName) {
  const existing = getAllFolderSet();
  if (!existing.has(baseName)) return baseName;
  let n = 1;
  while (existing.has(`${baseName}(${n})`)) n++;
  return `${baseName}(${n})`;
}

function getUniqueFileName(prefix, baseFile) {
  const dotIdx = baseFile.lastIndexOf(".");
  const stem = dotIdx !== -1 ? baseFile.slice(0, dotIdx) : baseFile;
  const ext = dotIdx !== -1 ? baseFile.slice(dotIdx) : "";
  let candidate = baseFile;
  let n = 1;
  while (workspace.files.hasOwnProperty(prefix + candidate)) {
    candidate = `${stem}(${n})${ext}`;
    n++;
  }
  return candidate;
}

btnNewFile.addEventListener("click", async () => {
  const prefix = selectedFolder ? selectedFolder + "/" : "";
  const suggested = getUniqueFileName(prefix, "script.py");
  let name = await showDialogModal({
    title: "Create Python File",
    message: `Enter a unique file name to create in "${selectedFolder || "root"}":`,
    inputDefault: suggested,
    confirmText: "Create"
  });
  if (!name) return;
  name = name.trim().replace(/^[\\/]+/, "");
  if (!name) return;
  if (!name.toLowerCase().endsWith(".py")) name += ".py";
  const fullPath = prefix + name;

  if (workspace.files.hasOwnProperty(fullPath) || getAllFolderSet().has(fullPath)) {
    await showDialogModal({
      title: "Can't be done",
      message: `"${fullPath}" already exists. File names must be unique.`,
      confirmText: "OK",
      danger: true,
      hideCancel: true
    });
    return;
  }

  workspace.files[fullPath] = `# ${name}\n`;
  workspace.needsSync = Boolean(fbDb && currentUser);
  switchActiveFile(fullPath);
  refreshSaveButtonUI();
  if (fbDb && currentUser) scheduleCloudSave();
});

btnNewFolder.addEventListener("click", async () => {
  const suggested = getUniqueFolderName("Lab1");
  let name = await showDialogModal({
    title: "Create Folder",
    message: "Enter a unique name for the new folder:",
    inputDefault: suggested,
    confirmText: "Create"
  });
  if (!name) return;
  name = name.trim().replace(/[\\]+/g, "/").replace(/^\/+|\/+$/g, "");
  if (!name) return;

  if (getAllFolderSet().has(name) || workspace.files.hasOwnProperty(name)) {
    await showDialogModal({
      title: "Can't be done",
      message: `Folder "${name}" already exists. Folder names must be unique.`,
      confirmText: "OK",
      danger: true,
      hideCancel: true
    });
    return;
  }

  workspace.folders.push(name);
  selectedFolder = name;
  collapsedFolders.delete(name);
  workspace.needsSync = Boolean(fbDb && currentUser);
  persistWorkspaceLocally();
  refreshSaveButtonUI();
  renderFileTree();
  if (fbDb && currentUser) scheduleCloudSave();
});

// Real PC File & Folder Linking (Desktop Chrome / Edge File System Access API)
let linkedDirHandle = null;
let linkedDirPrefix = "";
const linkedFileHandles = new Map();

function updateLinkPcButtonState() {
  const isSupported = typeof window.showDirectoryPicker === "function" || typeof window.showOpenFilePicker === "function";
  if (!isSupported) {
    btnLinkPc.classList.add("hidden");
    return;
  }
  btnLinkPc.classList.remove("hidden");
  const hasLinkedFiles = linkedFileHandles.size > 0;
  const hasLinkedDir = Boolean(linkedDirHandle);
  if (hasLinkedDir || hasLinkedFiles) {
    btnLinkPc.style.borderColor = "var(--success)";
    btnLinkPc.style.color = "var(--success)";
    const parts = [];
    if (hasLinkedDir) parts.push(`Folder: ${linkedDirHandle.name}`);
    if (hasLinkedFiles) parts.push(`${linkedFileHandles.size} file(s)`);
    btnLinkPc.title = `Linked to PC (${parts.join(", ")}) — click to manage/unlink`;
  } else {
    btnLinkPc.style.borderColor = "";
    btnLinkPc.style.color = "";
    btnLinkPc.title = "Link PC Files / Folder (Desktop Chrome/Edge)";
  }
}

const largeFileModal = document.getElementById("large-file-modal");
const largeWarnSummary = document.getElementById("large-warn-summary");
const btnLargeWarnClose = document.getElementById("btn-large-warn-close");
const btnLargeWarnOk = document.getElementById("btn-large-warn-ok");

function maybeShowLargeFileWarning(maxBytes, fileName = null) {
  if (maxBytes <= LARGE_WARN_BYTES || !largeFileModal) return;
  const sizeMb = (maxBytes / (1024 * 1024)).toFixed(2);
  const sizeLabel = maxBytes >= 1024 * 1024 ? `${sizeMb} MB` : `${Math.round(maxBytes / 1024)} KB`;
  largeWarnSummary.textContent = fileName
    ? `"${fileName}" (${sizeLabel}) is a large file. Keep these tips in mind:`
    : `You loaded a large file (${sizeLabel}). Keep these tips in mind:`;
  largeFileModal.classList.remove("hidden");
}

btnLargeWarnClose.addEventListener("click", () => largeFileModal.classList.add("hidden"));
btnLargeWarnOk.addEventListener("click", () => largeFileModal.classList.add("hidden"));
largeFileModal.addEventListener("click", (e) => {
  if (e.target === largeFileModal) largeFileModal.classList.add("hidden");
});

async function readLinkedDirectoryRecursive(dirHandle, prefix = "", stats = { imported: 0, skipped: 0, first: null, maxBytes: 0, largestName: null }) {
  for await (const [name, handle] of dirHandle.entries()) {
    if (handle.kind === "directory") {
      if (IGNORED_DIRS.has(name)) {
        stats.skipped++;
        continue;
      }
      const subPath = prefix ? `${prefix}/${name}` : name;
      if (!workspace.folders.includes(subPath)) workspace.folders.push(subPath);
      await readLinkedDirectoryRecursive(handle, subPath, stats);
    } else if (handle.kind === "file") {
      if (!isAllowedFileName(name)) {
        stats.skipped++;
        continue;
      }
      const file = await handle.getFile();
      if (file.size > MAX_DEVICE_ONLY_BYTES) {
        stats.skipped++;
        continue;
      }
      const relPath = prefix ? `${prefix}/${name}` : name;
      if (file.size > MAX_LOCAL_FILE_BYTES) {
        deviceLargeFiles.set(relPath, { size: file.size, fileHandle: handle });
        delete workspace.files[relPath];
      } else {
        workspace.files[relPath] = await file.text();
        deviceLargeFiles.delete(relPath);
      }
      stats.imported++;
      if (!stats.first) stats.first = relPath;
      if (file.size > stats.maxBytes) {
        stats.maxBytes = file.size;
        stats.largestName = name;
      }
    }
  }
  return stats;
}

const linkChoiceModal = document.getElementById("link-choice-modal");
const btnLinkChoiceClose = document.getElementById("btn-link-choice-close");
const linkChoiceTarget = document.getElementById("link-choice-target");
const btnLinkFilesPick = document.getElementById("btn-link-files-pick");
const btnLinkFolderPick = document.getElementById("btn-link-folder-pick");
const btnUnlinkPc = document.getElementById("btn-unlink-pc");

updateLinkPcButtonState();

btnLinkPc.addEventListener("click", async () => {
  if (typeof window.showDirectoryPicker !== "function" && typeof window.showOpenFilePicker !== "function") {
    await showDialogModal({
      title: "Not Supported Here",
      message: "Direct PC file/folder linking only works on Desktop Chrome or Edge. On mobile/other browsers, use Upload & Download.",
      confirmText: "OK",
      hideCancel: true
    });
    return;
  }
  const isLinked = Boolean(linkedDirHandle) || linkedFileHandles.size > 0;
  btnUnlinkPc.classList.toggle("hidden", !isLinked);
  if (isLinked) {
    const info = [];
    if (linkedDirHandle) info.push(`folder "${linkedDirHandle.name}"`);
    if (linkedFileHandles.size > 0) info.push(`${linkedFileHandles.size} file(s)`);
    linkChoiceTarget.textContent = `Currently linked to PC ${info.join(" & ")}. Edits save directly to your PC disk.`;
  } else {
    linkChoiceTarget.textContent = selectedFolder
      ? `Link into "${selectedFolder}/" — edits save straight back to your PC disk (up to 200 MB local):`
      : "Link individual files or a whole folder directly to your PC disk (up to 200 MB local):";
  }
  linkChoiceModal.classList.remove("hidden");
});

btnUnlinkPc.addEventListener("click", () => {
  linkedDirHandle = null;
  linkedDirPrefix = "";
  linkedFileHandles.clear();
  updateLinkPcButtonState();
  linkChoiceModal.classList.add("hidden");
  appendConsole("Unlinked PC files/folder.\n", "log-info");
});

btnLinkChoiceClose.addEventListener("click", () => linkChoiceModal.classList.add("hidden"));
linkChoiceModal.addEventListener("click", (e) => {
  if (e.target === linkChoiceModal) linkChoiceModal.classList.add("hidden");
});

btnLinkFilesPick.addEventListener("click", async () => {
  linkChoiceModal.classList.add("hidden");
  if (typeof window.showOpenFilePicker !== "function") {
    appendConsole("Linking individual files is not supported in this browser.\n", "log-stderr");
    return;
  }
  try {
    const handles = await window.showOpenFilePicker({ multiple: true });
    const prefix = selectedFolder ? selectedFolder + "/" : "";
    let imported = 0;
    let skipped = 0;
    let firstPath = null;
    let maxBytes = 0;
    let largestName = null;

    for (const handle of handles) {
      const file = await handle.getFile();
      if (!isAllowedFileName(file.name) || file.size > MAX_DEVICE_ONLY_BYTES) {
        skipped++;
        continue;
      }
      const relPath = prefix + file.name;
      linkedFileHandles.set(relPath, handle);
      if (file.size > MAX_LOCAL_FILE_BYTES) {
        deviceLargeFiles.set(relPath, { size: file.size, fileHandle: handle });
        delete workspace.files[relPath];
      } else {
        workspace.files[relPath] = await file.text();
        deviceLargeFiles.delete(relPath);
      }
      imported++;
      if (!firstPath) firstPath = relPath;
      if (file.size > maxBytes) {
        maxBytes = file.size;
        largestName = file.name;
      }
    }

    if (imported > 0) {
      workspace.needsSync = Boolean(fbDb && currentUser);
      await switchActiveFile(firstPath);
      refreshSaveButtonUI();
      if (fbDb && currentUser) scheduleCloudSave();
    }
    updateLinkPcButtonState();
    appendConsole(
      `Linked ${imported} PC file(s)` +
      (skipped > 0 ? ` (skipped ${skipped} unsupported or >200MB file(s)).\n` : ".\n"),
      "log-info"
    );
    maybeShowLargeFileWarning(maxBytes, largestName);
  } catch (err) {
    if (err.name !== "AbortError") {
      appendConsole(`Link PC files failed: ${err.message}\n`, "log-stderr");
    }
  }
});

btnLinkFolderPick.addEventListener("click", async () => {
  linkChoiceModal.classList.add("hidden");
  if (typeof window.showDirectoryPicker !== "function") {
    appendConsole("Linking folders is not supported in this browser.\n", "log-stderr");
    return;
  }
  try {
    linkedDirHandle = await window.showDirectoryPicker({ mode: "readwrite" });
    linkedDirPrefix = linkedDirHandle.name;
    if (!workspace.folders.includes(linkedDirPrefix)) {
      workspace.folders.push(linkedDirPrefix);
    }
    const stats = await readLinkedDirectoryRecursive(linkedDirHandle, linkedDirPrefix);
    if (stats.imported > 0) {
      workspace.needsSync = Boolean(fbDb && currentUser);
      await switchActiveFile(stats.first);
      refreshSaveButtonUI();
      if (fbDb && currentUser) scheduleCloudSave();
    } else {
      renderFileTree();
    }
    updateLinkPcButtonState();
    appendConsole(
      `Linked PC folder "${linkedDirHandle.name}": loaded ${stats.imported} file(s)` +
      (stats.skipped > 0 ? ` (skipped ${stats.skipped} unsupported or >200MB item(s)).\n` : ".\n"),
      "log-info"
    );
    maybeShowLargeFileWarning(stats.maxBytes, stats.largestName);
  } catch (err) {
    if (err.name !== "AbortError") {
      appendConsole(`Link PC folder failed: ${err.message}\n`, "log-stderr");
    }
  }
});

// Upload choice modal (Files vs Folder)
const uploadChoiceModal = document.getElementById("upload-choice-modal");
const btnUploadChoiceClose = document.getElementById("btn-upload-choice-close");
const uploadChoiceTarget = document.getElementById("upload-choice-target");
const btnUploadFilesPick = document.getElementById("btn-upload-files-pick");
const btnUploadFolderPick = document.getElementById("btn-upload-folder-pick");

btnImportFolder.addEventListener("click", () => {
  uploadChoiceTarget.textContent = selectedFolder
    ? `Upload into "${selectedFolder}/" — pick files (.py, .csv, .txt, .json) or an entire folder:`
    : "Pick individual files (.py, .csv, .txt, .json) or an entire folder:";
  uploadChoiceModal.classList.remove("hidden");
});

btnUploadChoiceClose.addEventListener("click", () => uploadChoiceModal.classList.add("hidden"));
uploadChoiceModal.addEventListener("click", (e) => {
  if (e.target === uploadChoiceModal) uploadChoiceModal.classList.add("hidden");
});

btnUploadFilesPick.addEventListener("click", () => {
  uploadChoiceModal.classList.add("hidden");
  fileInput.click();
});

btnUploadFolderPick.addEventListener("click", () => {
  uploadChoiceModal.classList.add("hidden");
  folderInput.click();
});

// Strict allowed-extension & 5MB size-filtered folder import (rejects duplicate files)
folderInput.addEventListener("change", async (e) => {
  const picked = Array.from(e.target.files || []);
  e.target.value = "";
  if (picked.length === 0) return;

  let imported = 0;
  let skipped = 0;
  const duplicates = [];
  let firstImportedPath = null;
  let maxImportedBytes = 0;
  let largestImportedName = null;

  for (const file of picked) {
    const relPath = (file.webkitRelativePath || file.name).replace(/\\/g, "/");
    const segments = relPath.split("/");
    if (segments.some((seg) => IGNORED_DIRS.has(seg))) {
      skipped++;
      continue;
    }
    if (!isAllowedFileName(file.name)) {
      skipped++;
      continue;
    }
    if (file.size > MAX_DEVICE_ONLY_BYTES) {
      skipped++;
      continue;
    }
    if (workspace.files.hasOwnProperty(relPath) || deviceLargeFiles.has(relPath)) {
      duplicates.push(relPath);
      continue;
    }

    if (file.size > MAX_LOCAL_FILE_BYTES) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      deviceLargeFiles.set(relPath, { size: file.size, bytes });
    } else {
      workspace.files[relPath] = await file.text();
    }
    imported++;
    if (!firstImportedPath) firstImportedPath = relPath;
    if (file.size > maxImportedBytes) {
      maxImportedBytes = file.size;
      largestImportedName = file.name;
    }

    const slashIdx = relPath.lastIndexOf("/");
    if (slashIdx !== -1) {
      const folder = relPath.slice(0, slashIdx);
      if (!workspace.folders.includes(folder)) workspace.folders.push(folder);
    }
  }

  if (imported > 0) {
    workspace.needsSync = Boolean(fbDb && currentUser);
    switchActiveFile(firstImportedPath);
    refreshSaveButtonUI();
    if (fbDb && currentUser) scheduleCloudSave();
  }

  if (duplicates.length > 0) {
    await showDialogModal({
      title: "Can't be done",
      message: `Skipped duplicate item(s) already in workspace: ${duplicates.slice(0, 3).join(", ")}${duplicates.length > 3 ? "…" : ""}`,
      confirmText: "OK",
      danger: true,
      hideCancel: true
    });
  }

  appendConsole(
    `Imported ${imported} file(s)` + (skipped > 0 ? ` (skipped ${skipped} unsupported or >5MB file(s)).\n` : ".\n"),
    "log-info"
  );
  maybeShowLargeFileWarning(maxImportedBytes, largestImportedName);
});

// Quick-key bar for Android / touch devices
document.querySelectorAll(".qkey").forEach((btn) => {
  btn.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    const text = btn.getAttribute("data-insert");
    editor.replaceSelection(text, "end");
    editor.focus();
  });
});

// Mobile tab switching
function switchMobilePane(paneName) {
  mobileTabs.forEach((t) => {
    t.classList.toggle("active", t.dataset.pane === paneName);
  });
  paneEditor.classList.toggle("active", paneName === "editor");
  paneOutput.classList.toggle("active", paneName === "output");

  if (paneName === "output") {
    outputBadge.classList.add("hidden");
  } else {
    editor.refresh();
  }
}

mobileTabs.forEach((tab) => {
  tab.addEventListener("click", () => switchMobilePane(tab.dataset.pane));
});

// Console helpers
function appendConsole(text, className = "log-stdout") {
  const span = document.createElement("span");
  span.className = className;
  span.textContent = text;
  consoleOutput.appendChild(span);
  consoleOutput.scrollTop = consoleOutput.scrollHeight;

  if (!paneOutput.classList.contains("active")) {
    outputBadge.classList.remove("hidden");
  }
}

function clearConsole() {
  consoleOutput.innerHTML = "";
  plotCounter = 0;
  lastPythonError = null;
  if (btnExplainError) btnExplainError.classList.add("hidden");
}

btnClearOutput.addEventListener("click", clearConsole);

// Examples selector
examplesSelect.addEventListener("change", (e) => {
  const key = e.target.value;
  if (key && EXAMPLES[key]) {
    editor.setValue(EXAMPLES[key]);
    switchMobilePane("editor");
  }
  e.target.value = "";
});

// Download / Export Checklist Modal
const exportModal = document.getElementById("export-modal");
const btnExportClose = document.getElementById("btn-export-close");
const exportCountEl = document.getElementById("export-count");
const btnExportToggleAll = document.getElementById("btn-export-toggle-all");
const exportListEl = document.getElementById("export-list");
const btnExportPy = document.getElementById("btn-export-py");
const btnExportZip = document.getElementById("btn-export-zip");

function getSelectedExportPaths() {
  return Array.from(exportListEl.querySelectorAll('input[type="checkbox"]:checked')).map((cb) => cb.value);
}

function updateExportButtons() {
  const selected = getSelectedExportPaths();
  const count = selected.length;
  exportCountEl.textContent = count === 1 ? "1 file selected" : `${count} files selected`;

  const allCount = Object.keys(workspace.files).length;
  btnExportToggleAll.textContent = count === allCount ? "Deselect All" : "Select All";

  btnExportPy.classList.toggle("hidden", count !== 1);
  btnExportPy.disabled = count !== 1;
  btnExportZip.disabled = count === 0;
}

function openExportModal() {
  exportListEl.innerHTML = "";
  const allPaths = Object.keys(workspace.files).sort();

  for (const path of allPaths) {
    const label = document.createElement("label");
    label.className = "export-item";

    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.value = path;
    cb.checked = path === workspace.activePath;
    cb.addEventListener("change", updateExportButtons);

    const text = document.createElement("span");
    text.textContent = path;

    label.appendChild(cb);
    label.appendChild(text);
    exportListEl.appendChild(label);
  }

  updateExportButtons();
  exportModal.classList.remove("hidden");
}

function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

btnSave.addEventListener("click", openExportModal);
btnExportClose.addEventListener("click", () => exportModal.classList.add("hidden"));
exportModal.addEventListener("click", (e) => {
  if (e.target === exportModal) exportModal.classList.add("hidden");
});

btnExportToggleAll.addEventListener("click", () => {
  const boxes = Array.from(exportListEl.querySelectorAll('input[type="checkbox"]'));
  const allChecked = boxes.every((cb) => cb.checked);
  boxes.forEach((cb) => { cb.checked = !allChecked; });
  updateExportButtons();
});

btnExportPy.addEventListener("click", () => {
  const selected = getSelectedExportPaths();
  if (selected.length !== 1) return;
  const path = selected[0];
  const fileName = path.includes("/") ? path.slice(path.lastIndexOf("/") + 1) : path;
  const blob = new Blob([workspace.files[path] || ""], { type: "text/x-python" });
  triggerBlobDownload(blob, fileName);
  exportModal.classList.add("hidden");
});

btnExportZip.addEventListener("click", async () => {
  const selected = getSelectedExportPaths();
  if (selected.length === 0 || typeof JSZip === "undefined") return;
  const zip = new JSZip();
  for (const path of selected) {
    zip.file(path, workspace.files[path] || "");
  }
  const blob = await zip.generateAsync({ type: "blob" });
  const zipName = selected.length === 1
    ? selected[0].replace(/\.py$/i, "").split("/").pop() + ".zip"
    : "mini-PYthon-files.zip";
  triggerBlobDownload(blob, zipName);
  exportModal.classList.add("hidden");
});

// Open / Upload one or more .py / .txt / .csv / .json files (up to 5 MB)
btnOpen.addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", async (e) => {
  const picked = Array.from(e.target.files || []);
  e.target.value = "";
  if (picked.length === 0) return;

  const prefix = selectedFolder ? selectedFolder + "/" : "";
  let imported = 0;
  let firstPath = null;
  let maxBytes = 0;
  let largestName = null;
  const duplicates = [];

  for (const file of picked) {
    if (!isAllowedFileName(file.name)) {
      appendConsole(`Skipped "${file.name}": only .py, .txt, .csv, .json files are allowed.\n`, "log-stderr");
      continue;
    }
    if (file.size > MAX_DEVICE_ONLY_BYTES) {
      appendConsole(`Skipped "${file.name}": file exceeds 200 MB limit.\n`, "log-stderr");
      continue;
    }
    const targetPath = prefix + file.name;
    if (workspace.files.hasOwnProperty(targetPath) || deviceLargeFiles.has(targetPath)) {
      duplicates.push(targetPath);
      continue;
    }
    if (file.size > MAX_LOCAL_FILE_BYTES) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      deviceLargeFiles.set(targetPath, { size: file.size, bytes });
    } else {
      workspace.files[targetPath] = await file.text();
    }
    imported++;
    if (!firstPath) firstPath = targetPath;
    if (file.size > maxBytes) {
      maxBytes = file.size;
      largestName = file.name;
    }
  }

  if (imported > 0) {
    workspace.needsSync = Boolean(fbDb && currentUser);
    switchActiveFile(firstPath);
    refreshSaveButtonUI();
    if (fbDb && currentUser) scheduleCloudSave();
    maybeShowLargeFileWarning(maxBytes, largestName);
  }

  if (duplicates.length > 0) {
    await showDialogModal({
      title: "Can't be done",
      message: `Skipped duplicate file(s): ${duplicates.slice(0, 3).join(", ")}${duplicates.length > 3 ? "…" : ""}`,
      confirmText: "OK",
      danger: true,
      hideCancel: true
    });
  }
});

// ==========================================
// Pyodide Web Worker + Stop + Inline Stdin
// ==========================================
let pyWorker = null;
let pyReady = false;
let isRunning = false;
let workerReqId = 0;
let plotCounter = 0;
const workerCallbacks = new Map();
let pendingStdin = null; // { id, prompt }

function setRunningUI(running) {
  isRunning = running;
  btnRun.classList.toggle("hidden", running);
  btnStop.classList.toggle("hidden", !running);
  btnRun.disabled = running || (!pyReady && !isCloudRunnerActive());
  btnTerminalRun.disabled = !pyReady && !isCloudRunnerActive();
}

function appendPlotImage(dataUrl) {
  plotCounter++;
  const plotIndex = plotCounter;
  const wrap = document.createElement("div");
  wrap.className = "console-plot-wrap";

  const img = document.createElement("img");
  img.src = dataUrl;
  img.alt = `Matplotlib plot ${plotIndex}`;
  img.className = "console-image";

  const dlBtn = document.createElement("button");
  dlBtn.type = "button";
  dlBtn.className = "btn btn-xs btn-ghost console-plot-dl";
  dlBtn.textContent = "⬇ Download PNG";
  dlBtn.addEventListener("click", () => {
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = `graph-${plotIndex}.png`;
    a.click();
  });

  wrap.appendChild(img);
  wrap.appendChild(dlBtn);
  consoleOutput.appendChild(wrap);
  consoleOutput.scrollTop = consoleOutput.scrollHeight;
  if (!paneOutput.classList.contains("active")) {
    outputBadge.classList.remove("hidden");
  }
}

// ==========================================
// Hugging Face Cloud Python Runner Config
// ==========================================
const HF_CONFIG_STORAGE = "mini_python_hf_config";
const btnRunnerMode = document.getElementById("btn-runner-mode");
const hfModal = document.getElementById("hf-modal");
const btnHfClose = document.getElementById("btn-hf-close");
const hfForm = document.getElementById("hf-form");
const hfModeSelect = document.getElementById("hf-mode-select");
const hfUrlInput = document.getElementById("hf-url-input");
const hfTokenInput = document.getElementById("hf-token-input");
const hfTestStatus = document.getElementById("hf-test-status");
const btnHfTest = document.getElementById("btn-hf-test");

let cloudAbortController = null;
let cloudLargeWarned = false;

function loadHfConfig() {
  try {
    const raw = localStorage.getItem(HF_CONFIG_STORAGE);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        mode: parsed.mode === "cloud" ? "cloud" : "local",
        url: typeof parsed.url === "string" ? parsed.url : "",
        token: typeof parsed.token === "string" ? parsed.token : ""
      };
    }
  } catch (_) {}
  return { mode: "local", url: "", token: "" };
}

let hfConfig = loadHfConfig();

function normalizeHfSpaceUrl(raw) {
  const trimmed = (raw || "").trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  const match = trimmed.match(/^https?:\/\/huggingface\.co\/spaces\/([^\/]+)\/([^\/?#]+)/i);
  if (match) {
    const owner = match[1].toLowerCase().replace(/[^a-z0-9-]/g, "-");
    const space = match[2].toLowerCase().replace(/[^a-z0-9-]/g, "-");
    return `https://${owner}-${space}.hf.space`;
  }
  return trimmed;
}

function isCloudRunnerActive() {
  return Boolean(hfConfig.mode === "cloud" && hfConfig.url);
}

function updateRunnerModeUI() {
  if (!btnRunnerMode) return;
  if (isCloudRunnerActive()) {
    btnRunnerMode.textContent = "☁ Cloud";
    btnRunnerMode.classList.add("is-cloud");
    btnRunnerMode.title = `Running on Hugging Face Cloud: ${hfConfig.url} (click to configure)`;
  } else {
    btnRunnerMode.textContent = "⚡ Local";
    btnRunnerMode.classList.remove("is-cloud");
    btnRunnerMode.title = "Running in Browser (Pyodide) — click to switch to Hugging Face Cloud";
  }
  setRunningUI(isRunning);
}

function saveHfConfig() {
  try {
    localStorage.setItem(HF_CONFIG_STORAGE, JSON.stringify(hfConfig));
  } catch (_) {}
  updateRunnerModeUI();
}

function getHfHeaders(includeJson = true) {
  const headers = {};
  if (includeJson) headers["Content-Type"] = "application/json";
  if (hfConfig.token) headers["X-Runner-Token"] = hfConfig.token;
  return headers;
}

if (btnRunnerMode) {
  btnRunnerMode.addEventListener("click", () => {
    hfModeSelect.value = hfConfig.mode;
    hfUrlInput.value = hfConfig.url;
    hfTokenInput.value = hfConfig.token;
    hfTestStatus.classList.add("hidden");
    hfModal.classList.remove("hidden");
  });
}

btnHfClose.addEventListener("click", () => hfModal.classList.add("hidden"));
hfModal.addEventListener("click", (e) => {
  if (e.target === hfModal) hfModal.classList.add("hidden");
});

btnHfTest.addEventListener("click", async () => {
  const normalized = normalizeHfSpaceUrl(hfUrlInput.value);
  hfUrlInput.value = normalized;
  hfTestStatus.classList.remove("hidden");
  if (!normalized) {
    hfTestStatus.style.color = "var(--error)";
    hfTestStatus.textContent = "Please enter your Hugging Face Space URL first.";
    return;
  }
  hfTestStatus.style.color = "var(--text-muted)";
  hfTestStatus.textContent = "Testing connection (Space may take a few seconds to wake up)…";
  btnHfTest.disabled = true;
  try {
    const resp = await fetch(`${normalized}/health`, { method: "GET" });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();
    if (data.authRequired && !hfTokenInput.value.trim()) {
      hfTestStatus.style.color = "var(--warning)";
      hfTestStatus.textContent = `Connected (Python ${data.python || "3"}), but this server requires a Runner Token!`;
    } else {
      hfTestStatus.style.color = "var(--success)";
      const authNote = data.authRequired ? " • Token set" : " • Public";
      hfTestStatus.textContent = `Connected! Python ${data.python || "3"} ready${authNote}`;
    }
  } catch (err) {
    hfTestStatus.style.color = "var(--error)";
    hfTestStatus.textContent = `Connection failed: ${err.message}. Check URL & ensure Space is Running and Public.`;
  } finally {
    btnHfTest.disabled = false;
  }
});

hfForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const mode = hfModeSelect.value === "cloud" ? "cloud" : "local";
  const url = normalizeHfSpaceUrl(hfUrlInput.value);
  const token = hfTokenInput.value.trim();
  if (mode === "cloud" && !url) {
    hfTestStatus.classList.remove("hidden");
    hfTestStatus.style.color = "var(--error)";
    hfTestStatus.textContent = "Enter your Cloud Runner URL to enable Cloud mode.";
    return;
  }
  hfConfig = { mode, url, token };
  cloudLargeWarned = false;
  saveHfConfig();
  hfModal.classList.add("hidden");
  appendConsole(
    isCloudRunnerActive()
      ? `Switched runner to ☁ Hugging Face Cloud (${hfConfig.url}).\n`
      : "Switched runner to ⚡ Local Browser (Pyodide).\n",
    "log-info"
  );
});

async function executeOnCloud(code, dirPath, mode = "run") {
  let stdinText = "";
  if (/\binput\s*\(/.test(code)) {
    const userStdin = await showDialogModal({
      title: "Cloud Program Input (stdin)",
      message: "Your code uses input(). Enter input value(s) below (use \\n between multiple lines):",
      inputDefault: "",
      confirmText: "Run"
    });
    if (userStdin === null) {
      return { type: "cancelled" };
    }
    stdinText = userStdin.replace(/\\n/g, "\n");
    if (stdinText && !stdinText.endsWith("\n")) stdinText += "\n";
  }

  if (deviceLargeFiles.size > 0 && !cloudLargeWarned) {
    cloudLargeWarned = true;
    appendConsole(
      "Note: >5 MB local-only files are not uploaded to Cloud Runner. Switch to ⚡ Local for 100 MB local CSV analysis.\n",
      "log-info"
    );
  }

  cloudAbortController = new AbortController();
  try {
    const resp = await fetch(`${hfConfig.url}/run`, {
      method: "POST",
      headers: getHfHeaders(true),
      body: JSON.stringify({
        code,
        dirPath: dirPath || "",
        files: workspace.files,
        stdin: stdinText,
        mode
      }),
      signal: cloudAbortController.signal
    });

    let data = {};
    try {
      data = await resp.json();
    } catch (_) {}

    if (!resp.ok) {
      throw new Error(data.detail || `Cloud runner HTTP ${resp.status}`);
    }

    if (data.stdout) {
      appendConsole(data.stdout + (data.stdout.endsWith("\n") ? "" : "\n"), "log-stdout");
    }
    if (Array.isArray(data.images)) {
      for (const dataUrl of data.images) {
        appendPlotImage(dataUrl);
      }
    }
    if (data.outputs && Object.keys(data.outputs).length > 0) {
      await ingestWorkerOutputs(data.outputs, {});
    }
    if (data.stderr) {
      appendConsole(data.stderr + (data.stderr.endsWith("\n") ? "" : "\n"), "log-stderr");
    }

    if (data.exitCode !== 0 && data.stderr) {
      lastPythonError = { code, error: data.stderr };
      btnExplainError.classList.remove("hidden");
      return { type: "error", message: data.stderr, alreadyPrinted: true };
    }
    lastPythonError = null;
    btnExplainError.classList.add("hidden");
    return { type: "run-done", elapsed: data.elapsed || "0.00" };
  } catch (err) {
    if (err.name === "AbortError") {
      return { type: "aborted" };
    }
    return { type: "error", message: `Cloud runner error: ${err.message}` };
  } finally {
    cloudAbortController = null;
  }
}

async function installPipOnCloud(pkgs) {
  cloudAbortController = new AbortController();
  try {
    const resp = await fetch(`${hfConfig.url}/pip`, {
      method: "POST",
      headers: getHfHeaders(true),
      body: JSON.stringify({ pkgs }),
      signal: cloudAbortController.signal
    });
    let data = {};
    try {
      data = await resp.json();
    } catch (_) {}
    if (!resp.ok) {
      throw new Error(data.detail || `HTTP ${resp.status}`);
    }
    if (data.ok) {
      appendConsole(`Successfully installed ${pkgs.join(", ")} on Cloud Runner.\n`, "log-info");
    } else {
      appendConsole(`pip install failed: ${data.stderr || data.stdout || "Unknown error"}\n`, "log-stderr");
    }
  } catch (err) {
    if (err.name === "AbortError") {
      appendConsole("pip install cancelled.\n", "log-stderr");
    } else {
      appendConsole(`Cloud pip install error: ${err.message}\n`, "log-stderr");
    }
  } finally {
    cloudAbortController = null;
  }
}

updateRunnerModeUI();

function clearStdinMode() {
  pendingStdin = null;
  terminalForm.classList.remove("stdin-active");
  terminalPromptEl.textContent = ">>>";
  terminalInput.placeholder = "Python code (Shift+Enter newline, Tab complete) or help…";
}

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.addEventListener("message", (event) => {
    const data = event.data;
    if (data && data.type === "stdin-request") {
      pendingStdin = { id: data.id, prompt: data.prompt || "" };
      terminalForm.classList.add("stdin-active");
      terminalPromptEl.textContent = "in>";
      terminalInput.placeholder = data.prompt ? `${data.prompt} (press Enter)` : "Enter input and press Enter…";
      if (window.innerWidth <= 768) {
        switchMobilePane("output");
      }
      terminalInput.focus();
    }
  });
}

function startPythonWorker() {
  if (pyWorker) pyWorker.terminate();
  pyReady = false;
  setRunningUI(false);
  statusPill.classList.remove("status-ready", "status-error");
  statusPill.classList.add("status-loading");
  statusText.textContent = "wait a sec...";

  pyWorker = new Worker("py-worker.js?v=34");
  pyWorker.onmessage = (e) => {
    const msg = e.data;
    if (msg.type === "ready") {
      pyReady = true;
      statusPill.classList.remove("status-loading");
      statusPill.classList.add("status-ready");
      statusText.textContent = "Python Ready";
      setRunningUI(false);
      appendConsole("Python 3 WebAssembly runtime ready. Type Python or 'help' below.\n", "log-info");
      return;
    }
    if (msg.type === "boot-error") {
      statusPill.classList.remove("status-loading");
      statusPill.classList.add("status-error");
      statusText.textContent = "Load Failed";
      appendConsole(`Failed to load Python runtime: ${msg.message}\n`, "log-stderr");
      return;
    }
    if (msg.type === "stdout") {
      appendConsole(msg.text + "\n", "log-stdout");
      return;
    }
    if (msg.type === "stderr") {
      appendConsole(msg.text + "\n", "log-stderr");
      return;
    }
    if (msg.type === "pkg-status") {
      appendConsole(msg.text + "\n", "log-info");
      return;
    }
    if (msg.type === "image") {
      appendPlotImage(msg.dataUrl);
      return;
    }
    if (msg.id && workerCallbacks.has(msg.id)) {
      const cb = workerCallbacks.get(msg.id);
      workerCallbacks.delete(msg.id);
      cb(msg);
    }
  };
}

function sendToWorker(payload) {
  return new Promise((resolve) => {
    const id = ++workerReqId;
    workerCallbacks.set(id, resolve);
    pyWorker.postMessage({ ...payload, id });
  });
}

function stopPythonExecution() {
  if (!isRunning) return;
  if (cloudAbortController) {
    cloudAbortController.abort();
    cloudAbortController = null;
    clearStdinMode();
    setRunningUI(false);
    appendConsole("\nKeyboardInterrupt: Cloud execution stopped by user\n", "log-stderr");
    return;
  }
  if (pendingStdin && navigator.serviceWorker.controller) {
    navigator.serviceWorker.controller.postMessage({
      type: "stdin-response",
      id: pendingStdin.id,
      cancelled: true
    });
  }
  clearStdinMode();
  for (const [, cb] of workerCallbacks) {
    cb({ type: "error", message: "KeyboardInterrupt: Stopped by user" });
  }
  workerCallbacks.clear();
  appendConsole("\nKeyboardInterrupt: Stopped by user (restarting Python…)\n", "log-stderr");
  startPythonWorker();
}

btnStop.addEventListener("click", stopPythonExecution);

document.addEventListener("keydown", (e) => {
  if (e.ctrlKey && e.key.toLowerCase() === "c" && isRunning) {
    const sel = window.getSelection ? window.getSelection().toString() : "";
    if (!sel) {
      e.preventDefault();
      stopPythonExecution();
    }
  }
});

async function runPythonCode() {
  if (isRunning) return;
  const useCloud = isCloudRunnerActive();
  if (!useCloud && !pyReady) return;

  setRunningUI(true);
  clearConsole();
  if (window.innerWidth <= 768) {
    switchMobilePane("output");
  }

  const code = editor.getValue();
  const activeDir = workspace.activePath.includes("/")
    ? workspace.activePath.slice(0, workspace.activePath.lastIndexOf("/"))
    : "";

  if (useCloud) {
    appendConsole("Running on ☁ Hugging Face Cloud…\n", "log-info");
    const res = await executeOnCloud(code, activeDir, "run");
    if (res.type === "run-done") {
      appendConsole(`\n--- Finished on Cloud in ${res.elapsed}s ---\n`, "log-info");
    } else if (res.type === "error" && !res.alreadyPrinted) {
      lastPythonError = { code, error: res.message };
      btnExplainError.classList.remove("hidden");
      appendConsole(`\n${res.message}\n`, "log-stderr");
    }
    clearStdinMode();
    setRunningUI(false);
    return;
  }

  const binaryFiles = await getDeviceBinaryFilesMap();

  const res = await sendToWorker({
    type: "run",
    code,
    dirPath: activeDir,
    files: workspace.files,
    binaryFiles
  });

  if (res.type === "run-done") {
    lastPythonError = null;
    btnExplainError.classList.add("hidden");
    await ingestWorkerOutputs(res.outputs, res.binaryOutputs);
    appendConsole(`\n--- Finished in ${res.elapsed}s ---\n`, "log-info");
  } else if (res.type === "error") {
    lastPythonError = { code, error: res.message };
    btnExplainError.classList.remove("hidden");
    appendConsole(`\n${res.message}\n`, "log-stderr");
  }
  clearStdinMode();
  setRunningUI(false);
}

btnRun.addEventListener("click", runPythonCode);

// ==========================================
// Interactive Terminal (Python REPL + Shell)
// ==========================================
const cmdHistory = [];
let historyIndex = -1;
let terminalCwd = ""; // "" = workspace root

function resolveTermPath(inputPath) {
  const clean = (inputPath || "").replace(/\\/g, "/").trim();
  if (!clean || clean === ".") return terminalCwd;
  if (clean === "/" || clean === "~") return "";
  const baseParts = clean.startsWith("/") ? [] : (terminalCwd ? terminalCwd.split("/") : []);
  for (const seg of clean.split("/")) {
    if (!seg || seg === ".") continue;
    if (seg === "..") {
      baseParts.pop();
    } else {
      baseParts.push(seg);
    }
  }
  return baseParts.join("/");
}

const SHELL_COMMANDS = ["ls", "cd", "pwd", "mkdir", "touch", "mv", "rm", "cat", "grep", "echo", "python", "pip", "clear", "help"];
const PY_KEYWORDS = [
  "False", "None", "True", "and", "as", "assert", "async", "await", "break",
  "class", "continue", "def", "del", "elif", "else", "except", "finally",
  "for", "from", "global", "if", "import", "in", "is", "lambda", "nonlocal",
  "not", "or", "pass", "raise", "return", "try", "while", "with", "yield",
  "print", "len", "range", "input", "int", "str", "float", "list", "dict",
  "set", "tuple", "sum", "min", "max", "sorted", "enumerate", "zip", "open", "type", "dir", "help"
];

function autoResizeTerminalInput() {
  terminalInput.style.height = "auto";
  terminalInput.style.height = Math.min(terminalInput.scrollHeight, 120) + "px";
}

terminalInput.addEventListener("input", autoResizeTerminalInput);

async function handleTerminalTab() {
  const pos = terminalInput.selectionStart;
  const before = terminalInput.value.slice(0, pos);
  const after = terminalInput.value.slice(pos);
  const match = before.match(/([A-Za-z0-9_./-]+)$/);
  const token = match ? match[1] : "";
  const prefixBeforeToken = before.slice(0, before.length - token.length);

  let candidates = [];
  const trimmedBefore = before.trimStart();
  const isFirstWord = !trimmedBefore.includes(" ") && !trimmedBefore.includes("\n");
  const shellArgCmds = /^(cd|ls|cat|mv|rm|python|python3)\s+/i;

  if (shellArgCmds.test(trimmedBefore)) {
    const cwdPrefix = terminalCwd ? terminalCwd + "/" : "";
    const folders = Array.from(getAllFolderSet())
      .filter((f) => f.startsWith(cwdPrefix))
      .map((f) => f.slice(cwdPrefix.length) + "/");
    const files = Object.keys(workspace.files)
      .filter((p) => p.startsWith(cwdPrefix))
      .map((p) => p.slice(cwdPrefix.length));
    candidates = [...new Set([...folders, ...files])];
  } else {
    let pyGlobals = [];
    if (pyReady && !isRunning) {
      const res = await sendToWorker({ type: "globals" });
      pyGlobals = Array.isArray(res.list) ? res.list : [];
    }
    candidates = [...new Set([
      ...(isFirstWord ? SHELL_COMMANDS : []),
      ...PY_KEYWORDS,
      ...pyGlobals
    ])];
  }

  const matches = candidates.filter((c) => c.startsWith(token)).sort();
  if (matches.length === 0) return;

  if (matches.length === 1) {
    terminalInput.value = prefixBeforeToken + matches[0] + after;
    const nextPos = prefixBeforeToken.length + matches[0].length;
    terminalInput.setSelectionRange(nextPos, nextPos);
    autoResizeTerminalInput();
  } else {
    // Find longest common prefix
    let lcp = matches[0];
    for (const m of matches) {
      while (!m.startsWith(lcp) && lcp.length > 0) lcp = lcp.slice(0, -1);
    }
    if (lcp.length > token.length) {
      terminalInput.value = prefixBeforeToken + lcp + after;
      const nextPos = prefixBeforeToken.length + lcp.length;
      terminalInput.setSelectionRange(nextPos, nextPos);
      autoResizeTerminalInput();
    }
    appendConsole(matches.slice(0, 20).join("  ") + (matches.length > 20 ? "  …" : "") + "\n", "log-info");
  }
}

terminalInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    terminalForm.dispatchEvent(new Event("submit", { cancelable: true }));
    return;
  }
  if (e.key === "Tab") {
    e.preventDefault();
    handleTerminalTab();
    return;
  }
  const isSingleLine = !terminalInput.value.includes("\n");
  if (e.key === "ArrowUp" && isSingleLine) {
    if (cmdHistory.length === 0) return;
    e.preventDefault();
    historyIndex = historyIndex === -1 ? cmdHistory.length - 1 : Math.max(0, historyIndex - 1);
    terminalInput.value = cmdHistory[historyIndex];
    autoResizeTerminalInput();
  } else if (e.key === "ArrowDown" && isSingleLine) {
    if (cmdHistory.length === 0 || historyIndex === -1) return;
    e.preventDefault();
    historyIndex++;
    if (historyIndex >= cmdHistory.length) {
      historyIndex = -1;
      terminalInput.value = "";
    } else {
      terminalInput.value = cmdHistory[historyIndex];
    }
    autoResizeTerminalInput();
  }
});

function parseShellArgs(str) {
  const args = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let m;
  while ((m = re.exec(str)) !== null) {
    args.push(m[1] !== undefined ? m[1] : (m[2] !== undefined ? m[2] : m[3]));
  }
  return args;
}

async function runTerminalCommand(rawCmd) {
  const cmd = rawCmd.trim();
  if (!cmd) return;

  cmdHistory.push(cmd);
  historyIndex = -1;
  appendConsole(`>>> ${cmd}\n`, "log-cmd");

  const parts = parseShellArgs(cmd);
  const head = (parts[0] || "").toLowerCase();

  if (head === "clear" || head === "cls") {
    clearConsole();
    return;
  }

  if (head === "help") {
    appendConsole(
      "Terminal commands:\n" +
      "  ls [dir]           List files & folders\n" +
      "  cd <dir>           Change directory (cd .. / cd ~)\n" +
      "  pwd                Print current directory\n" +
      "  mkdir <dir>        Create a new folder\n" +
      "  touch <file.py>    Create a new .py file\n" +
      "  mv <src> <dst>     Rename/move a .py file\n" +
      "  rm <target>        Delete a file or folder\n" +
      "  cat <file>         Print a file's contents\n" +
      "  grep <text>        Search text across .py files\n" +
      "  python <file>      Run a .py file\n" +
      "  pip install <pkg>  Install a Pyodide/pure-Python package\n" +
      "  clear              Clear the console\n" +
      "Or type any Python expression/statement directly (e.g. 2 + 2, x = 5).\n",
      "log-info"
    );
    return;
  }

  if (head === "echo") {
    appendConsole(parts.slice(1).join(" ") + "\n", "log-stdout");
    return;
  }

  if (head === "cd") {
    const target = resolveTermPath(parts[1] || "");
    if (!target || getAllFolderSet().has(target)) {
      terminalCwd = target;
      if (pyReady && !isRunning) {
        pyWorker.postMessage({ type: "chdir", dirPath: terminalCwd, files: workspace.files });
      }
      appendConsole(`/${terminalCwd}\n`, "log-info");
    } else {
      appendConsole(`cd: no such directory: ${parts[1]}\n`, "log-stderr");
    }
    return;
  }

  if (head === "ls") {
    const targetDir = parts[1] ? resolveTermPath(parts[1]) : terminalCwd;
    const prefix = targetDir ? targetDir + "/" : "";
    const folders = Array.from(getAllFolderSet())
      .filter((f) => f.startsWith(prefix) && f !== targetDir && !f.slice(prefix.length).includes("/"))
      .sort()
      .map((f) => f.slice(prefix.length) + "/");
    const files = Object.keys(workspace.files)
      .filter((p) => p.startsWith(prefix) && !p.slice(prefix.length).includes("/"))
      .sort()
      .map((p) => p.slice(prefix.length));
    appendConsole((folders.length || files.length ? [...folders, ...files].join("  ") : "(empty)") + "\n", "log-stdout");
    return;
  }

  if (head === "pwd") {
    appendConsole("/home/pyodide" + (terminalCwd ? "/" + terminalCwd : "") + "\n", "log-stdout");
    return;
  }

  if (head === "mkdir") {
    const rawName = parts[1];
    if (!rawName) {
      appendConsole("Usage: mkdir <folder_name>\n", "log-info");
      return;
    }
    const target = resolveTermPath(rawName);
    if (getAllFolderSet().has(target) || workspace.files.hasOwnProperty(target)) {
      appendConsole(`mkdir: "${target}" already exists.\n`, "log-stderr");
      return;
    }
    workspace.folders.push(target);
    workspace.needsSync = Boolean(fbDb && currentUser);
    persistWorkspaceLocally();
    refreshSaveButtonUI();
    renderFileTree();
    if (fbDb && currentUser) scheduleCloudSave();
    appendConsole(`Created folder ${target}/\n`, "log-info");
    return;
  }

  if (head === "touch") {
    let rawName = parts[1];
    if (!rawName) {
      appendConsole("Usage: touch <file.py>\n", "log-info");
      return;
    }
    if (!rawName.toLowerCase().endsWith(".py")) rawName += ".py";
    const target = resolveTermPath(rawName);
    if (workspace.files.hasOwnProperty(target) || getAllFolderSet().has(target)) {
      appendConsole(`touch: "${target}" already exists.\n`, "log-stderr");
      return;
    }
    workspace.files[target] = `# ${target}\n`;
    workspace.needsSync = Boolean(fbDb && currentUser);
    switchActiveFile(target);
    refreshSaveButtonUI();
    if (fbDb && currentUser) scheduleCloudSave();
    appendConsole(`Created ${target}\n`, "log-info");
    return;
  }

  if (head === "mv") {
    if (parts.length < 3) {
      appendConsole("Usage: mv <source.py> <dest.py | folder/>\n", "log-info");
      return;
    }
    const src = resolveTermPath(parts[1]);
    if (!workspace.files.hasOwnProperty(src)) {
      appendConsole(`mv: "${src}" not found.\n`, "log-stderr");
      return;
    }
    const rawDst = parts[2];
    const resolvedDstDir = resolveTermPath(rawDst.replace(/\/+$/, ""));
    const srcBaseName = src.includes("/") ? src.slice(src.lastIndexOf("/") + 1) : src;
    let dst;
    if (rawDst.endsWith("/") || getAllFolderSet().has(resolvedDstDir)) {
      dst = resolvedDstDir ? `${resolvedDstDir}/${srcBaseName}` : srcBaseName;
    } else {
      let dstFile = rawDst;
      if (!dstFile.toLowerCase().endsWith(".py")) dstFile += ".py";
      dst = resolveTermPath(dstFile);
    }
    if (workspace.files.hasOwnProperty(dst)) {
      appendConsole(`mv: "${dst}" already exists.\n`, "log-stderr");
      return;
    }
    workspace.files[dst] = workspace.files[src];
    delete workspace.files[src];
    if (workspace.activePath === src) workspace.activePath = dst;
    workspace.needsSync = Boolean(fbDb && currentUser);
    switchActiveFile(workspace.activePath);
    refreshSaveButtonUI();
    if (fbDb && currentUser) scheduleCloudSave();
    appendConsole(`Moved ${src} -> ${dst}\n`, "log-info");
    return;
  }

  if (head === "rm") {
    const force = parts[1] === "-f";
    const rawTarget = force ? parts[2] : parts[1];
    if (!rawTarget) {
      appendConsole("Usage: rm [-f] <file_or_folder>\n", "log-info");
      return;
    }
    const target = resolveTermPath(rawTarget);
    if (workspace.files.hasOwnProperty(target)) {
      if (Object.keys(workspace.files).length <= 1) {
        appendConsole("rm: cannot delete the last remaining file.\n", "log-stderr");
        return;
      }
      if (!force) {
        const ok = await showDialogModal({
          title: "Delete File",
          message: `Are you sure you want to delete "${target}"?`,
          confirmText: "Delete",
          danger: true
        });
        if (!ok) return;
      }
      delete workspace.files[target];
      if (workspace.activePath === target) {
        workspace.activePath = Object.keys(workspace.files)[0];
        activeFilePathEl.textContent = workspace.activePath;
        setEditorValueSilently(workspace.files[workspace.activePath]);
      }
      workspace.needsSync = Boolean(fbDb && currentUser);
      persistWorkspaceLocally();
      refreshSaveButtonUI();
      renderFileTree();
      if (fbDb && currentUser) scheduleCloudSave();
      appendConsole(`Removed ${target}\n`, "log-info");
    } else if (getAllFolderSet().has(target)) {
      if (!force) {
        const ok = await showDialogModal({
          title: "Delete Folder",
          message: `Are you sure you want to delete folder "${target}" and all .py files inside it?`,
          confirmText: "Delete",
          danger: true
        });
        if (!ok) return;
      }
      workspace.folders = workspace.folders.filter((f) => f !== target && !f.startsWith(target + "/"));
      for (const p of Object.keys(workspace.files)) {
        if (p.startsWith(target + "/")) delete workspace.files[p];
      }
      for (const p of Array.from(deviceLargeFiles.keys())) {
        if (p.startsWith(target + "/")) deviceLargeFiles.delete(p);
      }
      for (const p of Array.from(linkedFileHandles.keys())) {
        if (p.startsWith(target + "/")) linkedFileHandles.delete(p);
      }
      if (linkedDirHandle && (target === linkedDirPrefix || linkedDirPrefix.startsWith(target + "/"))) {
        linkedDirHandle = null;
        linkedDirPrefix = "";
      }
      updateLinkPcButtonState();
      if (Object.keys(workspace.files).length === 0) workspace.files["main.py"] = EXAMPLES.hello;
      if (!workspace.files[workspace.activePath]) {
        workspace.activePath = Object.keys(workspace.files)[0];
        activeFilePathEl.textContent = workspace.activePath;
        setEditorValueSilently(workspace.files[workspace.activePath]);
      }
      workspace.needsSync = Boolean(fbDb && currentUser);
      persistWorkspaceLocally();
      refreshSaveButtonUI();
      renderFileTree();
      if (fbDb && currentUser) scheduleCloudSave();
      appendConsole(`Removed folder ${target}/\n`, "log-info");
    } else {
      appendConsole(`rm: "${target}" not found.\n`, "log-stderr");
    }
    return;
  }

  if (head === "grep") {
    const query = parts.slice(1).join(" ");
    if (!query) {
      appendConsole("Usage: grep <search_text>\n", "log-info");
      return;
    }
    let matches = 0;
    for (const [fPath, content] of Object.entries(workspace.files)) {
      content.split("\n").forEach((line, idx) => {
        if (line.includes(query)) {
          appendConsole(`${fPath}:${idx + 1}: ${line}\n`, "log-stdout");
          matches++;
        }
      });
    }
    if (matches === 0) appendConsole("No matches found.\n", "log-info");
    return;
  }

  if (head === "cat") {
    const target = resolveTermPath(parts.slice(1).join(" "));
    if (!target || !workspace.files.hasOwnProperty(target)) {
      appendConsole(`cat: "${target || ""}" not found in workspace.\n`, "log-stderr");
    } else {
      appendConsole(workspace.files[target] + (workspace.files[target].endsWith("\n") ? "" : "\n"), "log-stdout");
    }
    return;
  }

  const useCloud = isCloudRunnerActive();
  if (!useCloud && !pyReady) {
    appendConsole("Python is still loading, please wait a sec...\n", "log-info");
    return;
  }

  if (head === "python" || head === "python3") {
    const target = parts.slice(1).join(" ") ? resolveTermPath(parts.slice(1).join(" ")) : workspace.activePath;
    if (!workspace.files.hasOwnProperty(target)) {
      appendConsole(`python: file "${target}" not found.\n`, "log-stderr");
      return;
    }
    setRunningUI(true);
    const targetDir = target.includes("/") ? target.slice(0, target.lastIndexOf("/")) : "";
    if (useCloud) {
      const res = await executeOnCloud(workspace.files[target], targetDir, "run");
      if (res.type === "error" && !res.alreadyPrinted) {
        appendConsole(`${res.message}\n`, "log-stderr");
      }
      clearStdinMode();
      setRunningUI(false);
      return;
    }
    const binaryFiles = await getDeviceBinaryFilesMap();
    const res = await sendToWorker({
      type: "run",
      code: workspace.files[target],
      dirPath: targetDir,
      files: workspace.files,
      binaryFiles
    });
    if (res.type === "run-done") {
      await ingestWorkerOutputs(res.outputs, res.binaryOutputs);
    } else if (res.type === "error") {
      appendConsole(`${res.message}\n`, "log-stderr");
    }
    clearStdinMode();
    setRunningUI(false);
    return;
  }

  if (head === "pip" && parts[1] && parts[1].toLowerCase() === "install") {
    const pkgs = parts.slice(2);
    if (pkgs.length === 0) {
      appendConsole("Usage: pip install <package_name>\n", "log-info");
      return;
    }
    setRunningUI(true);
    appendConsole(`Installing ${pkgs.join(", ")}…\n`, "log-info");
    if (useCloud) {
      await installPipOnCloud(pkgs);
      setRunningUI(false);
      return;
    }
    const res = await sendToWorker({ type: "pip", pkgs });
    if (res.type === "pip-done") {
      appendConsole(`Successfully installed ${pkgs.join(", ")}.\n`, "log-info");
    } else if (res.type === "error") {
      appendConsole(`pip install failed: ${res.message}\n`, "log-stderr");
    }
    setRunningUI(false);
    return;
  }

  // Otherwise execute as interactive Python REPL expression/statement
  setRunningUI(true);
  if (useCloud) {
    const res = await executeOnCloud(cmd, terminalCwd, "repl");
    if (res.type === "error" && !res.alreadyPrinted) {
      lastPythonError = { code: cmd, error: res.message };
      btnExplainError.classList.remove("hidden");
      appendConsole(`${res.message}\n`, "log-stderr");
    }
    clearStdinMode();
    setRunningUI(false);
    return;
  }
  const binaryFiles = await getDeviceBinaryFilesMap();
  const res = await sendToWorker({ type: "repl", code: cmd, files: workspace.files, binaryFiles });
  if (res.type === "repl-done") {
    if (res.result !== null && res.result !== undefined) {
      appendConsole(res.result + "\n", "log-stdout");
    }
    await ingestWorkerOutputs(res.outputs, res.binaryOutputs);
  } else if (res.type === "error") {
    lastPythonError = { code: cmd, error: res.message };
    btnExplainError.classList.remove("hidden");
    appendConsole(`${res.message}\n`, "log-stderr");
  }
  clearStdinMode();
  setRunningUI(false);
}

terminalForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const val = terminalInput.value;
  terminalInput.value = "";
  autoResizeTerminalInput();

  if (pendingStdin) {
    const { id, prompt } = pendingStdin;
    appendConsole((prompt ? prompt + " " : "") + val + "\n", "log-input-echo");
    clearStdinMode();
    if (navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage({ type: "stdin-response", id, value: val });
    }
    return;
  }

  await runTerminalCommand(val);
  terminalInput.focus();
});

// ==========================================
// Cloud Sync (Firebase Auth + Firestore)
// ==========================================
const btnAuth = document.getElementById("btn-auth");
const authModal = document.getElementById("auth-modal");
const btnAuthClose = document.getElementById("btn-auth-close");
const authUserInfo = document.getElementById("auth-user-info");
const authError = document.getElementById("auth-error");
const btnAuthLogout = document.getElementById("btn-auth-logout");
const oauthSection = document.getElementById("oauth-section");
const btnGoogleLogin = document.getElementById("btn-google-login");
const btnGithubLogin = document.getElementById("btn-github-login");

let fbAuth = null;
let fbDb = null;
let currentUser = null;
let cloudSaveTimer = null;
let unsubscribeDoc = null;

const isFirebaseConfigured =
  typeof firebase !== "undefined" &&
  FIREBASE_CONFIG.apiKey &&
  FIREBASE_CONFIG.apiKey !== "YOUR_API_KEY";

if (isFirebaseConfigured) {
  firebase.initializeApp(FIREBASE_CONFIG);
  fbAuth = firebase.auth();
  fbDb = firebase.firestore();

  fbAuth.onAuthStateChanged((user) => {
    currentUser = user;
    if (unsubscribeDoc) {
      unsubscribeDoc();
      unsubscribeDoc = null;
    }

    if (user) {
      btnAuth.textContent = workspace.needsSync ? "Unsaved" : "Synced ✓";
      btnAuth.classList.add("btn-synced");
      btnAuthLogout.classList.remove("hidden");
      oauthSection.classList.add("hidden");
      authUserInfo.textContent = `Signed in as ${user.email || user.displayName || "User"}`;
      authUserInfo.classList.remove("hidden");
      authModal.classList.add("hidden");

      const docRef = fbDb.collection("scripts").doc(user.uid);
      unsubscribeDoc = docRef.onSnapshot(async (snap) => {
        await idbHydrationPromise;
        if (workspace.needsSync) {
          saveToCloudNow();
          return;
        }
        if (snap.exists) {
          const data = snap.data();
          const remoteLargeMeta = (data.largeFileMeta && typeof data.largeFileMeta === "object")
            ? data.largeFileMeta
            : {};
          const incomingDeviceMeta = (data.deviceOnlyMeta && typeof data.deviceOnlyMeta === "object")
            ? data.deviceOnlyMeta
            : {};
          const nextRemoteOnly = {};
          for (const [dPath, dMeta] of Object.entries(incomingDeviceMeta)) {
            if (!deviceLargeFiles.has(dPath) && !workspace.files.hasOwnProperty(dPath)) {
              nextRemoteOnly[dPath] = dMeta;
            }
          }
          remoteDeviceOnlyMeta = nextRemoteOnly;
          if (data.files && typeof data.files === "object" && Object.keys(data.files).length > 0) {
            const mergedFiles = { ...data.files };
            // Preserve local large files still in remoteLargeMeta (matching hash) or never synced yet
            for (const [lPath, lContent] of Object.entries(workspace.files)) {
              if (new Blob([lContent]).size > MAX_FILE_BYTES && !mergedFiles.hasOwnProperty(lPath)) {
                const isInRemote = Object.prototype.hasOwnProperty.call(remoteLargeMeta, lPath);
                const wasSyncedBefore = Object.prototype.hasOwnProperty.call(lastRemoteLargeMeta, lPath);
                const localHash = syncedLargeHashes.get(lPath);
                if (!wasSyncedBefore || (isInRemote && (!localHash || localHash === remoteLargeMeta[lPath].hash))) {
                  mergedFiles[lPath] = lContent;
                }
              }
            }

            // Download any large files missing locally or with a newer hash
            const hasMissingOrUpdated = Object.entries(remoteLargeMeta).some(([path, meta]) => {
              return !mergedFiles.hasOwnProperty(path) || syncedLargeHashes.get(path) !== meta.hash;
            });
            if (hasMissingOrUpdated) {
              btnAuth.textContent = "Syncing data…";
              try {
                const downloaded = await downloadMissingLargeFiles(user.uid, remoteLargeMeta);
                Object.assign(mergedFiles, downloaded);
              } catch (err) {
                if (err && err.code === "permission-denied") {
                  if (!largeSyncRuleWarned) {
                    largeSyncRuleWarned = true;
                    appendConsole(
                      "Large file cloud sync blocked by Firestore rules. Publish the updated 'largeFiles' rule in Firebase Console to sync >200 KB files.\n",
                      "log-info"
                    );
                  }
                } else {
                  appendConsole(`Failed to download large file(s): ${err.message}\n`, "log-stderr");
                }
              }
            }

            lastRemoteLargeMeta = remoteLargeMeta;
            const remoteStr = JSON.stringify({ files: mergedFiles, folders: data.folders || [] });
            const localStr = JSON.stringify({ files: workspace.files, folders: workspace.folders });
            if (remoteStr !== localStr) {
              workspace.files = mergedFiles;
              workspace.folders = Array.isArray(data.folders) ? data.folders : [];
              if (!workspace.files[workspace.activePath]) {
                workspace.activePath = data.activePath && workspace.files[data.activePath]
                  ? data.activePath
                  : Object.keys(workspace.files)[0];
              }
              workspace.needsSync = false;
              persistWorkspaceLocally();
              activeFilePathEl.textContent = workspace.activePath;
              setEditorValueSilently(workspace.files[workspace.activePath] || "");
              renderFileTree();
              refreshSaveButtonUI();
            } else {
              renderFileTree();
            }
            btnAuth.textContent = "Synced ✓";
          } else if (typeof data.code === "string") {
            // Backward compatibility with single-file cloud docs
            if (data.code !== workspace.files["main.py"]) {
              workspace.files["main.py"] = data.code;
              workspace.activePath = "main.py";
              workspace.needsSync = false;
              persistWorkspaceLocally();
              activeFilePathEl.textContent = "main.py";
              setEditorValueSilently(data.code);
              renderFileTree();
              refreshSaveButtonUI();
            }
          }
        } else {
          saveToCloudNow();
        }
      });
    } else {
      btnAuth.textContent = "Sign In";
      btnAuth.classList.remove("btn-synced");
      btnAuthLogout.classList.add("hidden");
      oauthSection.classList.remove("hidden");
      authUserInfo.classList.add("hidden");
      syncedLargeHashes.clear();
      lastRemoteLargeMeta = {};
      remoteDeviceOnlyMeta = {};
      refreshSaveButtonUI();
    }
  });
}

// ==========================================
// Large File Cloud Sync (Gzip + Chunked Firestore)
// ==========================================
const syncedLargeHashes = new Map();
let lastRemoteLargeMeta = {};
let largeSyncRuleWarned = false;
let largeCapWarned = false;

async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(text);
  if (typeof crypto !== "undefined" && crypto.subtle && typeof crypto.subtle.digest === "function") {
    const hashBuf = await crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(hashBuf))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  // Deterministic fallback hash when crypto.subtle is unavailable
  let h1 = 0xdeadbeef ^ bytes.length;
  let h2 = 0x41c6ce57 ^ bytes.length;
  for (let i = 0; i < bytes.length; i++) {
    const ch = bytes[i];
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0") + bytes.length.toString(16);
}

function uint8ToBase64(bytes) {
  const sliceSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += sliceSize) {
    const sub = bytes.subarray(i, i + sliceSize);
    binary += String.fromCharCode.apply(null, sub);
  }
  return btoa(binary);
}

function base64ToUint8(b64) {
  const binary = atob(b64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  const sliceSize = 0x8000;
  for (let i = 0; i < len; i += sliceSize) {
    const end = Math.min(i + sliceSize, len);
    for (let j = i; j < end; j++) {
      bytes[j] = binary.charCodeAt(j);
    }
  }
  return bytes;
}

async function compressTextForCloud(text) {
  if (typeof CompressionStream !== "undefined") {
    const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"));
    const buf = await new Response(stream).arrayBuffer();
    return { payload: uint8ToBase64(new Uint8Array(buf)), compressed: true };
  }
  return { payload: text, compressed: false };
}

async function decompressTextFromCloud(payload, compressed) {
  if (compressed && typeof DecompressionStream !== "undefined") {
    const bytes = base64ToUint8(payload);
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
    return await new Response(stream).text();
  }
  return payload;
}

async function syncLargeFilesUp(uid, largeEntries) {
  const colRef = fbDb.collection("scripts").doc(uid).collection("largeFiles");
  const nextMeta = {};
  const referencedIds = new Set();

  for (const [path, content, byteSize] of largeEntries) {
    const hash = await sha256Hex(content);
    const prev = lastRemoteLargeMeta[path];
    if (prev && prev.hash === hash && prev.id && typeof prev.chunks === "number") {
      nextMeta[path] = prev;
      referencedIds.add(prev.id);
      syncedLargeHashes.set(path, hash);
      continue;
    }

    const { payload, compressed } = await compressTextForCloud(content);
    const chunks = [];
    for (let i = 0; i < payload.length; i += CHUNK_CHAR_SIZE) {
      chunks.push(payload.slice(i, i + CHUNK_CHAR_SIZE));
    }
    const fileId = hash.slice(0, 20);
    await Promise.all(
      chunks.map((chunk, i) =>
        colRef.doc(`${fileId}_${i}`).set({ data: chunk, index: i, path })
      )
    );

    nextMeta[path] = {
      id: fileId,
      hash,
      chunks: chunks.length,
      compressed,
      size: byteSize
    };
    referencedIds.add(fileId);
    syncedLargeHashes.set(path, hash);
  }

  // Best-effort cleanup of orphaned chunks from removed/replaced large files
  for (const oldMeta of Object.values(lastRemoteLargeMeta)) {
    if (oldMeta && oldMeta.id && !referencedIds.has(oldMeta.id)) {
      const count = typeof oldMeta.chunks === "number" ? oldMeta.chunks : 0;
      for (let i = 0; i < count; i++) {
        colRef.doc(`${oldMeta.id}_${i}`).delete().catch(() => {});
      }
    }
  }

  return nextMeta;
}

async function downloadMissingLargeFiles(uid, remoteMeta) {
  const colRef = fbDb.collection("scripts").doc(uid).collection("largeFiles");
  const downloaded = {};

  for (const [path, meta] of Object.entries(remoteMeta)) {
    if (!meta || !meta.id || typeof meta.chunks !== "number") continue;
    const needsDownload = !workspace.files.hasOwnProperty(path) || syncedLargeHashes.get(path) !== meta.hash;
    if (!needsDownload) continue;

    const chunkPromises = [];
    for (let i = 0; i < meta.chunks; i++) {
      chunkPromises.push(colRef.doc(`${meta.id}_${i}`).get());
    }
    const snaps = await Promise.all(chunkPromises);
    let joined = "";
    let missingChunk = false;
    for (const s of snaps) {
      if (!s.exists || typeof s.data().data !== "string") {
        missingChunk = true;
        break;
      }
      joined += s.data().data;
    }
    if (missingChunk) continue;

    const text = await decompressTextFromCloud(joined, Boolean(meta.compressed));
    downloaded[path] = text;
    syncedLargeHashes.set(path, meta.hash);
  }

  return downloaded;
}

function getCloudSyncableFiles() {
  const out = {};
  let total = 0;
  for (const [path, content] of Object.entries(workspace.files)) {
    const size = new Blob([content]).size;
    if (size <= MAX_FILE_BYTES && total + size <= MAX_WORKSPACE_BYTES) {
      out[path] = content;
      total += size;
    }
  }
  return out;
}

function getLargeCloudEntries() {
  const entries = [];
  let totalRaw = 0;
  let skippedAny = false;
  for (const [path, content] of Object.entries(workspace.files)) {
    const size = new Blob([content]).size;
    if (size > MAX_FILE_BYTES && size <= MAX_LOCAL_FILE_BYTES) {
      if (totalRaw + size <= MAX_CLOUD_LARGE_TOTAL_BYTES) {
        entries.push([path, content, size]);
        totalRaw += size;
      } else {
        skippedAny = true;
      }
    }
  }
  return { entries, skippedAny };
}

async function saveToCloudNow() {
  await idbHydrationPromise;
  persistWorkspaceLocally();
  if (!fbDb || !currentUser) {
    workspace.needsSync = false;
    persistWorkspaceLocally();
    refreshSaveButtonUI();
    return;
  }
  if (!navigator.onLine) {
    btnAuth.textContent = "Offline";
    workspace.needsSync = true;
    persistWorkspaceLocally();
    refreshSaveButtonUI();
    return;
  }

  const syncFiles = getCloudSyncableFiles();
  const { entries: largeEntries, skippedAny } = getLargeCloudEntries();
  if (skippedAny && !largeCapWarned) {
    largeCapWarned = true;
    appendConsole("Some large files were kept local-only (10 MB cloud cap reached).\n", "log-info");
  }

  btnAuth.textContent = "Saving…";
  let largeFileMeta = lastRemoteLargeMeta;
  try {
    largeFileMeta = await syncLargeFilesUp(currentUser.uid, largeEntries);
  } catch (err) {
    if (err && err.code === "permission-denied") {
      if (!largeSyncRuleWarned) {
        largeSyncRuleWarned = true;
        appendConsole(
          "Large file cloud sync blocked by Firestore rules. Publish the updated 'largeFiles' rule in Firebase Console to sync >200 KB files.\n",
          "log-info"
        );
      }
    } else {
      appendConsole(`Large file sync failed (small .py files still saved): ${err.message}\n`, "log-stderr");
    }
  }

  try {
    await fbDb.collection("scripts").doc(currentUser.uid).set({
      activePath: syncFiles[workspace.activePath] ? workspace.activePath : Object.keys(syncFiles)[0] || "main.py",
      folders: workspace.folders,
      files: syncFiles,
      largeFileMeta,
      deviceOnlyMeta: getLocalDeviceOnlyMeta(),
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    lastRemoteLargeMeta = largeFileMeta;
    workspace.needsSync = false;
    persistWorkspaceLocally();
    btnAuth.textContent = "Synced ✓";
    refreshSaveButtonUI();
  } catch (err) {
    workspace.needsSync = true;
    persistWorkspaceLocally();
    btnAuth.textContent = "Local Save";
    refreshSaveButtonUI();
  }
}

function scheduleCloudSave() {
  if (!fbDb || !currentUser) return;
  btnAuth.textContent = "Saving…";
  clearTimeout(cloudSaveTimer);
  cloudSaveTimer = setTimeout(saveToCloudNow, 800);
}

btnManualSave.addEventListener("click", () => {
  clearTimeout(cloudSaveTimer);
  saveToCloudNow();
});

window.addEventListener("online", () => {
  if (fbDb && currentUser && workspace.needsSync) {
    saveToCloudNow();
  }
});

window.addEventListener("offline", () => {
  if (fbDb && currentUser) {
    btnAuth.textContent = "Offline";
    refreshSaveButtonUI();
  }
});

btnAuth.addEventListener("click", () => {
  authError.classList.add("hidden");
  authModal.classList.remove("hidden");
});

btnAuthClose.addEventListener("click", () => {
  authModal.classList.add("hidden");
});

authModal.addEventListener("click", (e) => {
  if (e.target === authModal) authModal.classList.add("hidden");
});

btnAuthLogout.addEventListener("click", async () => {
  if (fbAuth) {
    await fbAuth.signOut();
    authModal.classList.add("hidden");
  }
});

async function signInWithProvider(provider) {
  authError.classList.add("hidden");
  if (!isFirebaseConfigured) {
    authError.textContent = "Firebase is not configured yet. Paste your FIREBASE_CONFIG in app.js.";
    authError.classList.remove("hidden");
    return;
  }
  try {
    await fbAuth.signInWithPopup(provider);
  } catch (err) {
    if (err.code === "auth/popup-blocked") {
      await fbAuth.signInWithRedirect(provider);
    } else {
      authError.textContent = err.message;
      authError.classList.remove("hidden");
    }
  }
}

btnGoogleLogin.addEventListener("click", () => {
  signInWithProvider(new firebase.auth.GoogleAuthProvider());
});

btnGithubLogin.addEventListener("click", () => {
  signInWithProvider(new firebase.auth.GithubAuthProvider());
});

// ==========================================
// Gemini AI Tutor (Line-Numbered + Multi-Turn)
// ==========================================
const GEMINI_KEY_STORAGE = "mini_python_gemini_key";
const geminiModal = document.getElementById("gemini-modal");
const btnGeminiClose = document.getElementById("btn-gemini-close");
const geminiForm = document.getElementById("gemini-form");
const geminiKeyInput = document.getElementById("gemini-key-input");
const btnGeminiClear = document.getElementById("btn-gemini-clear");

const aiChatModal = document.getElementById("ai-chat-modal");
const btnAiChatClose = document.getElementById("btn-ai-chat-close");
const btnAiClearChat = document.getElementById("btn-ai-clear-chat");
const btnAiOpenKey = document.getElementById("btn-ai-open-key");
const aiChatMessages = document.getElementById("ai-chat-messages");
const aiChatForm = document.getElementById("ai-chat-form");
const aiChatInput = document.getElementById("ai-chat-input");
const btnAiChatSend = document.getElementById("btn-ai-chat-send");

let lastPythonError = null;
let geminiChatHistory = [];

function formatCodeWithLineNumbers(code) {
  return (code || "")
    .split("\n")
    .map((line, i) => `${i + 1}: ${line}`)
    .join("\n")
    .slice(0, 3500);
}

function appendAiChatBubble(role, text) {
  const div = document.createElement("div");
  div.className = "ai-msg " + (role === "user" ? "ai-msg-user" : "ai-msg-model");
  div.textContent = text;
  aiChatMessages.appendChild(div);
  aiChatMessages.scrollTop = aiChatMessages.scrollHeight;
  return div;
}

function openGeminiModal() {
  geminiKeyInput.value = localStorage.getItem(GEMINI_KEY_STORAGE) || "";
  geminiModal.classList.remove("hidden");
  setTimeout(() => geminiKeyInput.focus(), 20);
}

function openAiChatModal() {
  if (!localStorage.getItem(GEMINI_KEY_STORAGE)) {
    openGeminiModal();
    return;
  }
  if (geminiChatHistory.length === 0 && aiChatMessages.children.length === 0) {
    appendAiChatBubble("model", "Hi! Ask me anything about your Python code, or click ✨ Explain Error after an error.");
  }
  aiChatModal.classList.remove("hidden");
  setTimeout(() => aiChatInput.focus(), 20);
}

btnAiKey.addEventListener("click", openAiChatModal);
btnAiOpenKey.addEventListener("click", openGeminiModal);
btnGeminiClose.addEventListener("click", () => geminiModal.classList.add("hidden"));
btnAiChatClose.addEventListener("click", () => aiChatModal.classList.add("hidden"));
geminiModal.addEventListener("click", (e) => {
  if (e.target === geminiModal) geminiModal.classList.add("hidden");
});
aiChatModal.addEventListener("click", (e) => {
  if (e.target === aiChatModal) aiChatModal.classList.add("hidden");
});

btnAiClearChat.addEventListener("click", () => {
  geminiChatHistory = [];
  aiChatMessages.innerHTML = "";
  appendAiChatBubble("model", "Chat cleared! Ask a new question about your code.");
});

geminiForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const key = geminiKeyInput.value.trim();
  if (key) {
    localStorage.setItem(GEMINI_KEY_STORAGE, key);
    appendConsole("Gemini API key saved locally.\n", "log-info");
  }
  geminiModal.classList.add("hidden");
  if (key && lastPythonError) {
    explainLastError();
  }
});

btnGeminiClear.addEventListener("click", () => {
  localStorage.removeItem(GEMINI_KEY_STORAGE);
  geminiKeyInput.value = "";
  geminiModal.classList.add("hidden");
  appendConsole("Gemini API key cleared.\n", "log-info");
});

async function sendGeminiTurn(userText, displayText = null) {
  const apiKey = localStorage.getItem(GEMINI_KEY_STORAGE);
  if (!apiKey) {
    openGeminiModal();
    return;
  }

  aiChatModal.classList.remove("hidden");
  appendAiChatBubble("user", displayText || userText);
  const thinkingBubble = appendAiChatBubble("model", "Thinking…");

  geminiChatHistory.push({ role: "user", parts: [{ text: userText }] });
  btnAiChatSend.disabled = true;
  btnExplainError.disabled = true;

  try {
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{
              text: "You are a concise, helpful Python tutor for an IITM BS student. Always point out the exact line number(s) where an error or bug occurs, explain why it happened simply, and show the exact fixed line(s)."
            }]
          },
          contents: geminiChatHistory,
          generationConfig: {
            maxOutputTokens: 1500,
            temperature: 0.3
          }
        })
      }
    );
    const data = await resp.json();
    if (!resp.ok) {
      throw new Error(data.error?.message || `HTTP ${resp.status}`);
    }
    const candidate = data.candidates?.[0];
    const parts = candidate?.content?.parts || [];
    let reply = parts.map((p) => p.text || "").join("").trim() || "No response returned.";
    if (candidate?.finishReason === "MAX_TOKENS") {
      reply += "\n\n(Cut off at token limit — send 'continue' for the rest.)";
    }
    geminiChatHistory.push({ role: "model", parts: [{ text: reply }] });
    thinkingBubble.textContent = reply;
    aiChatMessages.scrollTop = aiChatMessages.scrollHeight;
  } catch (err) {
    geminiChatHistory.pop();
    thinkingBubble.textContent = `Gemini error: ${err.message}`;
  } finally {
    btnAiChatSend.disabled = false;
    btnExplainError.disabled = false;
    aiChatInput.focus();
  }
}

async function explainLastError() {
  if (!lastPythonError) return;
  if (!localStorage.getItem(GEMINI_KEY_STORAGE)) {
    openGeminiModal();
    return;
  }
  geminiChatHistory = [];
  aiChatMessages.innerHTML = "";
  const numbered = formatCodeWithLineNumbers(lastPythonError.code);
  const prompt =
    `Explain this Python error. State the exact line number(s) where the problem is and show the fixed line(s).\n\n` +
    `File: ${workspace.activePath}\nCode (with line numbers):\n\`\`\`python\n${numbered}\n\`\`\`\n\n` +
    `Error:\n${lastPythonError.error.slice(0, 1500)}`;

  await sendGeminiTurn(prompt, `Explain error in ${workspace.activePath}`);
}

aiChatForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const q = aiChatInput.value.trim();
  if (!q) return;
  aiChatInput.value = "";
  // Include current line-numbered code if starting a fresh general chat
  const textToSend = geminiChatHistory.length === 0
    ? `Current file (${workspace.activePath}):\n\`\`\`python\n${formatCodeWithLineNumbers(editor.getValue())}\n\`\`\`\n\nQuestion: ${q}`
    : q;
  await sendGeminiTurn(textToSend, q);
});

btnExplainError.addEventListener("click", explainLastError);

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}

startPythonWorker();
