# Credits: 3D models in the Ma sói village

Every model in this folder is released under **Creative Commons Zero (CC0 1.0)**:
http://creativecommons.org/publicdomain/zero/1.0/

## Kenney

By **Kenney** (www.kenney.nl).

| Files | Pack |
|---|---|
| `campfire_stones.glb`, `campfire_logs.glb`, `tree_pineTallA.glb`, `tree_oak.glb`, `rock_largeA.glb` | Nature Kit, https://kenney.nl/assets/nature-kit |
| `gravestone-round.glb`, `gravestone-cross.glb` | Graveyard Kit, https://kenney.nl/assets/graveyard-kit |

Made from the source packs in `assets/masoi-3d/kenney/` by `npm run models:masoi`: animations removed,
textures stay embedded. Thank you, Kenney.

## MakeHuman villagers

`mh-villager-1.glb` … `mh-villager-8.glb` are built from **MakeHuman / MPFB 2** (makehumancommunity.org,
https://github.com/makehumancommunity/mpfb2): its base mesh, body targets and "Game engine" rig and
weights, all CC0 (the assets licence in that repository, LICENSE.ASSETS.md). No MakeHuman skins, hair or
clothes are used: clothes, hair and skin are flat colours painted on by
`scripts/masoi-makehuman-build.py`, which seats them; `npm run models:masoi:mh` prepares the files from
`assets/masoi-3d/makehuman/`.
