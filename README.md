# Lantern: code-made animation toolkit

Assets and tools for making short animated videos in code (three.js and GSAP), without animation software.

**The characters, episodes and stories are not in this repository.** It holds the library and the tools only, so some tools, and some commands in `docs/`, expect files that are not here and will not run as they are.

`art3d/poses.js`, `art3d/cast/_world.js` and `art3d/props3d.js` are simple placeholders for the character files. The places work with them; adding a character needs your own code.

## Start

Node 20 or later, Google Chrome and ffmpeg, on macOS or Windows ([docs/windows.md](docs/windows.md)).

```bash
npm install
node tools/ready.mjs
```

`ready.mjs` names what is missing. With the name of a film (`node tools/ready.mjs my-film`) it also measures how long a finished picture takes on your graphics card. The Windows support has been tested on a Mac only.

## License

This project's own code and artwork are **free to use, change and share, including commercially, on one binding condition: no use in anything forbidden (haram) in Islam.** Read [LICENSE](LICENSE). It is not CC0, and because it limits the field of use it is not an open-source license in the OSI sense.

Third-party material stays under the licenses listed below; the condition does not apply to it.

## Asset sources and licenses

| Folder | Source | License | Record |
|---|---|---|---|
| `assets/sfx` | Freesound, and one recording from iNaturalist | CC0 1.0 | [assets/SOURCES.md](assets/SOURCES.md) |
| `assets/textures`, `assets/skies` | Poly Haven, ambientCG | CC0 1.0 | [assets/SOURCES.md](assets/SOURCES.md) |
| `assets/models` | Poly Pizza (Quaternius, Kenney, Kay Lousberg and others), Grab3D, Mint | CC0 1.0 | [assets/SOURCES.md](assets/SOURCES.md) |
| `assets/models` (some) | Made by this project: `assets/models/ours/build.js` | [LICENSE](LICENSE) | |
| `assets/vfx/sprites/kenney` | Kenney Particle Pack | CC0 1.0 | [License text](assets/licenses/kenney-particle-pack-LICENSE.txt) |
| `assets/vfx` (the rest) | Made by this project | [LICENSE](LICENSE) | |
| `models/candidates/kaykit-adventurers` | [KayKit Adventurers 2.0](https://kaylousberg.itch.io/kaykit-adventurers) by Kay Lousberg | CC0 1.0 | [models/SOURCES.md](models/SOURCES.md) |
| `models/places`, `art3d/places` | Made by this project | [LICENSE](LICENSE) | |
| `engine`, `engine3d`, `montage`, `tools` | Made by this project; the sounds in `montage/sound` are generated in code | [LICENSE](LICENSE) | |

The bone layout in `engine3d/rig_medium.js` comes from KayKit (CC0).

## Libraries

Installed with `npm install` and not distributed here. Each has its own license:
[GSAP](https://gsap.com/standard-license), [three.js](https://github.com/mrdoob/three.js) (MIT),
[playwright-core](https://github.com/microsoft/playwright) (Apache-2.0), the Nunito font (OFL).
