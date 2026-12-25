import { memo, type ReactElement } from "react";
import type { Signal } from "../../lib/signal";
import { Icon } from "../ui/Icon";
import { SeekBar } from "./SeekBar";

interface PlaybackControlsProps {
  isPlaying: boolean;
  progress: Signal<number>;
  duration: Signal<number>;
  shuffleEnabled?: boolean;
  onTogglePlay: () => void | Promise<void>;
  onNext: () => void | Promise<void>;
  onPrevious: () => void | Promise<void>;
  onSeek: (seconds: number) => void;
  onToggleShuffle?: () => void;
}

export const PlaybackControls = memo(function PlaybackControls({
  isPlaying,
  progress,
  duration,
  shuffleEnabled = false,
  onTogglePlay,
  onNext,
  onPrevious,
  onSeek,
  onToggleShuffle,
}: PlaybackControlsProps): ReactElement {
  return (
    <div className="transport">
      <div className="transport-row" role="group" aria-label="Playback controls">
        {onToggleShuffle ? (
          <button
            type="button"
            className={
              shuffleEnabled ? "icon-btn shuffle-btn is-active" : "icon-btn shuffle-btn"
            }
            aria-label={shuffleEnabled ? "Disable shuffle" : "Enable shuffle"}
            aria-pressed={shuffleEnabled}
            data-tip={shuffleEnabled ? "Losowo: włączone" : "Losowo: wyłączone"}
            data-tip-key="R"
            onClick={onToggleShuffle}
          >
            <Icon name="shuffle" size={18} />
          </button>
        ) : null}
        <button
          type="button"
          className="icon-btn"
          aria-label="Previous"
          data-tip="Poprzedni"
          data-tip-key="←"
          onClick={() => void onPrevious()}
        >
          <Icon name="previous" size={18} />
        </button>
        <button
          type="button"
          className="play-btn"
          aria-label={isPlaying ? "Pause" : "Play"}
          data-tip={isPlaying ? "Pauza" : "Start"}
          data-tip-key="Spacja"
          onClick={() => void onTogglePlay()}
        >
          <Icon name={isPlaying ? "pause" : "play"} size={22} />
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label="Next"
          data-tip="Następny"
          data-tip-key="→"
          onClick={() => void onNext()}
        >
          <Icon name="next" size={18} />
        </button>
        {/* Balances the shuffle button so Play stays centred. */}
        {onToggleShuffle ? <span className="transport-spacer" /> : null}
      </div>
      <SeekBar progress={progress} duration={duration} onSeek={onSeek} />
    </div>
  );
});
