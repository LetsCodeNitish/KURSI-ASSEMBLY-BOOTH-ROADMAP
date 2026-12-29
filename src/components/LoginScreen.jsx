import React, { useState } from "react";

export default function LoginScreen({ users, lang, onToggleLang, onLogin }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  const handleSubmit = (e) => {
    e.preventDefault();
    const cleanUser = username.trim();
    if (!/^\d{10}$/.test(cleanUser)) {
      setError(lang === "hi" ? "कृपया सही 10 अंकों का मोबाइल नंबर दर्ज करें।" : "Please enter a valid 10-digit mobile number.");
      return;
    }
    const found = users.find((u) => String(u.username) === cleanUser && String(u.password) === password);
    if (!found) {
      setError(lang === "hi" ? "गलत मोबाइल नंबर या पासवर्ड।" : "Invalid username or password.");
      return;
    }
    setError("");
    onLogin(found);
  };

  return (
    <div className="login-wrap">
      <div className="login-card">
        <div className="login-top">
          <div className="brand-badge">AC-266</div>
          <div className="lang-switch" role="group">
            <button type="button" className={`lang-opt ${lang === "en" ? "active" : ""}`} onClick={() => onToggleLang("en")}>EN</button>
            <button type="button" className={`lang-opt ${lang === "hi" ? "active" : ""}`} onClick={() => onToggleLang("hi")}>हिन्दी</button>
          </div>
        </div>
        <h1>{lang === "hi" ? "कुर्सी बूथ रोडमैप लॉगिन" : "Kursi Booth Roadmap Login"}</h1>
        <p className="login-sub">
          {lang === "hi" ? "298 मतदान केंद्र • 497 बूथ • बाराबंकी, उ.प्र." : "298 Polling Stations • 497 Booths • Barabanki, UP"}
        </p>

        <form onSubmit={handleSubmit} className="login-form">
          <label className="field-lbl">{lang === "hi" ? "मोबाइल नंबर (10 अंक)" : "Mobile Number (10 digits)"}</label>
          <input
            type="tel"
            inputMode="numeric"
            maxLength={10}
            value={username}
            onChange={(e) => setUsername(e.target.value.replace(/\D/g, "").slice(0, 10))}
            placeholder={lang === "hi" ? "10 अंकों का नंबर दर्ज करें" : "Enter 10-digit username"}
            required
          />

          <label className="field-lbl">{lang === "hi" ? "पासवर्ड" : "Password"}</label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={lang === "hi" ? "पासवर्ड दर्ज करें" : "Enter password"}
            required
          />

          {error && <div className="login-err">{error}</div>}
          <button type="submit" className="btn btn-saffron login-btn">
            {lang === "hi" ? "लॉगिन करें" : "Sign In"}
          </button>
        </form>
      </div>
    </div>
  );
}
