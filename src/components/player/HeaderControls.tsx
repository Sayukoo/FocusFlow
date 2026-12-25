import { memo, type ReactElement } from "react";
import { Icon } from "../ui/Icon";
import { VolumeSlider } from "./VolumeSlider";

interface HeaderControlsProps {
  windowPinned: boolean;
  volume?: number;
  onVolume?: (volume: number) => void;
  onSetWindowPinned: (pinned: boolean) => void | Promise<void>;
  onShrink?: () => void;
  onOpenHub: () => void;
  onOpenMobileMenu?: () => void;
  mobileMenuOpen?: boolean;
}

export const HeaderControls = memo(function HeaderControls({
  windowPinned,
  volume = 1,
  onVolume,
  onSetWindowPinned,
  onShrink,
  onOpenHub,
  onOpenMobileMenu,
  mobileMenuOpen = false,
}: HeaderControlsProps): ReactElement {
  return (
    <div className="focus-top-right">
      {windowPinned && onVolume ? (
        <VolumeSlider
          className="volume--compact"
          label="Volume slider"
          volume={volume}
          onVolume={onVolume}
        />
      ) : null}
      {windowPinned ? null : (
        <button
          type="button"
          className="icon-btn"
          aria-label="Open hub — music, profiles and library"
          data-tip="Biblioteka"
          data-tip-key="L"
          onClick={onOpenHub}
        >
          <Icon name="library" />
        </button>
      )}
      {windowPinned && onShrink ? (
        <button
          type="button"
          className="icon-btn"
          aria-label="Zmniejsz okienko"
          data-tip="Zmniejsz"
          data-tip-key="Z"
          onClick={onShrink}
        >
          <Icon name="smaller" size={16} />
        </button>
      ) : null}
      <button
        type="button"
        className="icon-btn"
        aria-label={
          windowPinned ? "Unpin window from top right" : "Pin window to top right"
        }
        data-tip={windowPinned ? "Pełne okno" : "Małe okienko w rogu"}
        data-tip-key="W"
        onClick={() => void onSetWindowPinned(!windowPinned)}
      >
        <Icon name={windowPinned ? "full-window" : "mini-window"} />
      </button>
      {onOpenMobileMenu ? (
        <button
          type="button"
          className="icon-btn"
          aria-label="Open menu"
          aria-haspopup="dialog"
          aria-expanded={mobileMenuOpen}
          data-tip="Menu"
          onClick={onOpenMobileMenu}
        >
          <Icon name="menu" />
        </button>
      ) : null}
    </div>
  );
});
