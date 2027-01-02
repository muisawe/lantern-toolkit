# خط الإنتاج — من النص إلى الفيديو

> الإصدار 1.0 — 2026-12-30. هذا هو المسار الحالي: three.js للرسم، وGSAP للتوقيت، وكل شيء بالكود.
> المسار الأول ثنائي الأبعاد موصوف في `docs/pipeline-gsap.md` للرجوع إليه فقط.

## 1. المراحل

| # | المرحلة | الأداة | الناتج |
|---|---|---|---|
| 1 | النص والمصدر، ثم **توقيع المراجع (البوابة 1)** | `scripts/my-film.md` | نص موقَّع |
| 2 | مسودة تُشاهَد وتُسمَع | `node montage/tools/draft.mjs my-film` | `episodes/my-film/`، وكل لقطة لم تُبنَ "لوحة" |
| 3 | المكان الناقص | مهارة `build-place` | `art3d/places/`، و`models/places/` |
| 4 | الشخصية الناقصة | مهارة `build-character` | `art3d/cast/`، و`models/cast/` |
| 5 | استبدال اللوحات بالمشاهد، وضبط الوصلات | مهارة `montage` | `episodes/my-film/cut.js` |
| 6 | فحص ومعاينة، ثم **توقيع المراجع (البوابة 2)** | `node montage/tools/check.mjs my-film` | صفر FAIL |
| 7 | التسجيل الحقيقي، ملف لكل جملة | `audio/my-film/vo/` | يُعاد التوقيت وحده |
| 8 | التصدير | `node montage/tools/render.mjs my-film --fresh` | `out/montage/my-film.mp4` |
| 9 | مشاهدة كاملة على هاتف، ثم **توقيع المراجع (البوابة 3)** | | إذن النشر |

**التصدير النهائي يجمع كل صورة من 16 رسمة** (`engine3d/picture.js`): حواف ناعمة، وعمق عدسة، وظلال ناعمة، وصور PNG كاملة حتى الفيديو. المسودة (`--draft`) رسمة واحدة. الفيلم الواحد يُرسم كله على كرت شاشة واحد، لأن حبيبات الورق تختلف قليلًا بين كرت وآخر. على كرت Radeon Pro 555 يأخذ فيلم من 90 ثانية نحو ساعة.

**على جهاز ويندوز** الأوامر نفسها، انظر `docs/windows.md`. و`node tools/ready.mjs` يقول هل الجهاز جاهز، ومع اسم فيلم يقيس سرعته.

**الصوت يقود التوقيت.** طول كل لقطة من طول جملتها، فإذا أُعيد تسجيل جملة تكيّفت الحلقة كلها.

## 2. مم يتكوّن المشروع

| المجلد | ما فيه |
|---|---|
| `scripts/` | نصوص الحلقات ومصادرها |
| `engine3d/` | النحت، والوجه المرسوم، والحركة، والضوء، والصورة النهائية |
| `art3d/cast/`، `art3d/poses/` | الشخصيات ووضعياتها. `_wardrobe.js` خزانة الثياب المشتركة |
| `art3d/places/` | الأماكن. `_pieces.js` القطع المشتركة |
| `models/cast/`، `models/places/` | النماذج المبنيّة. **لا تُعدَّل باليد**، فالأداة تعيد كتابتها |
| `montage/` | المونتاج: الوصلات، والصوت، والكلام على الشاشة، والفحص، والتصدير |
| `episodes/` | حلقة في كل مجلد |
| `assets/`، `reference/` | مكتبة CC0 وصفحة تصفّحها |
| `sheets/` | صفحات المعاينة: الشخصية، والمكان، والحركة، وأوراق الشخصيات |
| `tools/` | أوامر البناء والمعاينة |
| `out/` | كل ما يُصدَّر |

## 3. أوامر المعاينة

| الأمر | ماذا يُظهر |
|---|---|
| `node tools/look.mjs girl` | شخصية من أربع جهات، وستة تعابير، وكل وضعياتها الخاصة، مع تقرير |
| `node tools/look_place.mjs desert-well --all` | مكان من كل كاميراته، مع القياسات |
| `node tools/look_place.mjs field-road --set warm=1,branch=aside` | المكان في حالة من حالاته: ضوء العصر مثلًا، أو الغصن بعد إبعاده |
| `node tools/look_piece.mjs tent` | قطعة واحدة من القطع المشتركة |
| `node tools/look_piece.mjs field-road:branch` | قطعة تخص مكانًا واحدًا |
| `node tools/snap.mjs "/sheets/motion.html?c=elder" out/look/walk.png --size 1680x660` | دورة مشي كاملة من الجانب والأمام |
| `node tools/snap.mjs "/sheets/acting.html?c=girl&poses=stand,explain" out/look/act.png --size 1680x330` | الطريق من وضعية إلى أخرى صورة بصورة |
| `node tools/jumps.mjs my-film` | يمرّ على كل لقطة في الحلقة صورةً بعد صورة، ويسمّي كل مفصل يقفز وكل عظمة تخرج من مكانها. الصور الثابتة لا تكشف ذلك. بعد تعديل صغير: `--only dog,tag` |
| `node tools/live.mjs my-film` | يفتح الحلقة ويبقيها مفتوحة في الخلفية. بعدها تأتي أي صورة منها في نصف ثانية بدل دقيقة: `--at dog:1.2,dog:3` أو `--strip dog:0-3.5/0.25`. و`--where dog:3` يقول أين تنتهي كل شخصية في الصورة، و`--jumps dog` يفحص القفزات، و`--reload` بعد كل تعديل، و`--stop` في النهاية |
| `node tools/cut_sound.mjs my-film my-sound --from 0.2 --for 2.5 --as my-sound` | يقصّ صوتًا من مكتبتنا المرخّصة CC0 على مقاس اللقطة، ويحفظ معه اسم صاحبه وصفحته ورخصته في `episodes/my-film/sounds/sources.json`. يرفض أي صوت ليس CC0. في الحلقة: `s.sound('episodes/my-film/sounds/my-sound.wav', 1.2)`. ‏`--low 170` يزيل طنين المكان. إن طلبت المكتبة سماع الصوت أولًا قالها الأمر، وهذا يحتاج أذن إنسان |
| `node tools/film_board.mjs my-film` | بعد التصدير: صورة من كل لقطة في الفيلم وتحتها ما يُقال فيها، ثم قائمة ما أضافته الصور والأصوات إلى النص، في ورقة واحدة لصاحب العمل والمراجع (`out/review/`). اسم كل لقطة والثانية المختارة منها والقائمة في `episodes/my-film/board.json`. ومع `--rows 4 --out approvals/stills/my-film-shots`: صفوف من أربع لقطات، أكبر، لصفحة سجل الاعتماد |
| `npm run preview` | خادم المعاينة على `http://localhost:5173` |

## 4. المكان داخل الحلقة

```js
import { THREE } from '/engine3d/kit.js';
import { walker } from '/engine3d/motion.js';
import desertWell, { CAMERAS } from '/art3d/places/desert-well.js';
const place = await desertWell({ scene: new THREE.Scene(), renderer: film.projector.renderer });
// الشخصية توضع في المكان مرة واحدة، قبل اللقطات التي تظهر فيها
const traveller = await place.person('traveller', 'stand', { at: [-1.2, 0, 1.35], turn: 90 });
const step = await walker(traveller, { weary: 0.8 }); // الحركة من engine3d/motion.js
film.shot('well', {
  ...place.shot(CAMERAS.well),
  say: 'l03',
  // الجسم يتقدّم بقدر ما تدفعه القدم، فلا تنزلق
  update: (t) => {
    step.show(t);
    traveller.root.position.x = -1.2 + step.travel(t);
  },
});
```

## 5. قواعد تمنع المفاجآت

- **الصورة دالة في الزمن.** اللحظة نفسها تعطي الصورة نفسها دائمًا. لا `Math.random()` ولا حركة مستقلة عن الخط الزمني.
- **لا رخصة، لا استعمال.** أداة التنعيم ترفض أي نموذج ليس له سجلّ CC0.
- **عمليتان ثقيلتان كحد أقصى على الجهاز.** أدوات البناء والمعاينة والتصدير تنتظر دورها وحدها (`tools/turn.mjs`). أما `stills.mjs` و`check.mjs` في المونتاج فلا تنتظر، فلا تشغّلها وأنت تبني نماذج.
- **المسودة سريعة والنهائي أبطأ.** أوامر `look` تبني نسخة خشنة. قبل التصدير الأخير يُبنى النموذج بدقته الكاملة بإضافة `--full`.

## 6. التصدير

1080×1920، و24 صورة في الثانية، وMP4 بترميز H.264، وصوت بارتفاع ‎−14 LUFS. التصدير يحفظ كل لقطة وحدها، فلا يُعاد رسم ما لم يتغيّر، و`--fresh` للنسخة التي ستُنشر.
