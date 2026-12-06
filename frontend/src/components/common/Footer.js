/**
 * @file components/common/Footer.js
 * @module components/common/Footer
 * @description Public homepage bottom footer with navigation links.
 */

import React from "react";

export default function Footer() {
  return (
    <footer className="tt-site-footer">
      <div className="tt-site-footer-inner">
        {/* Left: Brand & Copyright */}
        <div className="tt-site-footer-brand">
          <img
            src="/turotugma-logo.png"
            alt="TuroTugma Logo"
            className="tt-site-footer-logo"
          />
          <span className="tt-site-footer-name">TuroTugma</span>
          <span className="tt-site-footer-copy">
            © {new Date().getFullYear()} Diadi National High School • Automated Scheduling System
          </span>
        </div>

        {/* Right: Valid Working Navigation Links */}
        <nav className="tt-site-footer-nav">
          <a href="/" className="tt-site-footer-link">
            Home
          </a>
          <a href="#features" className="tt-site-footer-link">
            Features
          </a>
          <a href="#process" className="tt-site-footer-link">
            How It Works
          </a>
          <a href="/public-dashboard" className="tt-site-footer-link tt-site-footer-link--accent">
            Public Dashboard
          </a>
          <a href="/login" className="tt-site-footer-link">
            Staff Login
          </a>
        </nav>
      </div>
    </footer>
  );
}
