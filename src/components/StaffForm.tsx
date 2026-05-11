import { useEffect, useState } from "react";
import type { StaffDraft, User } from "../types";

interface StaffFormProps {
  doctors: User[];
  onSave: (draft: StaffDraft) => Promise<void> | void;
}

const initialDraft: StaffDraft = {
  username: "",
  password: "",
  fullName: "",
  role: "doctor",
};

export function StaffForm({ doctors, onSave }: StaffFormProps) {
  const [draft, setDraft] = useState<StaffDraft>(initialDraft);

  useEffect(() => {
    if (draft.role === "nurse" && !draft.assignedDoctorId && doctors[0]) {
      setDraft((current) => ({
        ...current,
        assignedDoctorId: doctors[0].id,
        assignedDoctorName: doctors[0].fullName,
      }));
    }
  }, [doctors, draft.role, draft.assignedDoctorId]);

  return (
    <section className="panel">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Staff management</p>
          <h3>Add platform user</h3>
        </div>
      </div>

      <form
        className="patient-form"
        onSubmit={async (event) => {
          event.preventDefault();
          try {
            await onSave(draft);
            setDraft(initialDraft);
          } catch {
            return;
          }
        }}
      >
        <label className="stack">
          <span>Full name</span>
          <input required value={draft.fullName} onChange={(event) => setDraft({ ...draft, fullName: event.target.value })} />
        </label>

        <label className="stack">
          <span>Email / username</span>
          <input required value={draft.username} onChange={(event) => setDraft({ ...draft, username: event.target.value })} />
        </label>

        <label className="stack">
          <span>Password</span>
          <input required type="password" value={draft.password} onChange={(event) => setDraft({ ...draft, password: event.target.value })} />
        </label>

        <label className="stack">
          <span>Gender</span>
          <input value={draft.gender ?? ""} onChange={(event) => setDraft({ ...draft, gender: event.target.value })} />
        </label>

        <label className="stack">
          <span>Date of birth</span>
          <input type="date" value={draft.dateOfBirth ?? ""} onChange={(event) => setDraft({ ...draft, dateOfBirth: event.target.value })} />
        </label>

        <label className="stack form-span-full">
          <span>Religious affiliations</span>
          <input value={draft.religiousAffiliations ?? ""} onChange={(event) => setDraft({ ...draft, religiousAffiliations: event.target.value })} />
        </label>

        <label className="stack">
          <span>Role</span>
          <select
            value={draft.role}
            onChange={(event) => {
              const role = event.target.value as StaffDraft["role"];
              setDraft((current) => ({
                ...current,
                role,
                assignedDoctorId: role === "nurse" ? current.assignedDoctorId : undefined,
                assignedDoctorName: role === "nurse" ? current.assignedDoctorName : undefined,
              }));
            }}
          >
            <option value="doctor">Doctor</option>
            <option value="admin">Hospital Administrator</option>
            <option value="nurse">Nurse</option>
            <option value="receptionist">Receptionist</option>
          </select>
        </label>

        {draft.role === "nurse" ? (
          <label className="stack form-span-full">
            <span>Assigned doctor</span>
            <select
              value={draft.assignedDoctorId ?? ""}
              onChange={(event) => {
                const doctor = doctors.find(
                  (item) => String(item.id) === String(event.target.value),
                );
                setDraft((current) => ({
                  ...current,
                  assignedDoctorId: doctor?.id,
                  assignedDoctorName: doctor?.fullName,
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
        ) : null}

        <div className="form-actions form-span-full">
          <button className="primary-button" type="submit">
            Create user
          </button>
        </div>
      </form>
    </section>
  );
}
