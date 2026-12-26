# Nhân Sinh · Tu tiên

The four GLBs and their mobile variants are built from mathematical surfaces and a new articulated skeleton by running `node scripts/nhansinh-original.mjs` at the repository root. Coordinates are in metres, Y up, facing +Z. The models share joint names with the game pose controller. Their COLOR_0 and TEXCOORD_0 attributes drive the in-game material in person.ts. Generic viewers display the encoded palette without this material.

The supplied NhanSinh_Full_Design artwork provides F12, F13, F17, F29, O05, O06, O11 and BG01, encoded as WebP. H03 and H04 guide the sculpted hair and ornaments. The 3D shapes behind the front views are interpretations. Facial expressions and blinking are implemented in the shader.

## Adult facial geometry

Mint publishes both source GLBs under [CC0](https://creativecommons.org/publicdomain/zero/1.0/).

- [East Asian Man Head](https://mint.gg/free-3d-models/east-asian-man-head) in `scripts/heads/nam.glb`
- [East Asian Woman Head](https://mint.gg/free-3d-models/east-asian-woman-head) in `scripts/heads/nu.glb`

The character build trims the bust, fits the head to the hair and skeleton, adjusts facial proportions, generates eyelid and mouth weights and simplifies the mobile meshes. Original texture coordinates reference the derived face-nam.webp and face-nu.webp atlases. Ship both maps alongside the generated bodies. Source GLBs stay outside the web root.

## The four v4 cultivators

`tien-thanhvan`, `tien-bichlong`, `tien-huyenson` and `tien-tuha` (full and `-mobile`, each a GLB with a WebP atlas) are converted from the owner's own Xianxia-v4 models with `node scripts/nhansinh-v4.mjs <source folder>`. The source files are not in this repository. Skeleton and hands come from tien-nam and tien-nu above, so the CC0 and generator notes for those hands apply. The licence of the images inside the owner's source models has not been checked here.
