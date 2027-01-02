// Controls reference.

import { weaponKeyCount } from '../../sim/specs';
import { escapeHtml } from '../hud';
import { h, pushScrolling, type MenuCtx } from './shared';

export function showControls(ctx: MenuCtx): void {
  const el = h('div', 'screen dim');
  const panel = h('div', 'panel');
  // Named as printed on the player's keyboard: the bindings are positions, so AZERTY moves with Z Q S D.
  const k = (code: string) => ctx.keys.label(code);
  const kb: Array<[string, string]> = [
    ['Move / Drive', ['KeyW', 'KeyA', 'KeyS', 'KeyD'].map(k).join(' ')],
    ['Look / Aim', 'Mouse'],
    ['Sprint', k('ShiftLeft')],
    ['Walk (hold)', k('KeyZ')],
    ['Crouch', k('KeyC')],
    ['Take cover / Leave it', k('KeyX')],
    ['Jump / Roll (aiming) / Handbrake', k('Space')],
    ['Shoot / Punch / Throw', 'Left click'],
    ['Aim / Throwing arc / Sniper scope', 'Right click'],
    ['Scope zoom (sniper rifle)', 'Mouse wheel'],
    ['Water cannon (fire truck)', 'Left click'],
    ['Enter / Exit vehicle', k('KeyF')],
    ['Interact / Horn', k('KeyE')],
    ['Ride Route 99 / Request stop', [k('KeyE'), k('KeyF')].join(' / ')],
    ['Headlights (in a vehicle)', k('KeyL')],
    ['Reload / Next radio', k('KeyR')],
    ['Car radio dial', k('KeyJ')],
    ['Weapons', `1-${weaponKeyCount()}, ${k('KeyQ')}, wheel`],
    ['Side job / Street run', k('KeyT')],
    ['Phone (on foot) / Answer a call', k('Tab')],
    ['Camera view', k('KeyV')],
    ['Look back (in a vehicle)', `hold ${k('KeyC')}`],
    ['Map', k('KeyM')],
    ['Pause', `Esc / ${k('KeyP')}`],
  ];
  // As Input.poll() binds them: several buttons do one thing on foot and another in a vehicle.
  const pad: Array<[string, string]> = [
    ['Move / Steer', 'Left stick'],
    ['Look', 'Right stick'],
    ['Shoot (on foot) / Accelerate', 'RT'],
    ['Aim (on foot) / Brake', 'LT'],
    ['Jump / Roll while aiming (on foot)', 'X'],
    ['Take cover (on foot)', 'D-pad left'],
    ['Shoot from a vehicle', 'X'],
    ['Water cannon (fire truck)', 'X'],
    ['Handbrake', 'RB / A'],
    ['Sprint', 'A'],
    ['Enter / Exit', 'Y'],
    ['Reload', 'B'],
    ['Weapons (LB in a vehicle)', 'LB / RB'],
    ['Horn (in a vehicle)', 'L3'],
    ['Headlights (in a vehicle)', 'B'],
    ['Camera view', 'R3'],
    ['Look back (in a vehicle)', 'hold R3'],
    ['Interact', 'D-pad up'],
    ['Ride Route 99 / Request stop', 'D-pad up / Y'],
    ['Radio (in a vehicle)', 'D-pad left/right'],
    ['Side job / Street run', 'D-pad down'],
    ['Phone (on foot) / Answer a call', 'D-pad right'],
    ['Map / Pause', 'Back / Start'],
  ];
  const grid = (rows: Array<[string, string]>) => `<div class="keys">${rows.map(([a, b]) => `<div><span>${a}</span><span>${escapeHtml(b)}</span></div>`).join('')}</div>`;
  panel.innerHTML = `<h2>CONTROLS</h2><h3>Keyboard &amp; mouse</h3>${grid(kb)}<h3>Gamepad</h3>${grid(pad)}
    <h3>Tips</h3><p>Steal any car with <kbd>${escapeHtml(k('KeyF'))}</kbd>, even with someone inside. In a road car, tap <kbd>${escapeHtml(k('KeyV'))}</kbd> or R3 to cycle between near chase, far chase and the driver's seat. Lose the cops by breaking line of sight or by driving into a Spray Shack. Hidden packages, stunt ramps and rampages are scattered across Saint-Azur. Drive a taxi or police car and press <kbd>${escapeHtml(k('KeyT'))}</kbd> for side jobs.</p>
    <h3>Street runs</h3><p>Choose a course from the title screen, or press <kbd>${escapeHtml(k('KeyT'))}</kbd> in an ordinary road car to find the nearest run. Stop in the start gate, then follow the gold route through every checkpoint in order. Brake before the corners and use the handbrake to turn sharply. Gold, silver and bronze finishes pay cash; your best time is saved. Press <kbd>${escapeHtml(k('KeyT'))}</kbd> again to cancel.</p>`;
  pushScrolling(ctx, el, panel);
}
