# Swing game: design

Date: 26 December 2026. Status: design approved by VD.

- Step 1: passed on VD's Android phone (camera 720 x 1280, 30 fps. 60 fps was requested and not given).
- Step 2: tested on VD's phone. Delay passes (67 ms typical, 93 ms for the slowest tenth). Body found in 99% of frames while in view. Update rate fails: 14.5 per second, 25 needed. Cause: tracking takes 43 ms per frame, and a 30 fps camera gives a frame every 33 ms, so most second frames are skipped. Recording: `recordings/2026-12-26-swings.json` (points only, no video).
- Step 2 speed fix: failed on VD's phone (26 December, 20:21). Same setting (GPU, 720 x 1280): 100 ms per frame in the background worker, 43 ms on the page before. Measured rates: GPU 720 x 1280 8.5 per second, GPU 480 x 640 13.5, CPU 480 x 640 5.2. After the check: 11.8 per second, delay 157 ms. The smaller picture did cut work by about 35%. Not ruled out: phone heat or battery saver, because the old way was not measured in the same run. Recording: `recordings/2026-12-26_20-21-38-175.jsonl`.
- After that VD chose to build the game at about 14 updates per second, with the old tracking on the page.
- Step 3: passed on 26 December. First real round on VD's phone: 58 of 65 fruits sliced, 16 updates per second, 136 ms typical delay (220 ms for the slowest tenth), 53 ms tracking per frame, 3 pauses. Blade length fell back to the standard one, the colour check stayed on. VD's verdict: "perfect". Also checked with a simulated player (full round, pauses, reconnect) and with a sample photo as the camera (scan and tracking).
- Recordings: the server saves every phone message to `recordings/<date and time>.jsonl`: body points, the object's cut-out picture and game results. Never video.
- Step 4: not started.

## Goal

A player swings any light household object (for example a water bottle) to play a game.
The phone is the camera. The laptop is the screen. The first game is fruit slicing.

The first version answers one question: can a phone browser track a swung object well
enough to be fun?

## Decisions

| Topic | Decision | Reason |
|---|---|---|
| Platform | Browser pages on both devices | No install. A native app comes only if the browser is too slow. |
| Phone | Android, Chrome | VD's choice. iPhone comes later. |
| Camera | Rear camera, 60 fps requested | The player looks at the laptop, so the phone can use its better camera. |
| Tracking | MediaPipe Pose Landmarker, lite model, runs on the phone | A closed hand at 2 m is hard to track. The wrist and elbow are easier. No model training. |
| Camera size | 480 x 640 | About a third less tracking work than 720 x 1280 on VD's phone. |
| Object scan | MediaPipe Interactive Segmenter 0.10.35, one tap | The version in 1.5.0 needed 23 seconds per scan on the laptop, this one about 1 second. |
| Data sent | Body points, times, and one cut-out picture of the object | Video never leaves the phone. The cut-out is the blade on the laptop screen. |
| Connection | Small Node server on the laptop, WebSocket over the home Wi-Fi | No cloud service. The laptop firewall already allows Node. |
| Game | Runs on the laptop, Canvas 2D | Swing rules and tuning stay in one place. |

## One session

1. The laptop shows a QR code. The phone scans it and opens the camera page.
2. The player points the phone at the object and taps it. The phone saves its colour and shape.
3. The phone stands beside the laptop, rear camera facing the player, about 2 m away.
4. The player holds the object up for 1.5 seconds. This sets the blade length, and the blade
   angle relative to the forearm.
5. The game runs for 60 seconds. Fruit flies up, the player slices, the score counts.

## Parts

| Part | Job |
|---|---|
| `server.mjs` | Serves both pages, makes the certificate, passes phone messages to the laptop. |
| `phone.html` | Camera, body tracking, object scan. Sends points. |
| `laptop.html` | QR code, status, the game. |
| `swing.js` | Pure maths: hold-up pose, blade position, swing speed, slice check. The settings to tune are at the top (`TUNE`). |
| `object.js` | Pure maths: the object's colours, and whether they are near the hand. |
| `test.mjs`, `maths.test.mjs` | Checks. Run `npm test`. |

### Network rules

- The laptop page is served on `http://localhost:8080` only. Other devices cannot open it.
- The phone page is served on `https://<laptop address>:8443`. Phone cameras need HTTPS.
  The certificate is made on the laptop, so Chrome shows a warning once.
- Each server start makes a new random key. The key is in the QR code. A device without
  the key cannot open the phone page or connect.

### Blade and slice rules (step 3)

- Blade start is the hand, a little past the wrist. Blade direction is the forearm direction plus the angle from
  the hold-up pose. Blade length comes from
  how far the object's colours reach above the hand, or a standard length if the colours are too weak.
- Speed is measured in shoulder widths per second, so distance from the camera does not matter.
- A slice counts when the blade path between two frames crosses a fruit and speed is above
  a limit. Checking the whole path matters: at 8 m/s and 30 fps, the tip moves about 27 cm
  between frames.
- The game draws the blade slightly ahead of the last point to hide delay.
- The speed limit is 8 shoulder widths per second. It is a setting, because it needs tuning on real devices.
- Time comes from the phone's clock. Wi-Fi delivers messages in bunches, and arrival time would turn a bunch into a false swing.
- "Object not in hand" uses colour only, checked every 400 ms. It turns itself off for objects without clear colours, for example a clear bottle.

## Failures

| Failure | What the player sees |
|---|---|
| Camera blocked | How to allow the camera, and a button to try again |
| Player leaves the frame | Game pauses: "Step back into view" |
| Object not in hand | Game pauses: "Pick up your object" |
| Connection lost | Game pauses, phone reconnects by itself |
| Wi-Fi blocks device-to-device traffic | Use the phone hotspot, then restart the server |

## Build order and stop points

| Step | Content | Pass |
|---|---|---|
| 1 | Connection test | Phone opens the page, the camera works, the laptop shows the phone's message |
| 2 | Live body points on the laptop | Speed and delay are shown. Target: 25 or more updates per second, delay under 150 ms |
| 3 | Object scan and slicing game | One full 60 second round works |
| 4 | Player test | Three objects, 20 swings each, at least 18 detected per object, at most 1 false hit per idle minute |

Work stops if step 1 or step 2 fails. The next choice is then a native Android app.

## Known limits of version 1

- Wrist flicks are missed, because the blade follows the forearm. Tracking the object's own
  angle is added only if step 4 shows the blade feels wrong.
- One camera judges forward and backward motion poorly. Slicing does not need it. Cricket and
  tennis will.
- Low light causes blur. The page does not warn about it.
- The colour check may stay off for thin objects such as a bottle, because they fill only 1 to 3% of the checked
  square and the limit is 4%. Then "Pick up your object" never shows and the blade has the standard length.
  Read `aim.hit` (null means off) and `aim.length` in the first real `result` line, then tune.

## Safety

Use light, closed, non-glass objects. The start screen says this. Keep a clear space of
about 2 m around the player.

## Not in version 1

Cricket, tennis, iPhone, two players, sound, online scores, accounts.
