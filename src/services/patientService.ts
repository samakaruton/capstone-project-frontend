import { apiService, ApiServiceError } from "./apiService";
import {
  cachePatientSnapshot,
  createFallbackPatient,
  readFallbackPatients,
  readPendingPatientMutations,
  reassignFallbackPatient,
  replacePendingPatientMutations,
  updateFallbackPatient,
} from "./fallbackPatientStore";
import { listFallbackUsers } from "./fallbackStaffStore";
import {
  buildMedicalRecordPayload,
  buildPatientEntityPayload,
  mapDraftFromPatient,
  mapPatientRowsToPatients,
} from "./schemaAdapters";
import type {
  EntityId,
  Patient,
  PatientDraft,
  SchemaContactInfoRow,
  SchemaEmployeeRow,
  SchemaMedicalRecordRow,
  SchemaPatientRow,
  Session,
  User,
} from "../types";

function isRecoverableApiFailure(error: unknown) {
  return error instanceof ApiServiceError && (error.kind === "network" || error.kind === "timeout");
}

function normalizeTrnKey(value: string | number | null | undefined) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function normalizeDraftForSave(draft: PatientDraft): PatientDraft {
  return {
    ...draft,
    trn: draft.trn.trim(),
    firstName: draft.firstName.trim(),
    lastName: draft.lastName.trim(),
    address: draft.address.trim(),
    gender: draft.gender.trim(),
    bloodType: draft.bloodType.trim(),
    religiousAffiliations: draft.religiousAffiliations.trim(),
    conditionName: draft.conditionName.trim(),
    conditionStatus: draft.conditionStatus.trim(),
    contacts: draft.contacts.map((contact) => contact.trim()).filter(Boolean),
  };
}

function filterPatientsForRole(patients: Patient[], user: User): Patient[] {
  if (user.role === "admin") {
    return patients;
  }

  if (user.role === "doctor") {
    return patients.filter((patient) => String(patient.assignedDoctorId) === String(user.id));
  }

  return patients.filter((patient) => patient.assignedNurseIds.includes(String(user.id)));
}

function toStringArray(values: string[] | Set<string> | null | undefined) {
  if (Array.isArray(values)) {
    return values.map((value) => String(value).trim()).filter(Boolean);
  }

  if (values instanceof Set) {
    return [...values].map((value) => String(value).trim()).filter(Boolean);
  }

  return [];
}

function withPatientAssignments(
  patientRows: SchemaPatientRow[],
  employeeRows: SchemaEmployeeRow[],
) {
  const employeesByPatient = new Map<string, SchemaEmployeeRow[]>();

  for (const employee of employeeRows) {
    const employeeId = String(employee.id ?? "").trim();
    if (!employeeId) {
      continue;
    }

    const patientTrnsFromNested = (employee.patients ?? []).map(
      (patient) => String(patient.trn ?? patient.id ?? "").trim(),
    );
    const patientTrnsFromFlat = toStringArray(employee.patientTrns);
    const allTrns = [...new Set([...patientTrnsFromNested, ...patientTrnsFromFlat])].filter(Boolean);

    for (const trn of allTrns) {
      const next = employeesByPatient.get(trn) ?? [];
      next.push(employee);
      employeesByPatient.set(trn, next);
    }
  }

  return patientRows.map((patient) => {
    const trn = String(patient.trn ?? patient.id ?? "").trim();
    return {
      ...patient,
      employees: employeesByPatient.get(trn) ?? [],
    };
  });
}

function attachEmployeesToRecords(
  records: SchemaMedicalRecordRow[],
  employeeRows: SchemaEmployeeRow[],
) {
  const employeesById = new Map(
    employeeRows
      .filter((employee) => String(employee.id ?? "").trim() !== "")
      .map((employee) => [String(employee.id), employee] as const),
  );

  return records.map((record) => ({
    ...record,
    employees: toStringArray(record.employeeIds)
      .map((employeeId) => employeesById.get(employeeId))
      .filter((employee): employee is SchemaEmployeeRow => Boolean(employee)),
  }));
}

function mergeOverlayPatients(livePatients: Patient[], overlayPatients: Patient[]) {
  return livePatients.map((patient) => {
    const overlay = overlayPatients.find((candidate) => candidate.trn === patient.trn);
    if (!overlay) {
      return patient;
    }

    return {
      ...patient,
      contacts: overlay.contacts.length > 0 ? overlay.contacts : patient.contacts,
      conditionName: overlay.conditionName || patient.conditionName,
      conditionStatus: overlay.conditionStatus || patient.conditionStatus,
      hereditary: overlay.conditionName ? overlay.hereditary : patient.hereditary,
      diagnosisDate: overlay.diagnosisDate || patient.diagnosisDate,
      assignedDoctorId: overlay.assignedDoctorId || patient.assignedDoctorId,
      assignedDoctorName: overlay.assignedDoctorName || patient.assignedDoctorName,
      assignedNurseIds: overlay.assignedNurseIds.length > 0 ? overlay.assignedNurseIds : patient.assignedNurseIds,
      assignedNurseNames: overlay.assignedNurseNames.length > 0 ? overlay.assignedNurseNames : patient.assignedNurseNames,
      lastVisit: overlay.lastVisit || patient.lastVisit,
      lastUpdatedByName: overlay.lastUpdatedByName || patient.lastUpdatedByName,
      lastUpdatedByRole: overlay.lastUpdatedByRole || patient.lastUpdatedByRole,
      lastUpdatedAt: overlay.lastUpdatedAt || patient.lastUpdatedAt,
      recordId: overlay.recordId ?? patient.recordId,
    };
  });
}

async function fetchContactsForPatients(patientRows: SchemaPatientRow[]) {
  return (
    await Promise.all(
      patientRows.map(async (patient) => {
        const trn = String(patient.trn ?? patient.id ?? "").trim();
        if (!trn) {
          return [] as SchemaContactInfoRow[];
        }

        try {
          return await apiService.get<SchemaContactInfoRow[]>(`/contactinfo/patient/${encodeURIComponent(trn)}`);
        } catch (error) {
          if (isRecoverableApiFailure(error)) {
            return [] as SchemaContactInfoRow[];
          }

          throw error;
        }
      }),
    )
  ).flat();
}

function fallbackUserToEmployeeRow(user: User, patientTrns: string[] = [], recordIds: string[] = []): SchemaEmployeeRow {
  return {
    id: String(user.id),
    name: user.fullName,
    role: user.role.toUpperCase(),
    gender: user.gender ?? null,
    dob: user.dateOfBirth ?? null,
    religion: user.religiousAffiliations ?? null,
    patientTrns,
    recordIds,
  };
}

function buildScopedEmployeeRows(
  user: User,
  employeeRow: SchemaEmployeeRow,
  medicalRecords: SchemaMedicalRecordRow[],
  fallbackUsers: User[],
) {
  const employeesById = new Map<string, SchemaEmployeeRow>();

  function upsert(row: Partial<SchemaEmployeeRow> & { id: string }) {
    const existing = employeesById.get(row.id);
    const fallbackUser = fallbackUsers.find((candidate) => String(candidate.id) === row.id);
    const patientTrns = new Set([
      ...toStringArray(existing?.patientTrns),
      ...toStringArray(row.patientTrns),
    ]);
    const recordIds = new Set([
      ...toStringArray(existing?.recordIds),
      ...toStringArray(row.recordIds),
    ]);

    employeesById.set(row.id, {
      id: row.id,
      name: row.name ?? existing?.name ?? fallbackUser?.fullName ?? `Employee ${row.id}`,
      role: row.role ?? existing?.role ?? fallbackUser?.role?.toUpperCase() ?? null,
      gender: row.gender ?? existing?.gender ?? fallbackUser?.gender ?? null,
      dob: row.dob ?? existing?.dob ?? fallbackUser?.dateOfBirth ?? null,
      religion: row.religion ?? existing?.religion ?? fallbackUser?.religiousAffiliations ?? null,
      auth0UserId: row.auth0UserId ?? existing?.auth0UserId ?? null,
      patientTrns: [...patientTrns],
      recordIds: [...recordIds],
    });
  }

  upsert({
    ...employeeRow,
    id: String(employeeRow.id),
  });

  if (user.role === "nurse" && user.assignedDoctorId) {
    upsert({
      id: String(user.assignedDoctorId),
      name: user.assignedDoctorName ?? `Doctor ${user.assignedDoctorId}`,
      role: "DOCTOR",
    });
  }

  for (const record of medicalRecords) {
    const patientTrn = String(record.patientTrn ?? record.patientId ?? record.patient_id ?? "").trim();
    const recordId = String(record.id ?? "").trim();

    for (const employeeId of toStringArray(record.employeeIds)) {
      upsert({
        id: employeeId,
        patientTrns: patientTrn ? [patientTrn] : [],
        recordIds: recordId ? [recordId] : [],
      });
    }
  }

  return [...employeesById.values()];
}

async function fetchPatientRowsByTrns(patientTrns: string[]) {
  return (
    await Promise.all(
      patientTrns.map(async (trn) => {
        const normalized = trn.trim();
        if (!normalized) {
          return null;
        }

        return apiService.get<SchemaPatientRow>(`/patients/${encodeURIComponent(normalized)}`);
      }),
    )
  ).filter((patient): patient is SchemaPatientRow => Boolean(patient));
}

async function fetchAssignedRecords(employeeId: string, recordIds: string[]) {
  return (
    await Promise.all(
      recordIds.map(async (recordId) => {
        const normalized = recordId.trim();
        if (!normalized) {
          return null;
        }

        return apiService.get<SchemaMedicalRecordRow>(
          `/employees/${encodeURIComponent(employeeId)}/records/${encodeURIComponent(normalized)}`,
        );
      }),
    )
  ).filter((record): record is SchemaMedicalRecordRow => Boolean(record));
}

async function fetchAdminPatientData() {
  const [patientRows, employeeRows, medicalRecords, overlayPatients] = await Promise.all([
    apiService.get<SchemaPatientRow[]>("/patients"),
    apiService.get<SchemaEmployeeRow[]>("/employees"),
    apiService.get<SchemaMedicalRecordRow[]>("/medicalrecords"),
    readFallbackPatients(),
  ]);

  const visibleRows = patientRows.filter((patient) => String(patient.trn ?? "").trim() !== "");
  const contacts = await fetchContactsForPatients(visibleRows);
  const rowsWithEmployees = withPatientAssignments(visibleRows, employeeRows);
  const recordsWithEmployees = attachEmployeesToRecords(medicalRecords, employeeRows);
  const livePatients = mapPatientRowsToPatients(rowsWithEmployees, recordsWithEmployees, contacts);

  return mergeOverlayPatients(livePatients, overlayPatients);
}

async function fetchScopedPatientData(user: User) {
  const [employeeRow, fallbackUsers, overlayPatients] = await Promise.all([
    apiService.get<SchemaEmployeeRow>(`/employees/${encodeURIComponent(String(user.id))}`),
    listFallbackUsers(),
    readFallbackPatients(),
  ]);

  const patientTrns = [...new Set(toStringArray(employeeRow.patientTrns))];
  const recordIds = [...new Set(toStringArray(employeeRow.recordIds))];

  if (patientTrns.length === 0) {
    return filterPatientsForRole(overlayPatients, user);
  }

  const [patientRows, medicalRecords] = await Promise.all([
    fetchPatientRowsByTrns(patientTrns),
    fetchAssignedRecords(String(employeeRow.id), recordIds),
  ]);
  const contacts = await fetchContactsForPatients(patientRows);
  const scopedEmployees = buildScopedEmployeeRows(user, employeeRow, medicalRecords, fallbackUsers);
  const rowsWithEmployees = withPatientAssignments(patientRows, scopedEmployees);
  const recordsWithEmployees = attachEmployeesToRecords(medicalRecords, scopedEmployees);
  const livePatients = mapPatientRowsToPatients(rowsWithEmployees, recordsWithEmployees, contacts);

  return mergeOverlayPatients(livePatients, overlayPatients);
}

async function fetchAllPatientData(user: User) {
  if (user.role === "admin") {
    return fetchAdminPatientData();
  }

  return fetchScopedPatientData(user);
}

async function fetchPatientByTrn(trn: string, actor?: User, existingRecordId?: string) {
  const encodedTrn = encodeURIComponent(trn);
  const patient = await apiService.get<SchemaPatientRow>(`/patients/${encodedTrn}`);

  if (!actor || actor.role === "admin") {
    const [records, contacts, employeeRows] = await Promise.all([
      apiService.get<SchemaMedicalRecordRow[]>("/medicalrecords"),
      apiService.get<SchemaContactInfoRow[]>(`/contactinfo/patient/${encodedTrn}`),
      apiService.get<SchemaEmployeeRow[]>("/employees"),
    ]);
    const rowsWithEmployees = withPatientAssignments([patient], employeeRows);
    const recordsWithEmployees = attachEmployeesToRecords(
      records.filter((record) => normalizeTrnKey(record.patientTrn ?? "") === normalizeTrnKey(trn)),
      employeeRows,
    );

    return mapPatientRowsToPatients(rowsWithEmployees, recordsWithEmployees, contacts)[0];
  }

  const [employeeRow, fallbackUsers, contacts] = await Promise.all([
    apiService.get<SchemaEmployeeRow>(`/employees/${encodeURIComponent(String(actor.id))}`),
    listFallbackUsers(),
    apiService.get<SchemaContactInfoRow[]>(`/contactinfo/patient/${encodedTrn}`),
  ]);
  const recordIds = [...new Set([
    ...toStringArray(employeeRow.recordIds),
    ...(existingRecordId ? [existingRecordId] : []),
  ])];
  const medicalRecords = await fetchAssignedRecords(String(actor.id), recordIds);
  const patientRecords = medicalRecords.filter(
    (record) => normalizeTrnKey(record.patientTrn ?? "") === normalizeTrnKey(trn),
  );
  const scopedEmployees = buildScopedEmployeeRows(actor, employeeRow, patientRecords, fallbackUsers);
  const rowsWithEmployees = withPatientAssignments([patient], scopedEmployees);
  const recordsWithEmployees = attachEmployeesToRecords(patientRecords, scopedEmployees);

  return mapPatientRowsToPatients(rowsWithEmployees, recordsWithEmployees, contacts)[0];
}

async function upsertMedicalRecord(draft: PatientDraft, recordId: string | undefined, actor: User) {
  const patientTrn = draft.trn.trim();
  const payload = buildMedicalRecordPayload(draft, recordId);

  if (recordId) {
    await apiService.put<void>(
      `/medicalrecords/${encodeURIComponent(patientTrn)}`,
      payload,
    );
    return recordId;
  }

  const response = await apiService.post<{ id?: string } | string>(
    `/medicalrecords/${encodeURIComponent(patientTrn)}`,
    payload,
  );

  if (response && typeof response === "object" && "id" in response && typeof response.id === "string") {
    return response.id;
  }

  return recordId;
}

async function syncContacts(patientTrn: string, desiredContacts: string[]) {
  const existingContacts = await apiService.get<SchemaContactInfoRow[]>(
    `/contactinfo/patient/${encodeURIComponent(patientTrn)}`,
  );
  const desired = desiredContacts.map((contact) => contact.trim()).filter(Boolean);
  const current = existingContacts.map((contact) => contact.contact.trim());

  for (const existing of existingContacts) {
    if (!desired.includes(existing.contact.trim()) && existing.contactId !== undefined) {
      await apiService.delete(
        `/contactinfo/patient/${encodeURIComponent(patientTrn)}/contact/${existing.contactId}`,
      );
    }
  }

  for (const contact of desired) {
    if (!current.includes(contact)) {
      await apiService.post(`/contactinfo/patient/${encodeURIComponent(patientTrn)}`, { contact });
    }
  }
}

async function assignEmployeesToPatient(
  patientTrn: string,
  draft: PatientDraft,
  currentPatient?: Patient,
) {
  const existingEmployeeIds = new Set<string>();
  if (currentPatient?.assignedDoctorId) {
    existingEmployeeIds.add(String(currentPatient.assignedDoctorId));
  }
  for (const nurseId of currentPatient?.assignedNurseIds ?? []) {
    existingEmployeeIds.add(String(nurseId));
  }

  const desiredEmployeeIds = [
    draft.assignedDoctorId ? String(draft.assignedDoctorId) : "",
    ...draft.assignedNurseIds.map((id) => String(id)),
  ].filter(Boolean);

  for (const employeeId of [...new Set(desiredEmployeeIds)]) {
    if (existingEmployeeIds.has(employeeId)) {
      continue;
    }

    await apiService.post<string>("/patients/employees", {
      empId: employeeId,
      patientId: patientTrn,
    });
  }
}

async function addEmployeeToRecordAccess(
  patientId: EntityId,
  recordId: string,
  employeeId: EntityId,
  actor: User,
) {
  await apiService.post<void>(
    "/patients/employees",
    {
      empId: String(employeeId),
      patientId: String(patientId),
    },
  );

  const refreshed = await fetchPatientByTrn(String(patientId), actor, recordId).catch(() => undefined);
  if (refreshed) {
    await cachePatientSnapshot(refreshed);
    return refreshed;
  }

  throw new Error("Employee was added to the record, but the patient data could not be refreshed.");
}

async function updateAssignedMedicalRecord(
  patientId: EntityId,
  draft: PatientDraft,
  actor: User,
  recordId: string,
) {
  const normalizedDraft = normalizeDraftForSave(draft);
  await apiService.put<void>(
    `/employees/${encodeURIComponent(String(actor.id))}/records/${encodeURIComponent(recordId)}`,
    buildMedicalRecordPayload(normalizedDraft, recordId),
  );

  const fetched = await fetchPatientByTrn(String(patientId), actor, recordId).catch(() => undefined);
  const updatedPatient: Patient = {
    id: normalizedDraft.trn,
    ...normalizedDraft,
    trn: normalizedDraft.trn,
    fullName: `${normalizedDraft.firstName} ${normalizedDraft.lastName}`.trim(),
    recordId,
    assignedDoctorId: fetched?.assignedDoctorId ?? normalizedDraft.assignedDoctorId,
    assignedDoctorName: fetched?.assignedDoctorName ?? normalizedDraft.assignedDoctorName,
    assignedNurseIds: fetched?.assignedNurseIds ?? normalizedDraft.assignedNurseIds,
    assignedNurseNames: fetched?.assignedNurseNames ?? normalizedDraft.assignedNurseNames,
    contacts: fetched?.contacts ?? normalizedDraft.contacts,
    lastUpdatedByName: actor.fullName,
    lastUpdatedByRole: actor.role,
    lastUpdatedAt: new Date().toISOString(),
  };

  await cachePatientSnapshot(updatedPatient);
  return updatedPatient;
}

async function savePatientToApi(
  draft: PatientDraft,
  actor: User,
  existingRecordId?: string,
  isUpdate = false,
): Promise<Patient> {
  const normalizedDraft = normalizeDraftForSave(draft);

  if (actor.role !== "admin") {
    if (!isUpdate) {
      throw new Error("The live API only allows hospital administrators to create patients.");
    }

    const existing = await fetchPatientByTrn(normalizedDraft.trn, actor, existingRecordId);
    if (!existing.recordId) {
      throw new Error("No assigned medical record was found for this patient.");
    }

    return updateAssignedMedicalRecord(existing.trn, normalizedDraft, actor, existing.recordId);
  }

  const currentPatient = isUpdate
    ? await fetchPatientByTrn(normalizedDraft.trn, actor).catch(() => undefined)
    : undefined;

  if (isUpdate) {
    await apiService.put<void>(
      `/patients/${encodeURIComponent(normalizedDraft.trn)}`,
      buildPatientEntityPayload(normalizedDraft),
    );
  } else {
    await apiService.post<string>("/patients", buildPatientEntityPayload(normalizedDraft));
  }

  const recordId = await upsertMedicalRecord(normalizedDraft, existingRecordId, actor);
  await syncContacts(normalizedDraft.trn, normalizedDraft.contacts);
  await assignEmployeesToPatient(normalizedDraft.trn, normalizedDraft, currentPatient);

  const livePatient: Patient = {
    id: normalizedDraft.trn,
    ...normalizedDraft,
    trn: normalizedDraft.trn,
    fullName: `${normalizedDraft.firstName} ${normalizedDraft.lastName}`.trim(),
    recordId,
    lastUpdatedByName: actor.fullName,
    lastUpdatedByRole: actor.role,
    lastUpdatedAt: new Date().toISOString(),
  };

  const fetched = await fetchPatientByTrn(normalizedDraft.trn, actor).catch(() => undefined);
  if (!fetched) {
    await cachePatientSnapshot(livePatient);
    return livePatient;
  }

  const merged = {
    ...fetched,
    contacts: normalizedDraft.contacts,
    assignedDoctorId: normalizedDraft.assignedDoctorId,
    assignedDoctorName: normalizedDraft.assignedDoctorName,
    assignedNurseIds: normalizedDraft.assignedNurseIds,
    assignedNurseNames: normalizedDraft.assignedNurseNames,
    conditionName: normalizedDraft.conditionName,
    conditionStatus: normalizedDraft.conditionStatus,
    hereditary: normalizedDraft.hereditary,
    diagnosisDate: normalizedDraft.diagnosisDate,
    lastVisit: normalizedDraft.lastVisit,
    recordId,
    lastUpdatedByName: actor.fullName,
    lastUpdatedByRole: actor.role,
    lastUpdatedAt: livePatient.lastUpdatedAt,
  };
  await cachePatientSnapshot(merged);
  return merged;
}

async function syncPendingPatientMutations(_session: Session | null) {
  const pending = readPendingPatientMutations();
  if (pending.length === 0) {
    return;
  }

  const remaining: typeof pending = [];

  for (const mutation of pending) {
    try {
      if (mutation.type === "create" && mutation.patient) {
        await savePatientToApi(mapDraftFromPatient(mutation.patient), {
          id: "offline",
          username: "",
          fullName: mutation.patient.lastUpdatedByName,
          role: mutation.patient.lastUpdatedByRole,
        }, mutation.patient.recordId);
      }

      if (mutation.type === "update" && mutation.patientId && mutation.draft) {
        await savePatientToApi(mapDraftFromPatient(mutation.draft), {
          id: "offline",
          username: "",
          fullName: mutation.draft.lastUpdatedByName,
          role: mutation.draft.lastUpdatedByRole,
        }, mutation.draft.recordId, true);
      }

      if (
        mutation.type === "reassignDoctor" &&
        mutation.patientId &&
        mutation.doctorId !== undefined &&
        mutation.doctorName
      ) {
        const existing = await fetchPatientByTrn(String(mutation.patientId), {
          id: "admin",
          username: "",
          fullName: "Hospital Administrator",
          role: "admin",
        });
        await savePatientToApi(
          {
            ...mapDraftFromPatient(existing),
            assignedDoctorId: mutation.doctorId,
            assignedDoctorName: mutation.doctorName,
          },
          {
            id: "offline",
            username: "",
            fullName: "Hospital Administrator",
            role: "admin",
          },
          existing.recordId,
          true,
        );
      }
    } catch (error) {
      if (isRecoverableApiFailure(error)) {
        remaining.push(mutation);
        break;
      }

      remaining.push(mutation);
    }
  }

  replacePendingPatientMutations(remaining);
}

export async function fetchPatients(user: User, session: Session | null): Promise<Patient[]> {
  try {
    await syncPendingPatientMutations(session);
    return await fetchAllPatientData(user);
  } catch (error) {
    if (isRecoverableApiFailure(error)) {
      return filterPatientsForRole(await readFallbackPatients(), user);
    }

    throw error;
  }
}

export async function createPatient(
  draft: PatientDraft,
  actor: User,
  session: Session | null,
): Promise<Patient> {
  const patient: Patient = {
    id: draft.trn,
    ...draft,
    trn: draft.trn,
    fullName: `${draft.firstName} ${draft.lastName}`.trim(),
    lastUpdatedByName: actor.fullName,
    lastUpdatedByRole: actor.role,
    lastUpdatedAt: new Date().toISOString(),
  };

  if (actor.role !== "admin") {
    return createFallbackPatient(patient);
  }

  try {
    return await savePatientToApi(draft, actor, undefined, false);
  } catch (error) {
    if (isRecoverableApiFailure(error)) {
      return createFallbackPatient(patient);
    }

    throw error;
  }
}

export async function updatePatient(
  patientId: EntityId,
  draft: PatientDraft,
  actor: User,
  session: Session | null,
): Promise<Patient> {
  try {
    const existing = await fetchPatientByTrn(String(patientId), actor);
    return await savePatientToApi(draft, actor, existing.recordId, true);
  } catch (error) {
    if (isRecoverableApiFailure(error)) {
      return updateFallbackPatient(patientId, draft, actor);
    }

    throw error;
  }
}

export async function assignPatient(
  patientId: EntityId,
  doctorId: EntityId,
  doctorName: string,
  session: Session | null,
): Promise<Patient> {
  try {
    await apiService.post<string>("/patients/employees", {
      empId: String(doctorId),
      patientId: String(patientId),
    });

    const existing = await fetchPatientByTrn(String(patientId), {
      id: "admin",
      username: "",
      fullName: "Hospital Administrator",
      role: "admin",
    });
    const updatedDraft: PatientDraft = {
      ...mapDraftFromPatient(existing),
      assignedDoctorId: doctorId,
      assignedDoctorName: doctorName,
    };

    return await updatePatient(patientId, updatedDraft, {
      id: "admin",
      username: "",
      fullName: "Hospital Administrator",
      role: "admin",
    }, session);
  } catch (error) {
    if (error instanceof ApiServiceError && (error.kind === "network" || error.kind === "timeout")) {
      return reassignFallbackPatient(patientId, doctorId, doctorName);
    }

    throw error;
  }
}

export async function grantRecordAccess(
  patientId: EntityId,
  recordId: string,
  employeeId: EntityId,
  actor: User,
): Promise<Patient> {
  return addEmployeeToRecordAccess(patientId, recordId, employeeId, actor);
}
