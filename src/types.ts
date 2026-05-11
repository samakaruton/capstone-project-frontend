export type EntityId = number | string;
export type UserRole = "admin" | "doctor" | "nurse" | "receptionist";

export interface User {
  id: EntityId;
  username: string;
  fullName: string;
  role: UserRole;
  gender?: string;
  dateOfBirth?: string;
  religiousAffiliations?: string;
  assignedDoctorId?: EntityId;
  assignedDoctorName?: string;
}

export interface Patient {
  id: EntityId;
  trn: string;
  recordId?: string;
  firstName: string;
  lastName: string;
  fullName: string;
  address: string;
  gender: string;
  dateOfBirth: string;
  bloodType: string;
  religiousAffiliations: string;
  contacts: string[];
  conditionName: string;
  conditionStatus: string;
  hereditary: boolean;
  diagnosisDate: string;
  assignedDoctorId: EntityId | "";
  assignedDoctorName: string;
  assignedNurseIds: string[];
  assignedNurseNames: string[];
  lastVisit: string;
  lastUpdatedByName: string;
  lastUpdatedByRole: UserRole;
  lastUpdatedAt: string;
}

export interface PatientDraft {
  trn: string;
  firstName: string;
  lastName: string;
  address: string;
  gender: string;
  dateOfBirth: string;
  bloodType: string;
  religiousAffiliations: string;
  contacts: string[];
  conditionName: string;
  conditionStatus: string;
  hereditary: boolean;
  diagnosisDate: string;
  assignedDoctorId: EntityId | "";
  assignedDoctorName: string;
  assignedNurseIds: string[];
  assignedNurseNames: string[];
  lastVisit: string;
}

export interface StaffDraft {
  username: string;
  password: string;
  fullName: string;
  role: UserRole;
  gender?: string;
  dateOfBirth?: string;
  religiousAffiliations?: string;
  assignedDoctorId?: EntityId;
  assignedDoctorName?: string;
}

export interface AuthResponse {
  user?: unknown;
  employee?: unknown;
  token?: string;
  username?: string;
  accessToken?: string;
  tokenType?: string;
  expiresIn?: number;
  employeeId?: string;
  role?: string;
}

export interface ApiErrorShape {
  message?: string;
}

export interface Session {
  user: User;
  token?: string;
  source: "api" | "fallback";
}

export interface CredentialsRecord extends User {
  password: string;
}

export interface SchemaPatientRow {
  trn?: string;
  id?: string | number;
  firstName?: string;
  lastName?: string;
  address?: string | null;
  gender?: string | null;
  dob?: string | null;
  bloodType?: string | null;
  religion?: string | null;
  contact_info?: Array<{ contact: string } | string>;
  medical_records?: SchemaMedicalRecordRow[];
  latest_record?: SchemaMedicalRecordRow | null;
  employees?: SchemaEmployeeRow[];
}

export interface SchemaMedicalRecordRow {
  id: string;
  patient_id?: string | number;
  patientId?: string | number;
  trn?: string | number;
  patientTrn?: string | number;
  patId?: string | number;
  employeeIds?: string[] | Set<string>;
  conditionName?: string;
  condition?: string | null;
  status?: string | null;
  conditionStatus?: string | null;
  condition_status?: string | null;
  hereditary?: boolean | number | null;
  diagnosisDate?: string | null;
  diagnosis_date?: string | null;
  lastUpdated?: string | null;
  last_updated?: string | null;
  updatedAt?: string | null;
  pat?: SchemaPatientRow | null;
  patient?: SchemaPatientRow | null;
  employees?: SchemaEmployeeRow[];
}

export interface SchemaEmployeeRow {
  id: string;
  name: string;
  gender?: string | null;
  dob?: string | null;
  role?: string | null;
  religion?: string | null;
  // Nested patient objects (legacy / fallback shapes)
  patients?: SchemaPatientRow[];
  records?: SchemaMedicalRecordRow[];
  username?: string | null;
  // Flat ID sets returned by the live API (EmployeeResponseDTO)
  patientTrns?: string[] | Set<string>;
  recordIds?: string[] | Set<string>;
  auth0UserId?: string | null;
}

export interface SchemaContactInfoRow {
  contactId?: number;
  contact: string;
  // Nested patient objects (legacy / fallback shapes)
  pat?: SchemaPatientRow | null;
  patient?: SchemaPatientRow | null;
  // Flat TRN returned by the live API (ContactInfoResponseDTO)
  patientTrn?: string | null;
}
