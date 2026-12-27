# Speed notes

Snap's target for Specs is a steady 60 frames per second, about 16 ms per frame.

These were measured in the hidden Lens Studio Preview on an M3 Pro Mac, not on Specs.
To measure again, enable the "Speed Meter" object and read the `SPEED` lines in the Logger.

## Before any speed work (December 21, 2026)

| | Closet on | Closet off | Closet adds |
|---|---|---|---|
| Script, physics and animation time per frame (median) | 1.0 ms | 0.7 ms | about 0.3 ms |
| Same, while pointing at, dragging and returning tops | 1.2 to 1.5 ms | | about 0.5 to 0.8 ms |
| Things drawn at rest | 34 | 1 | 33 |
| Mesh triangles at rest (not counting text) | 4,738 | 3,818 | 920 |

Photos: seven at 1024 x 1024, with mipmaps off. That's about 4 MB each, or 29 MB
in total, if they're held in memory uncompressed.

## What this doesn't show

- Frame rate. The Preview stays near 30 frames per second (33 to 35 ms per frame)
  even with the closet switched off, so it can't show how fast the closet runs.
- Drawing time, heat and battery use. Those need Specs.
