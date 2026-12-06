/**
 * @file services/auth.js
 * @module services/auth
 * @description Administrator credential verification and local/session authentication guard.
 */

const ADMIN_SESSION_KEY = "turotugma_admin_session";
const ADMIN_CREDENTIALS_KEY = "turotugma_admin_credentials";
const IDLE_TIMEOUT_MS = 30 * 60 * 1000; // 30 minutes idle timeout
const MAX_SESSION_MS = 8 * 60 * 60 * 1000; // 8 hours maximum session lifetime

const DEFAULT_ADMIN_ACCOUNTS = [
  {
    employeeId: "EMP001",
    username: "admin",
    password: "admin123",
    name: "System Administrator",
    role: "Administrator",
  },
];

export function verifyAdminCredentials(identifier, password) {
  const cleanId = String(identifier || "").trim().toLowerCase();
  const cleanPass = String(password || "").trim();

  if (!cleanId || !cleanPass) {
    return {
      valid: false,
      error: "Please enter both your Employee ID and Password.",
    };
  }

  let accounts = [...DEFAULT_ADMIN_ACCOUNTS];
  if (typeof window !== "undefined") {
    try {
      const customRaw = window.localStorage.getItem(ADMIN_CREDENTIALS_KEY);
      if (customRaw) {
        const parsed = JSON.parse(customRaw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          accounts = [...parsed, ...DEFAULT_ADMIN_ACCOUNTS];
        }
      }
    } catch (e) {}
  }

  const matched = accounts.find(
    (acc) =>
      (String(acc.employeeId || "").trim().toLowerCase() === cleanId ||
        String(acc.username || "").trim().toLowerCase() === cleanId) &&
      String(acc.password || "").trim() === cleanPass
  );

  if (!matched) {
    return {
      valid: false,
      error: "Invalid Employee ID or Password. Access denied.",
    };
  }

  return {
    valid: true,
    account: {
      employeeId: matched.employeeId,
      name: matched.name,
      role: matched.role,
    },
  };
}

export function createAdminSession(account) {
  if (typeof window === "undefined") return;
  const now = Date.now();
  const sessionPayload = JSON.stringify({
    authenticated: true,
    employeeId: account?.employeeId || "EMP001",
    name: account?.name || "System Administrator",
    role: account?.role || "Administrator",
    loginAt: now,
    lastActivityAt: now,
  });
  try {
    window.sessionStorage.setItem(ADMIN_SESSION_KEY, sessionPayload);
  } catch (e) {}
  try {
    // Keep session strictly tab-scoped so closing tabs or opening new tabs logs out automatically
    window.localStorage.removeItem(ADMIN_SESSION_KEY);
  } catch (e) {}
}

export function clearAdminSession() {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(ADMIN_SESSION_KEY);
  } catch (e) {}
  try {
    window.localStorage.removeItem(ADMIN_SESSION_KEY);
  } catch (e) {}
}

export function touchAdminSession() {
  if (typeof window === "undefined") return;
  try {
    const raw = window.sessionStorage.getItem(ADMIN_SESSION_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.authenticated !== true || !parsed.employeeId) return;
    if (!isAdminAuthenticated()) return;
    const updated = JSON.stringify({
      ...parsed,
      lastActivityAt: Date.now(),
    });
    window.sessionStorage.setItem(ADMIN_SESSION_KEY, updated);
  } catch {}
}

export function isAdminAuthenticated() {
  if (typeof window === "undefined") return false;
  try {
    // Purge any legacy persisted localStorage token so cross-tab/reopened browsers stay logged out
    if (window.localStorage.getItem(ADMIN_SESSION_KEY) !== null) {
      window.localStorage.removeItem(ADMIN_SESSION_KEY);
    }
  } catch {}
  try {
    const raw = window.sessionStorage.getItem(ADMIN_SESSION_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.authenticated !== true || !parsed.employeeId) {
      return false;
    }
    const now = Date.now();
    const loginAt = Number(parsed.loginAt);
    const lastActivityAt = Number(parsed.lastActivityAt);
    if (Number.isFinite(loginAt) && now - loginAt > MAX_SESSION_MS) {
      clearAdminSession();
      return false;
    }
    if (Number.isFinite(lastActivityAt) && now - lastActivityAt > IDLE_TIMEOUT_MS) {
      clearAdminSession();
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

