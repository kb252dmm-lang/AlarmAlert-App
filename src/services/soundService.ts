let sharedAudioCtx: AudioContext | null = null;
let alarmLoopInterval: number | null = null;
let activeOscillators: OscillatorNode[] = [];

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (sharedAudioCtx && sharedAudioCtx.state !== 'closed') {
    return sharedAudioCtx;
  }
  const AudioCtx =
    window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  try {
    sharedAudioCtx = new AudioCtx();
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

/**
 * Розблоковує Web Audio API під час першої взаємодії користувача зі сторінкою,
 * щоб будильник гарантовано заграв у потрібну хвилину навіть без додаткового кліку.
 */
export function unlockAudioContext(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => undefined);
  }
}

function playMelodyBurst(melodyName: string, volume = 0.22): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => undefined);
  }

  try {
    const notes = melodyName.includes('дзвін')
      ? [587.33, 739.99, 880, 1174.66] // D5-F#5-A5-D6 яскравий дзвін
      : [523.25, 659.25, 783.99, 1046.5]; // C5-E5-G5-C6 чистий будильник

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = melodyName.includes('дзвін') ? 'triangle' : 'sine';
      osc.frequency.value = freq;

      const start = ctx.currentTime + idx * 0.16;
      const duration = 0.26;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(volume, start + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, start + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      activeOscillators.push(osc);
      osc.onended = () => {
        activeOscillators = activeOscillators.filter((o) => o !== osc);
      };
      osc.start(start);
      osc.stop(start + duration + 0.02);
    });
  } catch {
    // Ignore blocked audio context in headless mode
  }
}

export function playTestChime(melodyName: string): void {
  playMelodyBurst(melodyName, 0.16);
}

export function startAlarmLoop(melodyName: string, vibrationEnabled: boolean): void {
  stopAlarmLoop();
  if (typeof window === 'undefined') return;

  const firePulse = () => {
    playMelodyBurst(melodyName, 0.28);
    if (vibrationEnabled && typeof navigator !== 'undefined') {
      navigator.vibrate?.([350, 150, 350]);
    }
  };

  firePulse();
  alarmLoopInterval = window.setInterval(firePulse, 1500);
}

export function stopAlarmLoop(): void {
  if (alarmLoopInterval !== null && typeof window !== 'undefined') {
    window.clearInterval(alarmLoopInterval);
    alarmLoopInterval = null;
  }
  for (const osc of activeOscillators) {
    try {
      osc.stop();
    } catch {
      // already stopped
    }
  }
  activeOscillators = [];
  if (typeof navigator !== 'undefined') {
    navigator.vibrate?.(0);
  }
}

export function requestBrowserNotifications(): void {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return;
  if (Notification.permission === 'default') {
    void Notification.requestPermission().catch(() => undefined);
  }
}

export function showAlarmNotification(time: string, locationLabel: string): void {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return;
  if (Notification.permission === 'granted') {
    try {
      new Notification(`⏰ Будильник ${time} — AlarmAlert`, {
        body: locationLabel || 'Час прокидатися!',
        requireInteraction: true,
      });
    } catch {
      // Ignore notification errors
    }
  }
}

export function showSilentSkippedNotification(originalTime: string, postponedToTime: string, reasonText: string): void {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return;
  if (Notification.permission === 'granted') {
    try {
      new Notification(`🛡️ Будильник ${originalTime} перенесено на ${postponedToTime} (+5 хв)`, {
        body: reasonText,
        silent: true,
      });
    } catch {
      // Ignore notification errors
    }
  }
}
