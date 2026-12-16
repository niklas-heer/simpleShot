export const desktop = { x: 0, y: 0, w: 960, h: 600 };
export const presets = {
  lighthouse: { x: 430, y: 80, w: 400, h: 320 },
  sailboat: { x: 100, y: 270, w: 300, h: 235 },
  all: desktop,
};
const clamp = (n, min, max) => Math.min(Math.max(Math.round(n), min), max);

// Keep even a tiny selection usable on a phone. An anchor on an edge can
// only grow inward. Otherwise the drag direction determines the free edge.
function interval(start, end, size) {
  const minimum = 96;
  const length = clamp(Math.abs(end - start), minimum, size);
  const reverse = start > size - minimum || (start >= minimum && end < start);
  const left = reverse ? start - length : start;
  return [clamp(left, 0, size - length), length];
}

export function draw(start, end) {
  const [x, w] = interval(start.x, clamp(end.x, 0, desktop.w), desktop.w);
  const [y, h] = interval(start.y, clamp(end.y, 0, desktop.h), desktop.h);
  return { x, y, w, h };
}

export function move(box, dx, dy) {
  return {
    ...box,
    x: clamp(box.x + dx, 0, desktop.w - box.w),
    y: clamp(box.y + dy, 0, desktop.h - box.h),
  };
}

export function resize(box, dx, dy) {
  return {
    ...box,
    w: clamp(box.w + dx, 96, desktop.w - box.x),
    h: clamp(box.h + dy, 96, desktop.h - box.y),
  };
}

const alpha = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const number = "0123456789";
export const alphabets = { alpha, number, alphanum: number + alpha };

// Match randStr in simpleShot.go, including its byte modulo operation.
export function stem({ length, alphabet }, bytes = crypto.getRandomValues(new Uint8Array(length))) {
  const chars = alphabets[alphabet];
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}
export function command({ length, alphabet, type }, shared) {
  const parts = ["simpleShot", "--select"];
  if (length !== 6) parts.push("--name-length", length);
  if (alphabet !== "alphanum") parts.push("--name-alphabet", alphabet);
  if (type !== "jpg") parts.push("--type", type);
  if (shared) parts.push("--upload");
  return parts.join(" ");
}
