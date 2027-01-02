/ocean-team signature-moments: give the second half of the site moments as strong as the first half

## The problem

The opening, the cover, the Globe and the Profile are exceptional. Then the film stops. Experience,
Work, Skills, Languages and Interests are the same screen again and again: a serif title, a list,
and the same two whales crossing behind the text. "Selected work", the chapter that should prove
what I can do, has no image and nothing to touch. Contact has the whale's eye but no ending.

## The goal

Someone opens the site, and an hour later describes one moment of it to a friend. From Experience to
Contact, each chapter in this mission gets **one** event in the water that could belong to no other
chapter and that makes its content clearer. Together they finish the story the site already tells:
go down through the ocean, then come back up.

A recruiter with 60 seconds must lose nothing. The text is readable at once, and every moment happens
around it and is never needed to reach a fact, a link or the CV.

## Wave 1: build these three, best first

**1. Work: "Under the skin."** Hold and drag anywhere on the open water and a lens opens over the
whale. Inside it, the same living whale is seen as it is really made: wireframe and spine at the
centre, then the shaded 3D body, then the characters again at the rim. It keeps swimming through the
lens. The portfolio entry stops claiming "3D WebGL whale renderer" and shows it.
`whale3dRenderer.ts` already draws a G-buffer, then cells, then a composite, so this should mostly be
a mask between stages that exist, not a second whale.
The TAGE MAGE entry gets its own proof: a short real recording of the product that surfaces out of
characters into a sharp image, in the way the Profile photographs do (`profileMemoryPlate.ts`). Use a
real capture only. If you cannot record the live site, ask me for one; never draw a fake interface.

**2. Contact: "The breach."** The site has spent its whole length going down. At the very end, one
more deliberate gesture past Contact (and one quiet text control that does the same) sends the
visitor back up: about five seconds rising through every depth of the page, black to navy to
daylight, plankton streaking past, the whale overtaking the camera. It breaks the surface, hangs for
a beat, falls in a slow crown of characters, and the water settles into the cover. It never starts by
itself, any input interrupts it cleanly, and the email stays reachable until the visitor chooses to
leave.

**3. Interests: "The ocean is an instrument."** I make beats, so let visitors make one. A sonar ring
turns slowly through the open water as a 16-step loop. A tap leaves a light in the water; each time
the ring passes, it flashes and sounds. Height sets the pitch, and distance from the centre sets the
voice: deep drum, click, whale call. The whale's tail lands on the beat. It opens with a sparse
pattern already playing as light, so it is beautiful before anyone touches it. All sound is
synthesised in the existing engine (`decodeAudio.ts`, which already darkens with depth), and it is
silent until the visitor turns sound on. Build on `sonarPing.ts` and `planktonLife.ts`.

## Wave 2: plan it, then stop. Build it only after I have merged wave 1

- **Experience: "Two crossings."** For Bolloré, the hull of a container ship passes on the surface far
  above, seen from below, and its shadow slides over the whales and the page's water, never the text.
  For Freshpepper, a flat plan drawn in characters folds up into a 3D volume, for the work between
  the sales and 3D design teams. Name no client and no product.
- **Languages: "Whale song."** Each language has a spectrogram drawn in the water beside it. Choose
  one and it plays, and the whales turn toward it. The voice is mine, six short greetings I will
  record. Until I do, use a synthesised whale phrase. Never imitate or generate my voice.
- **Skills: "The shoal."** One school of glyph fish splits into the three disciplines. Point at a tool
  and the fish gather under it; a whale passes and the school parts around it.

**Leave Education quiet.** The rest is what makes the moments land. Do not touch the opening, the
Globe or the Profile, except where the breach arrives back on the cover.

## How the team works on it

Follow the ocean-team playbook, with these additions.

1. **Unit S0 first; everything depends on it.**
   - `dev/phase2.mjs` leaves `work` out of `SECTIONS`, so no visual review has ever photographed that
     chapter. Add it.
   - On Linux the harness fails: `dev/fable-cdp.mjs` defaults to a Windows Chrome path and forces
     `d3d11`. Make the launcher choose per platform. (Tested: `CHROME_PATH` pointing to a wrapper that
     adds `--no-sandbox` and replaces the angle flag with `swiftshader` works.)
   - Add a filmstrip task: N frames of one moment in a single contact sheet, at 1440 and 390.
     `visual-director` may have no browser, and this is how it judges motion.
   - Write one small scene host that mounts a chapter's moment when the chapter arrives, disposes it
     when it leaves, and runs it from the loop that already owns that canvas.
2. **Prototype before polish.** Each moment first exists as a rough version at real size on the real
   page. `visual-director` reviews the filmstrips against two questions: *Would someone show this to a
   friend? Does it say something true about this chapter?* A "no" to either means rethink it once,
   then cut it. Two unforgettable moments are better than three good ones.
3. **Challenge my ideas.** If the team has a stronger idea for a chapter, prototype it beside mine and
   show me both filmstrips.
4. **Parallel builders, separate files.** Each moment lives in its own module with its own tests. One
   owner integrates the shared files: `whale3dRenderer.ts`, `ambientWhaleRuntime.ts`, `magneticCV*.ts`
   and `xavier_h_ry_editorial_portfolio.tsx`.
5. **Ask me once**, at plan time, everything in one message, each with the default you will use if I
   do not answer:
   - A recording of TAGE MAGE, if you cannot make one.
   - Bolloré: the scope shown on the page (warehouse, robotics) does not match the CV's own wording
     (air and sea freight files). Which is right?
   - The cover says "A journey without horizons". In English that can read as "without prospects". Keep
     it, or "A journey without borders", which echoes the Profile's first line?

## What must stay true

- **The art direction in `visual-director.md` holds.** No counters, badges, cards, captions, icons or
  new interface chrome; I have rejected those before. The boldness comes from what the water, the light
  and the animals do. Text keeps its single decode animation.
- **Facts come only from `cvData.ts`.** No invented numbers, clients, logos or quotes.
- **Discoverable without a tutorial.** The water itself invites the gesture (a glint, a ripple under
  the cursor). At most one short line of text per moment.
- **Every moment has** a touch version designed for 390 px rather than shrunk to it, a keyboard path,
  a composed still frame for reduced motion, and a clean stop on a new gesture, reverse scroll, resize,
  hidden tab and lost WebGL context.
- **Readability.** Text over a moment keeps at least 4.5:1 contrast, measured on captured frames at the
  moment's brightest point.
- **Performance.** No new WebGL context, no new runtime dependency, no second animation loop on a
  canvas. Frame p95 on each changed chapter stays within 10% of the baseline, before and after measured
  on the same machine with a real GPU. If only software rendering is available, report frame pacing as
  not verified. Moments load lazily, and the first-load JavaScript grows by at most 5 KB gzipped.
- **A switch for each**, on the live site too, like `?ocean=` in `oceanExperiments.ts`: `?moments=none`
  shows the page as it is today, `?moments=breach` shows only that one.

## Done means

Wave 1 passes `loop.mjs final`. Guardian has reviewed the exact final code. The director has passed
each moment on its final filmstrips. You have walked the whole page as a visitor at 1440 and 390, top
to bottom and back.

Then push `ocean/signature-moments`, open one PR to `main`, and stop. You have my permission for that
push and that PR; merging and deploying stay mine. In the PR give me the filmstrip of each moment, a
link with its `?moments=` switch, the before and after numbers, what you cut and why, and anything you
could not verify, such as a real iPhone.
