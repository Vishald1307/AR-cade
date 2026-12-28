# AR-cade

Slice flying fruit by swinging any object from your home. Your phone is the camera, your laptop is the screen.

## What you need

- A laptop with [Node.js](https://nodejs.org) 24.2 or newer. Some older versions start and stop without an error.
- `openssl`. On Windows it comes with [Git](https://git-scm.com). Macs and most Linux systems already have it.
- An Android phone with Chrome. iPhone is not tested.
- Phone and laptop on the same Wi-Fi, with internet. The phone downloads about 40 MB the first time.

## Start the game

1. Open a terminal in this folder. On Windows, right-click inside the folder and pick **Open Git Bash here**.
2. Install, first time only:

   ```
   npm install
   ```

3. Start, every time:

   ```
   npm start
   ```

4. If Windows Firewall asks, allow private networks.
5. On the laptop, open http://localhost:8080. A QR code shows.

To stop, press `Ctrl + C` in the terminal.

## Connect the phone

1. Scan the QR code and open the link in Chrome.
2. Chrome warns that the connection is not private. This is expected: the page comes from your own laptop. Tap **Advanced**, then **Proceed**.
3. Tap **Start camera** and allow the camera.
4. Point at your object and tap it. Light, closed, non-glass objects work best. Then tap **Use this object**.
5. Prop the phone up and stand about 2 m back, so the camera sees your whole body.
6. Follow the laptop screen, then swing to slice.

Each start makes a new QR code, so scan it again after a restart. Check that you have space around you before you swing.

## If something goes wrong

| What you see | What to do |
|---|---|
| `spawnSync openssl ENOENT` | On Windows, use Git Bash, not PowerShell or Command Prompt. |
| `npm start` ends at once with no message | Update Node.js to 24.2 or newer. |
| The phone cannot open the page | Check that both devices use the same Wi-Fi, and that the firewall allows Node.js. Guest and office Wi-Fi often block this. |
| The QR code still does not work, and the laptop has more than one network | Start with your Wi-Fi address: `HOST=192.168.0.10 npm start` |
| `This link is old` | Scan the QR code on the laptop again. |

## Privacy

Video stays on the phone. The phone sends body points and a cut-out picture of your object to your laptop, which saves them, with your scores, in the `recordings` folder.

## Tests

```
npm test
```
