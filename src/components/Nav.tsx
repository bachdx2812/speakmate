import "./Nav.css";

// "practice" is not a nav item — it's launched from Home.
// Home tab stays highlighted while in practice mode.
export type NavView = "home" | "practice" | "stats" | "settings";

interface NavProps {
  active: NavView;
  onChange: (view: NavView) => void;
}

// Nav items exclude "practice" — Home highlights for both home + practice.
const NAV_ITEMS: { id: NavView; label: string; icon: string }[] = [
  { id: "home", label: "Home", icon: "🏠" },
  { id: "stats", label: "Stats", icon: "📈" },
  { id: "settings", label: "Settings", icon: "⚙️" },
];

export function Nav({ active, onChange }: NavProps) {
  // While in practice mode, highlight Home tab
  const effectiveActive: NavView = active === "practice" ? "home" : active;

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
              className={`nav-item${effectiveActive === item.id ? " nav-item--active" : ""}`}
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
