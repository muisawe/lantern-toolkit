# Lantern: code-made animation toolkit

أصول وأدوات لصنع رسوم متحركة قصيرة بالكود (three.js وGSAP) دون برامج تحريك.
Assets and tools for making short animated videos in code.

**هذا المستودع لا يحتوي على الشخصيات ولا الحلقات ولا القصص.** هو المكتبة والأدوات فقط،
لذلك بعض الأدوات والأوامر في `docs/` تطلب ملفات غير موجودة هنا ولن تعمل كما هي.

## الرخصة

**لا رخصة للمشروع: جميع الحقوق محفوظة** لكود المشروع وأعماله الأصلية. رؤية المستودع لا تعني إذناً باستعمالها.
No license is granted for the project's own code and artwork. All rights reserved.

المواد الخارجية تبقى على رخصها المذكورة أدناه.

## مصادر الأصول وتراخيصها

| المجلد | المصدر | الرخصة | السجل |
|---|---|---|---|
| `assets/sfx` | Freesound، وتسجيل واحد من iNaturalist | CC0 1.0 | [assets/SOURCES.md](assets/SOURCES.md) |
| `assets/textures`, `assets/skies` | Poly Haven، ambientCG | CC0 1.0 | [assets/SOURCES.md](assets/SOURCES.md) |
| `assets/models` | Poly Pizza (Quaternius، Kenney، Kay Lousberg وغيرهم)، Grab3D، Mint | CC0 1.0 | [assets/SOURCES.md](assets/SOURCES.md) |
| `assets/models` (بعضها) | من صنع المشروع: `assets/models/ours/build.js` | لا رخصة (محفوظة) | |
| `assets/vfx/sprites/kenney` | Kenney Particle Pack | CC0 1.0 | [النص](assets/licenses/kenney-particle-pack-LICENSE.txt) |
| `assets/vfx` (الباقي) | من صنع المشروع | لا رخصة (محفوظة) | |
| `models/candidates/kaykit-adventurers` | [KayKit Adventurers 2.0](https://kaylousberg.itch.io/kaykit-adventurers)، Kay Lousberg | CC0 1.0 | [models/SOURCES.md](models/SOURCES.md) |
| `models/places`, `art3d/places` | من صنع المشروع | لا رخصة (محفوظة) | |
| `engine`, `engine3d`, `montage`, `tools` | من صنع المشروع، وأصوات `montage/sound` مولَّدة بالكود | لا رخصة (محفوظة) | |

ترتيب العظام في `engine3d/rig_medium.js` مأخوذ من KayKit (CC0).

## المكتبات

تُثبَّت بأمر `npm install` ولا تُوزَّع هنا، ولكل منها رخصتها:
[GSAP](https://gsap.com/standard-license)، [three.js](https://github.com/mrdoob/three.js) (MIT)،
[playwright-core](https://github.com/microsoft/playwright) (Apache-2.0)، خط Nunito (OFL).

الملفات `art3d/poses.js` و`art3d/cast/_world.js` و`art3d/props3d.js` بدائل فارغة مكان ملفات الشخصيات: الأماكن تعمل بها، وإضافة شخصية تحتاج كودك أنت.
