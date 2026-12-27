# WEBHEAD: open Windows apps with a hand gesture

WEBHEAD is a free app launcher for Windows that you use with your hand, like Spider-Man. Make the web-shooter pose at your webcam, and a web opens over your desktop with your apps hanging in it. Reach for one, make a fist, pull, and it opens.

![A hand in a red web-patterned glove makes the web-shooter pose. A web opens across the screen with eight apps in it. The hand grabs Paint and pulls, and Paint opens.](docs/demo.webp)

### [Download WEBHEAD for Windows](https://github.com/codermind-hub/webhead-windows/releases/latest/download/WEBHEAD-Setup.exe)

Free, 115 MB. You need 64-bit Windows 10 or 11 and a webcam. So far it has been tested on one Windows 11 laptop.

> This is an unofficial fan project. It isn't made, endorsed or approved by Marvel, Disney or Sony. Spider-Man and everything related to him belongs to its owners.

## How it works

| Shoot | Aim | Pull |
| :---: | :---: | :---: |
| <img src="docs/shoot.webp" width="225" alt="Gloved hand with the index finger, little finger and thumb out"> | <img src="docs/aim.webp" width="225" alt="Open gloved hand"> | <img src="docs/pull.webp" width="225" alt="Gloved fist"> |
| Index and little finger out, middle two folded. Hold still for a moment. | Open your hand and move it to an app. | Close your fist on it and pull. The app opens. |

The camera is off until you call it, by pressing **F9** or saying **"Hey Spidey"**. It goes off again when you're done.

## Set it up

It takes about two minutes.

1. **Install it.** [Download `WEBHEAD-Setup.exe`](https://github.com/codermind-hub/webhead-windows/releases/latest/download/WEBHEAD-Setup.exe) and open it. Windows may say "Windows protected your PC", because the app isn't signed. Choose **More info**, then **Run anyway**.
2. **Pick your apps.** The setup window opens by itself. Tick up to 24 apps and drag them where you want them. **Add a game or file** is for anything that isn't in the list.

   ![The setup window. The three moves are on the left, your web of apps on the right, and the list of apps below it.](docs/setup.webp)

3. **Try it.** Click **Try it now**, or press **F9**. Show the web-shooter to the camera from about half a metre away and hold still. When the web opens, aim, grab and pull.
4. **Close the window.** WEBHEAD waits by the clock and starts with Windows, so it's always one key away.

Worth switching on in setup:

- **Or say "Hey Spidey"** lets you call it by voice.
- **Teach it my hand** helps if it doesn't recognise your pose.
- **Set my reach** decides how far you move your hand to cross the screen.
- Click the **F9** key at the top to use a different one.

## Using it

- **More than eight apps?** They go on extra pages. Hold your open hand at the left or right edge of the screen to turn the page.
- **Hand tired?** Once the web is open, the mouse and the arrow keys work too.
- **Changed your mind?** Press **Esc**, click an empty spot, or press **F9** again.
- **Want to change something?** Right-click the web icon by the clock and choose **Set up WEBHEAD**.

## If something isn't working

| What happens | What to do |
| --- | --- |
| F9 does something else | Hold **Fn** and press F9, or click the F9 key in setup and choose another. |
| It doesn't see your hand | Face the camera in good light, about half a metre away. Choose the right camera in setup, then try **Teach it my hand**. |
| The camera picture is black | Open the camera's shutter. Check that Windows allows it: Settings > Privacy & security > Camera. |
| "Hey Spidey" gets no answer | Switch it on in setup, and check Settings > Privacy & security > Microphone. Say it on its own, not in the middle of a sentence. If it misses you, say it again. |
| The web is slow or looks wrong | Tick **Simple graphics** in setup. |
| You can't find WEBHEAD | Look for the web icon by the clock, behind the **^** arrow. |
| Something else | Right-click the web icon, choose **Show the problem log**, and [tell us what happened](https://github.com/codermind-hub/webhead-windows/issues/new). Issues are public, so read the log through first: it can include the names of your camera and microphone, but never pictures or sound. |

## Is it private?

Yes. Camera pictures and sound are read on your PC and are never saved or sent. The app even blocks its own access to the internet. The camera runs only after you call it. "Hey Spidey" is off until you switch it on, because it keeps the microphone open.

## Remove it

Go to Settings > Apps > Installed apps, find WEBHEAD and choose **Uninstall**. Your WEBHEAD settings go with it.

## For developers

WEBHEAD is built with Electron, three.js, MediaPipe hand tracking and sherpa-onnx. `npm install` and `npm start` run it from source. [How it's built](docs/DEVELOPING.md) has the rest.

## Credits and licence

- Hand tracking: MediaPipe, Apache License 2.0
- Listening: sherpa-onnx and a keyword model by pkufool, Apache License 2.0
- 3D: three.js, MIT License. Hand model: WebXR Input Profiles, MIT License
- Glove material: made with ElevenLabs (elevenlabs.io)

The full texts are in [`app/THIRD-PARTY-NOTICES.txt`](app/THIRD-PARTY-NOTICES.txt).

The code is under the [MIT License](LICENSE). The glove pictures, `public/hand/back.webp` and `public/hand/palm.webp`, are not: they were made on ElevenLabs' free plan and are for non-commercial use only.
