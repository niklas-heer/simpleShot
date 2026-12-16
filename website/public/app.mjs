import { count } from "./count.js";
import { desktop, draw, move, resize, stem, command, presets } from "./model.mjs";

const one = (selector) => document.querySelector(selector);
const screen = one("#screen");
const area = one("#area");
const scene = one("#scene");
const canvas = one("canvas");
const source = document.createElement("canvas");
source.width = desktop.w;
source.height = desktop.h;
const capture = one("#capture");
const share = one("#share");
const again = one("#again");
const copy = one("#copy");
const result = one("#result");
const file = one("#filename");
let box = presets.lighthouse;
let phase = "edit";
let drag;
let copied;

const options = () => ({
  length: Number(one("#length").value),
  alphabet: one("#alphabet").value,
  type: one("#type").value,
});
let name = stem(options());

function show(next) {
  phase = next;
  const edit = phase === "edit";
  const shared = phase === "shared";
  capture.hidden = !edit;
  share.hidden = phase !== "captured";
  again.hidden = edit;
  one("#receipt").hidden = !shared;
  one("#stage").textContent = edit ? "Live preview" : "Captured";
  const settings = options();
  file.textContent = name + "." + settings.type;
  one("#url").textContent = "https://shots.example/" + file.textContent;
  result.textContent = edit ? "This preview stays in your browser." :
    shared ? "Example only. No file was uploaded." :
    "Simulated save in ~/screenshots/" + file.textContent;
  one("#command").textContent = command(settings, shared);
  clearTimeout(copied);
  copy.querySelector("span").textContent = "Copy command";
}

function select(next, preset) {
  box = next;
  const { x, y, w, h } = box;
  area.style.left = 100 * x / desktop.w + "%";
  area.style.top = 100 * y / desktop.h + "%";
  area.style.width = 100 * w / desktop.w + "%";
  area.style.height = 100 * h / desktop.h + "%";
  one("#size").textContent = w + " × " + h + " px";
  one("#position").textContent = w + " by " + h + " pixels at " + x + ", " + y;
  canvas.width = w;
  canvas.height = h;
  canvas.getContext("2d").drawImage(source, x, y, w, h, 0, 0, w, h);
  for (const button of document.querySelectorAll("[data-preset]"))
    button.setAttribute("aria-pressed", button.dataset.preset === preset);
  if (phase !== "edit") show("edit");
}

function point(event) {
  const rect = screen.getBoundingClientRect();
  return {
    x: Math.round((event.clientX - rect.left) * desktop.w / rect.width),
    y: Math.round((event.clientY - rect.top) * desktop.h / rect.height),
  };
}

screen.addEventListener("pointerdown", (e) => {
  if (e.button !== 0 || drag || area.disabled) return;
  e.preventDefault();
  const start = point(e);
  const corner = e.target.closest(".grip");
  const anchor = corner ? {
    x: corner.matches(".nw,.sw") ? box.x + box.w : box.x,
    y: corner.matches(".nw,.ne") ? box.y + box.h : box.y,
  } : null;
  drag = { id: e.pointerId, start, box, anchor, moving: e.target === area };
  screen.setPointerCapture(e.pointerId);
  area.focus({ preventScroll: true });
});

function update(e) {
  if (drag?.id !== e.pointerId) return;
  const end = point(e);
  const dx = end.x - drag.start.x;
  const dy = end.y - drag.start.y;
  if (!drag.changed && Math.abs(dx) + Math.abs(dy) < 3) return;
  drag.changed = true;
  select(drag.moving ? move(drag.box, dx, dy) : draw(drag.anchor ?? drag.start, end));
}
screen.addEventListener("pointermove", update);
screen.addEventListener("pointerup", (e) => {
  if (drag?.id !== e.pointerId) return;
  update(e);
  if (drag.changed) count("select");
  drag = null;
});
screen.addEventListener("lostpointercapture", (e) => {
  if (drag?.id === e.pointerId) drag = null;
});

const arrows = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, -8], ArrowDown: [0, 8] };
area.addEventListener("keydown", (e) => {
  if (!Object.hasOwn(arrows, e.key)) return;
  e.preventDefault();
  const action = e.shiftKey ? resize : move;
  select(action(box, ...arrows[e.key]));
  count("select");
});

function editName(changeStem) {
  if (changeStem) name = stem(options());
  show(phase === "shared" ? "captured" : phase);
  count("name");
}
one("#generate").onclick = () => editName(true);
for (const input of document.querySelectorAll("select"))
  input.onchange = () => editName(input.id !== "type");

share.onclick = () => {
  show("shared");
  count("share");
  again.focus({ preventScroll: true });
};
again.onclick = () => {
  name = stem(options());
  show("edit");
  area.focus();
};
capture.onclick = () => {
  show("captured");
  count("capture");
  share.focus({ preventScroll: true });
};
area.onclick = (e) => {
  if (e.detail === 0) capture.click();
};
copy.onclick = async () => {
  const text = one("#command").textContent;
  const label = copy.querySelector("span");
  try {
    await navigator.clipboard.writeText(text);
    count("copy");
    if (one("#command").textContent !== text) return;
    label.textContent = "Copied";
  } catch {
    label.textContent = "Select the command instead";
  }
  clearTimeout(copied);
  copied = setTimeout(() => { label.textContent = "Copy command"; }, 2800);
};

show("edit");
try {
  await scene.decode();
  source.getContext("2d").drawImage(scene, 0, 0);
  select(box, "lighthouse");
  for (const button of document.querySelectorAll("[data-preset]")) {
    button.onclick = () => {
      const key = button.dataset.preset;
      select(presets[key], key);
      count("select");
    };
  }
  area.disabled = capture.disabled = false;
} catch {
  result.textContent = "Couldn’t load the sample desktop. Reload to try again.";
}
