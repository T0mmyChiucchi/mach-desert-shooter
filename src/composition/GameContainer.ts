import { Simulation } from '../application/Simulation.ts';
import { GameState } from '../domain/entities/Faction.ts';
import type { HudSnapshot, IHudPresenter } from '../domain/ports/IHudPresenter.ts';
import { InputMode } from '../domain/ports/IInputPort.ts';
import { WebAudioEngine } from '../engine/audio/WebAudioEngine.ts';
import { CompositeInputAdapter } from '../engine/input/CompositeInputAdapter.ts';
import { WorldRenderer } from '../engine/render/WorldRenderer.ts';
import { LocalStorageRecordStore } from '../engine/storage/LocalStorageRecordStore.ts';
import { HudView } from '../ui/HudView.ts';
import { MenuOverlaysView } from '../ui/MenuOverlaysView.ts';
import { TargetBracketOverlay } from '../ui/TargetBracketOverlay.ts';
import { TouchControlsView } from '../ui/TouchControlsView.ts';

/**
 * Composition root wiring Domain, Application Simulation, Three.js Renderer,
 * Input Adapter, Web Audio Synthesizer, and Responsive Minimal HUD/Touch views.
 */
export class GameContainer implements IHudPresenter {
  private readonly rootEl: HTMLDivElement;
  private readonly simulation: Simulation;
  private readonly worldRenderer: WorldRenderer;
  private readonly inputAdapter: CompositeInputAdapter;
  private readonly audioEngine: WebAudioEngine;
  private readonly targetOverlay: TargetBracketOverlay;
  private readonly hudView: HudView;
  private readonly touchView: TouchControlsView;
  private readonly menuView: MenuOverlaysView;

  private readonly onVisibilityChangeBound: () => void;
  private readonly onWindowBlurBound: () => void;

  private rafId: number | null = null;
  private lastTimeMs = 0;
  private disposed = false;

  constructor(mountEl: HTMLElement) {
    this.rootEl = document.createElement('div');
    this.rootEl.className = 'game-root';
    mountEl.replaceChildren(this.rootEl);

    this.simulation = new Simulation(new LocalStorageRecordStore());
    this.worldRenderer = new WorldRenderer(this.rootEl, this.simulation);

    const canvas = this.rootEl.querySelector('.game-canvas') as HTMLElement;
    this.inputAdapter = new CompositeInputAdapter(canvas);
    this.audioEngine = new WebAudioEngine(this.simulation);

    this.targetOverlay = new TargetBracketOverlay(this.rootEl);
    this.hudView = new HudView(
      this.rootEl,
      () => this.simulation.togglePause(),
      () => this.inputAdapter.triggerSwitchLoadout(),
    );
    this.touchView = new TouchControlsView(this.rootEl, this.inputAdapter);
    this.menuView = new MenuOverlaysView(this.rootEl, {
      onStart: () => this.simulation.startNewRun(),
      onResume: () => this.simulation.togglePause(),
      onRestart: () => this.simulation.startNewRun(),
      onMainMenu: () => this.simulation.returnToMenu(),
    });

    this.onVisibilityChangeBound = () => {
      if (document.hidden) {
        this.simulation.pauseIfPlaying();
      }
    };
    this.onWindowBlurBound = () => {
      this.simulation.pauseIfPlaying();
    };

    document.addEventListener('visibilitychange', this.onVisibilityChangeBound);
    window.addEventListener('blur', this.onWindowBlurBound);
  }

  public start(): void {
    if (this.rafId !== null || this.disposed) return;
    this.lastTimeMs = performance.now();

    const tick = (nowMs: number) => {
      if (this.disposed) return;
      const dt = Math.min((nowMs - this.lastTimeMs) / 1000, 0.05);
      this.lastTimeMs = nowMs;

      this.simulation.step(dt, this.inputAdapter, this);
      this.worldRenderer.sync(this.simulation, dt, this.targetOverlay);
      this.audioEngine.sync(this.simulation);

      this.rafId = requestAnimationFrame(tick);
    };

    this.rafId = requestAnimationFrame(tick);
  }

  public render(snapshot: HudSnapshot): void {
    this.hudView.render(snapshot);
    this.menuView.render(snapshot);
    this.touchView.setVisible(
      snapshot.inputMode === InputMode.Touch &&
        snapshot.gameState === GameState.Playing,
    );
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    document.removeEventListener('visibilitychange', this.onVisibilityChangeBound);
    window.removeEventListener('blur', this.onWindowBlurBound);

    this.targetOverlay.dispose();
    this.hudView.dispose();
    this.touchView.dispose();
    this.menuView.dispose();
    this.audioEngine.dispose();
    this.inputAdapter.dispose();
    this.worldRenderer.dispose();
    this.simulation.eventBus.clear();
    this.rootEl.remove();
  }
}
