# WEBHEAD for Windows

Say "Hey Spidey" or press F9, make the web-shooter, and a web opens over your desktop with your apps in it. Close your fist on one, pull, and it opens.

![A spider web open over the desktop with eight apps hanging in it. A red gloved hand reaches for Paint.](docs/web.webp)

**[Download it for Windows](../../releases/latest)**. Pick `WEBHEAD-Setup.exe`. You need 64-bit Windows 10 or 11 and a webcam. So far it has been tested on one Windows 11 laptop.

> This is an unofficial, free fan project. It isn't made, endorsed or approved by Marvel, Disney or Sony. Spider-Man and everything related to him belongs to its owners.

WEBHEAD waits by the clock with the camera off. The camera runs only after you call it: about six seconds if nothing happens, or until you put the web away.

## Install

Run `WEBHEAD-Setup.exe` from [the latest release](../../releases/latest). It installs for the current user without admin rights, starts with Windows, and is removed from Settings > Apps like anything else.

It isn't signed, so Windows may say "Windows protected your PC". Choose More info, then Run anyway.

## Work on it

- `npm install`, then `npm start` runs it from source
- `npm test` runs the tests
- `npm run installer` makes `release/WEBHEAD-Setup.exe`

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
- Camera pictures and sound are read on the PC and never saved or sent. The app blocks its own access to the internet.

## Hey Spidey

Off until someone switches it on, because it keeps the microphone open. It runs offline in its own process and stops while the PC is locked. Nothing is recorded.
It listens for speech sounds, not words, and knows how the phrase comes out in different accents: with an Indian accent, "Hey Spidey" can reach the model as "his baby". Those forms only count when said on their own, not in the middle of a sentence.

In tests with real room noise it caught 215 of 217 calls from 184 computer voices, Hindi ones included, and a real recording of someone it had missed before. It never went off in 85 minutes of a book and a play read aloud. A short sentence that sounds the same, such as "His baby." on its own, can still set it off.
To add a pronunciation, see `app/phrases.js`.

## Credits

- Hand tracking: MediaPipe, Apache License 2.0
- Listening: sherpa-onnx and a keyword model by pkufool, Apache License 2.0
- 3D: three.js, MIT License. Hand model: WebXR Input Profiles, MIT License
- Glove material: made with ElevenLabs (elevenlabs.io)

The full texts are in [`app/THIRD-PARTY-NOTICES.txt`](app/THIRD-PARTY-NOTICES.txt).

## Licence

The code is under the [MIT License](LICENSE). The glove pictures, `public/hand/back.webp` and `public/hand/palm.webp`, are not: they were made on ElevenLabs' free plan and are for non-commercial use only.

## When something goes wrong

Right-click the web icon by the clock and choose "Show the problem log". It records speeds and errors, never pictures or app names. Settings live in `%APPDATA%\WEBHEAD`.

`WEBHEAD_DRY_RUN=1` logs what would open instead of opening it. `WEBHEAD_PROFILE=<folder>` uses separate settings.
