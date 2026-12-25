import { Icon, type IconName } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";

export interface MainMenuItem {
  id: string;
  icon: IconName;
  label: string;
  shortcut: string;
  onSelect: () => void;
}

interface MainMenuProps {
  open: boolean;
  items: MainMenuItem[];
  onClose: () => void;
}

export default function MainMenu({ open, items, onClose }: MainMenuProps) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      variant="popover"
      className="main-menu"
      label="Menu"
      closeLabel="Zamknij menu"
    >
      <ul>
        {items.map((item) => (
          <li key={item.id}>
            <button type="button" onClick={item.onSelect}>
              <Icon name={item.icon} size={20} />
              <span>{item.label}</span>
              <kbd>{item.shortcut}</kbd>
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}
