import {
  FALLBACK_PATIENTS_PATH,
  FALLBACK_PATIENTS_STORAGE_KEY,
  PENDING_PATIENT_MUTATIONS_STORAGE_KEY,
} from "../config";
import type { EntityId, Patient, PatientDraft, User } from "../types";
import { normalizePatient, normalizePatients } from "./patientNormalizer";

interface PendingPatientMutation {
  type: "create" | "update" | "reassignDoctor";
  patient?: Patient;
  patientId?: EntityId;
  draft?: Patient;
  doctorId?: EntityId;
  doctorName?: string;
}

async function loadSeedPatients(): Promise<Patient[]> {
  const response = await fetch(FALLBACK_PATIENTS_PATH, {
    method: "GET",
    headers: { "Content-Type": "application/json" },
  });

  if (!response.ok) {
    throw new Error("Fallback patient file is unavailable.");
  }

  return (await response.json()) as Patient[];
}

function writePatients(patients: Patient[]) {
  localStorage.setItem(FALLBACK_PATIENTS_STORAGE_KEY, JSON.stringify(patients));
}

function writePendingMutations(mutations: PendingPatientMutation[]) {
  localStorage.setItem(PENDING_PATIENT_MUTATIONS_STORAGE_KEY, JSON.stringify(mutations));
}

export async function readFallbackPatients(): Promise<Patient[]> {
  const stored = localStorage.getItem(FALLBACK_PATIENTS_STORAGE_KEY);
  if (stored) {
    try {
      const normalized = normalizePatients(JSON.parse(stored) as Patient[]);
      writePatients(normalized);
      return normalized;
    } catch {
      localStorage.removeItem(FALLBACK_PATIENTS_STORAGE_KEY);
    }
  }

  const seededPatients = normalizePatients(await loadSeedPatients());
  writePatients(seededPatients);
  return seededPatients;
}

export function readPendingPatientMutations(): PendingPatientMutation[] {
  const stored = localStorage.getItem(PENDING_PATIENT_MUTATIONS_STORAGE_KEY);
  if (!stored) {
    return [];
  }

  try {
    return JSON.parse(stored) as PendingPatientMutation[];
  } catch {
    localStorage.removeItem(PENDING_PATIENT_MUTATIONS_STORAGE_KEY);
    return [];
  }
}

export function replacePendingPatientMutations(mutations: PendingPatientMutation[]) {
  writePendingMutations(mutations);
}

function appendPendingMutation(mutation: PendingPatientMutation) {
  writePendingMutations([...readPendingPatientMutations(), mutation]);
}

export async function cachePatientSnapshot(patient: Patient) {
  const patients = await readFallbackPatients();
  const normalized = normalizePatient(patient);
  const next = [...patients];
  const index = next.findIndex((candidate) => candidate.trn === normalized.trn);

  if (index >= 0) {
    next[index] = normalized;
  } else {
    next.push(normalized);
  }

  writePatients(next);
  return normalized;
}

export async function createFallbackPatient(patient: Patient): Promise<Patient> {
  const patients = await readFallbackPatients();
  const normalized = normalizePatient(patient);
  writePatients([...patients, normalized]);
  appendPendingMutation({ type: "create", patient: normalized });
  return normalized;
}

export async function updateFallbackPatient(
  patientId: EntityId,
  draft: PatientDraft,
  actor: User,
): Promise<Patient> {
  const patients = await readFallbackPatients();
  const current = patients.find((patient) => patient.trn === String(patientId));

  if (!current) {
    throw new Error("Patient not found.");
  }

  const updatedPatient: Patient = {
    ...current,
    ...draft,
    lastUpdatedByName: actor.fullName,
    lastUpdatedByRole: actor.role,
    lastUpdatedAt: new Date().toISOString(),
  };
  const normalized = normalizePatient(updatedPatient);

  writePatients(
    patients.map((patient) => (patient.trn === String(patientId) ? normalized : patient)),
  );
  appendPendingMutation({ type: "update", patientId, draft: normalized });

  return normalized;
}

export async function reassignFallbackPatient(
  patientId: EntityId,
  doctorId: EntityId,
  doctorName: string,
): Promise<Patient> {
  const patients = await readFallbackPatients();
  const current = patients.find((patient) => patient.trn === String(patientId));

  if (!current) {
    throw new Error("Patient not found.");
  }

  const updatedPatient: Patient = {
    ...current,
    assignedDoctorId: doctorId,
    assignedDoctorName: doctorName,
  };
  const normalized = normalizePatient(updatedPatient);

  writePatients(
    patients.map((patient) => (patient.trn === String(patientId) ? normalized : patient)),
  );
  appendPendingMutation({ type: "reassignDoctor", patientId, doctorId, doctorName });

  return normalized;
}
