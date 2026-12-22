import { join } from 'node:path';

/** Each site has a plain "before" folder and the "after" folder an agent built from it. */
export const SITES_FOLDER = join(import.meta.dirname, 'sites');

const RULES = `How to build it:
- Plain HTML, CSS and JavaScript in index.html, style.css and app.js. No libraries, outside files, fonts or links: the page has no internet access. Keep data.js as it is and load it. Read only the first few lines of data.js, because it is long.
- Everything must really work, including mouse, touch and keyboard. Use requestAnimationFrame for motion, keep it smooth, scale canvases for devicePixelRatio, and respect prefers-reduced-motion.
- It is judged first by a screenshot at 1200 by 750, one second after loading. That view must be complete and striking with nothing cut off. It must also work at 390 by 844.
- Use only facts found in the data or stated here. Name the data source in small text. No slogans, no filler and no explaining how the page was made.
- Art-direct it for this subject. Avoid the usual template look: no centered hero, purple gradient, glass panels, emoji, rows of identical rounded cards, or small uppercase labels above headings. Text must be easy to read, at least 13px, with strong contrast.

How to work: build a complete first version, then use the preview tool to look at it. Judge it as a demanding design director would, and fix what is weak in composition, detail, spacing and legibility. Preview again after each round, at least four times in total, including one at 390 by 844 and one after using each main control. Finish only when it is excellent and there are no errors.`;

/** Five real, working sites. All but the drum machine use real public data. */
export const SITES = [
  {
    name: 'quake-globe', title: 'Build a 3D earthquake globe',
    prompt: `Turn this plain table into an interactive 3D globe of the last 30 days of earthquakes, using all of the USGS data in data.js.

Draw a large, beautiful globe with WebGL or canvas, bigger than the space beside it. Show land as a fine field of dots or crisp shapes from LAND, with believable shading and a thin atmosphere at the edge. Each earthquake is a glowing point sitting at its place, sized by magnitude and colored by depth, with a clear key. Points on the far side must be hidden. The globe turns slowly by itself, can be dragged with momentum, and zooms with the wheel. It starts facing the western Pacific, where most of them are.

Beside it: the total, the strongest one, and a short list of the strongest. Choosing one from the list or the globe flies the globe to it and shows its place, magnitude, depth and UTC time. Along the bottom, a day-by-day histogram doubles as a timeline: Space or a Play button replays the month, with each quake sending out a ripple as it happens, and it can be dragged.

Mood: a precise scientific instrument at night. Near-black with a warm-to-cool depth scale.

${RULES}`,
  },
  {
    name: 'mount-baker', title: 'Model Mount Baker in 3D',
    prompt: `Turn this plain table of heights into an interactive 3D terrain model of Mount Baker, Washington, using the real elevation grid in data.js.

Render the full grid with WebGL as a solid block of land cut out like a museum relief model, with visible cut sides. Light it with proper normals and a low sun that casts believable shading, ideally with soft shadows computed from the height grid. Color by height and slope: deep forest greens low down, rock on steep ground, and snow and ice high up with blue shade. Add fine contour lines that can be switched on and off. Exaggerate height only slightly and say by how much.

Drag to orbit, wheel to zoom, with smooth easing and limits so it never goes underground. A sun slider moves the light from dawn to dusk and changes its color, the shadows and the background to match. Moving the pointer over the land shows the height there. Clicking two points draws the line between them and an elevation profile along it, with distance and climb. Start with an interesting profile across the summit already shown. Mark the summit with its height from the data.

Mood: a printed alpine map brought to life, on warm paper, with one strong accent color. The mountain should fill most of the view.

${RULES}`,
  },
  {
    name: 'star-map', title: 'Chart the real night sky',
    prompt: `Turn this plain table into an interactive map of the real night sky, using the star positions, constellation lines and names in data.js.

Calculate the sky properly: convert right ascension and declination to altitude and azimuth using sidereal time for the chosen date, time and latitude and longitude. Draw a large round chart of the whole visible sky, with the horizon as its edge and north, east, south and west marked the right way round for looking up (east is on the left when north is at the top). Stars are sized by magnitude and tinted by their B-V color, with a soft glow and slight twinkle for the brightest. Draw fine constellation lines and well-placed names that never overlap, and name the brightest stars.

Start at latitude 48.78, longitude -121.81 at 22:00 local time (UTC-8) on 22 December 2026, when Orion is up. A time control scrubs through the night, so the sky wheels around the pole. Space plays it. A date control and a latitude control change the sky too. Hovering or tapping a constellation lights it up and shows its name and brightest named star. Drag to rotate the chart.

Mood: an engraved celestial atlas in deep blue-black ink with restrained gold line work, elegant serif names and a finely divided outer ring marked in degrees.

${RULES}`,
  },
  {
    name: 'warming-record', title: 'Visualize 147 years of warming',
    prompt: `Turn this plain table into an interactive visual history of global temperature, using every month of the NASA data in data.js.

The main picture is a large radial spiral on canvas: months go around the circle, distance from the center is the temperature difference, and each year is one line, colored from cold to hot. On loading, draw it quickly from 1880 to now, ending on the full picture within one second, then let people replay it slowly with Space or a Play button while a large year counter runs. Mark rings at 0, 1 and 1.5 degrees C, and state clearly that this is compared with the 1951-1980 average, not pre-industrial times.

Under or beside it, show the same record as a full-width band of yearly stripes that also works as the timeline. Moving over it lights up that year in the spiral and shows its average and its warmest month. Clicking pins a year so it can be compared with another. A switch smoothly morphs the spiral into a normal line chart and back. For the current year, say how many months it covers. Work every number out from the data.

Mood: a striking editorial graphic from a great newspaper, on a light background, with confident typography and color used only for temperature.

${RULES}`,
  },
  {
    name: 'drum-machine', title: 'Build a playable drum machine',
    prompt: `Turn this rough page into a drum machine that is a joy to play, with every sound made by the Web Audio API. There is no data.js for this one.

Eight voices by sixteen steps: kick, snare, closed hat, open hat, clap, low tom, rim and cowbell, each carefully synthesized to sound good with envelopes, noise and filters. Use a look-ahead scheduler so timing is tight. Include tempo, swing, a volume knob for each voice that turns by dragging, accents (click a lit step again), mute, clear and four good, genuinely different patterns to start from. Space plays and stops. The keys 1 to 8 play the voices live. A real-time oscilloscope shows the sound, and the current step runs clearly across the grid.

It opens with the first pattern loaded so the grid already looks alive, and stays silent until the user presses play or a pad.

Mood: a real, desirable piece of hardware seen from above, filling the view. Think of late-1970s Japanese and German audio equipment: warm off-white metal, precise printed labels, chunky buttons with physical depth that light up, real knobs with markers, and a small glowing screen. Restrained, not kitsch. No brand names.

${RULES}`,
  },
];
