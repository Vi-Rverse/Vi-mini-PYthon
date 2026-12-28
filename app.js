const LEGACY_STORAGE_KEY = "pypocket_saved_code";
const WORKSPACE_KEY = "mini_python_workspace_v1";
const MAX_FILE_BYTES = 200 * 1024; // 200 KB max per .py file
const MAX_WORKSPACE_BYTES = 800 * 1024; // 800 KB total cloud workspace limit
const IGNORED_DIRS = new Set(["node_modules", ".git", "__pycache__", ".venv", "venv", ".idea", ".vscode"]);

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
const btnClearOutput = document.getElementById("btn-clear-output");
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
const btnTerminalRun = document.getElementById("btn-terminal-run");

// Sidebar Elements
const btnToggleSidebar = document.getElementById("btn-toggle-sidebar");
const fileSidebar = document.getElementById("file-sidebar");
const fileTreeEl = document.getElementById("file-tree");
const btnNewFile = document.getElementById("btn-new-file");
const btnNewFolder = document.getElementById("btn-new-folder");
const btnImportFolder = document.getElementById("btn-import-folder");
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

function persistWorkspaceLocally() {
  localStorage.setItem(WORKSPACE_KEY, JSON.stringify(workspace));
}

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
function setEditorValueSilently(code) {
  isRemoteUpdate = true;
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
  if (isRemoteUpdate) return;
  workspace.files[workspace.activePath] = editor.getValue();
  workspace.needsSync = Boolean(fbDb && currentUser);
  persistWorkspaceLocally();
  refreshSaveButtonUI();
  if (fbDb && currentUser) {
    scheduleCloudSave();
  }
});

// ==========================================
// VS Code-style File Tree Rendering & Actions
// ==========================================
function switchActiveFile(path) {
  if (!workspace.files.hasOwnProperty(path)) return;
  workspace.activePath = path;
  const slashIdx = path.lastIndexOf("/");
  selectedFolder = slashIdx !== -1 ? path.slice(0, slashIdx) : "";
  activeFilePathEl.textContent = path;
  setEditorValueSilently(workspace.files[path]);
  persistWorkspaceLocally();
  renderFileTree();

  if (window.innerWidth <= 768) {
    fileSidebar.classList.add("collapsed");
    switchMobilePane("editor");
  }
}

function renderFileTree() {
  fileTreeEl.innerHTML = "";
  const folderSet = new Set(workspace.folders);
  for (const path of Object.keys(workspace.files)) {
    const parts = path.split("/");
    for (let i = 1; i < parts.length; i++) {
      folderSet.add(parts.slice(0, i).join("/"));
    }
  }

  const allFolders = Array.from(folderSet).sort();
  const rootFiles = Object.keys(workspace.files)
    .filter((p) => !p.includes("/"))
    .sort();

  function createFileRow(path, depth) {
    const row = document.createElement("div");
    row.className = "tree-item" + (path === workspace.activePath ? " active" : "");
    row.style.paddingLeft = `${12 + depth * 14}px`;

    const name = path.includes("/") ? path.slice(path.lastIndexOf("/") + 1) : path;
    const label = document.createElement("span");
    label.className = "tree-label";
    label.textContent = `🐍 ${name}`;
    row.appendChild(label);

    if (Object.keys(workspace.files).length > 1) {
      const del = document.createElement("button");
      del.className = "tree-delete";
      del.title = `Delete ${name}`;
      del.textContent = "×";
      del.addEventListener("click", async (e) => {
        e.stopPropagation();
        const confirmed = await showDialogModal({
          title: "Delete File",
          message: `Are you sure you want to delete "${path}"? This cannot be undone.`,
          confirmText: "Delete",
          danger: true
        });
        if (!confirmed) return;
        delete workspace.files[path];
        if (workspace.activePath === path) {
          workspace.activePath = Object.keys(workspace.files)[0];
          activeFilePathEl.textContent = workspace.activePath;
          setEditorValueSilently(workspace.files[workspace.activePath]);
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
      const folderFiles = Object.keys(workspace.files)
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

// Strict .py-only & size-filtered folder import (rejects duplicates)
btnImportFolder.addEventListener("click", () => folderInput.click());
folderInput.addEventListener("change", async (e) => {
  const picked = Array.from(e.target.files || []);
  e.target.value = "";
  if (picked.length === 0) return;

  let imported = 0;
  let skipped = 0;
  const duplicates = [];
  let currentBytes = getWorkspaceByteSize();
  let firstImportedPath = null;
  const existingFolders = getAllFolderSet();

  for (const file of picked) {
    const relPath = (file.webkitRelativePath || file.name).replace(/\\/g, "/");
    const segments = relPath.split("/");
    if (segments.some((seg) => IGNORED_DIRS.has(seg))) {
      skipped++;
      continue;
    }
    if (!file.name.toLowerCase().endsWith(".py")) {
      skipped++;
      continue;
    }
    if (file.size > MAX_FILE_BYTES || currentBytes + file.size > MAX_WORKSPACE_BYTES) {
      skipped++;
      continue;
    }
    if (workspace.files.hasOwnProperty(relPath)) {
      duplicates.push(relPath);
      continue;
    }
    const slashIdx = relPath.lastIndexOf("/");
    if (slashIdx !== -1) {
      const topFolder = relPath.slice(0, slashIdx);
      if (existingFolders.has(topFolder) && imported === 0) {
        duplicates.push(topFolder + "/");
        continue;
      }
    }

    const text = await file.text();
    workspace.files[relPath] = text;
    currentBytes += file.size;
    imported++;
    if (!firstImportedPath) firstImportedPath = relPath;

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
    `Imported ${imported} .py file(s)` + (skipped > 0 ? ` (skipped ${skipped} non-.py or >200KB file(s)).\n` : ".\n"),
    "log-info"
  );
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

// Open .py file
btnOpen.addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  if (!file.name.toLowerCase().endsWith(".py")) {
    appendConsole(`Skipped "${file.name}": only .py files are allowed.\n`, "log-stderr");
    return;
  }
  if (file.size > MAX_FILE_BYTES) {
    appendConsole(`Skipped "${file.name}": file exceeds 200 KB limit.\n`, "log-stderr");
    return;
  }
  const reader = new FileReader();
  reader.onload = async (ev) => {
    if (workspace.files.hasOwnProperty(file.name)) {
      await showDialogModal({
        title: "Can't be done",
        message: `"${file.name}" already exists in the workspace.`,
        confirmText: "OK",
        danger: true,
        hideCancel: true
      });
      return;
    }
    workspace.files[file.name] = ev.target.result;
    workspace.needsSync = Boolean(fbDb && currentUser);
    switchActiveFile(file.name);
    refreshSaveButtonUI();
    if (fbDb && currentUser) scheduleCloudSave();
  };
  reader.readAsText(file);
});

// ==========================================
// Pyodide Runtime Setup + Multi-File Import
// ==========================================
let pyodide = null;
let isRunning = false;

function syncWorkspaceToPyodideFS() {
  const root = "/home/pyodide";
  for (const [relPath, content] of Object.entries(workspace.files)) {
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

async function initPython() {
  try {
    pyodide = await loadPyodide({
      stdout: (text) => appendConsole(text + "\n", "log-stdout"),
      stderr: (text) => appendConsole(text + "\n", "log-stderr")
    });

    pyodide.globals.set("_js_prompt", (msg) => {
      const promptText = msg ? String(msg) : "";
      const val = window.prompt(promptText);
      if (val === null) {
        throw new Error("KeyboardInterrupt: Input cancelled");
      }
      appendConsole((promptText ? promptText + " " : "") + val + "\n", "log-input-echo");
      return val;
    });

    await pyodide.runPythonAsync(`
import builtins, os, sys, importlib
def _custom_input(prompt=""):
    return _js_prompt(prompt)
builtins.input = _custom_input
`);

    statusPill.classList.remove("status-loading");
    statusPill.classList.add("status-ready");
    statusText.textContent = "Python Ready";
    btnRun.disabled = false;
    btnTerminalRun.disabled = false;
    appendConsole("Python 3 WebAssembly runtime ready. Type Python or 'help' below.\n", "log-info");
  } catch (err) {
    statusPill.classList.remove("status-loading");
    statusPill.classList.add("status-error");
    statusText.textContent = "Load Failed";
    appendConsole(`Failed to load Python runtime: ${err.message}\n`, "log-stderr");
  }
}

async function runPythonCode() {
  if (!pyodide || isRunning) return;

  isRunning = true;
  btnRun.disabled = true;
  btnRun.innerHTML = `<span>Running…</span>`;

  clearConsole();
  if (window.innerWidth <= 768) {
    switchMobilePane("output");
  }

  const code = editor.getValue();
  const start = performance.now();

  try {
    syncWorkspaceToPyodideFS();
    const activeDir = workspace.activePath.includes("/")
      ? "/home/pyodide/" + workspace.activePath.slice(0, workspace.activePath.lastIndexOf("/"))
      : "/home/pyodide";

    pyodide.globals.set("_active_dir", activeDir);
    await pyodide.runPythonAsync(`
import os, sys, importlib
os.chdir(_active_dir)
if "/home/pyodide" not in sys.path:
    sys.path.insert(0, "/home/pyodide")
if _active_dir not in sys.path:
    sys.path.insert(0, _active_dir)
importlib.invalidate_caches()
for _mod_name, _mod in list(sys.modules.items()):
    _mod_file = getattr(_mod, "__file__", None) or ""
    if _mod_file.startswith("/home/pyodide"):
        del sys.modules[_mod_name]
`);

    await pyodide.runPythonAsync(code);
    const elapsed = ((performance.now() - start) / 1000).toFixed(2);
    appendConsole(`\n--- Finished in ${elapsed}s ---\n`, "log-info");
  } catch (err) {
    appendConsole(`\n${err.message}\n`, "log-stderr");
  } finally {
    isRunning = false;
    btnRun.disabled = false;
    btnRun.innerHTML = `<span class="run-icon">▶</span><span>Run</span>`;
  }
}

btnRun.addEventListener("click", runPythonCode);

// ==========================================
// Interactive Terminal (Python REPL + Shell)
// ==========================================
const cmdHistory = [];
let historyIndex = -1;

terminalInput.addEventListener("keydown", (e) => {
  if (e.key === "ArrowUp") {
    if (cmdHistory.length === 0) return;
    e.preventDefault();
    historyIndex = historyIndex === -1 ? cmdHistory.length - 1 : Math.max(0, historyIndex - 1);
    terminalInput.value = cmdHistory[historyIndex];
  } else if (e.key === "ArrowDown") {
    if (cmdHistory.length === 0 || historyIndex === -1) return;
    e.preventDefault();
    historyIndex++;
    if (historyIndex >= cmdHistory.length) {
      historyIndex = -1;
      terminalInput.value = "";
    } else {
      terminalInput.value = cmdHistory[historyIndex];
    }
  }
});

async function runTerminalCommand(rawCmd) {
  const cmd = rawCmd.trim();
  if (!cmd) return;

  cmdHistory.push(cmd);
  historyIndex = -1;
  appendConsole(`>>> ${cmd}\n`, "log-cmd");

  const parts = cmd.split(/\s+/);
  const head = parts[0].toLowerCase();

  if (head === "clear" || head === "cls") {
    clearConsole();
    return;
  }

  if (head === "help") {
    appendConsole(
      "Terminal commands:\n" +
      "  ls                 List files & folders\n" +
      "  cat <file>         Print a file's contents\n" +
      "  python <file>      Run a .py file from your workspace\n" +
      "  pip install <pkg>  Install a Pyodide/pure-Python package\n" +
      "  clear              Clear the console\n" +
      "Or type any Python expression/statement directly (e.g. 2 + 2, x = 5).\n",
      "log-info"
    );
    return;
  }

  if (head === "ls") {
    const folders = Array.from(getAllFolderSet()).sort().map((f) => `${f}/`);
    const files = Object.keys(workspace.files).sort();
    appendConsole([...folders, ...files].join("  ") + "\n", "log-stdout");
    return;
  }

  if (head === "pwd") {
    const activeDir = workspace.activePath.includes("/")
      ? "/home/pyodide/" + workspace.activePath.slice(0, workspace.activePath.lastIndexOf("/"))
      : "/home/pyodide";
    appendConsole(activeDir + "\n", "log-stdout");
    return;
  }

  if (head === "cat") {
    const target = parts.slice(1).join(" ");
    if (!target || !workspace.files.hasOwnProperty(target)) {
      appendConsole(`cat: "${target || ""}" not found in workspace.\n`, "log-stderr");
    } else {
      appendConsole(workspace.files[target] + (workspace.files[target].endsWith("\n") ? "" : "\n"), "log-stdout");
    }
    return;
  }

  if (!pyodide) {
    appendConsole("Python is still loading, please wait a sec...\n", "log-info");
    return;
  }

  if (head === "python" || head === "python3") {
    const target = parts.slice(1).join(" ") || workspace.activePath;
    if (!workspace.files.hasOwnProperty(target)) {
      appendConsole(`python: file "${target}" not found.\n`, "log-stderr");
      return;
    }
    try {
      syncWorkspaceToPyodideFS();
      await pyodide.runPythonAsync(workspace.files[target]);
    } catch (err) {
      appendConsole(`${err.message}\n`, "log-stderr");
    }
    return;
  }

  if (head === "pip" && parts[1] && parts[1].toLowerCase() === "install") {
    const pkgs = parts.slice(2);
    if (pkgs.length === 0) {
      appendConsole("Usage: pip install <package_name>\n", "log-info");
      return;
    }
    btnTerminalRun.disabled = true;
    appendConsole(`Installing ${pkgs.join(", ")}…\n`, "log-info");
    try {
      await pyodide.loadPackage("micropip");
      const micropip = pyodide.pyimport("micropip");
      await micropip.install(pkgs);
      appendConsole(`Successfully installed ${pkgs.join(", ")}.\n`, "log-info");
    } catch (err) {
      appendConsole(`pip install failed: ${err.message}\n`, "log-stderr");
    } finally {
      btnTerminalRun.disabled = false;
    }
    return;
  }

  // Otherwise execute as interactive Python REPL expression/statement
  try {
    syncWorkspaceToPyodideFS();
    const result = await pyodide.runPythonAsync(cmd);
    if (result !== undefined && result !== null) {
      const text = typeof result.toString === "function" ? result.toString() : String(result);
      if (text !== "None") {
        appendConsole(text + "\n", "log-stdout");
      }
      if (typeof result.destroy === "function") {
        result.destroy();
      }
    }
  } catch (err) {
    appendConsole(`${err.message}\n`, "log-stderr");
  }
}

terminalForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const cmd = terminalInput.value;
  terminalInput.value = "";
  await runTerminalCommand(cmd);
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
      unsubscribeDoc = docRef.onSnapshot((snap) => {
        if (workspace.needsSync) {
          saveToCloudNow();
          return;
        }
        if (snap.exists) {
          const data = snap.data();
          if (data.files && typeof data.files === "object" && Object.keys(data.files).length > 0) {
            const remoteStr = JSON.stringify({ files: data.files, folders: data.folders || [] });
            const localStr = JSON.stringify({ files: workspace.files, folders: workspace.folders });
            if (remoteStr !== localStr) {
              workspace.files = data.files;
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
            }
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
      refreshSaveButtonUI();
    }
  });
}

async function saveToCloudNow() {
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
  if (getWorkspaceByteSize() > MAX_WORKSPACE_BYTES) {
    btnAuth.textContent = "Too Large";
    workspace.needsSync = true;
    persistWorkspaceLocally();
    refreshSaveButtonUI();
    appendConsole("Cloud sync skipped: total workspace exceeds 800 KB limit.\n", "log-stderr");
    return;
  }

  btnAuth.textContent = "Saving…";
  try {
    await fbDb.collection("scripts").doc(currentUser.uid).set({
      activePath: workspace.activePath,
      folders: workspace.folders,
      files: workspace.files,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    });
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

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}

initPython();
