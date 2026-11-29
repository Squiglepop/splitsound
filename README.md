# SplitSound

Prototype: play a YouTube video on a Chromecast with the picture on the TV and the sound on your phone.

- `receiver.html` runs on the Chromecast (custom Cast receiver). It plays the video muted and reports its position.
- `index.html` runs in Chrome on Android. It plays the same video with sound and keeps it in step.
- `sync-engine.js` is the logic that corrects the phone's position.

Both players are standard YouTube embedded players.
