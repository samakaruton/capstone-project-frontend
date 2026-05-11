import { useEffect, useState } from "react";
import {
  assignPatient,
  createPatient,
  fetchPatients,
  grantRecordAccess,
  updatePatient,
} from "../services/patientService";
import type { EntityId, Patient, PatientDraft, Session, User } from "../types";

export function usePatients(user: User | null, session: Session | null) {
  const [patients, setPatients] = useState<Patient[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function loadPatients() {
    if (!user) {
      setPatients([]);
      return;
    }

    setLoading(true);
    setError("");

    try {
      const data = await fetchPatients(user, session);
      setPatients(data);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Unable to load patients.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadPatients();
  }, [user?.id, user?.role, session?.token, session?.source]);

  async function reassignPatient(patientId: EntityId, doctorId: EntityId, doctorName: string) {
    if (!user || user.role !== "admin") {
      throw new Error("Only hospital administrators can reassign patients.");
    }

    try {
      setError("");
      const updated = await assignPatient(patientId, doctorId, doctorName, session);
      setPatients((current) =>
        current.map((patient) => (patient.trn === String(patientId) ? updated : patient)),
      );
    } catch (reassignError) {
      setError(reassignError instanceof Error ? reassignError.message : "Unable to reassign patient.");
    }
  }

  async function savePatient(draft: PatientDraft, patientId?: EntityId) {
    if (!user) {
      throw new Error("No signed-in user.");
    }

    try {
      setError("");

      if (
        user.role === "doctor" &&
        String(draft.assignedDoctorId) !== String(user.id)
      ) {
        throw new Error("Doctors can only create or edit patients assigned to themselves.");
      }

      if (!patientId) {
        if (user.role === "nurse") {
          if (!user.assignedDoctorId || !user.assignedDoctorName) {
            throw new Error("Nurses must be assigned to a doctor before creating patients.");
          }

          draft = {
            ...draft,
            assignedDoctorId: user.assignedDoctorId,
            assignedDoctorName: user.assignedDoctorName,
            assignedNurseIds: draft.assignedNurseIds.includes(String(user.id))
              ? draft.assignedNurseIds
              : [...draft.assignedNurseIds, String(user.id)],
            assignedNurseNames: draft.assignedNurseNames.includes(user.fullName)
              ? draft.assignedNurseNames
              : [...draft.assignedNurseNames, user.fullName],
          };
        }

        const created = await createPatient(draft, user, session);
        setPatients((current) => [...current, created]);
        return created;
      }

      const targetPatient = patients.find((patient) => patient.trn === String(patientId));
      if (!targetPatient) {
        throw new Error("Patient not found.");
      }

      if (user.role === "doctor" && String(targetPatient.assignedDoctorId) !== String(user.id)) {
        throw new Error("Doctors can only edit their own assigned patients.");
      }

      if (user.role === "nurse") {
        if (!targetPatient.assignedNurseIds.includes(String(user.id))) {
          throw new Error("Nurses can only edit patients assigned to them.");
        }

        draft = {
          ...draft,
          assignedDoctorId: targetPatient.assignedDoctorId,
          assignedDoctorName: targetPatient.assignedDoctorName,
          assignedNurseIds: targetPatient.assignedNurseIds,
          assignedNurseNames: targetPatient.assignedNurseNames,
        };
      }

      const updated = await updatePatient(patientId, draft, user, session);
      setPatients((current) =>
        current.map((patient) => (patient.trn === String(patientId) ? updated : patient)),
      );
      return updated;
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Unable to save patient.");
      throw saveError;
    }
  }

  async function addEmployeeAccess(patientId: EntityId, recordId: string, employeeId: EntityId) {
    if (!user) {
      throw new Error("No signed-in user.");
    }

    try {
      setError("");
      const updated = await grantRecordAccess(patientId, recordId, employeeId, user);
      setPatients((current) =>
        current.map((patient) => (patient.trn === String(patientId) ? updated : patient)),
      );
      return updated;
    } catch (accessError) {
      setError(accessError instanceof Error ? accessError.message : "Unable to add employee to record.");
      throw accessError;
    }
  }

  return {
    patients,
    loading,
    error,
    reload: loadPatients,
    reassignPatient,
    savePatient,
    addEmployeeAccess,
  };
}
