export const API_BASE_URL =
  import.meta.env.VITE_EHS_API_BASE_URL ?? "http://localhost:8080/api";

export const API_TIMEOUT_MS = 20000;
export const FALLBACK_CREDENTIALS_PATH = "/ehs_default_credentials.txt";
export const FALLBACK_PATIENTS_PATH = "/sample-patients.json";
export const SESSION_STORAGE_KEY = "ehs-session";
export const FALLBACK_PATIENTS_STORAGE_KEY = "ehs-fallback-patients";
export const FALLBACK_STAFF_STORAGE_KEY = "ehs-fallback-staff";
export const PENDING_PATIENT_MUTATIONS_STORAGE_KEY = "ehs-pending-patient-mutations";
export const PENDING_STAFF_MUTATIONS_STORAGE_KEY = "ehs-pending-staff-mutations";
