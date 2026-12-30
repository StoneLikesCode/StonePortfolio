# Stone Casey, a sundial

A portfolio that is also a working sundial. The tall stone casts a shadow, and the
stone it lands on is the page you read. It opens at the visitor's local time, with
the moon standing in for the sun after dark.

    npm install
    npm run dev       # http://localhost:5173
    npm run build     # static site in dist/, runs on any host

There are no runtime libraries. The scene is one WebGL 2 fragment shader, and the pirate
ship and its deck have one each.

| To change | Edit |
| --- | --- |
| The words and links | `index.html` |
| Colors for each time of day, and the alternate palettes | `src/palettes.ts` |
| Stones, landscape, water, sky | `src/scene.frag` |
| The pirate ship: where it lies, how far out and how big | `src/ship.ts` |
| The pirate ship: hull, sails, flag and lanterns | `src/ship.frag` |
| What is lying on its deck, and where | the `deck` section of `index.html` |
| The deck itself, and the drawings for ambitions | `src/deck.frag`, `src/deck.ts`, `src/deck.css` |
| The black glass in front, its loading bar, its words and how it breaks | `src/glass.ts`, `src/glass.css` |
| The flight behind the crow: its path and its length | `src/voyage.ts` |
| Crow and numerals, pixel by pixel | `src/sprites.ts` |
| The notes the stones play, the wind, the waves and the crickets | `src/sound.ts` |
| The icons on the Integration page | `src/skills.ts`, `src/skills.css` |
| Portal Bow's portals | `src/portals.ts` |
| The project slots, their panels and the bounce | `src/projects.ts`, `src/pocket.ts`, `src/remote95.css` |
| The playable Remote 95 | `src/remote95.ts`, `src/remote95.css`, `src/icons95.ts` |
| Dial, dragging, layout, the ending | `src/main.ts` |

## Things to find

- The site opens behind black glass. Three clicks, wherever you like, and it falls.
- Drag, scroll or use the arrow keys to move the sun. Keys 1 to 5 jump to a stone.
- Click a stone to hear its note, the water to make ripples, or the crow to annoy it.
- Let the shadow rest on all five stones. Then strike the tall one.
- Pick up the remote beside "Things I make", or go straight to it at `#remote95`. The sundial is its TV.
- Pick up the Portal Bow (`#portalbow`) and shoot the picture twice. The crow uses the portals too. `#sundial` opens the notes on how this is made.
- Click the coin beside "Things I make", but keep an eye on the crow. It is the one who strikes the stones, and it will not while it has the coin. The other secret tracks the stones you have lit.
- At noon the sun lines up with the eye of the stone.
- Click the pirate ship, and the camera follows the crow aboard. Click again to skip the flight. `#deck` goes straight there, and the stones on the horizon lead back.

In development, `dev.set(17.4)` in the console jumps to an hour, `dev.seen(5)` triggers the ending, and `dev.ship({ across: 0.7, out: 110 })` moves the ship.

"Just the words" shows a plain page. The same page appears if WebGL 2 is missing.
Reduced-motion settings are respected.

Fonts: Jacquard 24 and DotGothic16, both under the SIL Open Font License.
