// Keybinds: every action has two slots (primary / secondary). Stored in localStorage through the save object (save.keys).
// Codes are KeyboardEvent.code strings ('KeyW', 'Digit1', 'ShiftLeft') or 'Mouse0' / 'Mouse1' / 'Mouse2' / 'Mouse3' / 'Mouse4'.

export const ACTIONS = [
  { id: 'forward', label: 'Move forward', def: ['KeyW'] },
  { id: 'back', label: 'Move backward', def: ['KeyS'] },
  { id: 'left', label: 'Move left', def: ['KeyA'] },
  { id: 'right', label: 'Move right', def: ['KeyD'] },
  { id: 'sprint', label: 'Sprint', def: ['ShiftLeft'] },
  { id: 'crouch', label: 'Crouch (tap) / Prone (hold) / Slide (while sprinting)', def: ['ControlLeft', 'ControlRight'] },
  { id: 'jump', label: 'Jump', def: ['Space'] },
  { id: 'fire', label: 'Fire / Stab', def: ['Mouse0'] },
  { id: 'aim', label: 'Aim down sights', def: ['Mouse2'] },
  { id: 'reload', label: 'Reload', def: ['KeyR'] },
  { id: 'grenade', label: 'Throw grenade', def: ['KeyQ'] },
  { id: 'slot1', label: 'Weapon slot 1 (Knife)', def: ['Digit1'] },
  { id: 'slot2', label: 'Weapon slot 2 (Pistol)', def: ['Digit2'] },
  { id: 'slot3', label: 'Weapon slot 3 (Pump shotgun)', def: ['Digit3'] },
  { id: 'slot4', label: 'Weapon slot 4 (Assault rifle)', def: ['Digit4'] },
  { id: 'slot5', label: 'Weapon slot 5 (Sniper rifle)', def: ['Digit5'] },
  { id: 'slot6', label: 'Weapon slot 6 (Minigun)', def: ['Digit6'] },
  { id: 'slot7', label: 'Weapon slot 7 (RPG)', def: ['Digit7'] },
  { id: 'flashlight', label: 'Flashlight', def: ['KeyF'] },
  { id: 'interact', label: 'Interact / Pick up / Buy', def: ['KeyE'] },
  { id: 'skipDay', label: 'Skip the daylight break', def: ['KeyN'] },
  { id: 'brightUp', label: 'Brightness up', def: ['BracketRight'] },
  { id: 'brightDown', label: 'Brightness down', def: ['BracketLeft'] },
];

const NAMES = {
  ShiftLeft: 'L-Shift', ShiftRight: 'R-Shift', ControlLeft: 'L-Ctrl', ControlRight: 'R-Ctrl', AltLeft: 'L-Alt', AltRight: 'R-Alt', Space: 'Space', Tab: 'Tab', CapsLock: 'Caps',
  Enter: 'Enter', Backspace: 'Backspace', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', BracketLeft: '[', BracketRight: ']', Backquote: '`', Minus: '-', Equal: '=',
  Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\', Mouse0: 'LMB', Mouse1: 'MMB', Mouse2: 'RMB', Mouse3: 'Mouse 4', Mouse4: 'Mouse 5',
};
export function codeLabel(code) {
  if (!code) return '-'; if (NAMES[code]) return NAMES[code];
  if (code.startsWith('Key')) return code.slice(3); if (code.startsWith('Digit')) return code.slice(5); if (code.startsWith('Numpad')) return 'Num ' + code.slice(6);
  return code;
}
// keys that can never be bound (Escape is pause / cancel, the rest would break the browser or the game)
export const RESERVED = new Set(['Escape', 'F5', 'F11', 'F12', 'MetaLeft', 'MetaRight', 'ContextMenu']);

export class Binds {
  constructor(saved) {
    this.map = {}; for (const a of ACTIONS) this.map[a.id] = [a.def[0] || null, a.def[1] || null];
    if (saved && typeof saved === 'object') for (const a of ACTIONS) { const s = saved[a.id]; if (Array.isArray(s)) this.map[a.id] = [typeof s[0] === 'string' ? s[0] : null, typeof s[1] === 'string' ? s[1] : null]; }
    this.rebuild();
  }
  rebuild() { this.rev = {}; for (const a of ACTIONS) for (const c of this.map[a.id]) if (c) (this.rev[c] || (this.rev[c] = [])).push(a.id); }
  actionsFor(code) { return this.rev[code] || []; }
  codes(id) { return this.map[id].filter(Boolean); }
  /** First bound key of an action as a readable label, e.g. 'R' or 'L-Ctrl'. */
  label(id) { const c = this.codes(id); return c.length ? codeLabel(c[0]) : '-'; }
  /** All bound labels joined with ' / '. */
  labels(id) { const c = this.codes(id); return c.length ? c.map(codeLabel).join(' / ') : '-'; }
  // assign a code to one slot; a code can only belong to one action, so any other action loses it
  set(id, slot, code) {
    if (code) for (const a of ACTIONS) { const m = this.map[a.id]; for (let i = 0; i < 2; i++) if (m[i] === code && !(a.id === id && i === slot)) m[i] = null; }
    this.map[id][slot] = code || null; this.rebuild();
  }
  reset() { for (const a of ACTIONS) this.map[a.id] = [a.def[0] || null, a.def[1] || null]; this.rebuild(); }
  toJSON() { return this.map; }
  /** Every keyboard code in use (for navigator.keyboard.lock). */
  keyboardCodes() { const out = new Set(); for (const a of ACTIONS) for (const c of this.map[a.id]) if (c && !c.startsWith('Mouse')) out.add(c); return [...out]; }
}
