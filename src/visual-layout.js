const BLACK_KEYS = new Set([1, 3, 6, 8, 10]);
const KEY_OFFSETS = [0, .5, 1, 1.5, 2, 3, 3.5, 4, 4.5, 5, 5.5, 6];

export const isBlackKey = midi => BLACK_KEYS.has(((midi % 12) + 12) % 12);
export const whiteKeyPosition = midi => Math.floor(midi / 12) * 7 + KEY_OFFSETS[((midi % 12) + 12) % 12];

// White keys are equally spaced and black keys sit in the gaps. A note
// remains centered over its own physical piano key at every aspect ratio.
export function keyboardLayout(range, whiteSpacing) {
  let min = Math.max(21, Math.min(108, range.min));
  let max = Math.max(min, Math.min(108, range.max));
  if (isBlackKey(min)) min--;
  if (isBlackKey(max)) max++;
  const left = whiteKeyPosition(min);
  const right = whiteKeyPosition(max);
  const center = (left + right) / 2;
  return {
    min, max, width: (right - left + 1) * whiteSpacing,
    x: midi => (whiteKeyPosition(midi) - center) * whiteSpacing,
    whiteSpacing,
  };
}

// A note's leading edge reaches the strike line at its exact MIDI onset.
// While held, it shortens by the elapsed duration; never extrapolate past release.
export function noteSpan(note, time, speed, strike) {
  const age = time - note.time;
  const remaining = note.duration - Math.max(0, age);
  if (remaining <= 0) return null;
  const head = strike - Math.max(0, -age) * speed;
  const length = Math.max(.065, remaining * speed);
  return { age, head, length, center: head - length / 2 };
}

export function random01(seed) {
  const n = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return n - Math.floor(n);
}
