import { renderMarkdown } from "./markdown.js";

// Page logic for the standalone Debate Arena.
//
// Transport shim: `copilot.<method>(...args)` is a POST to /api/rpc, and the
// server's streaming pushes arrive as Server-Sent Events that we dispatch to
// `window.debateUI.<fn>(...)`. That keeps the exact contract the debate engine
// expects, so the orchestration code is identical to the extension's.

// ---------------------------------------------------------------------------
// RPC: window.copilot.<method>(...args) -> POST /api/rpc
// ---------------------------------------------------------------------------
const copilot = new Proxy(
  {},
  {
    get: (_t, method) => async (...args) => {
      const res = await fetch("/api/rpc", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ method, args }),
      });
      let data;
      try {
        data = await res.json();
      } catch {
        throw new Error(`Server error (${res.status}).`);
      }
      if (data.error) throw new Error(data.error);
      return data.result;
    },
  }
);

// ---------------------------------------------------------------------------
// SSE: server pushes { fn, args } -> window.debateUI[fn](...args)
// ---------------------------------------------------------------------------
function connectEvents() {
  const es = new EventSource("/api/events");
  es.addEventListener("push", (ev) => {
    let msg;
    try {
      msg = JSON.parse(ev.data);
    } catch {
      return;
    }
    const fn = window.debateUI && window.debateUI[msg.fn];
    if (typeof fn === "function") fn(...(msg.args || []));
  });
  es.addEventListener("open", () => setConnected(true));
  es.addEventListener("error", () => setConnected(false));
}

const $ = id => document.getElementById(id);
const roles = { pro: "Pro", con: "Con", judge: "Judge" };
const pickers = Object.keys(roles).map(role => $(role + "Model"));
const messages = new Map();
let connected = false;
let loading = false;
let running = false;
let models = [];
let picking = null;
let lastResult = null;
let following = true;

function setConnected(ok) {
  connected = ok;
  $("disconnected").hidden = ok;
  updateControls();
}
function updateControls() {
  const unavailable = loading || !models.length || running;
  for (const picker of pickers) picker.disabled = unavailable;
  $("startBtn").disabled = unavailable || !connected;
  $("swapBtn").disabled = unavailable || models.length < 2;
  $("refreshBtn").disabled = loading || running;
}

// Model discovery and selection
function choose(picker, model) {
  const role = roles[picker.id.replace("Model", "")];
  picker.value = model?.ref || "";
  picker.title = model?.label || "";
  const ambiguous = model && models.some(other => other.model === model.model && other.ref !== model.ref);
  picker.querySelector("span").textContent = ambiguous ? model.label : model?.model || "No models available";
  picker.setAttribute("aria-label", role + " model, " + (model?.label || "unavailable"));
}

async function loadModels() {
  loading = true;
  updateControls();
  $("modelCount").textContent = "Loading…";
  $("connection").className = "dot";
  $("refreshBtn").lastChild.textContent = "Loading…";
  renderModels();
  let warnings = [];
  try {
    const result = await copilot.listModels();
    models = (Array.isArray(result) ? result : result.models).map(model =>
      typeof model === "string"
        ? { ref: "ollama:" + model, providerLabel: "Ollama", model, label: "Ollama / " + model }
        : model
    );
    warnings = result.warnings || [];
  } catch (error) {
    models = [];
    warnings = [error.message];
  }
  pickers.forEach((picker, index) => {
    const previous = models.find(model => model.ref === picker.value);
    choose(picker, previous || models[Math.min(index, models.length - 1)]);
  });
  $("connection").className = "dot " + (warnings.length || !models.length ? "warning" : "ready");
  $("modelCount").textContent = models.length ? models.length + (models.length === 1 ? " model" : " models") : "No models";
  $("noModels").hidden = !!models.length;
  $("warnings").hidden = !warnings.length;
  $("warnings").open = !models.length;
  $("providerInfo").textContent = warnings.join("\n\n");
  loading = false;
  $("refreshBtn").lastChild.textContent = "Reload models";
  updateControls();
  renderModels();
}

function renderModels() {
  const query = $("searchInput").value.toLowerCase().trim();
  const list = $("modelList");
  list.replaceChildren();
  $("searchInput").parentElement.hidden = !models.length;
  if (!models.length) {
    const help = document.createElement("p");
    help.textContent = loading ? "Looking for models…" :
      "Start Ollama with a downloaded model, or restart Debate Arena with a provider API key. Then reload the model list.";
    list.append(help);
    return;
  }
  let provider;
  for (const model of models) {
    if (!model.label.toLowerCase().includes(query)) continue;
    if (provider !== model.providerLabel) {
      provider = model.providerLabel;
      const heading = document.createElement("h3");
      heading.textContent = provider;
      list.append(heading);
    }
    const row = document.createElement(picking ? "button" : "div");
    row.textContent = model.model;
    if (picking) {
      row.disabled = loading;
      const selected = model.ref === picking.value;
      row.setAttribute("aria-pressed", selected);
      row.setAttribute("aria-label", model.label);
      if (selected) row.insertAdjacentHTML("beforeend", '<svg><use href="#check"/></svg>');
      row.onclick = () => {
        choose(picking, model);
        $("models").close();
      };
    } else {
      row.className = "model-row";
    }
    list.append(row);
  }
  if (!list.childElementCount) list.textContent = "No matching models.";
  list.scrollTop = 0;
}

function showModels(picker) {
  picking = picker;
  $("modelTitle").textContent = picker ? "Choose " + roles[picker.id.replace("Model", "")] + " model" : "Available models";
  $("searchInput").value = "";
  renderModels();
  $("models").showModal();
}
$("searchInput").oninput = renderModels;
$("searchInput").onkeydown = event => {
  if (event.isComposing || !["ArrowDown", "Enter"].includes(event.key)) return;
  event.preventDefault();
  if (event.key === "ArrowDown") $("modelList").querySelector("button")?.focus();
  if (event.key === "Enter") $("modelList").querySelector("button")?.click();
};
$("modelList").onkeydown = event => {
  if (!["ArrowDown", "ArrowUp"].includes(event.key)) return;
  const rows = [...$("modelList").querySelectorAll("button")];
  const index = rows.indexOf(event.target);
  if (index < 0) return;
  event.preventDefault();
  if (event.key === "ArrowDown") rows[index + 1]?.focus();
  else (rows[index - 1] || $("searchInput")).focus();
};
for (const picker of pickers) picker.onclick = () => showModels(picker);
$("configureBtn").onclick = $("modelsBtn").onclick = () => showModels(null);
$("refreshBtn").onclick = loadModels;
$("guideBtn").onclick = () => $("guide").showModal();
for (const dialog of document.querySelectorAll("dialog")) {
  dialog.querySelector(".dismiss").onclick = () => dialog.close();
  dialog.onclick = event => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right ||
        event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
  };
}

function updateTheme() {
  const dark = document.documentElement.dataset.theme === "dark";
  $("themeBtn").querySelector("use").setAttribute("href", dark ? "#sun" : "#moon");
  $("themeBtn").setAttribute("aria-pressed", dark);
}
$("themeBtn").onclick = () => {
  const root = document.documentElement;
  root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
  try { localStorage.setItem("theme", root.dataset.theme); } catch {}
  updateTheme();
};
updateTheme();

// Setup
const suggestions = [
  "Cities should make public transit free.",
  "A four-day workweek should be the standard.",
  "Space exploration is worth the cost.",
  "Schools should replace exams with long-term projects.",
  "Art museums should return artifacts to their countries of origin.",
  "Software developers should have to maintain the code they write.",
  "Every city should have a car-free center.",
  "Athletes should be allowed to use performance-enhancing technology.",
  "A book is always better than its film adaptation.",
  "The best way to learn a language is to live abroad.",
];
let nextTopic = Math.floor(Math.random() * suggestions.length);
$("suggestBtn").onclick = () => {
  $("topic").value = suggestions[nextTopic];
  nextTopic = (nextTopic + 1) % suggestions.length;
  $("topicError").hidden = true;
  $("topic").focus();
};
$("topic").oninput = () => { $("topicError").hidden = true; };
$("topic").oninvalid = event => {
  event.preventDefault();
  $("topicError").hidden = false;
  $("topic").focus();
};
$("topic").onkeydown = event => {
  if ((event.metaKey || event.ctrlKey) && event.key === "Enter" && !$("startBtn").disabled) {
    event.preventDefault();
    $("setup").requestSubmit();
  }
};
$("swapBtn").onclick = () => {
  const [pro, con] = pickers.map(picker => models.find(model => model.ref === picker.value));
  choose($("proModel"), con);
  choose($("conModel"), pro);
};
$("rounds").onchange = event => {
  const rounds = Number(event.target.value);
  $("roundLabel").textContent = rounds === 1 ? "Rebuttal" : rounds + " rebuttals";
};

// The transcript follows new tokens only while the reader stays at the end.
function nearBottom() {
  return document.documentElement.scrollHeight - window.scrollY - window.innerHeight < 80;
}
function followLatest() {
  if (following) window.scrollTo(0, document.documentElement.scrollHeight);
}
window.addEventListener("scroll", () => {
  following = nearBottom();
  $("follow").hidden = !running || following;
  if (!$("reader").hidden) highlightPhase();
}, { passive: true });
$("follow").onclick = () => {
  following = true;
  followLatest();
};

function setStatus(text, state = "") {
  $("status").textContent = text;
  $("status").className = state;
}
function openReader(topic, rounds) {
  running = true;
  lastResult = null;
  following = true;
  messages.clear();
  $("stage").replaceChildren();
  $("phases").replaceChildren();
  $("phaseSelect").replaceChildren();
  const labels = ["Opening", ...Array.from({length: rounds}, (_, i) =>
    rounds > 1 ? "Rebuttal " + (i + 1) : "Rebuttal"), "Closing", "Verdict"];
  for (const label of labels) {
    const button = document.createElement("button");
    button.textContent = label;
    button.disabled = true;
    $("phases").append(button);
    const option = new Option(label);
    option.disabled = true;
    $("phaseSelect").append(option);
  }
  $("saveResult").textContent = "";
  for (const id of ["saveBar", "newBtn", "setup", "runError", "follow"]) $(id).hidden = true;
  $("reader").hidden = false;
  $("stopBtn").hidden = false;
  $("stopBtn").disabled = false;
  $("stopBtn").textContent = "Stop debate";
  $("motion").textContent = topic;
  $("motion").focus({preventScroll: true});
  setStatus("Starting…", "live");
  updateControls();
  window.scrollTo(0, 0);
}
function finish(text, error = "") {
  running = false;
  $("newBtn").hidden = false;
  $("stopBtn").hidden = $("follow").hidden = true;
  $("runError").textContent = error;
  $("runError").hidden = !error;
  setStatus(text, error ? "failed" : "");
  updateControls();
  followLatest();
}

function highlightPhase() {
  const headings = [...$("stage").querySelectorAll(":scope > h2")];
  if (!headings.length) return;
  let index = headings.length - 1;
  while (!following && index > 0 && headings[index].getBoundingClientRect().top > 110) index--;
  const button = $("phases").children[index];
  if (!button || button.hasAttribute("aria-current")) return;
  $("phases").querySelector("[aria-current]")?.removeAttribute("aria-current");
  button.setAttribute("aria-current", "step");
  $("phaseSelect").selectedIndex = index;
}
$("phaseSelect").onchange = () => $("phases").children[$("phaseSelect").selectedIndex].click();

function addPhase(label) {
  const heading = document.createElement("h2");
  heading.textContent = label;
  $("stage").append(heading);
  const option = $("phaseSelect").querySelector(":disabled");
  if (option) {
    option.disabled = false;
    const button = $("phases").children[option.index];
    button.disabled = false;
    button.onclick = () => {
      heading.scrollIntoView();
      following = nearBottom();
      highlightPhase();
    };
  }
  followLatest();
  highlightPhase();
}

function beginMessage({id, side, model}) {
  const article = document.createElement("article");
  article.className = side;
  const header = document.createElement("h3");
  const badge = document.createElement("span");
  badge.className = "badge";
  if (side === "judge") badge.innerHTML = '<svg><use href="#scales"/></svg>';
  else badge.innerHTML = '<span class="portrait"></span>';
  const name = document.createElement("span");
  name.textContent = model;
  header.append(badge, roles[side], name);
  const content = document.createElement("div");
  content.className = "prose streaming";
  article.append(header, content);
  $("stage").append(article);
  messages.set(id, {raw: "", content});
  setStatus(side === "judge" ? "Judge deliberating" : roles[side] + " speaking", "live");
  followLatest();
}

function endMessage(id, error) {
  const record = messages.get(id);
  if (!record) return;
  record.content.classList.remove("streaming");
  if (error) {
    const note = document.createElement("p");
    note.className = "error";
    note.textContent = error;
    record.content.append(note);
  }
}

window.debateUI = {
  debateStarted({topic, rounds}) {
    openReader(topic, rounds);
  },
  phase: addPhase,
  beginMessage,
  appendMessage(id, delta) {
    const record = messages.get(id);
    if (!record) return;
    record.raw += delta;
    record.content.innerHTML = renderMarkdown(record.raw);
    followLatest();
  },
  endMessage,
  errorMessage(id) { endMessage(id); },
  cancelMessage(id) { endMessage(id, "Turn cancelled."); },
  debateFinished({winner}) {
    const title = winner === "draw" ? "Draw" : roles[winner] + " wins";
    const verdict = $("stage").querySelector(".judge .prose");
    if (verdict) {
      let callout = verdict.querySelector(".winner-callout");
      if (!callout) {
        callout = document.createElement("p");
        callout.className = "winner-callout";
        verdict.prepend(callout);
      }
      callout.textContent = title;
    }
    finish(title);
  },
  debateCancelled() { finish("Stopped"); },
  debateError(error) { finish("Debate interrupted", error); },
};

// The final RPC response is authoritative even if the event stream disconnected.
function complete(result) {
  const turns = [...result.transcript, {side: "judge", phase: "Verdict", text: result.verdict}];
  if (messages.size !== turns.length || turns.some((turn, i) => messages.get("m" + (i + 1))?.raw.trim() !== turn.text.trim())) {
    const wasFollowing = following;
    const position = window.scrollY;
    openReader(result.topic, result.rounds);
    following = false;
    turns.forEach(({side, phase, label, text}, i) => {
      if (side !== "con") addPhase(phase);
      const id = "m" + (i + 1);
      beginMessage({id, side, model: label?.split(" · ").slice(1).join(" · ") || result.judgeModel});
      window.debateUI.appendMessage(id, text);
      endMessage(id);
    });
    window.scrollTo(0, position);
    following = wasFollowing;
  }
  lastResult = result;
  const slug = result.topic.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50);
  $("filename").value = slug || "debate";
  $("saveBar").hidden = false;
  window.debateUI.debateFinished(result);
}

$("setup").onsubmit = async event => {
  event.preventDefault();
  if ($("startBtn").disabled) return;
  const topic = $("topic").value.trim();
  if (!topic) {
    $("topicError").hidden = false;
    $("topic").focus();
    return;
  }
  const config = {topic, rounds: Number($("setup").elements.rounds.value)};
  for (const picker of pickers) config[picker.id] = picker.value;
  openReader(topic, config.rounds);
  try {
    const result = await copilot.startDebate(config);
    if (result.cancelled) finish("Stopped");
    else complete(result);
  } catch (error) {
    finish("Debate interrupted", error.message);
  }
};
$("stopBtn").onclick = async () => {
  $("stopBtn").disabled = true;
  $("stopBtn").textContent = "Stopping…";
  setStatus("Stopping…");
  try {
    await copilot.stopDebate();
  } catch (error) {
    $("stopBtn").disabled = false;
    $("stopBtn").textContent = "Stop debate";
    $("runError").hidden = false;
    $("runError").textContent = error.message;
  }
};
$("newBtn").onclick = () => {
  $("reader").hidden = true;
  $("setup").hidden = false;
  $("returnBtn").hidden = !messages.size;
  $("topic").focus();
  $("topic").select();
  window.scrollTo(0, 0);
};

$("returnBtn").onclick = () => {
  $("setup").hidden = true;
  $("reader").hidden = false;
  $("motion").focus();
};

async function exportDebate(save) {
  const result = lastResult;
  const output = $("saveResult");
  output.className = "";
  output.textContent = save ? "Saving…" : "Copying…";
  $("saveBtn").disabled = $("copyBtn").disabled = true;
  try {
    if (save) {
      const path = await copilot.saveDebate(result, $("filename").value.trim());
      if (result === lastResult) output.textContent = "Saved to " + path;
    } else {
      const markdown = await copilot.copyDebate(result);
      await navigator.clipboard.writeText(markdown);
      if (result === lastResult) output.textContent = "Markdown copied to clipboard.";
    }
  } catch (error) {
    if (result === lastResult) {
      output.className = "error";
      output.textContent = error.message;
    }
  } finally {
    $("saveBtn").disabled = $("copyBtn").disabled = false;
  }
}
$("saveBtn").onclick = () => exportDebate(true);
$("copyBtn").onclick = () => exportDebate(false);

connectEvents();
loadModels();
