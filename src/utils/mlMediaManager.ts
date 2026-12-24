/**
 * src/utils/mlMediaManager.ts — Singleton Opt-In Camera/Mic Lifecycle Manager
 *
 * Guarantees zero silent background capture:
 * - Only starts when triggered by an explicit user click
 * - Stops every MediaStreamTrack cleanly on release / unmount / view exit
 * - Broadcasts live hardware state to the topbar red indicator pill
 */

export interface MediaState {
  videoActive: boolean;
  audioActive: boolean;
  lastError: string | null;
}

type Listener = (state: MediaState) => void;

class MLMediaManager {
  private stream: MediaStream | null = null;
  private listeners = new Set<Listener>();
  private state: MediaState = { videoActive: false, audioActive: false, lastError: null };

  public subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    fn(this.state);
    return () => {
      this.listeners.delete(fn);
    };
  }

  public getState(): MediaState {
    return this.state;
  }

  private emit(next: MediaState) {
    this.state = next;
    for (const fn of this.listeners) fn(next);
  }

  public async requestStream(opts: { video?: boolean; audio?: boolean }): Promise<MediaStream | null> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      this.emit({ videoActive: false, audioActive: false, lastError: 'Camera/microphone API unavailable in this environment.' });
      return null;
    }
    this.stopAll();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: opts.video ? { width: { ideal: 320 }, height: { ideal: 320 }, facingMode: 'user' } : false,
        audio: Boolean(opts.audio),
      });
      this.stream = stream;
      this.emit({
        videoActive: stream.getVideoTracks().some((t) => t.readyState === 'live'),
        audioActive: stream.getAudioTracks().some((t) => t.readyState === 'live'),
        lastError: null,
      });
      return stream;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Hardware permission denied.';
      this.emit({ videoActive: false, audioActive: false, lastError: msg });
      return null;
    }
  }

  public stopAll(): void {
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        try { track.stop(); } catch {}
      }
      this.stream = null;
    }
    if (this.state.videoActive || this.state.audioActive || this.state.lastError) {
      this.emit({ videoActive: false, audioActive: false, lastError: null });
    }
  }
}

export const mlMediaManager = new MLMediaManager();
