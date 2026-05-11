import { LoginForm } from "./components/LoginForm";
import { PatientForm } from "./components/PatientForm";
import { PatientTable } from "./components/PatientTable";
import { StaffForm } from "./components/StaffForm";
import { StaffTable } from "./components/StaffTable";
import { TopBar } from "./components/TopBar";
import { useAuth } from "./hooks/useAuth";
import { usePatients } from "./hooks/usePatients";
import { useState } from "react";
import { useStaff } from "./hooks/useStaff";
import type { EntityId, Patient, PatientDraft, StaffDraft } from "./types";

export default function EHSSystem() {
  const auth = useAuth();
  const patients = usePatients(auth.user, auth.session);
  const staff = useStaff(auth.session);
  const [editingPatient, setEditingPatient] = useState<Patient | null>(null);
  const [showForm, setShowForm] = useState(false);

  async function handleSavePatient(draft: PatientDraft, patientId?: EntityId) {
    try {
      await patients.savePatient(draft, patientId);
      setEditingPatient(null);
      setShowForm(false);
    } catch {
      return;
    }
  }

  async function handleAddStaff(draft: StaffDraft) {
    await staff.addStaff(draft);
  }

  async function handleAddEmployeeAccess(patientId: EntityId, recordId: string, employeeId: EntityId) {
    await patients.addEmployeeAccess(patientId, recordId, employeeId);
  }

  if (!auth.user) {
    return (
      <main className="app-shell auth-shell">
        <LoginForm onSubmit={auth.signIn} status={auth.status} message={auth.message} />
      </main>
    );
  }

  return (
    <main className="app-shell">
      <TopBar user={auth.user} session={auth.session} onLogout={auth.signOut} />

      <section className="dashboard-grid">
        <article className="panel stat-panel">
          <p className="eyebrow">Access scope</p>
          <h3>
            {auth.user.role === "admin"
              ? "Hospital administrator visibility"
              : auth.user.role === "doctor"
                ? "Doctor-owned patient visibility"
                : "Nurse-assigned patient visibility"}
          </h3>
          <p className="muted">
            {auth.user.role === "admin"
              ? "Hospital administrators can review every patient, create staff accounts, and reassign patients between doctors."
              : auth.user.role === "doctor"
                ? "Doctors only see their patients, can edit them, and can assign or reassign nurses on those records."
                : "Nurses only see patients assigned to them and can edit those records."}
          </p>
        </article>

        <article className="panel stat-panel">
          <p className="eyebrow">Data source</p>
          <h3>{auth.session?.source === "fallback" ? "Fallback mode" : "Live API mode"}</h3>
          <p className="muted">
            Authentication is attempted against the API first. The credentials file is used only if the API service is unavailable.
          </p>
        </article>
      </section>

      {patients.error ? <div className="notice error">{patients.error}</div> : null}
      {patients.loading ? <div className="notice info">Loading patient records...</div> : null}

      {showForm ? (
        <PatientForm
          currentUser={auth.user}
          patient={editingPatient}
          doctors={staff.doctors.map((doctor) => ({ id: doctor.id, fullName: doctor.fullName }))}
          nurses={staff.nurses.map((nurse) => ({
            id: nurse.id,
            fullName: nurse.fullName,
            assignedDoctorId: nurse.assignedDoctorId,
          }))}
          assignableEmployees={staff.staff}
          onCancel={() => {
            setEditingPatient(null);
            setShowForm(false);
          }}
          onSave={handleSavePatient}
          onAddEmployeeAccess={handleAddEmployeeAccess}
        />
      ) : (
        <PatientTable
          currentUser={auth.user}
          patients={patients.patients}
          doctors={staff.doctors.map((doctor) => ({ id: doctor.id, fullName: doctor.fullName }))}
          onReassign={patients.reassignPatient}
          onEdit={(patient) => {
            setEditingPatient(patient);
            setShowForm(true);
          }}
          onAdd={() => {
            setEditingPatient(null);
            setShowForm(true);
          }}
        />
      )}

      {staff.error ? <div className="notice error">{staff.error}</div> : null}

      {auth.user.role === "admin" ? (
        <section className="two-column-grid">
          <StaffForm doctors={staff.doctors} onSave={handleAddStaff} />
          <StaffTable staff={staff.staff} />
        </section>
      ) : null}
    </main>
  );
}
