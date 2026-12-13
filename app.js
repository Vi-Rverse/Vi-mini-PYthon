const STORAGE_KEY = "pypocket_saved_code";

const EXAMPLES = {
  hello: `# Welcome to PyPocket!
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

// Auto-save code to localStorage
editor.on("change", () => {
  localStorage.setItem(STORAGE_KEY, editor.getValue());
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

initPython();
