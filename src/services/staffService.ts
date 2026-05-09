import { apiService, ApiServiceError } from "./apiService";
import {
  createFallbackStaff,
  listFallbackUsers,
  readFallbackStaff,
  readPendingStaffMutations,
  replacePendingStaffMutations,
  upsertFallbackStaff,
} from "./fallbackStaffStore";
import { buildEmployeePayload, deriveUsername, mapEmployeesToUsers } from "./schemaAdapters";
import type { CredentialsRecord, Session, StaffDraft, User } from "../types";

function buildEmployeeCreatePath(_draft: Pick<StaffDraft, "username" | "fullName">) {
  return `/employees`;
}

function mergeStaff(liveStaff: User[], fallbackStaff: User[]) {
  return liveStaff.map((liveUser) => {
    const overlay = fallbackStaff.find(
      (fallbackUser) =>
        String(fallbackUser.id) === String(liveUser.id) ||
        (fallbackUser.fullName === liveUser.fullName && fallbackUser.role === liveUser.role),
    );

    return {
      ...liveUser,
      username: overlay?.username ?? liveUser.username ?? deriveUsername(liveUser.fullName),
      assignedDoctorId: overlay?.assignedDoctorId ?? liveUser.assignedDoctorId,
      assignedDoctorName: overlay?.assignedDoctorName ?? liveUser.assignedDoctorName,
    };
  });
}

async function syncPendingStaffMutations() {
  const pending = readPendingStaffMutations();
  if (pending.length === 0) {
    return;
  }

  const remaining: typeof pending = [];

  for (const mutation of pending) {
    try {
      await apiService.post(buildEmployeeCreatePath(mutation.staff), buildEmployeePayload(mutation.staff));
    } catch (error) {
      if (error instanceof ApiServiceError && (error.kind === "network" || error.kind === "timeout")) {
        remaining.push(mutation);
        break;
      }

      remaining.push(mutation);
    }
  }

  replacePendingStaffMutations(remaining);
}

function buildScopedFallbackStaff(session: Session, fallbackStaff: User[]) {
  const self = fallbackStaff.find((candidate) => String(candidate.id) === String(session.user.id)) ?? session.user;

  if (session.user.role === "doctor") {
    return [self, ...fallbackStaff.filter(
      (candidate) =>
        candidate.role === "nurse" && String(candidate.assignedDoctorId ?? "") === String(session.user.id),
    )];
  }

  if (session.user.role === "nurse") {
    return [
      ...fallbackStaff.filter((candidate) => String(candidate.id) === String(session.user.assignedDoctorId ?? "")),
      self,
    ];
  }

  return [self];
}

export async function fetchStaff(session: Session | null): Promise<User[]> {
  if (!session) {
    return [];
  }

  try {
    const fallbackStaff = await listFallbackUsers();

    if (session.user.role !== "admin") {
      return mergeStaff(buildScopedFallbackStaff(session, fallbackStaff), fallbackStaff);
    }

    await syncPendingStaffMutations();
    const liveStaff = mapEmployeesToUsers(await apiService.get<unknown>("/employees"));
    return mergeStaff(liveStaff, fallbackStaff);
  } catch (error) {
    if (error instanceof ApiServiceError && (error.kind === "network" || error.kind === "timeout")) {
      const fallbackStaff = await listFallbackUsers();
      return session.user.role === "admin"
        ? fallbackStaff
        : buildScopedFallbackStaff(session, fallbackStaff);
    }

    throw error;
  }
}

export async function createStaff(draft: StaffDraft, session: Session | null): Promise<User> {
  if (!session || session.user.role !== "admin") {
    throw new Error("Only hospital administrators can create employees.");
  }

  try {
    await apiService.post<{ id?: string }>(buildEmployeeCreatePath(draft), buildEmployeePayload(draft));
    const liveStaff = await fetchStaff(session);
    const created = liveStaff.find(
      (staff) => staff.fullName === draft.fullName && staff.role === draft.role,
    ) ?? {
      id: `staff-${Date.now()}`,
      username: draft.username,
      fullName: draft.fullName,
      role: draft.role,
      gender: draft.gender,
      dateOfBirth: draft.dateOfBirth,
      religiousAffiliations: draft.religiousAffiliations,
      assignedDoctorId: draft.assignedDoctorId,
      assignedDoctorName: draft.assignedDoctorName,
    };

    const fallbackUser: CredentialsRecord = {
      ...created,
      username: draft.username,
      password: draft.password,
      assignedDoctorId: draft.assignedDoctorId,
      assignedDoctorName: draft.assignedDoctorName,
    };
    await upsertFallbackStaff(fallbackUser);
    return {
      ...created,
      username: draft.username,
      assignedDoctorId: draft.assignedDoctorId,
      assignedDoctorName: draft.assignedDoctorName,
    };
  } catch (error) {
    if (error instanceof ApiServiceError && (error.kind === "network" || error.kind === "timeout")) {
      return createFallbackStaff(draft);
    }

    throw error;
  }
}
