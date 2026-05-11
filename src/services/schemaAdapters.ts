import type {
  AuthResponse,
  EntityId,
  Patient,
  PatientDraft,
  SchemaContactInfoRow,
  SchemaEmployeeRow,
  SchemaMedicalRecordRow,
  SchemaPatientRow,
  StaffDraft,
  User,
  UserRole,
} from "../types";

function normalizeRole(role: string | null | undefined): UserRole {
  const lowered = role?.toLowerCase() ?? "";
  if (lowered.includes("admin")) {
    return "admin";
  }
  if (lowered.includes("nurse")) {
    return "nurse";
  }
  if (lowered.includes("reception")) {
    return "receptionist";
  }
  return "doctor";
}

function normalizeStringArray(values: Array<string | null | undefined>) {
  return values.map((value) => value?.trim() ?? "").filter(Boolean);
}

function normalizeIsoDate(value: string | null | undefined) {
  if (!value) {
    return "";
  }

  return value.slice(0, 10);
}

function formatDateOnly(value: string | null | undefined) {
  if (!value) {
    return null;
  }

  return value.slice(0, 10);
}

function normalizeText(value: string | null | undefined) {
  return value?.trim() ?? "";
}

function normalizeTrnKey(value: string | number | null | undefined) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function pickMedicalRecordString(record: SchemaMedicalRecordRow | undefined, keys: string[]) {
  if (!record) {
    return "";
  }

  for (const key of keys) {
    const value = (record as unknown as Record<string, unknown>)[key];
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
  }

  return "";
}

function pickMedicalRecordDate(record: SchemaMedicalRecordRow | undefined, keys: string[]) {
  if (!record) {
    return "";
  }

  for (const key of keys) {
    const value = (record as unknown as Record<string, unknown>)[key];
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
  }

  return "";
}

export function formatPatientName(firstName: string, lastName: string) {
  return `${firstName} ${lastName}`.trim();
}

export function deriveUsername(fullName: string) {
  return fullName.trim().toLowerCase().replace(/[^a-z0-9]+/g, ".").replace(/^\.|\.$/g, "");
}

export function mapEmployeeRowToUser(employee: SchemaEmployeeRow): User {
  return {
    id: employee.id,
    username: employee.username ?? employee.auth0UserId ?? deriveUsername(employee.name),
    fullName: employee.name,
    role: normalizeRole(employee.role),
    gender: employee.gender ?? "",
    dateOfBirth: normalizeIsoDate(employee.dob),
    religiousAffiliations: employee.religion ?? "",
  };
}

export function mapAuthResponseToUser(response: AuthResponse): User | null {
  const candidate = response.user ?? response.employee;
  if (!candidate || typeof candidate !== "object") {
    return null;
  }

  if ("fullName" in candidate && "role" in candidate) {
    return candidate as User;
  }

  return mapEmployeeRowToUser(candidate as SchemaEmployeeRow);
}

export function mapEmployeesToUsers(rows: unknown): User[] {
  const employees = Array.isArray(rows)
    ? rows as SchemaEmployeeRow[]
    : rows && typeof rows === "object" && "employees" in rows && Array.isArray((rows as { employees: unknown[] }).employees)
      ? (rows as { employees: SchemaEmployeeRow[] }).employees
      : [];

  return employees.map(mapEmployeeRowToUser);
}

function mapLegacyPatient(row: Patient): Patient {
  return {
    ...row,
    trn: row.trn ?? String(row.id),
    id: row.trn ?? row.id,
    recordId: row.recordId,
    contacts: Array.isArray(row.contacts) ? row.contacts : [],
    assignedNurseIds: Array.isArray(row.assignedNurseIds) ? row.assignedNurseIds : [],
    assignedNurseNames: Array.isArray(row.assignedNurseNames) ? row.assignedNurseNames : [],
    lastUpdatedByName: row.lastUpdatedByName ?? row.assignedDoctorName ?? "Unknown user",
    lastUpdatedByRole: row.lastUpdatedByRole ?? "doctor",
    lastUpdatedAt: row.lastUpdatedAt ?? "",
  };
}

export function mapPatientRowToPatient(row: SchemaPatientRow | Patient): Patient {
  if ("fullName" in row && "firstName" in row) {
    return mapLegacyPatient(row);
  }

  const patient = row as SchemaPatientRow;
  return {
    id: patient.trn ?? String(patient.id ?? ""),
    trn: patient.trn ?? String(patient.id ?? ""),
    firstName: patient.firstName ?? "",
    lastName: patient.lastName ?? "",
    fullName: formatPatientName(patient.firstName ?? "", patient.lastName ?? ""),
    address: patient.address ?? "",
    gender: patient.gender ?? "",
    dateOfBirth: normalizeIsoDate(patient.dob),
    bloodType: patient.bloodType ?? "",
    religiousAffiliations: patient.religion ?? "",
    contacts: [],
    conditionName: "",
    conditionStatus: "",
    hereditary: false,
    diagnosisDate: "",
    assignedDoctorId: "",
    assignedDoctorName: "",
    assignedNurseIds: [],
    assignedNurseNames: [],
    lastVisit: "",
    lastUpdatedByName: "Unknown user",
    lastUpdatedByRole: "doctor",
    lastUpdatedAt: "",
  };
}

export function composePatient(
  patientRow: SchemaPatientRow | Patient,
  medicalRecords: SchemaMedicalRecordRow[],
  contacts: SchemaContactInfoRow[],
): Patient {
  const base = mapPatientRowToPatient(patientRow);
  const employees = Array.isArray((patientRow as SchemaPatientRow).employees)
    ? (patientRow as SchemaPatientRow).employees ?? []
    : [];
  const assignedDoctor = employees.find((employee) => normalizeRole(employee.role) === "doctor");
  const assignedNurses = employees.filter((employee) => normalizeRole(employee.role) === "nurse");
  const patientRecords = medicalRecords
    .filter((record) => {
      // Prefer patient_id stamped by withMappedRecords — it is the most reliable
      // signal because patientService already resolved ambiguity before this runs.
      // Fall back to nested pat/patient TRN fields for records that arrive via
      // fetchPatientByTrn (single-patient path) where patient_id is not pre-stamped.
      const recordTrn = String(
        record.patient_id ??
        record.patientId ??
        record.trn ??
        record.patientTrn ??
        record.pat?.trn ??
        record.pat?.id ??
        record.patient?.trn ??
        record.patient?.id ??
        ""
      ).trim();
      return normalizeTrnKey(recordTrn) !== "" && normalizeTrnKey(recordTrn) === normalizeTrnKey(base.trn);
    })
    .sort((left, right) => {
      const rightLastUpdated = pickMedicalRecordDate(right, ["lastUpdated", "last_updated", "updatedAt"]);
      const leftLastUpdated = pickMedicalRecordDate(left, ["lastUpdated", "last_updated", "updatedAt"]);
      const rightDiagnosisDate = pickMedicalRecordDate(right, ["diagnosisDate", "diagnosis_date"]);
      const leftDiagnosisDate = pickMedicalRecordDate(left, ["diagnosisDate", "diagnosis_date"]);

      return new Date(rightLastUpdated || rightDiagnosisDate || 0).getTime() -
        new Date(leftLastUpdated || leftDiagnosisDate || 0).getTime();
    });
  const latestRecord = patientRecords[0];
  const patientContacts = contacts
    .filter((contact) => {
      // Live API (ContactInfoResponseDTO) returns a flat `patientTrn` string.
      // Fallback / legacy shapes nest the patient under `pat` or `patient`.
      const trn = String(
        contact.patientTrn ??
        contact.pat?.trn ??
        contact.patient?.trn ??
        ""
      ).trim();
      return trn !== "" && normalizeTrnKey(trn) === normalizeTrnKey(base.trn);
    })
    .map((contact) => contact.contact);

  return {
    ...base,
    recordId: latestRecord?.id,
    contacts: normalizeStringArray(patientContacts),
    conditionName: pickMedicalRecordString(latestRecord, ["conditionName", "condition"]),
    conditionStatus: pickMedicalRecordString(latestRecord, ["status", "conditionStatus", "condition_status"]),
    hereditary: Boolean(latestRecord?.hereditary),
    diagnosisDate: normalizeIsoDate(pickMedicalRecordDate(latestRecord, ["diagnosisDate", "diagnosis_date"])),
    assignedDoctorId: assignedDoctor?.id ?? "",
    assignedDoctorName: assignedDoctor?.name ?? "",
    assignedNurseIds: assignedNurses.map((nurse) => nurse.id),
    assignedNurseNames: assignedNurses.map((nurse) => nurse.name),
    lastVisit: normalizeIsoDate(
      pickMedicalRecordDate(latestRecord, ["diagnosisDate", "diagnosis_date"]) || base.dateOfBirth,
    ),
    lastUpdatedByName: latestRecord?.employees?.[0]?.name ?? assignedDoctor?.name ?? "Unknown user",
    lastUpdatedByRole: latestRecord?.employees?.[0]?.role
      ? normalizeRole(latestRecord.employees[0].role)
      : assignedDoctor?.role
        ? normalizeRole(assignedDoctor.role)
        : "doctor",
    lastUpdatedAt: pickMedicalRecordDate(latestRecord, ["lastUpdated", "last_updated", "updatedAt"]),
  };
}

export function mapPatientRowsToPatients(
  patientRows: unknown,
  medicalRecords: unknown = [],
  contacts: unknown = [],
): Patient[] {
  const patients = Array.isArray(patientRows)
    ? patientRows as Array<SchemaPatientRow | Patient>
    : patientRows && typeof patientRows === "object" && "patients" in patientRows && Array.isArray((patientRows as { patients: unknown[] }).patients)
      ? (patientRows as { patients: Array<SchemaPatientRow | Patient> }).patients
      : [];

  const records = Array.isArray(medicalRecords)
    ? medicalRecords as SchemaMedicalRecordRow[]
    : medicalRecords && typeof medicalRecords === "object" && "records" in medicalRecords && Array.isArray((medicalRecords as { records: unknown[] }).records)
      ? (medicalRecords as { records: SchemaMedicalRecordRow[] }).records
      : [];

  const contactRows = Array.isArray(contacts)
    ? contacts as SchemaContactInfoRow[]
    : contacts && typeof contacts === "object" && "contacts" in contacts && Array.isArray((contacts as { contacts: unknown[] }).contacts)
      ? (contacts as { contacts: SchemaContactInfoRow[] }).contacts
      : [];

  return patients.map((patient) => composePatient(patient, records, contactRows));
}

export function mapPatientResponseToPatient(row: unknown): Patient {
  if (row && typeof row === "object" && "patient" in row) {
    return mapPatientRowToPatient((row as { patient: SchemaPatientRow | Patient }).patient);
  }

  return mapPatientRowToPatient(row as SchemaPatientRow | Patient);
}

export function buildEmployeePayload(draft: StaffDraft) {
  return {
    role: draft.role.toUpperCase(),
    gender: draft.gender || null,
    name: draft.fullName,
    email: draft.username,
    password: draft.password,
    religion: draft.religiousAffiliations || null,
    dob: draft.dateOfBirth || null,
  };
}

export function buildPatientEntityPayload(
  draft: PatientDraft,
) {
  return {
    trn: draft.trn,
    firstName: draft.firstName,
    lastName: draft.lastName,
    address: draft.address || null,
    gender: draft.gender || null,
    dob: draft.dateOfBirth || null,
    bloodType: draft.bloodType || "",
    religion: draft.religiousAffiliations || null,
  };
}

export function buildMedicalRecordPayload(draft: PatientDraft, recordId?: string) {
  const conditionName = normalizeText(draft.conditionName);
  const status = normalizeText(draft.conditionStatus);
  const diagnosisDate = formatDateOnly(draft.diagnosisDate || draft.lastVisit);
  const hereditary = Boolean(draft.hereditary);

  return {
    ...(recordId ? { id: recordId } : {}),
    conditionName,
    status,
    diagnosisDate,
    hereditary,
  };
}

export function mapDraftFromPatient(patient: Patient): PatientDraft {
  return {
    trn: patient.trn,
    firstName: patient.firstName,
    lastName: patient.lastName,
    address: patient.address,
    gender: patient.gender,
    dateOfBirth: patient.dateOfBirth,
    bloodType: patient.bloodType,
    religiousAffiliations: patient.religiousAffiliations,
    contacts: patient.contacts,
    conditionName: patient.conditionName,
    conditionStatus: patient.conditionStatus,
    hereditary: patient.hereditary,
    diagnosisDate: patient.diagnosisDate,
    assignedDoctorId: patient.assignedDoctorId,
    assignedDoctorName: patient.assignedDoctorName,
    assignedNurseIds: patient.assignedNurseIds,
    assignedNurseNames: patient.assignedNurseNames,
    lastVisit: patient.lastVisit,
  };
}
