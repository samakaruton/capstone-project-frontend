import { useEffect, useState } from "react";
import { clearSession, login, readSession } from "../services/authService";
import type { Session } from "../types";

interface AuthState {
  session: Session | null;
  status: "idle" | "loading" | "authenticated" | "error";
  message: string;
}

const initialState: AuthState = {
  session: readSession(),
  status: "idle",
  message: "",
};

export function useAuth() {
  const [state, setState] = useState<AuthState>(initialState);

  useEffect(() => {
    if (state.session) {
      setState((current) => ({
        ...current,
        status: "authenticated",
      }));
    }
  }, [state.session]);

  async function signIn(username: string, password: string) {
    setState((current) => ({
      ...current,
      status: "loading",
      message: "Authenticating against the API service.",
    }));

    try {
      const session = await login({ username, password });
      setState({
        session,
        status: "authenticated",
        message:
          session.source === "api"
            ? "Signed in using the API service."
            : "API unavailable. Signed in using fallback credentials.",
      });
    } catch (error) {
      setState({
        session: null,
        status: "error",
        message: error instanceof Error ? error.message : "Authentication failed.",
      });
    }
  }

  function signOut() {
    clearSession();
    setState({
      session: null,
      status: "idle",
      message: "",
    });
  }

  return {
    ...state,
    user: state.session?.user ?? null,
    signIn,
    signOut,
  };
}
