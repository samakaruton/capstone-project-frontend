import { useEffect, useState } from "react";
import { formatPatientName, mapDraftFromPatient } from "../services/schemaAdapters";
import type { EntityId, Patient, PatientDraft, User } from "../types";

interface DoctorOption {
  id: string | number;
  fullName: string;
}

interface NurseOption {
  id: string | number;
  fullName: string;
  assignedDoctorId?: string | number;
}

interface PatientFormProps {
  currentUser: User;
  patient: Patient | null;
  doctors: DoctorOption[];
  nurses: NurseOption[];
  assignableEmployees: User[];
  onCancel: () => void;
  onSave: (draft: PatientDraft, patientId?: EntityId) => Promise<void> | void;
  onAddEmployeeAccess: (patientId: EntityId, recordId: string, employeeId: EntityId) => Promise<void> | void;
}

const emptyDraft: PatientDraft = {
  trn: "",
  firstName: "",
  lastName: "",
  address: "",
  gender: "",
  dateOfBirth: "",
  bloodType: "",
  religiousAffiliations: "",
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
};

export function PatientForm({
  currentUser,
  patient,
  doctors,
  nurses,
  assignableEmployees,
  onCancel,
  onSave,
  onAddEmployeeAccess,
}: PatientFormProps) {
  const [draft, setDraft] = useState<PatientDraft>(emptyDraft);
  const [contactsInput, setContactsInput] = useState("");
  const [selectedEmployeeId, setSelectedEmployeeId] = useState("");

  useEffect(() => {
    if (patient) {
      const mappedDraft = mapDraftFromPatient(patient);
      setDraft(mappedDraft);
      setContactsInput(mappedDraft.contacts.join(", "));
      setSelectedEmployeeId("");
      return;
    }

    const defaultDoctor =
      currentUser.role === "admin"
        ? doctors[0]
        : currentUser.role === "nurse"
          ? {
              id: currentUser.assignedDoctorId ?? "",
              fullName: currentUser.assignedDoctorName ?? "",
            }
          : { id: currentUser.id, fullName: currentUser.fullName };

    setDraft({
      ...emptyDraft,
      assignedDoctorId: defaultDoctor?.id ?? "",
      assignedDoctorName: defaultDoctor?.fullName ?? "",
      assignedNurseIds: currentUser.role === "nurse" ? [String(currentUser.id)] : [],
      assignedNurseNames: currentUser.role === "nurse" ? [currentUser.fullName] : [],
    });
    setContactsInput("");
    setSelectedEmployeeId("");
  }, [
    currentUser.assignedDoctorId,
    currentUser.assignedDoctorName,
    currentUser.fullName,
    currentUser.id,
    currentUser.role,
    doctors,
    patient,
  ]);

  function updateField<K extends keyof PatientDraft>(key: K, value: PatientDraft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  const visibleNurses = nurses.filter(
    (nurse) => String(nurse.assignedDoctorId ?? "") === String(draft.assignedDoctorId ?? ""),
  );
  const recordAccessOptions = assignableEmployees.filter(
    (employee) => String(employee.id) !== String(currentUser.id),
  );

  return (
    <section className="panel">
      <div className="section-heading">
        <div>
          <p className="eyebrow">{patient ? "Edit patient" : "Add patient"}</p>
          <h3>{patient ? patient.fullName : formatPatientName(draft.firstName, draft.lastName) || "New patient record"}</h3>
        </div>
      </div>

      <form
        className="patient-form"
        onSubmit={(event) => {
          event.preventDefault();
          void onSave(draft, patient?.id);
        }}
      >
        <label className="stack">
          <span>TRN</span>
          <input
            required
            value={draft.trn}
            onChange={(event) => updateField("trn", event.target.value)}
          />
        </label>

        <label className="stack">
          <span>First name</span>
          <input
            required
            value={draft.firstName}
            onChange={(event) => updateField("firstName", event.target.value)}
          />
        </label>

        <label className="stack">
          <span>Last name</span>
          <input
            required
            value={draft.lastName}
            onChange={(event) => updateField("lastName", event.target.value)}
          />
        </label>

        <label className="stack form-span-full">
          <span>Address</span>
          <input
            value={draft.address}
            onChange={(event) => updateField("address", event.target.value)}
          />
        </label>

        <label className="stack">
          <span>Date of birth</span>
          <input
            required
            type="date"
            value={draft.dateOfBirth}
            onChange={(event) => updateField("dateOfBirth", event.target.value)}
          />
        </label>

        <label className="stack">
          <span>Gender</span>
          <input
            value={draft.gender}
            onChange={(event) => updateField("gender", event.target.value)}
          />
        </label>

        <label className="stack">
          <span>Blood type</span>
          <input
            value={draft.bloodType}
            onChange={(event) => updateField("bloodType", event.target.value)}
          />
        </label>

        <label className="stack">
          <span>Religious affiliations</span>
          <input
            value={draft.religiousAffiliations}
            onChange={(event) => updateField("religiousAffiliations", event.target.value)}
          />
        </label>

        <label className="stack form-span-full">
          <span>Condition</span>
          <textarea
            required
            value={draft.conditionName}
            onChange={(event) => updateField("conditionName", event.target.value)}
            rows={4}
          />
        </label>

        <label className="stack">
          <span>Condition status</span>
          <input
            value={draft.conditionStatus}
            onChange={(event) => updateField("conditionStatus", event.target.value)}
          />
        </label>

        <label className="stack">
          <span>Diagnosis date</span>
          <input
            type="date"
            value={draft.diagnosisDate}
            onChange={(event) => updateField("diagnosisDate", event.target.value)}
          />
        </label>

        <label className="stack">
          <span>Hereditary</span>
          <select
            value={draft.hereditary ? "yes" : "no"}
            onChange={(event) => updateField("hereditary", event.target.value === "yes")}
          >
            <option value="no">No</option>
            <option value="yes">Yes</option>
          </select>
        </label>

        <label className="stack">
          <span>Last visit</span>
          <input
            required
            type="date"
            value={draft.lastVisit}
            onChange={(event) => updateField("lastVisit", event.target.value)}
          />
        </label>

        <label className="stack form-span-full">
          <span>Contacts</span>
          <input
            placeholder="Comma-separated"
            value={contactsInput}
            onChange={(event) => {
              setContactsInput(event.target.value);
              updateField(
                "contacts",
                event.target.value.split(",").map((value) => value.trim()).filter(Boolean),
              );
            }}
          />
        </label>

        <label className="stack">
          <span>Assigned doctor</span>
          <select
            value={draft.assignedDoctorId}
            disabled={currentUser.role === "nurse"}
            onChange={(event) => {
              const doctor = doctors.find(
                (item) => String(item.id) === String(event.target.value),
              );
              if (!doctor) {
                return;
              }

              setDraft((current) => ({
                ...current,
                assignedDoctorId: doctor.id,
                assignedDoctorName: doctor.fullName,
                assignedNurseIds: current.assignedNurseIds.filter((nurseId) =>
                  nurses.some(
                    (nurse) =>
                      String(nurse.id) === String(nurseId) &&
                      String(nurse.assignedDoctorId ?? "") === String(doctor.id),
                  ),
                ),
                assignedNurseNames: current.assignedNurseNames.filter((nurseName) =>
                  nurses.some(
                    (nurse) =>
                      nurse.fullName === nurseName &&
                      String(nurse.assignedDoctorId ?? "") === String(doctor.id),
                  ),
                ),
              }));
            }}
          >
            {doctors.map((doctor) => (
              <option key={doctor.id} value={doctor.id}>
                {doctor.fullName}
              </option>
            ))}
          </select>
        </label>

        <label className="stack form-span-full">
          <span>Assigned nurses</span>
          <div className="checkbox-grid">
            {visibleNurses.length === 0 ? (
              <div className="muted small">No nurses are assigned to this doctor.</div>
            ) : (
              visibleNurses.map((nurse) => (
                <label key={nurse.id} className="checkbox-item">
                  <input
                    type="checkbox"
                    checked={draft.assignedNurseIds.includes(String(nurse.id))}
                    disabled={currentUser.role === "nurse"}
                    onChange={(event) => {
                      if (event.target.checked) {
                        setDraft((current) => ({
                          ...current,
                          assignedNurseIds: [...current.assignedNurseIds, String(nurse.id)],
                          assignedNurseNames: [...current.assignedNurseNames, nurse.fullName],
                        }));
                        return;
                      }

                      setDraft((current) => ({
                        ...current,
                        assignedNurseIds: current.assignedNurseIds.filter(
                          (id) => String(id) !== String(nurse.id),
                        ),
                        assignedNurseNames: current.assignedNurseNames.filter(
                          (name) => name !== nurse.fullName,
                        ),
                      }));
                    }}
                  />
                  <span>{nurse.fullName}</span>
                </label>
              ))
            )}
          </div>
        </label>

        <div className="form-actions form-span-full">
          <button className="secondary-button" type="button" onClick={onCancel}>
            Cancel
          </button>
          <button className="primary-button" type="submit">
            {patient ? "Save changes" : "Create patient"}
          </button>
        </div>

        {patient && currentUser.role === "doctor" && patient.recordId ? (
          <>
            <label className="stack">
              <span>Add employee to record</span>
              <select
                value={selectedEmployeeId}
                onChange={(event) => setSelectedEmployeeId(event.target.value)}
              >
                <option value="">Select employee</option>
                {recordAccessOptions.map((employee) => (
                  <option key={employee.id} value={employee.id}>
                    {employee.fullName} ({employee.role})
                  </option>
                ))}
              </select>
            </label>

            <div className="form-actions">
              <button
                className="secondary-button"
                type="button"
                disabled={!selectedEmployeeId}
                onClick={() => void onAddEmployeeAccess(patient.trn, patient.recordId!, selectedEmployeeId)}
              >
                Add employee access
              </button>
            </div>
          </>
        ) : null}
      </form>
    </section>
  );
}
