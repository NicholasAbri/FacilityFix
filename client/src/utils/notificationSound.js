let audioContext = null;

function getAudioContext() {
  if (typeof window === "undefined") return null;

  const AudioContextConstructor =
    window.AudioContext || window.webkitAudioContext;

  if (!AudioContextConstructor) return null;

  if (!audioContext || audioContext.state === "closed") {
    try {
      audioContext = new AudioContextConstructor();
    } catch {
      return null;
    }
  }

  return audioContext;
}

// Call this from a real user gesture so the browser permits later notification audio.
export function unlockNotificationAudio() {
  const context = getAudioContext();
  if (!context) return Promise.resolve(false);

  if (context.state === "running") return Promise.resolve(true);
  if (context.state !== "suspended") return Promise.resolve(false);

  return context.resume()
    .then(() => context.state === "running")
    .catch(() => false);
}

// Uses the same short two-tone chime for live notifications and the Settings test.
export async function playNotificationChime() {
  const context = getAudioContext();
  if (!context) return false;

  if (context.state !== "running") {
    const resumed = await unlockNotificationAudio();
    if (!resumed) return false;
  }

  if (context.state !== "running") return false;

  try {
    const now = context.currentTime;
    [660, 880].forEach((frequency, index) => {
      const startAt = now + index * 0.13;
      const oscillator = context.createOscillator();
      const gain = context.createGain();

      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(frequency, startAt);
      gain.gain.setValueAtTime(0.0001, startAt);
      gain.gain.exponentialRampToValueAtTime(0.2, startAt + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.28);

      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(startAt);
      oscillator.stop(startAt + 0.29);
    });

    return true;
  } catch {
    return false;
  }
}
