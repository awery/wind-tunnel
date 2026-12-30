# Wind Tunnel

Put a shape in moving air and watch the smoke show what the air does: how it splits round a wing, how swirls peel off a post in a regular row, what the wake behind a car or a cyclist looks like. Change the speed, the angle and the shape, and read lift and drag.

The air is worked out live, on the graphics card, in the browser. The forces are measured from that simulated air, and where somebody has published a figure for the real thing, it stands beside them.

## Running it

Needs Node 22.12 or newer (an even version: 22, 24, 26), and a browser with WebGL2 on a real graphics chip. The one built into a laptop will do.

```sh
npm install
npm run dev        # then open http://localhost:5203
```

| Command | What it does |
|---|---|
| `npm run build` | Check the types and build the static site into `dist/` |
| `npm run preview` | Serve the built site |
| `npm test` | Tests of the shapes, the numbers and the experiments; the simulation itself needs a graphics card and is checked by `npm run validate` |
| `npm run validate` | Run the tunnels on cases with known answers and print the table below (needs Chrome; add words such as `-- wing ball` to pick cases) |
| `npm run thumbs` | Take the pictures on the shape cards again |
| `npm run models` | Export the models again from the neighbouring projects (see [Where the shapes come from](#where-the-shapes-come-from)) |

## Using it

**Shapes.** The flat tunnel shows a thin slice of air in fine detail: a round post, three wings, a streamlined post, a square bar, a plate, two posts in a row and a bridge deck. The other one is a full tunnel you can look round: a VW Golf 8, a Volvo EX30, a VW Multivan T7, a Porsche 917 K, one or two cyclists, a trophy truck, a blocky tank, a steam locomotive, a TGV, a Canadair, a helicopter, a wing with tips, the same wing with winglets, a ball and a crate. The shape is part of the address, for example `#wing` or `#golf`.

**Draw your own.** The button above the shapes opens a sheet of paper. Draw an outline in one go; it closes by itself. More outlines make more parts, such as a wing with a flap. With "Same above and below" it is enough to draw one half. The drawing is kept in the browser.

**Wind.** Speed, angle and spin act while the air runs. "Air" goes from real air to something like honey, which shows how much the stickiness of air matters. "Floor runs" moves the ground with the wind and turns the wheels, as on a real road. The aircraft have a control for their propellers or rotors.

**Smoke and pictures.** Smoke comes as lines, as puffs or, in the flat tunnel, in two colours. Drag in the flat tunnel to blow smoke by hand; scroll to zoom, and hold Shift, the right button or two fingers to move the picture. Behind it you can show the speed of the air, its pressure or its swirl; in the full tunnel that picture is a cut you can move, and the pressure can be painted on the shape.

**Numbers.** Lift and drag in newtons, as coefficients, and the power it takes to push the shape through the air. They are averages: after every change the air needs a moment to settle, and the panel says when it has. A Reynolds number, the beat of the swirls and the slow motion factor are under "The air", and for the two wings with ends the drag that goes into the swirls behind their tips. Press any of them, or the small "i" beside it, to read what it means and how it is worked out, with the numbers of that moment filled in.

**Try this.** Eleven small experiments set up the tunnel step by step and say what to look for.

**Display.** Metric or US units, how fine the grid is, and how many lines of smoke. Unless you choose a grid, each visit begins by timing the graphics card for half a second and takes the finest one it has time for. Space stops the air, R clears it.

## How far to trust it

What `npm run validate` measures on the medium grid. "Off by" is how far a value lies outside the published range.

| Case | What | Here | Published | Off by |
|---|---|---|---|---|
| Round post, Reynolds number 20 | drag | 2.16 | 2 to 2.1 | +3% |
| Round post, Reynolds number 40 | drag | 1.63 | 1.5 to 1.6 | +2% |
| Round post, Reynolds number 100 | drag | 1.40 | 1.3 to 1.4 | within |
| Round post, Reynolds number 100 | swirls (Strouhal number) | 0.169 | 0.16 to 0.17 | within |
| Round post, 50 km/h | drag | 1.31 | 1.08 to 1.27 | +3% |
| Round post, 230 km/h | drag | 0.36 | 0.29 to 0.34 | +7% |
| Streamlined post, 50 km/h | drag | 0.20 | 0.04 to 0.08 | +149% |
| Square bar | drag | 2.51 | 2 to 2.21 | +14% |
| Flat plate | drag | 3.61 | 1.95 to 2.05 | +76% |
| Wing (NACA 4412), 0° | lift | 0.35 | 0.34 to 0.46 | within |
| Wing (NACA 4412), 4° | lift | 0.75 | 0.77 to 0.89 | −3% |
| Wing (NACA 4412), 8° | lift | 1.05 | 1.14 to 1.26 | −7% |
| Wing (NACA 4412), 12° | lift | 1.61 | 1.41 to 1.53 | +5% |
| Wing (NACA 4412), 16° | lift | 1.44 | 1.39 to 1.51 | within |
| Even wing (NACA 0012), 8° | lift | 0.78 | 0.8 to 0.92 | −2% |
| Ball, 36 km/h | drag | 0.52 | 0.4 to 0.47 | +9% |
| Ball, 130 km/h | drag | 0.25 | 0.09 to 0.1 | +145% |
| Crate | drag | 1.11 | 1.05 to 1.07 | +4% |
| VW Golf 8 | drag | 0.37 | 0.27 to 0.28 | +29% |
| Volvo EX30 | drag | 0.40 | 0.27 to 0.29 | +40% |
| VW Multivan T7 | drag | 0.43 | 0.29 to 0.31 | +40% |
| Porsche 917 K | drag | 0.39 | 0.4 to 0.43 | −3% |
| Porsche 917 K | lift | 0.07 | -0.32 to -0.29 | −125% |
| Cyclist, drag area in m² | drag | 0.38 | 0.24 to 0.33 | +15% |
| Wing with tips, 10° | lift | 0.82 | 0.85 to 0.96 | −3% |
| Wing with tips, 10° | swirl drag for the lift | 0.137 | 0.106 to 0.112 | +23% |
| Wing with winglets, 10° | lift | 1.00 |  |  |
| Wing with winglets, 10° | swirl drag for the lift | 0.111 |  |  |

The same command checks what is not about any real shape: air over a floor that suddenly stops, which can be worked out exactly (within 3%), the same post in both tunnels (the same drag), posts and balls that spin fast, where the forces have to stay within bounds, and the wing with tips moved about between the cells, which must change its lift by less than 10% (it is 6%).

What to keep in mind:

- **Trust how things change more than any one figure.** That a tail cuts drag, that a wing stalls, that a second rider saves a lot: these come out right. The figures themselves are rougher. The second cyclist, for one, saves about half here, against 30 to 50% in published studies.
- **Wings** in the flat tunnel come within about 10% of the measured lift until they stall. The wing with tips, in the full tunnel, has too little lift: 4 to 9% on the medium grid, 12% on “Fine” and 15% on “Finest”. How it happens to lie between the cells changes its lift by 6% on the medium grid and 1% on “Fine”, but its drag still by a quarter on the medium one, where the wing is only two cells thick. It does not stall: its lift goes on growing up to 25°, where a real wing would long have lost some. The drag of wings, and that of the streamlined post, reads several times too high: they have so little of it that the thin layer of slow air on their skin counts, and that is far thinner than a cell.
- **Winglets** take about a fifth off the drag that goes into the swirls behind the tips, for the same lift, at angles from 5° to 25°. The drag as a whole does not show it: most of what a wing reads here is friction that the grid adds, and the skin of the winglets adds to that. So the panel gives the swirls a number of their own. They are read from how fast the air goes up, down and sideways in a cut one depth of the wing behind it. Most of the gain comes from the winglets making the wing wider, for they lean outwards: a flat wing as wide as that does nearly as well.
- **Plates and bars seen from the end** can read too high in the flat tunnel. Real swirls break up along the length of the shape; in a slice they cannot. The flat plate suffers most.
- **The fall in drag of a round post at high speed** is there, but where it lands depends on the grid: between 0.2 and 0.55 for a measured 0.3.
- **Round shapes in three dimensions** still read too much drag: the cars and the van some 30 to 40%, the cyclist 15%, and a fast ball reads two and a half times what it should. A finer grid hardly changes that: the Golf reads 0.37 on “Medium”, 0.36 on “Fine” and 0.37 on “Finest”. Part of what is left comes from the air on the grid, which is thicker than real air.
- **The Porsche** comes close in drag on the medium grid, but partly by luck: it reads 0.39 on “Medium”, 0.47 on “Fine” and 0.36 on “Finest”, and no air goes through its radiator as it did in the real one.
- **Lift near the ground** changes a good deal with the grid. The panel marks it as rough. For the Porsche it is plainly wrong: the real car was pushed down (−0.31), this one is lifted on every grid (0.07 to 0.51). The gap below it is only one or two cells high, too few for the air that rushes through.
- **Below the tank and the locomotives** the space between the wheels is closed off, for it is about one cell wide.
- The helicopter's rotors and the Canadair's propellers are discs that push the air, not turning blades. The lift shown is that of the body alone.

## How it works

The simulation is a lattice Boltzmann method. Each cell of a grid holds how much air is on its way to each of its neighbours: 9 directions in the flat tunnel, 19 in the full one. A step moves all of it one cell on, then lets what met in each cell settle a little. How little decides how thick the air is. It needs no more than a look at the neighbours, which is what a graphics card does best.

- **The grid** is written in WebGL2 fragment shaders with several textures at once. Only the difference from undisturbed air is stored, so that 16-bit numbers are enough.
- **Small swirls** that fall between the cells are stood in for by a Smagorinsky model.
- **The surface** lies between cells, at its true distance (Bouzidi's rule), so round shapes are not staircases. The force is what the air hands over to the surface, cell by cell.
- **Thin layers along the surface** are far below a cell at the speed of a car. There the air may slide along the wall, but not freely, and it lets go where the pressure climbs too steeply along the way.
  - In the flat tunnel how much it slides depends on the speed, and the climb that makes a wing stall was set by hand to match known wings and posts.
  - In the full tunnel both are worked out in each cell. The air slides just so fast that the wall holds it back as much as the law of the wall says (Werner and Wengle's form of it). It lets go when the climb is more than the slow layer bears: little while that is smooth (Thwaites), some twenty times as much once it is stirred up (Buri). None of these numbers was fitted to the shapes here. Buri's was written down from memory, but it matters little: 40% more or less changes the drag of the Golf by some 4%.
  - Shapes with sharp edges do without it: there the air lets go at the edges, whatever its speed.
  - A wing lifts as much as it does because the air leaves it the way its tail points (the Kutta condition). On the grid that tail is a cell thick and round, and air that slides would slip round it, more or less so as the tail happens to lie between the cells: moving the wing by a fraction of a cell changed its lift by up to 40%. So the air within two and a half cells of the tail is held to that way, and the push it takes is counted with the lift and drag. Only the two wings with ends have this: where the tail runs has to be known, and for the Canadair, which is a finished model, it is not.
- **The walls of the tunnel** squeeze the air past the shape. The readings are corrected for it with the formulas that real tunnels use. A long body such as a train is counted for no more than it narrows the way.
- **The wind on the grid** goes with the square root of the real one. In proportion, a tenth of the wind would take ten times as long to watch. So more wind looks like more, and what changes with it is the slow motion factor.
- **3D models** are turned into a solid first. Holes narrower than a cell are closed, wires are left out, and thin sheets are made just thick enough to hold the air back.

| Folder | What is in it |
|---|---|
| [src/flow](src/flow) | The two simulations, straight on WebGL2 |
| [src/shapes](src/shapes) | The catalogue, outlines, models, and the way from a model to a solid |
| [src/tunnel](src/tunnel) | A shape in its tunnel: scales, smoke, averages |
| [src/view](src/view) | What is drawn: the flat view, and the scene in Three.js |
| [src/ui](src/ui) | Panels, chart, drawing sheet, experiments |
| [tools](tools) | Validation, pictures and the export of models; none of it is part of the site |

## Where the figures come from

- Post, square bar, plate, crate, streamlined post: [drag tables after White, Fluid Mechanics](https://volupe.com/support/c_d-and-c_l-calculation/).
- VW Golf 8: 0.275, as Volkswagen gives it, from [auto motor und sport, 2019](https://www.auto-motor-und-sport.de/neuheiten/vw-golf-8-cockpit-motor-preis-bilder-marktstart/).
- Volvo EX30: 0.28, from [Goodwood Road & Racing, 2024](https://www.goodwood.com/grr/car-reviews/volvo/volvo-ex30-twin-motor-performance-ultra/).
- VW Multivan T7: 0.30, as Volkswagen gives it, from [auto motor und sport, 2021](https://www.auto-motor-und-sport.de/neuheiten/vw-bus-t7-multivan-2021-marktstart-fotos-daten-design-motoren-hybrid/).
- Porsche 917 K: drag 0.417 and lift −0.306, from Paul Frère's *The Racing Porsches*, as quoted by [Mulsanne's Corner](https://www.mulsannescorner.com/aerodatabaseporsche917k.html), which does not say how they were measured. They are for the car of 1971; the one here is that of 1970.
- Cyclists: [Crouch and others, Riding against the wind, 2017](https://link.springer.com/article/10.1007/s12283-017-0234-1).
- Drag of a post against the Reynolds number: the usual textbook curve, read off by eye. Drag of a ball: Morrison's fit to measurements. Lift of the wing sections: Abbott & von Doenhoff, *Theory of Wing Sections*. **These three were written down from memory, not checked against the source**, and the values for the wings are approximate.
- Lift of the wing with tips, and the drag of its swirls: lifting-line theory, worked out rather than measured. For the wing with winglets no figure was found.

For the truck, the tank, the locomotives and the aircraft no figure was found, and the panel says so.

## Where the shapes come from

The steam locomotive and the TGV are from Engine Workbench (the TGV is its power car twice, back to back), the trophy truck from Baja Racer, the blocky tank from Block Breaker, the Canadair and the helicopter from Fire Fighter. They were exported once into [public/models](public/models), so this project runs without the others. `npm run models` makes them again if those projects lie next to this one. The cars, the cyclists and the wings are built in code here. The outlines of the cars were read off their makers' own drawings: the Golf's and the EX30's in the rescue sheets for fire brigades ([Volkswagen](https://euroncaprescuesheets.blob.core.windows.net/rescuesheets/Volkswagen/Volkswagen_Golf__Hatchback_2020_5d_GD_EN.pdf), [Volvo](https://euroncaprescuesheets.blob.core.windows.net/rescuesheets/Volvo/Volvo_EX30__SUV_2024_5d_Electric_EN.pdf)), the Multivan's in Volkswagen's [guide for body builders](https://storage.customized-solution.com/csp-public/content/Technische-Informationen/Multivan/Aufbaurichtlinie-T7-Multivan-DE-48-2024.pdf). Widths, lamps and trim follow photographs. The Porsche has the length, width, height, wheelbase and track that are published; everything else, such as the height of its tail and of the gap below it, was judged by eye from [photographs of the car in Porsche's museum](https://commons.wikimedia.org/wiki/File:1970_Porsche_917_KH_(short-tail)_number_23_(Ank_Kumar,_Infosys_Limited)_02.jpg). The look of the panels follows Engine Workbench.
