# Asset pipeline

`npm run assets:fetch` downloads the sources, `npm run assets` builds `src/assets/**`, `src/assets/manifest.json` and `LICENSES-ASSETS.md` from them.

| File | Role |
| --- | --- |
| `sources.json` | Every download: URL, size, sha256, author, page and license (CC0 or credited CC-BY). One source per line; a source is also one row of `LICENSES-ASSETS.md`. |
| `fetch.mjs` | Downloads into `~/Projects/gta7-assets-src` (`GTA7_ASSETS_SRC` overrides), checks size and sha256, unzips archives. `--record` fills in size and hash for new sources, `--verify` never downloads. A second run downloads nothing. |
| `catalog.mjs` | What is built from the sources, one entry per line: vehicles, boats, props, PBR texture sets, the sky. Add rows here for new assets. |
| `build.mjs` | Runs the catalog through `pipeline.mjs` (models) and `textures.mjs` (PBR sets), writes the manifest and the license table, and removes outputs the catalog no longer produces. |
| `street.mjs`, `add.mjs` | The street kit: scanned walls, asphalt, the window, room, shop and leaf atlases, the hydrant. `node scripts/assets/add.mjs` adds them to `src/assets` from the source folder without touching the rest and without the network. `build.mjs` does not know them and would remove them (and put the old leaf atlas back), so run `add.mjs` after it. Kenney's zips no longer download (their URLs answer with a web page), so a full `npm run assets` needs an old source folder. |
| `bake/` | The Blender and Python scripts that made the kit's atlases from Poly Haven models and ambientCG leaves, and the sea foam; their outputs go in the source folder under `baked/`. Order: `windows.py` then `packwin.py`, `places/goods.py` and `shopart.py` (labels, posters, sleeves, neon), `rooms.py`, `roomwalls.py` (the side walls of the homes' and offices' rooms) and `shopwalls.py` (the shops' side walls and what stands in their windows), then `pack.py`, `sprays.py` and `packsprays.py` (the trees' boughs, sprays and barks), `foam.py`, `hydrant.py`. `alpine.py` and `crags.py` stand alone: the mountains' seven ground scans stacked in one picture, and the scanned cliffs and stones cut into sheets. |
| `places/` | The rooms of the shops one walks into (`src/assets/places/`), from the plans in `src/world/shopRooms.json`. Order: `surfaces.py` (walls, floors, ceilings), `goods.py` (labels, signs and posters, all drawn for the game), `arms.ts` (the game's own guns, for the gun shop's wall), then for each kind `rooms.py` in Blender (with `bank_room.py` and `flat_room.py` for the bank and the player's flat; the mesh and its light by day and by lamp, 400 samples) and `pack.mjs`. The till, the croissant and the cake are Poly Haven's. `build.mjs` does not know them and would remove them, like the street kit. |
| `landmarks/` | The Lakefront's six landmarks (`src/assets/landmarks/`), all geometry, drawn for the game in Python (`models.py`). `preview.py` renders plain pictures of them with Cycles; `export.py` bakes the normals, the sky and the light into the corners in Blender, and `pack.mjs` writes the GLBs. Their solids in `src/world/sights.ts` are written by hand to the same measures, so change both together. `build.mjs` does not know them and would remove them, like the street kit. |
| `speech/` | The speech build (`npm run speech`), apart from the rest: it renders `src/assets/speech/`, which `build.mjs` leaves alone. See [speech/README.md](speech/README.md). |
| `font.py` | Cuts the HUD's Chinese font, `src/ui/fonts/noto-sans-tc-subset.woff2`, from Noto Sans CJK TC Bold (SIL OFL 1.1) to the characters beyond ASCII in `src/audio/radio.ts` and `src/audio/stations/playlists.ts`. Run it with the speech virtual environment after `uv pip install fonttools brotli`, giving the path of `NotoSansCJK-Bold.ttc` or `NotoSansCJKtc-Bold.otf` ([noto-cjk](https://github.com/notofonts/noto-cjk)) if it is not in `/usr/share/fonts/noto-cjk/`; `tests/unit/hud_font.test.ts` fails until the font has every character the radio shows. |

## Conventions of the output

- Units are metres, +Y up, +Z forward, +X to the model's left (the sim's frame).
- Models are welded, deduplicated, pruned and meshopt-compressed (`EXT_meshopt_compression`); normals are quantised, positions stay float so geometry can be merged. Textures inside GLBs are WebP, at most 512 px unless a catalog entry asks for more, never above 1024.
- Vehicles and boats: scaled uniformly so the length equals the `VEHICLE_SPECS` length of the kind they are meant for, origin under the bounding-box centre on the ground, the wheels as separate nodes (`wheel_fl`, `wheel_fr`, `wheel_rl`, `wheel_rr`, or `wheel_rear` for one mesh on a common rear axle) centred on their axles. The manifest holds the wheel centres as `sockets`, the wheel radius, and `fit`, the model's width, height and length divided by the spec's, so a view can see how much a body sticks out before fitting it.
- Props: origin at the authored base; `scale`, `height` or `width` in the catalog set the size.
- PBR sets: `textures/<set>/{albedo,normal,orm,emissive}.webp`; albedo is sRGB, normal is OpenGL (+Y up), ORM packs occlusion (R), roughness (G) and metalness (B). Sources without an occlusion map get white.
- The sky is the Poly Haven Radiance HDR, copied unchanged (`env/sky_1k.hdr`).
- Manifest `bounds` are `{min, max}` in metres for models and `{width, height}` in pixels for textures and the sky.

## Reproducibility

The build is deterministic: glTF-transform and sharp (WebP) produce identical bytes for identical input on the same machine and package versions (`package-lock.json` pins them), so two runs, or a fresh clone sharing the source folder, give the same sha256 for every file. No tolerance is needed on the machine that built the committed files. WebP output can differ in the last bits across CPU architectures or libwebp versions; files built elsewhere should compare by dimensions and a mean absolute difference of at most 1/255 per channel.

## Adding an asset

1. Add a source (one line) to `sources.json` and run `node scripts/assets/fetch.mjs --record`.
2. Add a row to `catalog.mjs` and run `npm run assets`.
3. Commit `sources.json`, `catalog.mjs`, `src/assets/**` (manifest included) and `LICENSES-ASSETS.md`. When merging branches that both added assets, keep the union of the lines and rerun `npm run assets`.

Raw zips and source images are never committed; no committed asset may exceed 5 MB.
