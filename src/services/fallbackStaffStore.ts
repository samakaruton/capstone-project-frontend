import {
  FALLBACK_STAFF_STORAGE_KEY,
  PENDING_STAFF_MUTATIONS_STORAGE_KEY,
} from "../config";
import type { CredentialsRecord, StaffDraft, User } from "../types";
import { loadFallbackCredentials } from "./fallbackCredentialsService";

interface PendingStaffMutation {
  type: "create";
  staff: CredentialsRecord;
}

function writeStaff(staff: CredentialsRecord[]) {
  localStorage.setItem(FALLBACK_STAFF_STORAGE_KEY, JSON.stringify(staff));
}

function writePendingMutations(mutations: PendingStaffMutation[]) {
  localStorage.setItem(PENDING_STAFF_MUTATIONS_STORAGE_KEY, JSON.stringify(mutations));
}

export async function readFallbackStaff(): Promise<CredentialsRecord[]> {
  const stored = localStorage.getItem(FALLBACK_STAFF_STORAGE_KEY);
  if (stored) {
    try {
      return JSON.parse(stored) as CredentialsRecord[];
    } catch {
      localStorage.removeItem(FALLBACK_STAFF_STORAGE_KEY);
    }
  }

  const seeded = await loadFallbackCredentials();
  writeStaff(seeded);
  return seeded;
}

export function readPendingStaffMutations(): PendingStaffMutation[] {
  const stored = localStorage.getItem(PENDING_STAFF_MUTATIONS_STORAGE_KEY);
  if (!stored) {
    return [];
  }

  try {
    return JSON.parse(stored) as PendingStaffMutation[];
  } catch {
    localStorage.removeItem(PENDING_STAFF_MUTATIONS_STORAGE_KEY);
    return [];
  }
}

export function replacePendingStaffMutations(mutations: PendingStaffMutation[]) {
  writePendingMutations(mutations);
}

export async function upsertFallbackStaff(user: CredentialsRecord) {
  const staff = await readFallbackStaff();
  const next = [...staff];
  const index = next.findIndex(
    (candidate) =>
      String(candidate.id) === String(user.id) ||
      candidate.username.toLowerCase() === user.username.toLowerCase() ||
      (candidate.fullName === user.fullName && candidate.role === user.role),
  );

  if (index >= 0) {
    next[index] = { ...next[index], ...user };
  } else {
    next.push(user);
  }

  writeStaff(next);
}

export async function createFallbackStaff(draft: StaffDraft): Promise<User> {
  const staff = await readFallbackStaff();
  const user: CredentialsRecord = {
    id: `offline-staff-${Date.now()}`,
    username: draft.username,
    password: draft.password,
    fullName: draft.fullName,
    role: draft.role,
    gender: draft.gender,
    dateOfBirth: draft.dateOfBirth,
    religiousAffiliations: draft.religiousAffiliations,
    assignedDoctorId: draft.assignedDoctorId,
    assignedDoctorName: draft.assignedDoctorName,
  };

  writeStaff([...staff, user]);
  writePendingMutations([...readPendingStaffMutations(), { type: "create", staff: user }]);

  const { password: _password, ...publicUser } = user;
  return publicUser;
}

export async function listFallbackUsers(): Promise<User[]> {
  const staff = await readFallbackStaff();
  return staff.map(({ password: _password, ...user }) => user);
}
