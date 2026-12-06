import React from "react";

export default function Header() {
  return (
    <header className="tt-site-header">
      <div className="tt-site-header-brand">
        <img
          src="/turotugma-logo.png"
          alt="TuroTugma Logo"
          className="tt-site-header-logo"
        />
        <div>
          <span className="tt-site-header-title">TuroTugma</span>
          <span className="tt-site-header-sub">Automated Scheduling System</span>
        </div>
      </div>
    </header>
  );
}
