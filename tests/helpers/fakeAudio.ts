import type { AudioContextLike } from "@/lib/sound";

/** A recording stand-in for the Web Audio engine, and a switch for "the browser allows audio now". */
export function fakeAudio() {
  const log = { contexts: 0, oscillators: 0, resumed: 0, masterGain: [] as number[], peaks: [] as number[], lastStop: 0, stopCalls: [] as number[], starts: [] as number[] };
  const param = (sink?: number[]) => ({
    value: 0,
    setValueAtTime: () => {},
    linearRampToValueAtTime: (v: number) => void sink?.push(v),
    exponentialRampToValueAtTime: () => {},
  });
  const factory = (): AudioContextLike => {
    log.contexts += 1;
    let gains = 0;
    return {
      currentTime: 0,
      destination: {},
      state: "suspended",
      resume: () => {
        log.resumed += 1;
        return Promise.resolve();
      },
      createGain: () => {
        gains += 1;
        const first = gains === 1;
        const gain = param(first ? undefined : log.peaks);
        if (first) Object.defineProperty(gain, "value", { get: () => 0, set: (v: number) => log.masterGain.push(v) });
        return { gain, connect: () => {} };
      },
      createOscillator: () => {
        log.oscillators += 1;
        const osc = {
          type: "square",
          frequency: param(),
          connect: () => {},
          start: (t: number) => void log.starts.push(t),
          stop: (t: number) => {
            log.stopCalls.push(t);
            log.lastStop = Math.max(log.lastStop, t);
          },
        };
        return osc;
      },
    };
  };
  return { log, factory };
}

/** Pretend the visitor has (or has not) interacted with the page, as the User Activation API reports it. */
export function setUserActivation(active: boolean) {
  Object.defineProperty(navigator, "userActivation", { configurable: true, value: { hasBeenActive: active } });
}
