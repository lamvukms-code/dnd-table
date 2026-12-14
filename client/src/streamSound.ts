/**
 * While true, the DM's recording window (`?stream=1`) plays the table's sound itself — into the tab
 * audio it records as the SFX track (see sfxTrack.ts), with local playback suppressed. Otherwise the
 * recording window stays silent and the DM's own tab plays the sound.
 */
export const streamSound = { on: false };
