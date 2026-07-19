# HePhos Mobile — Material Textures

Deterministic reproductions of the web app's SVG `feTurbulence` procedural textures,
baked to seamless tiling PNGs for React Native (which cannot execute feTurbulence).

Generated from the exact filter parameters in `globals.css`:

## concrete-grain.png (160×160, @2x 320×320)
Source: `--bs-tex-aggregate` (globals.css:626)
- feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' stitchTiles='stitch' seed=0
- feColorMatrix saturate=0 (grayscale)
- Isotropic → fine, even stone grain.

Blend recipe for `.bs-concrete` (bottom→top):
1. base color #e9e4d8 (--bs-concrete-base)
2. THIS TEXTURE, blend mode **overlay**, tile size 160×160
3. linear-gradient(180deg, #f2ede2 → #d6d0c2), normal, cover
4. radial-gradient(120% 90% at 22% -10%, rgba(255,255,255,0.55), transparent 55%), soft-light
5. ::after — two radials, multiply, opacity 0.5
- text color #14110b (--bs-concrete-text)

## gunmetal-brush.png (240×120, @2x 480×240)
Source: `--bs-tex-brushed` (globals.css:625)
- feTurbulence type='fractalNoise' baseFrequency='0.006 0.75' numOctaves='3' stitchTiles='stitch' seed=0
- feColorMatrix saturate=0 (grayscale)
- Anisotropic (near-zero x, high y) → vertical brushed-metal streaks. PRESERVED — do not use a symmetric texture here.

Blend recipe for `.bs-gunmetal` (bottom→top):
1. base color #0b0c0e (--bs-gun-base)
2. THIS TEXTURE, blend mode **soft-light**, tile size 240×120
3. linear-gradient(180deg, rgba(255,255,255,0.06), rgba(255,255,255,0) 22%, rgba(0,0,0,0.35)), normal, cover
4. 1px border #2a2e35 (--bs-gun-edge)
- text color #e8ecf2 (--bs-gun-text)

## RN blend-mode note
React Native `Image` supports no blend modes natively. Options, truest first:
- Use `@react-native-community/blur` or a library supporting `mixBlendMode`, OR
- Pre-multiply the texture into the base+gradient at build time (bake the whole material to one PNG per size), OR
- Layer the texture as a low-opacity (~0.12–0.18) overlay View over the gradient — approximates overlay/soft-light acceptably for a grain texture.

Both textures tile seamlessly (verified via 2×2 composite). @2x variants included for retina.
