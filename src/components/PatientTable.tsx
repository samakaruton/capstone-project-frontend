import type { EntityId, Patient, User } from "../types";

interface DoctorOption {
  id: string | number;
  fullName: string;
}

interface PatientTableProps {
  currentUser: User;
  patients: Patient[];
  doctors: DoctorOption[];
  onReassign: (patientId: EntityId, doctorId: EntityId, doctorName: string) => Promise<void> | void;
  onEdit: (patient: Patient) => void;
  onAdd: () => void;
}

export function PatientTable({
  currentUser,
  patients,
  doctors,
  onReassign,
  onEdit,
  onAdd,
}: PatientTableProps) {
  return (
    <section className="panel">
      <div className="section-heading">
        <div>
          <p className="eyebrow">{currentUser.role === "admin" ? "All patients" : "Assigned patients"}</p>
          <h3>{patients.length} patient records</h3>
        </div>
        <button className="primary-button" type="button" onClick={onAdd}>
          Add patient
        </button>
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Patient</th>
              <th>TRN</th>
              <th>Date of birth</th>
              <th>Blood type</th>
              <th>Condition</th>
              <th>Assigned doctor</th>
              <th>Assigned nurses</th>
              <th>Contacts</th>
              <th>Last updated by</th>
              <th>Edit</th>
              {currentUser.role === "admin" ? <th>Reassign</th> : null}
            </tr>
          </thead>
          <tbody>
            {patients.map((patient) => (
              <tr key={patient.trn}>
                <td>
                  <strong>{patient.fullName}</strong>
                  <div className="muted small">{patient.gender || "-"}</div>
                </td>
                <td>{patient.trn}</td>
                <td>{patient.dateOfBirth}</td>
                <td>{patient.bloodType || "-"}</td>
                <td>{patient.conditionName}</td>
                <td>{patient.assignedDoctorName}</td>
                <td>{Array.isArray(patient.assignedNurseNames) && patient.assignedNurseNames.length > 0 ? patient.assignedNurseNames.join(", ") : "-"}</td>
                <td>{patient.contacts.length > 0 ? patient.contacts.join(", ") : "-"}</td>
                <td>
                  {patient.lastUpdatedByName || patient.assignedDoctorName || "Unknown user"}
                  <div className="muted small">{patient.lastUpdatedByRole || "doctor"}</div>
                </td>
                <td>
                  <button className="secondary-button table-button" type="button" onClick={() => onEdit(patient)}>
                    Edit
                  </button>
                </td>
                {currentUser.role === "admin" ? (
                  <td>
                    <select
                      value={patient.assignedDoctorId}
                      onChange={(event) => {
                        const doctor = doctors.find(
                          (item) => String(item.id) === String(event.target.value),
                        );
                        if (!doctor) {
                          return;
                        }

                        void onReassign(patient.trn, doctor.id, doctor.fullName);
                      }}
                    >
                      {doctors.map((doctor) => (
                        <option key={doctor.id} value={doctor.id}>
                          {doctor.fullName}
                        </option>
                      ))}
                    </select>
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
