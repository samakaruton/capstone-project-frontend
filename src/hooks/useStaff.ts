import { useEffect, useState } from "react";
import { createStaff, fetchStaff } from "../services/staffService";
import type { Session, StaffDraft, User } from "../types";

export function useStaff(session: Session | null) {
  const [staff, setStaff] = useState<User[]>([]);
  const [error, setError] = useState("");

  async function loadStaff() {
    if (!session) {
      setStaff([]);
      return;
    }

    try {
      setError("");
      setStaff(await fetchStaff(session));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Unable to load staff.");
    }
  }

  useEffect(() => {
    void loadStaff();
  }, [session?.token, session?.source]);

  async function addStaff(draft: StaffDraft) {
    try {
      setError("");
      const created = await createStaff(draft, session);
      setStaff((current) => [...current, created]);
      return created;
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : "Unable to create staff.");
      throw createError;
    }
  }

  return {
    staff,
    error,
    reload: loadStaff,
    addStaff,
    doctors: staff.filter((member) => member.role === "doctor"),
    nurses: staff.filter((member) => member.role === "nurse"),
  };
}
