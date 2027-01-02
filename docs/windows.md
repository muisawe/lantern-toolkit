# On Windows

Written and tested on a Mac; nobody has run it on a real Windows computer yet. What differs between the two is in one file, `tools/system.mjs`.

## Once

In PowerShell, then open a new window:

```powershell
winget install OpenJS.NodeJS.LTS
```

```powershell
winget install Gyan.FFmpeg
```

```powershell
winget install Google.Chrome
```

Install the newest driver of the graphics card, and plug the screen into the card and not into the board. Then, in the project folder:

```powershell
npm.cmd ci
```

(`npm.cmd`, because PowerShell may refuse `npm`.)

## Check and measure

```powershell
node tools/ready.mjs my-film
```

Every `FAIL` says how to mend it. If Chrome draws with the processor instead of the card, a full export refuses to start: it would take days.

## Export

```powershell
node montage/tools/render.mjs my-film --fresh
```

With more than 2 GB of memory on the card, try `--hands 2` or `--hands 3` (browsers that share the shots) and keep what is fastest. Keep the computer from going to sleep.

## What is different

- The grain of the paper differs a little from card to card: draw one film on one computer.
- Temporary voices (`tools/scratch_vo.mjs`) come from Windows and need an English voice: Settings > Time & language > Language > Add a language > English (United States), with Text-to-speech.
- A browser that takes more than 12 GB is stopped (7 on a Mac). That number is an estimate: see `tools/weight.mjs`.
- Fonts that only a Mac has are replaced by others.

After a change in `tools/system.mjs`, `tools/weight.mjs` or `tools/serve.mjs`: `node tools/test_system.mjs`.
