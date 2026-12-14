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

// Triple Notification Bell: three short, layered metallic strikes.
// Shared by live notifications and the Settings sound test.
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
    const strikes = [0, 0.24, 0.48];
    const partials = [
      { ratio: 1, level: 0.16 },
      { ratio: 2.01, level: 0.075 },
      { ratio: 2.4, level: 0.045 },
      { ratio: 3.01, level: 0.025 },
    ];

    strikes.forEach((offset, strikeIndex) => {
      const startAt = now + offset;
      partials.forEach(({ ratio, level }) => {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        const frequency = 880 * ratio;

        oscillator.type = "sine";
        oscillator.frequency.setValueAtTime(frequency, startAt);
        gain.gain.setValueAtTime(0.0001, startAt);
        gain.gain.exponentialRampToValueAtTime(level, startAt + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.58);

        oscillator.connect(gain);
        gain.connect(context.destination);
        oscillator.start(startAt);
        oscillator.stop(startAt + 0.6);
      });
    });

    return true;
  } catch {
    return false;
  }
}
