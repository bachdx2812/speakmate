import "./Nav.css";

export type NavView = "practice" | "history" | "settings";

interface NavProps {
  active: NavView;
  onChange: (view: NavView) => void;
}

const NAV_ITEMS: { id: NavView; label: string; icon: string }[] = [
  { id: "practice", label: "Practice", icon: "🎙" },
  { id: "history", label: "History", icon: "📈" },
  { id: "settings", label: "Settings", icon: "⚙️" },
];

export function Nav({ active, onChange }: NavProps) {
  return (
    <nav className="nav">
      <div className="nav-logo">
        <span className="nav-logo-icon">🗣</span>
        <span className="nav-logo-text">SpeakMate</span>
      </div>
      <ul className="nav-list">
        {NAV_ITEMS.map((item) => (
          <li key={item.id}>
            <button
              className={`nav-item${active === item.id ? " nav-item--active" : ""}`}
              onClick={() => onChange(item.id)}
            >
              <span className="nav-item-icon" aria-hidden="true">
                {item.icon}
              </span>
              <span className="nav-item-label">{item.label}</span>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
