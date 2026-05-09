import { SESSION_STORAGE_KEY } from "../config";
import { apiService, ApiServiceError } from "./apiService";
import { readFallbackStaff } from "./fallbackStaffStore";
import { mapEmployeeRowToUser } from "./schemaAdapters";
import type { Session, User } from "../types";

interface LoginInput {
  username: string;
  password: string;
}

function persistSession(session: Session) {
  sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
}

export function readSession(): Session | null {
  const raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
  if (!raw) {
    return null;
  }

  try {
    return JSON.parse(raw) as Session;
  } catch {
    sessionStorage.removeItem(SESSION_STORAGE_KEY);
    return null;
  }
}

export function clearSession() {
  sessionStorage.removeItem(SESSION_STORAGE_KEY);
}

function mergeUser(liveUser: User, credentialUser: User): User {
  return {
    ...liveUser,
    username: credentialUser.username,
    assignedDoctorId: credentialUser.assignedDoctorId ?? liveUser.assignedDoctorId,
    assignedDoctorName: credentialUser.assignedDoctorName ?? liveUser.assignedDoctorName,
  };
}

async function loginWithAvailableSources(credentials: LoginInput): Promise<Session> {
  try {
    const loginResponse = await apiService.post<{
      accessToken: string;
      tokenType?: string;
      expiresIn?: number;
      employeeId: string;
      role: string;
    }>("/auth/login", {
      email: credentials.username.trim(),
      password: credentials.password,
    });
    const employee = await apiService.get(`/employees/${encodeURIComponent(loginResponse.employeeId)}`, {
      headers: {
        Authorization: `Bearer ${loginResponse.accessToken}`,
      },
    });
    const liveUser = mapEmployeeRowToUser(employee as {
      id: string;
      name: string;
      role?: string | null;
      gender?: string | null;
      dob?: string | null;
      religion?: string | null;
      auth0UserId?: string | null;
      patientTrns?: string[] | Set<string>;
      recordIds?: string[] | Set<string>;
    });
    const fallbackUsers = await readFallbackStaff();
    const fallbackUser = fallbackUsers.find(
      (record) =>
        record.username.toLowerCase() === credentials.username.trim().toLowerCase() ||
        String(record.id) === String(liveUser.id) ||
        (record.fullName === liveUser.fullName && record.role === liveUser.role),
    );
    const session: Session = {
      user: {
        ...(fallbackUser ? mergeUser(liveUser, fallbackUser) : liveUser),
        username: credentials.username.trim(),
      },
      token: loginResponse.accessToken,
      source: "api",
    };
    persistSession(session);
    return session;
  } catch (error) {
    if (error instanceof ApiServiceError && error.kind === "http") {
      throw new Error("Invalid username or password.");
    }

    if (!(error instanceof ApiServiceError) || (error.kind !== "network" && error.kind !== "timeout")) {
      throw error;
    }
  }

  const records = await readFallbackStaff();
  const matchedCredential = records.find(
    (record) =>
      record.username.toLowerCase() === credentials.username.trim().toLowerCase() &&
      record.password === credentials.password,
  );

  if (!matchedCredential) {
    throw new Error("Invalid username or password.");
  }

  const session: Session = {
    user: {
      id: matchedCredential.id,
      username: matchedCredential.username,
      fullName: matchedCredential.fullName,
      role: matchedCredential.role,
      gender: matchedCredential.gender,
      dateOfBirth: matchedCredential.dateOfBirth,
      religiousAffiliations: matchedCredential.religiousAffiliations,
      assignedDoctorId: matchedCredential.assignedDoctorId,
      assignedDoctorName: matchedCredential.assignedDoctorName,
    },
    source: "fallback",
  };

  persistSession(session);
  return session;
}

export async function login(credentials: LoginInput): Promise<Session> {
  return loginWithAvailableSources(credentials);
}
