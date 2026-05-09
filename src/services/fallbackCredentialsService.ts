import { FALLBACK_CREDENTIALS_PATH } from "../config";
import type { CredentialsRecord, UserRole } from "../types";

function isSupportedRole(role: string): role is UserRole {
  return role === "admin" || role === "doctor" || role === "nurse";
}

function parseLine(line: string): CredentialsRecord | null {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith("#")) {
    return null;
  }

  const [username, password, role, fullName, id, assignedDoctorId, assignedDoctorName] =
    trimmed.split("|");

  if (!username || !password || !role || !fullName || !id || !isSupportedRole(role)) {
    return null;
  }

  return {
    id,
    username,
    password,
    fullName,
    role,
    assignedDoctorId: assignedDoctorId || undefined,
    assignedDoctorName: assignedDoctorName || undefined,
  };
}

export async function loadFallbackCredentials(): Promise<CredentialsRecord[]> {
  const response = await fetch(FALLBACK_CREDENTIALS_PATH, {
    method: "GET",
    headers: { "Content-Type": "text/plain" },
  });

  if (!response.ok) {
    throw new Error("Fallback credentials file is unavailable.");
  }

  const content = await response.text();

  return content
    .split(/\r?\n/)
    .map(parseLine)
    .filter((record): record is CredentialsRecord => record !== null);
}
