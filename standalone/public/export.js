import { suggestedName, transcriptName } from "./filename.js";

const $ = id => document.getElementById(id);
let current = null;

function feedback(message, error = false) {
  $("saveResult").classList.toggle("error", error);
  $("saveResult").textContent = message;
}

function setSaving(busy) {
  $("filename").readOnly = busy;
  $("saveBtn").disabled = busy;
  $("saveBtn").textContent = busy ? "Saving…" : "Save transcript";
}

function showOptions() {
  $("saveBar").scrollIntoView({block: "end"});
  if (current.path) {
    $("copyPath").focus();
  } else {
    $("filename").focus();
    $("filename").select();
  }
}

function fileName() {
  try {
    return transcriptName($("filename").value);
  } catch (error) {
    $("filename").setAttribute("aria-invalid", "true");
    feedback(error.message, true);
    $("filename").focus();
    return null;
  }
}

async function save(event) {
  event.preventDefault();
  const session = current;
  if (!session || session.path || $("saveBtn").disabled) return;
  const name = fileName();
  if (!name) return;
  feedback("");
  setSaving(true);
  try {
    const path = await session.api.saveDebate(session.debate, name);
    if (current !== session) return;
    session.path = path;
    const actual = path.split(/[\\/]/).pop();
    $("savedName").textContent = actual;
    $("saveHeading").textContent = "Transcript saved";
    $("showSave").querySelector("span").textContent = "Saved";
    $("showSave").querySelector("use").setAttribute("href", "#check");
    $("showSave").classList.add("saved");
    $("saveBar").classList.add("saved");
    $("saveForm").hidden = true;
    $("savedFile").hidden = false;
    if (actual !== name) feedback("That name was taken, so we added a number to keep both files.");
    if (!$("reader").hidden) $("copyPath").focus({preventScroll: true});
  } catch (error) {
    if (current !== session) return;
    feedback("Couldn’t save the transcript. " + error.message + " You can still download a copy.", true);
  } finally {
    if (current === session) setSaving(false);
  }
}

async function copy(text, success) {
  const session = current;
  try {
    await navigator.clipboard.writeText(text);
    if (current === session) feedback(success);
  } catch {
    if (current === session) feedback("Clipboard access was blocked. Allow it in your browser and try again.", true);
  }
}

function download() {
  const name = current.path ? $("savedName").textContent : fileName();
  if (!name) return;
  const file = new Blob([current.markdown], {type: "text/markdown;charset=utf-8"});
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  feedback("Download requested for " + name + ".");
}

$("filename").oninput = () => {
  $("filename").removeAttribute("aria-invalid");
  feedback("");
};
$("filename").onchange = () => {
  // The .md suffix is already displayed outside the editable field.
  $("filename").value = $("filename").value.trim().replace(/(?:\.md)+$/i, "");
};
$("showSave").onclick = showOptions;
$("saveForm").onsubmit = save;
$("copyPath").onclick = () => copy(current.path, "File path copied.");
$("copyBtn").onclick = () => copy(current.markdown, "Markdown copied to clipboard.");
$("downloadBtn").onclick = download;
document.addEventListener("keydown", event => {
  if (!current || $("reader").hidden || document.querySelector("dialog[open]")) return;
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s" && !event.shiftKey && !event.altKey) {
    event.preventDefault();
    showOptions();
    if (!current.path && !event.repeat) $("saveForm").requestSubmit();
  }
});

export function resetExport() {
  current = null;
  $("saveBar").hidden = $("showSave").hidden = true;
}

export function prepareExport({markdown, saveDirectory, ...debate}, api) {
  current = {debate, api, markdown, path: null};
  feedback("");
  setSaving(false);
  $("filename").removeAttribute("aria-invalid");
  $("filename").value = suggestedName(debate.topic);
  $("saveDirectory").textContent = saveDirectory;
  $("saveHeading").textContent = "Transcript";
  $("saveBar").classList.remove("saved");
  $("showSave").classList.remove("saved");
  $("showSave").querySelector("span").textContent = "Save";
  $("showSave").querySelector("use").setAttribute("href", "#file");
  $("savedFile").hidden = true;
  $("saveForm").hidden = $("saveBar").hidden = $("showSave").hidden = false;
}
