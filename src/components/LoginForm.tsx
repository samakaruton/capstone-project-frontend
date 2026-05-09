import { useState } from "react";

interface LoginFormProps {
  onSubmit: (username: string, password: string) => Promise<void> | void;
  status: string;
  message: string;
}

export function LoginForm({ onSubmit, status, message }: LoginFormProps) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");

  const busy = status === "loading";

  return (
    <section className="panel auth-panel">
      <div className="auth-hero">
        <p className="eyebrow">Electronic Healthcare System</p>
        <h1>Clinical access</h1>
        <p className="muted">
          Administrators, doctors, and nurses can sign in here. Patient accounts are not allowed in this frontend.
        </p>
      </div>

      <form
        className="stack"
        onSubmit={(event) => {
          event.preventDefault();
          void onSubmit(username, password);
        }}
      >
        <label className="stack">
          <span>Email</span>
          <input value={username} onChange={(event) => setUsername(event.target.value)} />
        </label>

        <label className="stack">
          <span>Password</span>
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>

        <button className="primary-button" type="submit" disabled={busy}>
          {busy ? "Signing in..." : "Sign in"}
        </button>
      </form>

      {message ? <div className={`notice ${status === "error" ? "error" : "info"}`}>{message}</div> : null}
    </section>
  );
}
