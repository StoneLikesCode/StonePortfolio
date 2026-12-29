import { paint } from './icons95';
import { flight, only } from './pocket';

const BOW = [
  '....kkkk........',
  '...koooTk.......',
  '...kskkooTk.....',
  '....s..kooTk....',
  '....s...kook....',
  '....s...kooTk...',
  'c...s....kook.A.',
  '.cwwwwwwwwwwwwAA',
  '.cwwwwwwwwwwwwAA',
  'c...s....kook.A.',
  '....s...kooTk...',
  '....s...kook....',
  '....s..kooTk....',
  '...kskkooTk.....',
  '...koooTk.......',
  '....kkkk........',
];

const SUNDIAL = [
  '................',
  '.........kk.....',
  '.......kkSk.....',
  '......kssSk..yy.',
  '......kshSk.yyyy',
  '......kshSk.yyyy',
  '......kssSk..yy.',
  '......kssSk.....',
  '......kssSk.....',
  '......kssSk.....',
  '.....kssSSk.....',
  '.....kssSSk.....',
  '.GGGGkssSSkGGGG.',
  'GGDDDDDssSGGGGGG',
  'GDDDDDGGGGGGGGGG',
  '.GGGGGGGGGGGGGG.',
];

const COLORS: Record<string, string> = {
  k: '#0b1116', o: '#8a5a2b', T: '#c08a4a', s: '#dfe6ea', w: '#d8cfb8', A: '#ff9a3c', c: '#3c9aff',
  S: '#a7ab9c', h: '#fff5c0', y: '#ffd75e', G: '#4d8a4a', D: '#25483f',
};

/**
 * Fills a panel's video box, if it has been given a video.
 *
 * @remarks
 * Nothing is requested from YouTube until the visitor presses play.
 *
 * @returns Stops the video and brings back the play button.
 */
function video(panel: HTMLElement) {
  const box = panel.querySelector<HTMLElement>('.video');
  const id = box?.dataset.youtube;
  if (!box || !id) return () => {};
  const play = document.createElement('button');
  play.type = 'button';
  play.textContent = `▶ ${box.dataset.title}`;
  play.addEventListener('click', () => {
    const frame = document.createElement('iframe');
    frame.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1`;
    frame.title = box.dataset.title!;
    frame.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture';
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    box.replaceChildren(frame);
  });
  const reset = () => box.replaceChildren(play);
  reset();
  return reset;
}

/**
 * Connects a slot in the inventory to a panel about the project.
 *
 * @param name - Address of the project after the `#`. The slot is `<name>-item` and the panel `<name>`.
 * @param art - Icon of the project.
 * @param change - Called when the project is taken out or put away.
 */
function project(name: string, art: string[], change: (out: boolean) => void = () => {}) {
  const item = document.getElementById(`${name}-item`)!;
  const panel = document.getElementById(name)!;
  const root = document.documentElement;
  const stopVideo = video(panel);
  let isOpen = false;
  item.prepend(paint(art, COLORS));
  const trip = flight({ item, icon: () => paint(art, COLORS), art, sheet: panel, target: panel, windows: [panel] });

  function open() {
    if (isOpen) return;
    only(self);
    isOpen = true;
    panel.hidden = panel.inert = false;
    panel.scrollTop = 0;
    root.classList.add('reading');
    item.setAttribute('aria-pressed', 'true');
    history.replaceState(null, '', `#${name}`);
    panel.focus({ preventScroll: true });
    trip.fly(true, () => {});
    change(true);
  }

  /** Closes the panel, at once if `now` is set. */
  function close(now = false) {
    if (!isOpen) return;
    isOpen = false;
    stopVideo();
    const inside = panel.contains(document.activeElement);
    panel.inert = true;
    root.classList.remove('reading');
    history.replaceState(null, '', location.pathname + location.search);
    trip[now ? 'skip' : 'fly'](false, () => {
      panel.hidden = true;
      item.setAttribute('aria-pressed', 'false');
    });
    if (inside) item.focus({ preventScroll: true });
    change(false);
  }

  const self = { open, close, isOpen: () => isOpen, wanted: () => location.hash === `#${name}` };
  item.addEventListener('click', () => (isOpen ? close() : open()));
  panel.querySelector('.shut')!.addEventListener('click', () => close());
  return self;
}

/** Portal Bow. Calls `hold` when the visitor picks up the bow or puts it back. */
export const portalBow = (hold: (held: boolean) => void) => project('portalbow', BOW, hold);

/** The notes on how this site is made. */
export const sundial = () => project('sundial', SUNDIAL);
