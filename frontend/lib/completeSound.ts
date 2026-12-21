let ctx: AudioContext | undefined

// G5, C6, E6: a short rising chime
const NOTES = [784, 1046.5, 1318.5]

/** Plays the "commitment complete" chime. Call it from a click, or browsers keep it silent. */
export function playCompleteSound() {
  try {
    ctx ??= new AudioContext()
    void ctx.resume()
    const start = ctx.currentTime + 0.01
    NOTES.forEach((freq, i) => {
      // a quiet octave above each note gives it a bell-like edge
      for (const [ratio, level] of [[1, 0.12], [2, 0.03]]) {
        const at = start + i * 0.075
        const osc = ctx!.createOscillator()
        const gain = ctx!.createGain()
        osc.frequency.value = freq * ratio
        gain.gain.setValueAtTime(0, at)
        gain.gain.linearRampToValueAtTime(level, at + 0.008)
        gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.45)
        osc.connect(gain).connect(ctx!.destination)
        osc.start(at)
        osc.stop(at + 0.5)
      }
    })
  } catch {
    // sound is a bonus: never let it block completing a commitment
  }
}
