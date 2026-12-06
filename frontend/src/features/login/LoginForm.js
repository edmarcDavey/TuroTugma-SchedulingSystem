/**
 * @file features/login/LoginForm.js
 * @module features/login/LoginForm
 * @description Two-panel Administrator sign-in form with live roster snapshot counters.
 */

import { useState } from "react";
import "../../styles/login.css";
import { getSystemSnapshot } from "../../utils/analyticsData";
import { verifyAdminCredentials, createAdminSession } from "../../services/auth";

export default function LoginForm() {
  const [employeeId, setEmployeeId] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const snapshot = getSystemSnapshot();

  const handleSubmit = (event) => {
    event.preventDefault();
    setErrorMessage("");

    const check = verifyAdminCredentials(employeeId, password);
    if (!check.valid) {
      setErrorMessage(check.error);
      return;
    }

    setLoading(true);
    setTimeout(() => {
      createAdminSession(check.account);
      setLoading(false);
      window.location.href = "/dashboard";
    }, 450);
  };

  return (
    <div className="login-page">
      <aside className="login-brand-panel">
        <div className="login-brand-glow login-brand-glow-top" />
        <div className="login-brand-glow login-brand-glow-bottom" />

        <div className="login-brand-top">
          <div className="login-brand-logo-wrap">
            <img src="/turotugma-logo.png" alt="TuroTugma" className="login-brand-logo" />
            <div>
              <p className="login-brand-name">TuroTugma</p>
              <p className="login-brand-subtitle">School Timetable Management System</p>
            </div>
          </div>
        </div>

        <div className="login-brand-quote-wrap">
          <div className="login-brand-line" />
          <p className="login-brand-quote">
            "Every teacher in the right section, at the right time — automatically."
          </p>
          <p className="login-brand-caption">TUROTUGMA SCHEDULING ENGINE</p>
        </div>

        <div className="login-brand-stats">
          <div className="login-brand-stat">
            <p className="login-brand-stat-value">{snapshot.profiledTeachers}</p>
            <p className="login-brand-stat-label">Teachers</p>
          </div>
          <div className="login-brand-stat">
            <p className="login-brand-stat-value">{snapshot.profiledSections}</p>
            <p className="login-brand-stat-label">Sections</p>
          </div>
          <div className="login-brand-stat">
            <p className="login-brand-stat-value">{snapshot.profiledSubjects}</p>
            <p className="login-brand-stat-label">Subjects</p>
          </div>
        </div>
      </aside>

      <section className="login-form-panel">
        <div className="login-form-shell">
          <a href="/" className="login-back-link">← Back to Homepage</a>
          <h1 className="login-title">Admin Login</h1>
          <p className="login-subtitle">Enter your administrator credentials to continue.</p>

          <form className="login-form" onSubmit={handleSubmit}>
            {errorMessage ? (
              <div
                role="alert"
                style={{
                  padding: "10px 12px",
                  borderRadius: 8,
                  background: "#fef2f2",
                  border: "1px solid #fecaca",
                  color: "#dc2626",
                  fontSize: 12.5,
                  fontWeight: 700,
                  marginBottom: 4,
                }}
              >
                {errorMessage}
              </div>
            ) : null}

            <label className="login-label" htmlFor="employeeId">Employee ID</label>
            <input
              id="employeeId"
              type="text"
              className="login-input"
              placeholder="e.g. EMP001"
              autoComplete="username"
              value={employeeId}
              onChange={(event) => {
                setEmployeeId(event.target.value);
                if (errorMessage) setErrorMessage("");
              }}
            />

            <label className="login-label" htmlFor="password">Password</label>
            <div className="login-password-wrap">
              <input
                id="password"
                type={showPassword ? "text" : "password"}
                className="login-input login-input-password"
                placeholder="Enter your password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value);
                  if (errorMessage) setErrorMessage("");
                }}
              />
              <button
                type="button"
                className="login-eye-btn"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                style={{ fontSize: 11, fontWeight: 700, color: "#475569" }}
              >
                {showPassword ? "Hide" : "Show"}
              </button>
            </div>

            <button type="submit" className="login-submit" disabled={loading}>
              {loading ? "Authenticating..." : "→ Sign In"}
            </button>
          </form>
        </div>
      </section>
    </div>
  );
}
