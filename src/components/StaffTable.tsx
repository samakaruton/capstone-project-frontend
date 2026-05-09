import type { User } from "../types";

interface StaffTableProps {
  staff: User[];
}

export function StaffTable({ staff }: StaffTableProps) {
  return (
    <section className="panel">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Current staff</p>
          <h3>{staff.length} active users</h3>
        </div>
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Username</th>
              <th>Role</th>
              <th>Assigned doctor</th>
            </tr>
          </thead>
          <tbody>
            {staff.map((member) => (
              <tr key={member.id}>
                <td>{member.fullName}</td>
                <td>{member.username}</td>
                <td>{member.role}</td>
                <td>{member.assignedDoctorName ?? "-"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
