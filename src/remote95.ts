import { ICONS, paint } from './icons95';
import { flight, only } from './pocket';
import * as sound from './sound';

/**
 * A working copy of Remote 95 (https://github.com/StoneLikesCode/Remote95).
 *
 * @remarks
 * The real one controls a Google TV. This one treats the sundial as the TV, through {@link TV}.
 */
export interface TV {
  /** Hour being shown, or the one the dial is on its way to. */
  hour(): number;
  /** Moves the dial to an hour by the shortest route. */
  goTo(hour: number): void;
  /** Moves the dial by a number of hours. */
  skip(hours: number): void;
  /** Moves to the next stone, 1 for later and -1 for earlier. */
  step(dir: 1 | -1): void;
  /** Returns to the visitor's local time. */
  home(): void;
  /** Starts or stops the day running by itself. Returns whether it is now running. */
  play(): boolean;
  /** Sends the crow to the tall stone, or back down. */
  crow(up: boolean): void;
  /** Strikes the stone under the crow. */
  strike(): void;
  /** Changes the palette and returns its name. */
  look(): string;
  /** Shows the page without the picture. */
  words(): void;
  /** Turns sound on or off. */
  mute(): void;
  /** Titles of the pages, in order. */
  pages: string[];
  /** Index of the page being shown. */
  page(): number;
  /** Swings the shadow to a page. */
  open(i: number): void;
}

const $ = (id: string) => document.getElementById(id)!;
const root = document.documentElement;
const HASH = '#remote95';
const MARQUEE = '*** WELCOME 2 REMOTE 95!!! *** Now connected to a SUNDIAL *** Sign my guestbook! *** Best viewed at 800x600 ';

/** The starfield tile, with the stars where the app puts them. */
function stars() {
  const grid = Array.from({ length: 64 }, () => Array<string>(64).fill('k'));
  for (const [x, y] of [[5, 9], [22, 3], [40, 14], [58, 6], [13, 30], [33, 27], [50, 38], [3, 47], [27, 52], [45, 59], [61, 28], [18, 41]])
    grid[y][x] = 'g';
  for (const [x, y, k] of [[11, 17, 'w'], [47, 24, 'y'], [30, 44, 'w'], [56, 52, 'c']] as const) {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) grid[y + dy][x + dx] = k;
    grid[y][x] = 'w';
  }
  return paint(grid.map((r) => r.join(''))).toDataURL();
}

/** Each button: its key, icon, label and shortcut. */
type Key = [key: string, icon: string, label: string, shortcut: string];
const NAV: Key[] = [['POWER', 'power', 'Power', 'P'], ['BACK', 'back', 'Back', 'Backspace'], ['HOME', 'home', 'Home', 'H']];
const PAD: Key[] = [
  ['UP', 'up', 'Up', 'Up arrow'], ['LEFT', 'left', 'Left', 'Left arrow'], ['OK', '', 'OK', 'Enter'],
  ['RIGHT', 'right', 'Right', 'Right arrow'], ['DOWN', 'down', 'Down', 'Down arrow'],
];
const MORE: Key[] = [['SETTINGS', 'gear', 'Settings', 'S'], ['YOUTUBE', 'youtube', 'YouTube', 'Y'], ['MENU', 'menu', 'Menu', 'N']];
const PLAY: Key[] = [['REWIND', 'rewind', 'Rew', '< or ,'], ['PLAY', 'play', 'Play/Pause', 'Space'], ['FORWARD', 'ffwd', 'FF', '> or .']];
const VOLUME: Key[] = [['QUIETER', 'vol_down', 'Vol -', '-'], ['MUTE', 'mute', 'Mute', 'M'], ['LOUDER', 'vol_up', 'Vol +', '+']];

/** Keyboard shortcuts, the same as in the app. Esc is left out because it closes the window here. */
const KEYBOARD: Record<string, string> = {
  arrowup: 'UP', arrowdown: 'DOWN', arrowleft: 'LEFT', arrowright: 'RIGHT', enter: 'OK', backspace: 'BACK',
  h: 'HOME', ' ': 'PLAY', '+': 'LOUDER', '=': 'LOUDER', '-': 'QUIETER', m: 'MUTE', s: 'SETTINGS', p: 'POWER',
  y: 'YOUTUBE', n: 'MENU', ',': 'REWIND', '<': 'REWIND', '.': 'FORWARD', '>': 'FORWARD',
};

/**
 * Builds the remote and connects it to the sundial.
 *
 * @param tv - What the buttons control.
 */
export function plugIn(tv: TV) {
  const desk = $('desk');
  const win = $('remote95');
  const covered = ['stage', 'dial', 'pages', 'tools'].map($);
  let isOpen = false;
  let on = true;
  let opener: Element | null = null;

  /** Hours to return to with the Back button. */
  const trail: number[] = [];

  /** Shortcut of the button under the pointer, shown in the status bar as the app does. */
  let hover = '';

  /** Short message in the status bar, and when it expires. */
  let note = '';
  let noteEnds = 0;
  let presses = 0;
  try {
    presses = Number(localStorage.getItem('remote95')) || 0;
  } catch { /* storage can be blocked, and the count is not worth an error */ }

  const icon = (name: string) => `<i data-icon="${name}"></i>`;
  const row = (keys: Key[]) => `<div class="keys">${keys.map(([key, pic, label, tip]) =>
    `<button type="button" data-key="${key}" data-tip="Shortcut: ${tip.replace('<', '&lt;')}" aria-label="${label}">${pic && icon(pic)}<span>${label}</span></button>`).join('')}</div>`;
  win.innerHTML = `
    <p class="wordart" aria-hidden="true">${[...'Remote 95'].map((c) => `<b>${c}</b>`).join('')}</p>
    <p class="marquee" aria-hidden="true"></p>
    <div class="panel">
      <div class="caption">${icon('remote')}<span>Remote Control - Sundial</span><button type="button" class="shut" aria-label="Close Remote 95">×</button></div>
      <fieldset><legend>Navigation</legend>${row(NAV)}${row(PAD).replace('keys', 'pad')}${row(MORE)}</fieldset>
      <fieldset><legend>Media</legend>${row(PLAY)}${row(VOLUME)}</fieldset>
      <fieldset><legend>Apps</legend><div class="apps">${icon('globe')}<select aria-label="Launch app"></select></div></fieldset>
      <p class="status"></p>
    </div>
    <div class="footer">${icon('construction')}<p>Under construction!<br>Best viewed in Netscape Navigator</p><output class="lcd" title="Buttons you have pressed"></output></div>`;
  const item = $('item95');
  item.prepend(paint(ICONS.remote));
  win.style.backgroundImage = `url(${stars()})`;
  desk.querySelectorAll<HTMLElement>('[data-icon]').forEach((i) => i.replaceWith(paint(ICONS[i.dataset.icon!])));

  const part = <T extends HTMLElement>(s: string) => win.querySelector<T>(s)!;
  const status = part('.status');
  const counter = part('.lcd');
  const marquee = part('.marquee');
  const apps = part<HTMLSelectElement>('select');
  apps.append(new Option('Launch app...', ''), ...tv.pages.map((name, i) => new Option(name, String(i))));

  const count = () => (counter.textContent = String(presses % 1e6).padStart(6, '0'));
  count();
  const say = (s: string) => {
    note = s;
    noteEnds = performance.now() + 1600;
  };

  /** Turns the picture on or off, as on an old tube. */
  function power(to: boolean) {
    on = to;
    root.classList.toggle('tvoff', !on);
    sound.setOutdoors(on);
    covered.forEach((el) => (el.inert = !on));
  }

  /** Remembers the current hour, then does something that changes it. */
  const jump = (go: () => void) => {
    trail.push(tv.hour());
    if (trail.length > 50) trail.shift();
    go();
  };

  const actions: Record<string, () => void> = {
    BACK: () => (trail.length ? tv.goTo(trail.pop()!) : say('Nothing to go back to')),
    HOME: () => jump(tv.home),
    UP: () => tv.crow(true),
    DOWN: () => tv.crow(false),
    LEFT: () => jump(() => tv.step(-1)),
    RIGHT: () => jump(() => tv.step(1)),
    OK: tv.strike,
    SETTINGS: () => say(`Palette: ${tv.look()}`),
    YOUTUBE: () => {
      say('Launching YouTube…');
      window.open(document.querySelector<HTMLAnchorElement>('.links a[href*="youtube.com"]')!.href, '_blank', 'noopener');
    },
    MENU: () => {
      close(true);
      tv.words();
    },
    REWIND: () => jump(() => tv.skip(-6)),
    FORWARD: () => jump(() => tv.skip(6)),
    PLAY: () => say(tv.play() ? 'Playing the day' : 'Paused'),
    MUTE: tv.mute,
    QUIETER: () => sound.setLevel(sound.level() - 1),
    LOUDER: () => {
      if (!sound.isOn()) tv.mute();
      sound.setLevel(sound.level() + 1);
    },
  };

  /** Presses a button. Like a real TV, the sundial ignores everything but power when it is off. */
  function press(key: string) {
    presses++;
    count();
    try {
      localStorage.setItem('remote95', String(presses));
    } catch { /* see above */ }
    if (key === 'POWER') power(!on);
    else if (on) actions[key]();
    if (key !== 'OK' || !on) sound.click();
  }

  win.addEventListener('click', (e) => {
    const key = (e.target as Element).closest<HTMLElement>('[data-key]')?.dataset.key;
    if (key) press(key);
  });
  apps.addEventListener('change', () => {
    const i = Number(apps.value);
    if (on) {
      say(`Launching ${tv.pages[i]}…`);
      jump(() => tv.open(i));
    }
    apps.value = '';
    apps.blur();
  });
  win.addEventListener('pointerover', (e) => {
    hover = e.pointerType === 'mouse' ? (e.target as Element).closest<HTMLElement>('[data-tip]')?.dataset.tip ?? '' : '';
  });
  win.addEventListener('pointerleave', () => (hover = ''));
  // keep focus off clicked buttons, so Enter and Space stay remote keys as in the app
  win.addEventListener('mousedown', (e) => {
    if ((e.target as Element).closest('[data-key]')) e.preventDefault();
  });
  part('.shut').addEventListener('click', () => close());
  const notes = $('readme95');
  notes.querySelector('.shut')!.addEventListener('click', () => (notes.hidden = true));

  // windows move by their title bars, where there is room for that
  for (const w of [win, notes]) {
    const bar = w.querySelector<HTMLElement>('.caption')!;
    let x = 0;
    let y = 0;
    bar.addEventListener('pointerdown', (e) => {
      if ((e.target as Element).closest('button') || getComputedStyle(w).position !== 'absolute') return;
      e.preventDefault();
      const box = bar.getBoundingClientRect();
      const [x0, y0, px, py] = [x, y, e.clientX, e.clientY];
      const move = (m: PointerEvent) => {
        const dx = Math.min(innerWidth - 60 - box.left, Math.max(60 - box.right, m.clientX - px));
        const dy = Math.min(innerHeight - box.bottom, Math.max(-box.top, m.clientY - py));
        w.style.translate = `${(x = x0 + dx)}px ${(y = y0 + dy)}px`;
      };
      const end = () => {
        bar.removeEventListener('pointermove', move);
        bar.removeEventListener('lostpointercapture', end);
      };
      bar.setPointerCapture(e.pointerId);
      bar.addEventListener('pointermove', move);
      bar.addEventListener('lostpointercapture', end);
    });
  }

  const still = matchMedia('(prefers-reduced-motion: reduce)');

  const trip = flight({ item, icon: () => paint(ICONS.remote), art: ICONS.remote, sheet: desk, target: win, windows: [win, notes] });
  const self = { close };

  function open() {
    if (isOpen) return;
    only(self);
    isOpen = true;
    desk.inert = false;
    opener = document.activeElement;
    notes.hidden = false;
    desk.hidden = false;
    desk.scrollTop = 0;
    root.classList.add('remote');
    item.setAttribute('aria-pressed', 'true');
    history.replaceState(null, '', HASH);
    win.focus({ preventScroll: true });
    trip.fly(true, () => {});
  }

  /**
   * Closes the remote.
   *
   * @param now - Whether to skip the animation, for when the picture is going away too.
   */
  function close(now = false) {
    if (!isOpen) return;
    isOpen = false;
    power(true);
    desk.inert = true;
    root.classList.remove('remote');
    trip[now ? 'skip' : 'fly'](false, () => {
      desk.hidden = true;
      item.setAttribute('aria-pressed', 'false');
    });
    history.replaceState(null, '', location.pathname + location.search);
    if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
  }

  let scroll = 0;
  let nextScroll = 0;

  return {
    open,
    close,
    isOpen: () => isOpen,
    isOn: () => on,

    /** Whether the address asks for the remote. */
    wanted: () => location.hash === HASH,

    /**
     * Handles a key while the remote is open.
     *
     * @returns Whether the key was used.
     */
    key(e: KeyboardEvent) {
      if (!isOpen) return false;
      if (e.key === 'Escape') {
        close();
        return true;
      }
      const focus = document.activeElement;
      if (focus instanceof HTMLSelectElement) return false;
      if ((e.key === 'Enter' || e.key === ' ') && focus?.matches('button, a')) return false;
      const key = KEYBOARD[e.key.toLowerCase()];
      if (key && !(e.repeat && ['POWER', 'PLAY', 'MUTE', 'MENU', 'YOUTUBE'].includes(key))) press(key);
      return !!key;
    },

    /** Refreshes the marquee and status bar. */
    update(now: number) {
      if (!isOpen) return;
      if (now > nextScroll) {
        marquee.textContent = (MARQUEE.slice(scroll) + MARQUEE.slice(0, scroll)).slice(0, 38);
        if (!still.matches) scroll = (scroll + 1) % MARQUEE.length;
        nextScroll = now + 150;
      }
      const volume = sound.isOn() ? `vol ${sound.level()}/10` : 'muted';
      const text = !on ? 'TV off' : now < noteEnds ? note : hover || `TV on · ${tv.pages[tv.page()] ?? ''} · ${volume}`;
      if (status.textContent !== text) status.textContent = text;
    },
  };
}
