const STORAGE_KEY = "pypocket_saved_code";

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

// Initialize CodeMirror
const savedCode = localStorage.getItem(STORAGE_KEY);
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

editor.setValue(savedCode || EXAMPLES.hello);

// Auto-save code to localStorage (and Cloud Firestore if signed in)
let isRemoteUpdate = false;
function setSaveButtonState(state, titleText) {
  if (!btnManualSave) return;
  btnManualSave.classList.remove("is-saved", "needs-save");
  if (state === "saved") {
    btnManualSave.classList.add("is-saved");
    btnManualSave.title = titleText || "All changes saved";
  } else {
    btnManualSave.classList.add("needs-save");
    btnManualSave.title = titleText || "Save now (local / cloud)";
  }
}

editor.on("change", () => {
  localStorage.setItem(STORAGE_KEY, editor.getValue());
  if (!isRemoteUpdate) {
    if (fbDb && currentUser) {
      setSaveButtonState("dirty", "Saving…");
      scheduleCloudSave();
    } else {
      setSaveButtonState("saved", "Saved locally");
    }
  }
});

// Quick-key bar for Android / touch devices
document.querySelectorAll(".qkey").forEach((btn) => {
  btn.addEventListener("pointerdown", (e) => {
    e.preventDefault(); // Keep keyboard open & editor focused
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

// Save .py file
btnSave.addEventListener("click", () => {
  const blob = new Blob([editor.getValue()], { type: "text/x-python" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "main.py";
  a.click();
  URL.revokeObjectURL(url);
});

// Open .py file
btnOpen.addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    editor.setValue(ev.target.result);
    switchMobilePane("editor");
  };
  reader.readAsText(file);
  e.target.value = "";
});

// Pyodide Runtime Setup
let pyodide = null;
let isRunning = false;

async function initPython() {
  try {
    pyodide = await loadPyodide({
      stdout: (text) => appendConsole(text + "\n", "log-stdout"),
      stderr: (text) => appendConsole(text + "\n", "log-stderr")
    });

    // Bridge Python input() to browser prompt + console echo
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
import builtins
def _custom_input(prompt=""):
    return _js_prompt(prompt)
builtins.input = _custom_input
`);

    statusPill.classList.remove("status-loading");
    statusPill.classList.add("status-ready");
    statusText.textContent = "Python Ready";
    btnRun.disabled = false;
    appendConsole("Python 3 WebAssembly runtime ready.\n", "log-info");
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
      btnAuth.textContent = "Synced ✓";
      btnAuth.classList.add("btn-synced");
      btnAuthLogout.classList.remove("hidden");
      oauthSection.classList.add("hidden");
      authUserInfo.textContent = `Signed in as ${user.email || user.displayName || "User"}`;
      authUserInfo.classList.remove("hidden");
      authModal.classList.add("hidden");

      const docRef = fbDb.collection("scripts").doc(user.uid);
      unsubscribeDoc = docRef.onSnapshot((snap) => {
        if (snap.exists && typeof snap.data().code === "string") {
          const remoteCode = snap.data().code;
          if (remoteCode !== editor.getValue()) {
            isRemoteUpdate = true;
            const cursor = editor.getCursor();
            editor.setValue(remoteCode);
            editor.setCursor(cursor);
            isRemoteUpdate = false;
          }
        } else if (!snap.exists) {
          // First sign-in: upload current local code
          docRef.set({
            code: editor.getValue(),
            updatedAt: firebase.firestore.FieldValue.serverTimestamp()
          });
        }
      });
    } else {
      btnAuth.textContent = "Sign In";
      btnAuth.classList.remove("btn-synced");
      btnAuthLogout.classList.add("hidden");
      oauthSection.classList.remove("hidden");
      authUserInfo.classList.add("hidden");
    }
  });
}

async function saveToCloudNow() {
  localStorage.setItem(STORAGE_KEY, editor.getValue());
  if (!fbDb || !currentUser) {
    setSaveButtonState("saved", "Saved locally");
    return;
  }
  if (!navigator.onLine) {
    btnAuth.textContent = "Offline (Saved locally)";
    setSaveButtonState("dirty", "Offline — saved locally. Tap to retry cloud sync.");
    return;
  }
  btnAuth.textContent = "Saving…";
  try {
    await fbDb.collection("scripts").doc(currentUser.uid).set({
      code: editor.getValue(),
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    btnAuth.textContent = "Synced ✓";
    setSaveButtonState("saved", "Saved locally & to cloud");
  } catch (err) {
    btnAuth.textContent = "Local Save Only";
    setSaveButtonState("dirty", "Cloud sync failed — saved locally. Tap to retry.");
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
  if (fbDb && currentUser && btnManualSave.classList.contains("needs-save")) {
    saveToCloudNow();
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
