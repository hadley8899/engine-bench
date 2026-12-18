import workletUrl from '../sim/engine.worklet.ts?worker&url'
import type { HostEvent, HostMessage } from '../sim/messages'
import type { Listener } from '../sim/acoustics'

export class BenchAudio {
  context: AudioContext | null = null
  node: AudioWorkletNode | null = null
  private gain: GainNode | null = null
  private init: Promise<void> | null = null
  onEvent: (event: HostEvent) => void = () => {}
  onInterrupted: (reason: string) => void = () => {}
  private suspending = false
  volume = 0.25
  listener: Listener = 'tailpipe'
  /** Bench setting the worklet keeps across the cores it replaces. */
  indestructible = false
  async enable() {
    if (!this.context) {
      this.context = new AudioContext({
        sampleRate: 48000,
        latencyHint: 'interactive',
      })
      const context = this.context
      this.init = context.audioWorklet.addModule(workletUrl).then(() => {
        if (context !== this.context) return
        this.node = new AudioWorkletNode(context, 'engine-bench', {
          numberOfInputs: 0,
          numberOfOutputs: 1,
          outputChannelCount: [1],
        })
        const limiter = context.createDynamicsCompressor()
        limiter.threshold.value = -6
        limiter.knee.value = 0
        limiter.ratio.value = 20
        limiter.attack.value = 0.003
        limiter.release.value = 0.15
        this.gain = context.createGain()
        this.gain.gain.value = this.volume
        this.node
          .connect(limiter)
          .connect(this.gain)
          .connect(context.destination)
        this.node.port.postMessage({
          type: 'listener',
          value: this.listener,
        } satisfies HostMessage)
        this.node.port.postMessage({
          type: 'controls',
          value: { indestructible: this.indestructible },
        } satisfies HostMessage)
        this.node.port.onmessage = (e: MessageEvent<HostEvent>) =>
          this.onEvent(e.data)
        this.node.onprocessorerror = () => this.interrupt(context, 'Audio processor stopped.')
        context.onstatechange = () => {
          if (context.state !== 'running' && !this.suspending && !document.hidden)
            this.interrupt(context, 'Audio was interrupted.')
        }
      })
    }
    const context = this.context
    this.suspending = false
    try {
      await Promise.all([this.init, context.resume()])
      if (context !== this.context) throw new Error('Audio startup was cancelled.')
    } catch (error) {
      if (context === this.context) await this.close()
      throw error
    }
  }
  private interrupt(context: AudioContext, reason: string) {
    if (context !== this.context) return
    void this.close()
    this.onInterrupted(reason)
  }
  send(message: HostMessage) {
    this.node?.port.postMessage(message)
  }
  setListener(listener: Listener) {
    this.listener = listener
    this.send({ type: 'listener', value: listener })
  }
  setIndestructible(value: boolean) {
    this.indestructible = value
    this.send({ type: 'controls', value: { indestructible: value } })
  }
  setVolume(volume: number) {
    this.volume = volume
    if (this.gain && this.context)
      this.gain.gain.setTargetAtTime(volume, this.context.currentTime, 0.02)
  }
  async suspend() {
    this.suspending = true
    if (this.context?.state === 'running') await this.context.suspend()
  }
  async close() {
    const context = this.context
    if (!context) return
    context.onstatechange = null
    if (this.node) {
      this.node.port.close()
      this.node.disconnect()
    }
    this.context = null
    this.node = null
    this.init = null
    this.gain = null
    if (context.state !== 'closed') await context.close()
  }
}
