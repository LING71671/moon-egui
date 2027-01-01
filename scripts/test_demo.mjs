// Exercise the shipped JS boundary, which MoonBit's own tests do not cross.
import assert from 'node:assert/strict';
import '../examples/canvas/canvas.js';

function checkDrawList(list) {
  assert.ok(Array.isArray(list.commands), 'the browser expects an array of commands');
  assert.ok(list.commands.length > 0);
  for (const cmd of list.commands) {
    assert.ok(Number.isInteger(cmd.$tag), 'unexpected draw command or unused buffer slot');
  }
  const text = list.commands.find(cmd => cmd.$tag === 5);
  assert.equal(typeof text._1, 'string');
  assert.ok(text._2 > 0);
  assert.ok(Number.isFinite(text._3.r));
}

function buttons(pressed = [], released = [], mods = 0) {
  return globalThis.moon_gallery_step(
    'button', 0, 0, false, 0, 800, 600, '', pressed, released, mods, false,
  );
}

function press(key, mods) {
  buttons([key], [], mods);
  buttons([], [key], mods);
}

checkDrawList(buttons());
assert.equal(typeof globalThis.moon_gallery_cursor(), 'string');
press('Tab');
press('Enter');
assert.equal(globalThis.moon_gallery_status(), 'Primary Button clicked: 1');
press('Tab');
press('Tab', 2); // Shift+Tab returns to the primary button.
press(' ');
assert.equal(globalThis.moon_gallery_status(), 'Primary Button clicked: 2');

// The narrow documentation preview must keep all three buttons reachable.
const width = 308;
const height = 160;
const narrow = globalThis.moon_gallery_step('button', 0, 0, false, 0, width, height, '', [], [], 0, false);
const actions = narrow.commands.filter(cmd => cmd.$tag === 5 && /主要按钮|次级按钮|保存工程/.test(cmd._1));
assert.equal(actions.length, 3);
for (const action of actions) {
  const { x, y } = action._0;
  assert.ok(x >= 0 && x < width && y >= 0 && y + action._2 <= height);
  globalThis.moon_gallery_step('button', x, y, false, 0, width, height, '', [], [], 0, false);
  assert.equal(globalThis.moon_gallery_cursor(), 'pointer');
}

const studio = globalThis.moon_studio_step(1200, 800, 0, 0, false, 0, '', [], [], 0, false);
checkDrawList(studio);
assert.equal(typeof globalThis.moon_studio_cursor(), 'string');

const benchmark = globalThis.moon_step(0, 0, false, 0, 0, 1, -1, 920, 540, '', [], [], 0);
const mines = globalThis.moon_mines_step(0, 0, false, false, 0, 0, 0, -1, 920, 540);
for (const frame of [benchmark, mines]) {
  checkDrawList(frame.draw_list);
  assert.equal(typeof frame.cursor, 'string');
}
