# Closet Lens

A Lens for Snap's Specs that shows secondhand tops at their real size, so you can compare them with clothes you already own before you buy.

![A striped fitted tee dropped on the outline of my favorite fitted tee. It's almost the same size, and the small differences are listed below it](demo/preview.gif)


**Watch the full 45 second demo:**

https://github.com/user-attachments/assets/4d92e11b-9225-4437-89a3-548762897f03


## Why I made it

A size tag doesn't tell you much when you buy clothes secondhand. An XS from one brand can be a medium from another, and "21.5 inches pit to pit" is hard to picture. What I really want to know is how a top compares to one that already fits me.

## What it does

- **Hangs listings at life size.** Each top is drawn from its real measurements in inches.
- **Turns to face you.** Point at a top on the rack and it comes forward with its size and price.
- **Compares with your own clothes.** Drop a listing on the orange outline of a top you own. The shoulders line up, and a label tells you things like "4 in longer".
- **Picks a fair match.** Oversized tees go against your favorite oversized tee, fitted tees against your favorite fitted tee, and tanks against your favorite tank. You can also switch tops yourself.

## How it works

Lens Studio measures the world in centimeters, so a 20 inch wide top is drawn exactly 50.8 units wide. Listings can be moved and turned, but never resized, because then the comparison would be wrong.

| File | What it does |
|---|---|
| [`GarmentPanel.ts`](Assets/Scripts/GarmentPanel.ts) | Builds one top at real size: photo, outline, hanger and price tag |
| [`ClothingRack.ts`](Assets/Scripts/ClothingRack.ts) | Hangs the tops, turns them to face you and swings them on the rail |
| [`CompareController.ts`](Assets/Scripts/CompareController.ts) | Decides which of your tops to compare with and lines up the shoulders |
| [`FitComparison.ts`](Assets/Scripts/FitComparison.ts) | Turns two sets of measurements into "1 inch wider" |
| [`StripMesh.ts`](Assets/Scripts/StripMesh.ts) | Draws lines as thin meshes for the outlines, rail and hangers |
| [`trace_garments.py`](tools/trace_garments.py) | Cuts each top out of a floor photo and traces its outline |

A few choices I made along the way:

- **Black fabric gets a gray outline.** Specs can only add light, so black shows up as see-through.
- **Only a narrow strip of each hanging top can be pinched.** Otherwise a wide tee facing you would block the ones next to it.
- **Differences are rounded to half an inch.** Measuring fabric by hand isn't more exact than that.
- **Shoulders are skipped when you compare a tank with a tee.** Straps are always narrower than sleeve seams, so the number wouldn't say anything about fit.

## Try it

1. Install [Lens Studio](https://ar.snap.com/lens-studio) 5.26 or newer.
2. Open `closet-lens.esproj`.
3. In the Preview panel, point at a top, then drag it onto the orange outline. A click works as a pinch.

## Where it stands

- I've only tested it in the Lens Studio preview with simulated input, not on real Specs.
- I took the photos and measured the clothes myself. The listings are samples, not a live feed from a resale app.
- [`SPEED.md`](SPEED.md) has early performance numbers and explains what the preview can't measure.

Next, I'd like to try it on real Specs, make the photos lighter and load real listings.

Built with TypeScript, Lens Studio and Snap's Spectacles Interaction Kit, with help from Claude Code.
