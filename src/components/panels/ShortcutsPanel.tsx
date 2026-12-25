import { Sheet } from "../ui/Sheet";

interface ShortcutsPanelProps {
  open: boolean;
  onClose: () => void;
}

const GROUPS: Array<{
  title: string;
  items: Array<{ keys: string[]; label: string }>;
}> = [
  {
    title: "Muzyka",
    items: [
      { keys: ["Spacja"], label: "Start i pauza" },
      { keys: ["←", "→"], label: "Poprzedni, następny" },
      { keys: ["R"], label: "Losowa kolejność" },
      { keys: ["[", "]"], label: "Wolniej, szybciej" },
      { keys: ["A"], label: "Dźwięki tła" },
    ],
  },
  {
    title: "Sesja",
    items: [
      { keys: ["T"], label: "Ustaw sesję" },
      { keys: ["M"], label: "Zaparkuj myśl" },
      { keys: ["S"], label: "Statystyki" },
    ],
  },
  {
    title: "Okienko",
    items: [
      { keys: ["W"], label: "Pełne okno, okienko w rogu" },
      { keys: ["Z"], label: "Rozmiar okienka" },
      { keys: ["C"], label: "Następny róg" },
      { keys: ["Prawy przycisk"], label: "Menu okienka" },
    ],
  },
  {
    title: "Aplikacja",
    items: [
      { keys: ["K"], label: "Towarzysz" },
      { keys: ["L"], label: "Biblioteka" },
      { keys: [","], label: "Ustawienia" },
      { keys: ["?"], label: "Ta ściąga" },
      { keys: ["Esc"], label: "Zamknij panel" },
    ],
  },
];

export default function ShortcutsPanel({ open, onClose }: ShortcutsPanelProps) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      variant="dialog"
      className="shortcuts-panel"
      label="Skróty klawiszowe"
      title="Skróty klawiszowe"
      closeLabel="Close shortcuts cheatsheet"
    >
      <div className="sheet-body">
        {GROUPS.map((group) => (
          <section key={group.title}>
            <h3>{group.title}</h3>
            <dl>
              {group.items.map((item) => (
                <div key={item.label}>
                  <dt>{item.label}</dt>
                  <dd>
                    {item.keys.map((key) => (
                      <kbd key={key}>{key}</kbd>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </Sheet>
  );
}
