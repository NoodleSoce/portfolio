export class PiezoBuzzerAudio {
  private ctx: AudioContext | null = null;
  private osc: OscillatorNode | null = null;
  private gain: GainNode | null = null;
  private enabled = false;
  private active = false;
  private suspendedByLifecycle = false;
  private toggleVersion = 0;

  public isEnabled(): boolean {
    return this.enabled;
  }

  public async toggle(): Promise<boolean> {
    const version = this.toggleVersion + 1;
    this.toggleVersion = version;

    if (!this.enabled) {
      if (!this.ensureNodes() || !this.ctx) {
        this.enabled = false;
        this.suspendedByLifecycle = false;
        return false;
      }

      const ctx = this.ctx;
      try {
        if (ctx.state === "suspended") {
          await ctx.resume();
        }
        if (version !== this.toggleVersion) {
          return this.enabled;
        }
        if (this.ctx === ctx && ctx.state === "running") {
          this.enabled = true;
          this.suspendedByLifecycle = false;
        } else {
          this.enabled = false;
        }
      } catch {
        if (version !== this.toggleVersion) {
          return this.enabled;
        }
        this.enabled = false;
        this.suspendedByLifecycle = false;
      }
      this.syncGain();
      return this.enabled;
    }

    this.enabled = false;
    this.suspendedByLifecycle = false;
    this.syncGain();
    await this.suspendContext();
    return this.enabled;
  }

  public setActive(active: boolean): void {
    this.active = active;
    this.syncGain();
  }

  public silence(): void {
    if (this.gain && this.ctx && this.ctx.state !== "closed") {
      this.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.008);
    }
  }

  public handleHidden(): void {
    this.silence();
    if (this.enabled) {
      this.suspendedByLifecycle = true;
    }
    void this.suspendContext();
  }

  public async handleVisible(): Promise<boolean> {
    if (!this.enabled || !this.suspendedByLifecycle) {
      return this.enabled;
    }
    if (!this.ctx || this.ctx.state === "closed") {
      this.enabled = false;
      this.suspendedByLifecycle = false;
      return false;
    }
    try {
      if (this.ctx.state === "suspended") {
        await this.ctx.resume();
      }
      if (this.ctx && this.ctx.state === "running") {
        this.suspendedByLifecycle = false;
        this.syncGain();
        return this.enabled;
      }
    } catch {
      // Fall through and mark muted if the browser denies resuming audio.
    }
    this.enabled = false;
    this.suspendedByLifecycle = false;
    this.syncGain();
    return false;
  }

  public dispose(): void {
    this.toggleVersion += 1;
    this.enabled = false;
    this.active = false;
    this.suspendedByLifecycle = false;
    this.resetNodes();
  }

  private async suspendContext(): Promise<void> {
    const ctx = this.ctx;
    if (ctx?.state !== "running") return;
    try {
      await ctx.suspend();
    } catch {
      // Ignore suspend failures during tab/page transitions.
    }
  }

  private resetNodes(): void {
    const osc = this.osc;
    const gain = this.gain;
    const ctx = this.ctx;
    this.osc = null;
    this.gain = null;
    this.ctx = null;

    if (gain && ctx && ctx.state !== "closed") {
      try {
        gain.gain.setTargetAtTime(0, ctx.currentTime, 0.008);
      } catch {
        // Ignore gain ramp errors during teardown.
      }
    }
    try {
      osc?.stop();
    } catch {
      // Oscillator may already be stopped.
    }
    try {
      osc?.disconnect();
      gain?.disconnect();
    } catch {
      // Ignore disconnect errors during teardown.
    }
    if (ctx && ctx.state !== "closed") {
      void ctx.close().catch(() => {
        // Ignore close errors during teardown.
      });
    }
  }

  private ensureNodes(): boolean {
    if (this.ctx && this.ctx.state !== "closed") return true;
    this.resetNodes();
    const AudioCtx = window.AudioContext;
    if (typeof AudioCtx !== "function") return false;
    try {
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "square";
      osc.frequency.value = 2400;
      gain.gain.value = 0;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      this.ctx = ctx;
      this.osc = osc;
      this.gain = gain;
      return true;
    } catch {
      this.resetNodes();
      return false;
    }
  }

  private syncGain(): void {
    if (!this.gain || !this.ctx || this.ctx.state === "closed") return;
    const target = this.enabled && this.active && this.ctx.state === "running" ? 0.045 : 0;
    this.gain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.01);
  }
}
