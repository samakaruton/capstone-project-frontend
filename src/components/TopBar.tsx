import type { Session, User } from "../types";

interface TopBarProps {
  user: User;
  session: Session | null;
  onLogout: () => void;
}

export function TopBar({ user, session, onLogout }: TopBarProps) {
  return (
    <header className="topbar">
      <div>
        <p className="eyebrow">Signed in as {user.role}</p>
        <h2>{user.fullName}</h2>
      </div>

      <div className="topbar-actions">
        <span className={`source-pill ${session?.source === "fallback" ? "fallback" : "api"}`}>
          {session?.source === "fallback" ? "Fallback credentials" : "API session"}
        </span>
        <button className="secondary-button" onClick={onLogout}>
          Sign out
        </button>
      </div>
    </header>
  );
}
