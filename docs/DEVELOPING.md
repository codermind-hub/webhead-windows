# How WEBHEAD is built

Electron for the app, three.js for the web and the glove, MediaPipe for hand tracking, sherpa-onnx for "Hey Spidey".

- `npm install`, then `npm start` runs it from source
- `npm test` runs the tests
- `npm run installer` makes `release/WEBHEAD-Setup.exe`

`WEBHEAD_DRY_RUN=1` logs what would open instead of opening it. `WEBHEAD_PROFILE=<folder>` uses separate settings. Normal settings and the log live in `%APPDATA%\WEBHEAD`.

| Where | What |
| --- | --- |
| `app/session.js` | One key press from start to finish. Every step has a time limit that ends with the camera off and the screen clear. |
| `app/main.js` | Windows, the key, the tray, starting with Windows, opening apps |
| `src/lens.ts` | The camera strip: finds the hand, coaches the pose, teaches it yours |
| `src/stage.ts` | The web: aiming, grabbing, pulling |
| `src/scene.ts` | The 3D scene: where everything sits and how it moves |
| `src/silk.ts` | The web itself. Its motion runs on the graphics chip |
| `src/tile.ts` | The glass app tiles |
| `src/glove3d.ts` | The glove: bends a 3D hand to match the tracked one |
| `src/scene2d.ts` | A flat version for PCs with graphics trouble |
| `app/ear.js`, `app/phrases.js`, `src/ear.ts` | Listening for "Hey Spidey" |
| `src/setup.ts` | The setup window |

## Rules worth keeping

- **No full-screen window outside a session.** Version 1 kept one over the desktop all the time, and a drawing mistake turned it solid black. The web window now exists only while a web is open.
- **three.js clears to solid black until its first real frame.** `scene.ts` sets a see-through clear colour before anything else.
- **Apps are opened with `shell.openPath`, not `explorer.exe`,** which froze the app for five seconds.
- **Camera pictures and sound are read on the PC and never saved or sent.** The app blocks its own access to the internet.

## Hey Spidey

It runs offline in its own process and stops while the PC is locked. It listens for speech sounds, not words, and knows how the phrase comes out in different accents: with an Indian accent, "Hey Spidey" can reach the model as "his baby". Those forms only count when said on their own, not in the middle of a sentence. To add a pronunciation, see `app/phrases.js`.

In tests with real room noise it caught 215 of 217 calls from 184 computer voices, Hindi ones included, and a real recording of someone it had missed before. It never went off in 85 minutes of a book and a play read aloud. A short sentence that sounds the same, such as "His baby." on its own, can still set it off.
