import * as sound from './sound';

/** A project that can be taken out of its slot. */
interface Project {
  close(now?: boolean): void;
}
let current: Project | undefined;

/** Puts away whichever other project is out. */
export function only(p: Project) {
  if (current !== p) current?.close(true);
  current = p;
}

/** What follows the `#` in the address while no project is out. */
let home = '';

/** Shows a name after the `#` in the address, or the place the visitor is in. */
export function address(name = home) {
  history.replaceState(null, '', location.pathname + location.search + (name && `#${name}`));
}

/** Sets the place the address goes back to when a project is put away. */
export function setHome(name: string) {
  home = name;
  address();
}

/** The place in the picture that projects come from and go back to, if not their slots. */
let spot: HTMLElement | undefined;
export const pickFrom = (el?: HTMLElement) => (spot = el);

const still = matchMedia('(prefers-reduced-motion: reduce)');

/**
 * Prepares the animation of a project leaving its slot and growing into its window, or going back.
 *
 * @param o.item - The slot.
 * @param o.icon - Makes a copy of the slot's icon.
 * @param o.art - Rows of the icon, to find how much of its square it fills.
 * @param o.sheet - What slides up from the bottom instead, on upright screens.
 * @param o.target - The window the icon turns into.
 * @param o.windows - Everything that appears at the end.
 */
export function flight(o: {
  item: HTMLElement; icon: () => HTMLCanvasElement; art: string[];
  sheet: HTMLElement; target: HTMLElement; windows: HTMLElement[];
}) {
  const columns = o.art.flatMap((r) => [...r].flatMap((c, x) => (c === '.' ? [] : [x])));
  const across = Math.max(...columns) - Math.min(...columns) + 1;
  const down = o.art.filter((r) => /[^.]/.test(r)).length;

  /** Animations between the slot and the window, while they run. */
  let running: Animation[] | undefined;

  /** What to do when they end. */
  let arrive = () => {};

  return {
    /**
     * Bounces the icon out of its slot and grows it into the window, or the reverse.
     *
     * @remarks
     * Both directions share one set of keyframes. Changing direction midway turns the flight around.
     *
     * @param out - Whether the project is leaving the slot.
     * @param done - Called on arrival.
     */
    fly(out: boolean, done: () => void) {
      arrive = done;
      if (running) return running.forEach((a) => a.reverse());
      if (still.matches) {
        sound.pocket(out, 300);
        return done();
      }

      const sheet = document.documentElement.classList.contains('tall');
      const to = (sheet ? o.sheet : o.target).getBoundingClientRect();
      const size = (spot ?? o.item.querySelector('canvas')!).getBoundingClientRect();
      // from another page the slot is out of sight, so the icon grows from nothing in place
      const near = (!!spot || o.item.closest('article')!.classList.contains('on')) && size.width > 0;
      const w = size.width || 48;
      const [x1, y1] = [to.left + to.width / 2, to.top + to.height / 2];
      const [x0, y0, s] = near ? [size.left + w / 2, size.top + w / 2, 1] : [x1, y1, 0.01];
      // the drawing fills only part of its square, and ends up the shape of the window
      const tall = (to.height / w) * (16 / down);
      const wide = sheet ? tall : (to.width / w) * (16 / across);

      const icon = o.icon();
      icon.className = 'flyer';
      icon.style.width = icon.style.height = `${w}px`;
      document.querySelector('main')!.append(icon);
      const pose = (x: number, y: number, sx: number, sy = sx) =>
        `translate(${x - w / 2}px, ${y - w / 2}px) scale(${sx}, ${sy})`;
      const ms = near ? 950 : 600;
      sound.pocket(out, ms);
      const time = { duration: ms, fill: 'both', direction: out ? 'normal' : 'reverse' } as const;
      running = [
        icon.animate([
          { transform: pose(x0, y0, s), easing: 'ease-out' },
          { offset: 0.1, transform: pose(x0, y0 + 5 * s, 1.2 * s, 0.75 * s), easing: 'cubic-bezier(.2, .7, .4, 1)' },
          { offset: 0.28, transform: pose(x0, y0 - 62 * s, 1.3 * s, 1.5 * s), easing: 'cubic-bezier(.6, 0, .8, .4)' },
          { offset: 0.42, transform: pose(x0, y0 - 22 * s, 1.6 * s, 1.1 * s), easing: 'cubic-bezier(.3, 0, .3, 1)' },
          { offset: 0.74, transform: pose(x1, y1, wide * 1.06, tall * 1.06), opacity: 1, easing: 'ease-in-out' },
          { offset: 0.84, transform: pose(x1, y1, wide * 0.96, tall * 0.96), opacity: 1 },
          { transform: pose(x1, y1, wide, tall), opacity: 0 },
        ], time),
        ...(sheet
          ? [o.sheet.animate([{ translate: '0 100%' }, { offset: 0.42, translate: '0 100%', easing: 'ease-out' }, { offset: 0.8, translate: '0 0' }, { translate: '0 0' }], time)]
          : o.windows.map((el) => el.animate([
            { opacity: 0, scale: 0.94 }, { offset: 0.8, opacity: 0, scale: 0.94 }, { offset: 0.93, opacity: 1, scale: 1.02 }, { opacity: 1, scale: 1 },
          ], time))),
      ];
      running[0].onfinish = () => {
        running!.forEach((a) => a.cancel());
        running = undefined;
        icon.remove();
        arrive();
      };
    },

    /** Arrives at once, for when the picture is going away too. */
    skip(_out: boolean, done: () => void) {
      arrive = done;
      if (running) running[0].finish();
      else done();
    },
  };
}
