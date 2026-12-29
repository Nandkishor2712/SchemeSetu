import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { User, LogOut, Trash2, Users, Plus, ShieldCheck, Eye, EyeOff } from 'lucide-react';
import { api, setToken } from '../api';
import { useApp } from '../context/AppContext';

export default function ProfilePage() {
  const {
    user,
    setUser,
    signOut,
    lang,
    setLang,
    t,
    profileAnswers,
    setProfileAnswers,
    familyProfiles,
    activeProfileId,
    switchFamilyProfile,
    addFamilyProfile,
  } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const [newDepLabel, setNewDepLabel] = useState('');
  const [avatarUrl, setAvatarUrl] = useState(() => localStorage.getItem('schemesetu_avatar') || '');
  const [avatarMsg, setAvatarMsg] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  // Auth form state
  const [authMode, setAuthMode] = useState('login'); // login | register | verify_reg | otp | reset
  const [showPassword, setShowPassword] = useState(false);
  const [accountType, setAccountType] = useState('applicant');
  const [identifier, setIdentifier] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [verifyTarget, setVerifyTarget] = useState('');
  const [newUnverifiedContact, setNewUnverifiedContact] = useState('');
  const [cooldownSec, setCooldownSec] = useState(0);
  const [expiresSec, setExpiresSec] = useState(0);
  const [isSendingOtp, setIsSendingOtp] = useState(false);
  const [authMsg, setAuthMsg] = useState('');
  const [authErr, setAuthErr] = useState('');

  // CSC Assisted Mode state
  const [cscMode, setCscMode] = useState(false);
  const [applicants, setApplicants] = useState([]);
  const [newAppName, setNewAppName] = useState('');
  const [newAppScheme, setNewAppScheme] = useState('widow-pension-nsap');
  const [consentChecked, setConsentChecked] = useState(false);
  const [loginActivities, setLoginActivities] = useState([]);
  const [editingProfileName, setEditingProfileName] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [editingDetails, setEditingDetails] = useState(false);
  const [draftDetails, setDraftDetails] = useState({});
  const [detailsMsg, setDetailsMsg] = useState('');
  const [savedCount, setSavedCount] = useState(0);

  useEffect(() => {
    if (user) {
      api.getLoginActivity().then((res) => setLoginActivities(res.activities || [])).catch(() => {});
      api.listMySchemes(lang).then((res) => setSavedCount((res.saved_schemes || []).length)).catch(() => {});
    } else {
      setLoginActivities([]);
      setSavedCount(0);
    }
  }, [user, lang]);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const timer = setTimeout(() => setCooldownSec((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(timer);
  }, [cooldownSec]);

  useEffect(() => {
    if (user && cscMode) {
      api.listCscApplicants().then((res) => setApplicants(res.applicants || [])).catch(() => {});
    }
  }, [user, cscMode]);

  const redirectAfterSignIn = (signedInUser) => {
    if (signedInUser?.role === 'admin' || signedInUser?.role === 'reviewer') {
      navigate('/admin');
    } else if (location.state?.from) {
      navigate(location.state.from);
    } else {
      navigate('/');
    }
  };

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    setAuthErr('');
    setAuthMsg('');
    setFieldErrors({});
    if (isSendingOtp) return;

    const nextFieldErrors = {};
    if (authMode === 'register') {
      if (!name.trim()) nextFieldErrors.name = 'Please enter your full name.';
      if (!regEmail.trim() && !regPhone.trim()) nextFieldErrors.contact = 'Please enter an email address or phone number.';
      if (password.length < 6) nextFieldErrors.password = 'Password must be at least 6 characters.';
    } else if (authMode === 'login') {
      if (!identifier.trim()) nextFieldErrors.identifier = 'Please enter your email, phone number, or admin name.';
      if (!password) nextFieldErrors.password = 'Please enter your password.';
    } else if (authMode === 'verify_reg' || authMode === 'otp' || authMode === 'reset') {
      if (!otpCode.trim()) nextFieldErrors.otpCode = 'Please enter the 6-digit verification code.';
    }
    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      return;
    }

    try {
      setIsSendingOtp(true);
      if (authMode === 'login') {
        const res = await api.login(identifier, password);
        setToken(res.access_token);
        setUser(res.user);
        redirectAfterSignIn(res.user);
      } else if (authMode === 'register') {
        const res = await api.register({
          name,
          email: regEmail.trim() || null,
          phone: regPhone.trim() || null,
          password,
          account_type: accountType,
          preferred_language: lang,
        });
        setVerifyTarget(res.contacts?.[0] || regEmail || regPhone);
        setCooldownSec(res.cooldown_seconds || 30);
        setExpiresSec(res.expires_in_seconds || 600);
        setAuthMsg(res.message);
        setAuthMode('verify_reg');
      } else if (authMode === 'verify_reg') {
        const res = await api.verifyRegistration(verifyTarget, otpCode);
        setToken(res.access_token);
        setUser(res.user);
        redirectAfterSignIn(res.user);
      } else if (authMode === 'otp') {
        const res = await api.verifyOtp(identifier, otpCode);
        setToken(res.access_token);
        setUser(res.user);
        redirectAfterSignIn(res.user);
      } else if (authMode === 'reset') {
        const res = await api.resetPassword(identifier, otpCode, password);
        setAuthMsg(res.message);
        setAuthMode('login');
      }
    } catch (err) {
      setAuthErr(err.message);
    } finally {
      setIsSendingOtp(false);
    }
  };

  const handleRequestOtp = async (purpose = 'login', targetOverride = null) => {
    setAuthErr('');
    setAuthMsg('');
    setIsSendingOtp(true);
    try {
      const target = targetOverride || identifier;
      const res = await api.requestOtp(target, purpose);
      setCooldownSec(res.cooldown_seconds || 30);
      setExpiresSec(res.expires_in_seconds || 600);
      setAuthMsg(res.message);
    } catch (err) {
      setAuthErr(err.message);
    } finally {
      setIsSendingOtp(false);
    }
  };

  const handleChangeUnverifiedContact = async () => {
    setAuthErr('');
    setAuthMsg('');
    try {
      const res = await api.changeUnverifiedContact(verifyTarget, password, newUnverifiedContact);
      setVerifyTarget(newUnverifiedContact);
      setNewUnverifiedContact('');
      setCooldownSec(res.cooldown_seconds || 30);
      setExpiresSec(res.expires_in_seconds || 600);
      setAuthMsg(res.message);
    } catch (err) {
      setAuthErr(err.message);
    }
  };

  const handleDeleteData = async () => {
    if (!window.confirm('Delete all your saved profile answers and bookmarked schemes?')) return;
    await api.deleteMyData();
    setProfileAnswers({});
    setUser((prev) => ({ ...prev, profile_data: {} }));
    setAuthMsg('Your saved profile data and bookmarks have been deleted.');
  };

  const handleAddCscApplicant = async (e) => {
    e.preventDefault();
    if (!newAppName.trim() || !consentChecked) return;
    await api.createCscApplicant({
      applicant_name: newAppName.trim(),
      consent_recorded: true,
      selected_scheme_id: newAppScheme,
      profile_data: profileAnswers,
    });
    setNewAppName('');
    setConsentChecked(false);
    const res = await api.listCscApplicants();
    setApplicants(res.applicants || []);
  };

  const updateCscStatus = async (appId, status) => {
    await api.updateCscApplicant(appId, { status });
    setApplicants((prev) => prev.map((a) => (a.id === appId ? { ...a, status } : a)));
  };

  const roleLabelMap = {
    applicant: 'Citizen / Applicant',
    guardian: 'Parent or Guardian',
    csc_operator: 'CSC Operator / Helper',
    reviewer: 'Scheme Content Reviewer',
    admin: 'Admin',
  };

  const detailLabels = {
    age_group: { under_18: 'Under 18', '18_25': '18 – 25 years', '26_40': '26 – 40 years', '41_59': '41 – 59 years', '60_plus': '60 years or older' },
    occupation: { student: 'Student', farmer: 'Farmer / Agricultural worker', worker: 'Daily-wage / Unorganised worker', entrepreneur: 'Small business / Self-employed', homemaker_or_retired: 'Homemaker / Retired' },
    annual_income_band: { below_1l: 'Below ₹1,00,000', '1l_to_2_5l': '₹1,00,000 – ₹2,50,000', '2_5l_to_5l': '₹2,50,000 – ₹5,00,000', above_5l: 'Above ₹5,00,000' },
    category: { general: 'General', obc: 'OBC', sc_st: 'SC / ST', ews: 'EWS', prefer_not_to_say: 'Prefer not to say' },
  };

  const activeProfileObj = familyProfiles.find((p) => p.id === activeProfileId);

  return (
    <div className="container" style={{ maxWidth: 820 }}>
      <h1 style={{ marginTop: 0, marginBottom: 4 }}>My Details &amp; Saved Support</h1>
      <p style={{ marginTop: 0, color: 'var(--text-muted)', marginBottom: 16 }}>
        Browse schemes freely without filling in every field. Dependent profiles stay separate.
      </p>

      {!user && (
        <div className="card" style={{ marginBottom: 16 }}>
          <h2 style={{ marginTop: 0, fontSize: '1.1rem', display: 'flex', alignItems: 'center', gap: 8 }}>
            <Users size={18} /> Family &amp; Dependent Profiles (Separate &amp; Private)
          </h2>
          <p style={{ marginTop: 0, color: 'var(--text-muted)', fontSize: '0.92rem' }}>
            Search and save schemes separately for yourself, a child, or a senior parent without mixing answers.
          </p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
            {familyProfiles.map((fp) => (
              <button
                key={fp.id}
                type="button"
                className={`btn btn-sm ${fp.id === activeProfileId ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => switchFamilyProfile(fp.id)}
              >
                {fp.label}
              </button>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newDepLabel.trim()) return;
              addFamilyProfile(newDepLabel.trim());
              setNewDepLabel('');
            }}
            style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}
          >
            <input
              className="input"
              style={{ flex: '1 1 200px' }}
              placeholder="Add dependent profile (e.g., Child / Parent)"
              value={newDepLabel}
              onChange={(e) => setNewDepLabel(e.target.value)}
            />
            <button type="submit" className="btn btn-secondary btn-sm">
              <Plus size={15} /> Add Profile
            </button>
          </form>
        </div>
      )}

      {!user ? (
        <div className="card">
          <div className="banner banner-info">
            <User size={18} style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <strong>Why create an account?</strong> Browsing and checking eligibility works as a guest. Sign in only if you want to save schemes, track your document checklist across devices, or use CSC Assisted Mode.
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
            <button type="button" className={`btn btn-sm ${authMode === 'login' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setAuthMode('login')}>Sign In</button>
            <button type="button" className={`btn btn-sm ${authMode === 'register' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setAuthMode('register')}>Create Account</button>
            <button type="button" className={`btn btn-sm ${authMode === 'otp' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setAuthMode('otp')}>One-Time Code</button>
            <button type="button" className={`btn btn-sm ${authMode === 'reset' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setAuthMode('reset')}>Reset Password</button>
          </div>

          <div style={{ marginBottom: 12, fontSize: '0.92rem', color: 'var(--text-muted)' }}>
            {authMode === 'login' && 'Sign in with your verified email, phone number, or admin name and password.'}
            {authMode === 'register' && 'Create a new account. We will send a 6-digit verification code to your email address (check Spam/Promotions if it does not arrive within 1 minute, or use Resend Code after 30s).'}
            {authMode === 'otp' && 'Sign in without a password using a 6-digit one-time code sent to your verified email or phone.'}
            {authMode === 'reset' && 'Forgot your password? Request a 6-digit code to set a new password.'}
            {authMode === 'verify_reg' && 'Complete verification below to activate your account. If the code does not arrive, check Spam or resend after the cooldown.'}
          </div>

          {authErr && (
            <div role="alert" aria-live="polite" className="banner banner-error" style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <span>{authErr}</span>
              {authMode === 'login' && authErr.toLowerCase().includes('not activated') && identifier.trim() && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    setVerifyTarget(identifier.trim());
                    setAuthErr('');
                    setAuthMode('verify_reg');
                    handleRequestOtp('register', identifier.trim());
                  }}
                >
                  Verify OTP Now
                </button>
              )}
            </div>
          )}
          {authMsg && <div role="status" aria-live="polite" className="banner banner-success">{authMsg}</div>}

            <form onSubmit={handleAuthSubmit} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {fieldErrors.name && <div role="alert" style={{ color: 'var(--danger)', fontSize: '0.88rem' }}>{fieldErrors.name}</div>}
            {fieldErrors.contact && <div role="alert" style={{ color: 'var(--danger)', fontSize: '0.88rem' }}>{fieldErrors.contact}</div>}
            {fieldErrors.identifier && <div role="alert" style={{ color: 'var(--danger)', fontSize: '0.88rem' }}>{fieldErrors.identifier}</div>}
            {fieldErrors.otpCode && <div role="alert" style={{ color: 'var(--danger)', fontSize: '0.88rem' }}>{fieldErrors.otpCode}</div>}
            {fieldErrors.password && <div role="alert" style={{ color: 'var(--danger)', fontSize: '0.88rem' }}>{fieldErrors.password}</div>}
            {authMode === 'register' && (
              <>
                <div>
                  <label className="field-label" htmlFor="auth-role">Account Type</label>
                  <select id="auth-role" className="select" value={accountType} onChange={(e) => setAccountType(e.target.value)}>
                    <option value="applicant">Citizen / Applicant</option>
                    <option value="guardian">Parent or Guardian helping a dependent</option>
                    <option value="csc_operator">CSC Operator / Helper</option>
                  </select>
                  <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: 4 }}>
                    Reviewer and Admin roles are assigned by an existing Admin and cannot be self-selected.
                  </div>
                </div>
                <div>
                  <label className="field-label" htmlFor="auth-name">Full Name</label>
                  <input id="auth-name" className="input" required value={name} onChange={(e) => setName(e.target.value)} />
                </div>
                <div className="grid-2">
                  <div>
                    <label className="field-label" htmlFor="reg-email">Email (OTP will be sent here)</label>
                    <input id="reg-email" type="email" className="input" required={!regPhone.trim()} value={regEmail} onChange={(e) => setRegEmail(e.target.value)} placeholder="name@example.com" />
                  </div>
                  <div>
                    <label className="field-label" htmlFor="reg-phone">Phone Number (optional)</label>
                    <input id="reg-phone" className="input" value={regPhone} onChange={(e) => setRegPhone(e.target.value)} placeholder="10-digit mobile number" />
                  </div>
                </div>
              </>
            )}

            {authMode === 'verify_reg' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div className="banner banner-info" style={{ marginBottom: 0 }}>
                  Enter the 6-digit verification code sent to <strong>{verifyTarget}</strong>.
                  {expiresSec > 0 && ` Expires in ${Math.round(expiresSec / 60)} minutes.`}
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
                  <div style={{ flex: 1 }}>
                    <label className="field-label" htmlFor="verify-otp">Verification Code (OTP)</label>
                    <input id="verify-otp" className="input" required value={otpCode} onChange={(e) => setOtpCode(e.target.value)} />
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={cooldownSec > 0}
                    onClick={() => handleRequestOtp('register', verifyTarget)}
                  >
                    {cooldownSec > 0 ? `Resend in ${cooldownSec}s` : 'Resend Code'}
                  </button>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <input
                    className="input"
                    style={{ flex: '1 1 200px' }}
                    placeholder="Wrong contact? Enter new email or phone..."
                    value={newUnverifiedContact}
                    onChange={(e) => setNewUnverifiedContact(e.target.value)}
                  />
                  <button type="button" className="btn btn-secondary btn-sm" onClick={handleChangeUnverifiedContact} disabled={!newUnverifiedContact.trim()}>
                    Update Contact &amp; Send OTP
                  </button>
                </div>
              </div>
            )}

            {authMode !== 'register' && authMode !== 'verify_reg' && (
              <div>
                <label className="field-label" htmlFor="auth-ident">Email, Phone Number, or Admin Name</label>
                <input
                  id="auth-ident"
                  className="input"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="e.g. citizen@schemesetu.in, 9876543210, or Admin Name"
                />
              </div>
            )}

            {(authMode === 'otp' || authMode === 'reset') && (
              <div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
                  <div style={{ flex: 1 }}>
                    <label className="field-label" htmlFor="auth-otp">One-Time Code</label>
                    <input id="auth-otp" className="input" required value={otpCode} onChange={(e) => setOtpCode(e.target.value)} />
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={cooldownSec > 0}
                    onClick={() => handleRequestOtp(authMode === 'reset' ? 'reset' : 'login')}
                  >
                    {cooldownSec > 0 ? `Wait ${cooldownSec}s` : 'Send Code'}
                  </button>
                </div>
              </div>
            )}

            {(authMode === 'login' || authMode === 'register' || authMode === 'reset') && (
              <div>
                <label className="field-label" htmlFor="auth-pass">{authMode === 'reset' ? 'New Password' : 'Password'}</label>
                <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                  <input
                    id="auth-pass"
                    type={showPassword ? 'text' : 'password'}
                    className="input"
                    style={{ paddingRight: 44 }}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                    title={showPassword ? 'Hide password' : 'Show password'}
                    style={{
                      position: 'absolute',
                      right: 6,
                      background: 'transparent',
                      border: 'none',
                      padding: 6,
                      cursor: 'pointer',
                      color: 'var(--text-muted)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      borderRadius: 6,
                    }}
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>
            )}

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 6 }}>
              <button type="submit" className="btn btn-primary" disabled={isSendingOtp}>
                {isSendingOtp && 'Sending code...'}
                {!isSendingOtp && authMode === 'login' && 'Sign In'}
                {!isSendingOtp && authMode === 'register' && 'Create Account & Send OTP'}
                {!isSendingOtp && authMode === 'verify_reg' && 'Verify & Activate Account'}
                {!isSendingOtp && authMode === 'otp' && 'Verify & Sign In'}
                {!isSendingOtp && authMode === 'reset' && 'Update Password'}
              </button>
              {authMode === 'verify_reg' && (
                <button type="button" className="btn btn-secondary" onClick={() => setAuthMode('login')}>
                  Back to Sign In
                </button>
              )}
              <Link to="/schemes" className="btn btn-secondary">{t('continueAsGuest')}</Link>
            </div>
          </form>

          <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--border)', fontSize: '0.88rem', color: 'var(--text-muted)' }}>
            <strong>Demo accounts for evaluation:</strong><br />
            Citizen: <code>citizen@schemesetu.in</code> / <code>citizen123</code><br />
            Reviewer: <code>reviewer@schemesetu.in</code> / <code>reviewer123</code>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* 1. Top Section: Photo, Name, Account Type, Edit Profile, Family Switcher */}
          <section className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
                {avatarUrl ? (
                  <img src={avatarUrl} alt="Profile avatar" style={{ width: 64, height: 64, borderRadius: '50%', objectFit: 'cover', border: '2px solid var(--border)' }} />
                ) : (
                  <div style={{ width: 64, height: 64, borderRadius: '50%', background: 'var(--primary-soft)', color: 'var(--primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '1.35rem' }}>
                    {(user.name || 'U').charAt(0).toUpperCase()}
                  </div>
                )}
                <div>
                  {editingProfileName ? (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (!draftName.trim()) return;
                        const res = await api.updateProfile({ name: draftName.trim() });
                        setUser(res.user);
                        setEditingProfileName(false);
                        setAuthMsg('Profile name updated.');
                      }}
                      style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}
                    >
                      <input className="input" style={{ width: 'auto' }} value={draftName} onChange={(e) => setDraftName(e.target.value)} aria-label="Full Name" />
                      <button type="submit" className="btn btn-primary btn-sm">Save</button>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditingProfileName(false)}>Cancel</button>
                    </form>
                  ) : (
                    <>
                      <h2 style={{ margin: '0 0 4px' }}>{user.name}</h2>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                        <span className="badge badge-neutral">{roleLabelMap[user.role] || user.role}</span>
                        <span style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>{user.email || user.phone}</span>
                      </div>
                    </>
                  )}
                </div>
              </div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {!editingProfileName && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      setDraftName(user.name || '');
                      setEditingProfileName(true);
                    }}
                  >
                    Edit profile
                  </button>
                )}
                <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
                  {avatarUrl ? 'Edit photo' : 'Add photo'}
                  <input
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = () => {
                        const dataUrl = String(reader.result || '');
                        setAvatarUrl(dataUrl);
                        localStorage.setItem('schemesetu_avatar', dataUrl);
                        setAvatarMsg('Profile photo updated on this device.');
                      };
                      reader.readAsDataURL(file);
                    }}
                  />
                </label>
                {avatarUrl && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      setAvatarUrl('');
                      localStorage.removeItem('schemesetu_avatar');
                      setAvatarMsg('Profile photo removed.');
                    }}
                  >
                    Remove photo
                  </button>
                )}
                {(user.role === 'admin' || user.role === 'reviewer') && (
                  <Link to="/admin" className="btn btn-primary btn-sm">
                    <ShieldCheck size={16} /> Admin Console
                  </Link>
                )}
              </div>
            </div>
            {avatarMsg && <div role="status" className="banner banner-success" style={{ marginTop: 12, marginBottom: 0 }}>{avatarMsg}</div>}

            <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid var(--border)' }}>
              <div style={{ fontWeight: 600, marginBottom: 8, fontSize: '0.92rem' }}>
                Profile switcher (keep dependent details separate):
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                {familyProfiles.map((fp) => (
                  <button
                    key={fp.id}
                    type="button"
                    className={`btn btn-sm ${fp.id === activeProfileId ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => switchFamilyProfile(fp.id)}
                  >
                    {fp.label}
                  </button>
                ))}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!newDepLabel.trim()) return;
                    addFamilyProfile(newDepLabel.trim());
                    setNewDepLabel('');
                  }}
                  style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}
                >
                  <input
                    className="input"
                    style={{ width: 170, minHeight: 38 }}
                    placeholder="+ Child / Parent"
                    value={newDepLabel}
                    onChange={(e) => setNewDepLabel(e.target.value)}
                  />
                  <button type="submit" className="btn btn-secondary btn-sm">Add</button>
                </form>
              </div>
            </div>
          </section>

          {/* 2. My Details (Readable Rows + Edit) */}
          <section className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
              <h2 style={{ margin: 0 }}>My Details ({activeProfileObj?.label || 'My Profile'})</h2>
              {!editingDetails && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    setDraftDetails({ ...profileAnswers });
                    setEditingDetails(true);
                    setDetailsMsg('');
                  }}
                >
                  Edit
                </button>
              )}
            </div>

            {detailsMsg && <div role="status" className="banner banner-success">{detailsMsg}</div>}

            {editingDetails ? (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setProfileAnswers(draftDetails);
                  if (activeProfileId === 'self') {
                    await api.updateProfile({ profile_data: draftDetails }).catch(() => {});
                  }
                  setEditingDetails(false);
                  setDetailsMsg('Details saved.');
                }}
                style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
              >
                <div className="grid-2">
                  <div>
                    <label className="field-label" htmlFor="det-age">Age group</label>
                    <select id="det-age" className="select" value={draftDetails.age_group || ''} onChange={(e) => setDraftDetails({ ...draftDetails, age_group: e.target.value })}>
                      <option value="">Not specified</option>
                      <option value="under_18">Under 18</option>
                      <option value="18_25">18 – 25 years</option>
                      <option value="26_40">26 – 40 years</option>
                      <option value="41_59">41 – 59 years</option>
                      <option value="60_plus">60 years or older</option>
                    </select>
                  </div>
                  <div>
                    <label className="field-label" htmlFor="det-state">State or Union Territory</label>
                    <input id="det-state" className="input" value={draftDetails.state || ''} onChange={(e) => setDraftDetails({ ...draftDetails, state: e.target.value })} placeholder="e.g. Maharashtra" />
                  </div>
                  <div>
                    <label className="field-label" htmlFor="det-occ">Occupation or situation</label>
                    <select id="det-occ" className="select" value={draftDetails.occupation || ''} onChange={(e) => setDraftDetails({ ...draftDetails, occupation: e.target.value })}>
                      <option value="">Not specified</option>
                      <option value="student">Student</option>
                      <option value="farmer">Farmer / Agricultural worker</option>
                      <option value="worker">Daily-wage / Unorganised worker</option>
                      <option value="entrepreneur">Small business / Self-employed</option>
                      <option value="homemaker_or_retired">Homemaker / Retired</option>
                    </select>
                  </div>
                  <div>
                    <label className="field-label" htmlFor="det-inc">Income range (optional)</label>
                    <select id="det-inc" className="select" value={draftDetails.annual_income_band || ''} onChange={(e) => setDraftDetails({ ...draftDetails, annual_income_band: e.target.value })}>
                      <option value="">Prefer not to say / Skip</option>
                      <option value="below_1l">Below ₹1,00,000</option>
                      <option value="1l_to_2_5l">₹1,00,000 – ₹2,50,000</option>
                      <option value="2_5l_to_5l">₹2,50,000 – ₹5,00,000</option>
                      <option value="above_5l">Above ₹5,00,000</option>
                    </select>
                  </div>
                  <div>
                    <label className="field-label" htmlFor="det-cat">Category (optional)</label>
                    <select id="det-cat" className="select" value={draftDetails.category || ''} onChange={(e) => setDraftDetails({ ...draftDetails, category: e.target.value })}>
                      <option value="prefer_not_to_say">Prefer not to say</option>
                      <option value="general">General</option>
                      <option value="obc">OBC</option>
                      <option value="sc_st">SC / ST</option>
                      <option value="ews">EWS</option>
                    </select>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="submit" className="btn btn-primary btn-sm">Save</button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditingDetails(false)}>Cancel</button>
                </div>
              </form>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Age group</span>
                  <strong>{detailLabels.age_group[profileAnswers.age_group] || 'Not provided'}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
                  <span style={{ color: 'var(--text-muted)' }}>State or Union Territory</span>
                  <strong>{profileAnswers.state || 'Not provided'}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Occupation or situation</span>
                  <strong>{detailLabels.occupation[profileAnswers.occupation] || 'Not provided'}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Income range</span>
                  <strong>{detailLabels.annual_income_band[profileAnswers.annual_income_band] || 'Optional — not provided'}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Category (optional)</span>
                  <strong>{detailLabels.category[profileAnswers.category] || 'Prefer not to say'}</strong>
                </div>
              </div>
            )}

            <p style={{ marginTop: 12, marginBottom: 0, fontSize: '0.86rem', color: 'var(--text-muted)' }}>
              Why we ask: Income and category are only used when a scheme's official rules require them. We never ask for Aadhaar or bank details to build your profile.
            </p>
          </section>

          {/* 3. My SchemeSetu Activity */}
          <section className="card">
            <h2 style={{ marginTop: 0 }}>My SchemeSetu Activity</h2>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
              <Link to="/my-schemes" className="btn btn-primary btn-sm">
                Saved Schemes &amp; Checklists ({savedCount})
              </Link>
              <Link to="/check" state={{ edit: true }} className="btn btn-secondary btn-sm">
                Eligibility Answers
              </Link>
              <Link to="/matches" className="btn btn-secondary btn-sm">
                View Matches
              </Link>
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', marginBottom: 14 }}>
              <input
                type="checkbox"
                checked={Boolean(user.notifications_enabled)}
                onChange={(e) => {
                  const enabled = e.target.checked;
                  setUser((prev) => ({ ...prev, notifications_enabled: enabled }));
                  api.updateProfile({ notifications_enabled: enabled }).catch(() => {});
                }}
                style={{ width: 18, height: 18 }}
              />
              <span>{t('remindersOptIn')}</span>
            </label>

            <h3 style={{ fontSize: '1rem', marginBottom: 6 }}>Recent Login Activity</h3>
            {loginActivities.length === 0 ? (
              <p style={{ color: 'var(--text-muted)', margin: 0, fontSize: '0.9rem' }}>No login activity recorded yet.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {loginActivities.slice(0, 5).map((act) => (
                  <div key={act.id} style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6, padding: '6px 0', borderBottom: '1px solid var(--border)', fontSize: '0.88rem' }}>
                    <span><strong>{act.method.toUpperCase()}</strong> ({act.contact_masked}) · IP: <code>{act.ip_address}</code></span>
                    <span style={{ color: 'var(--text-muted)' }}>{act.created_at ? new Date(act.created_at).toLocaleString() : ''}</span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 4. Account & Privacy */}
          <section className="card">
            <h2 style={{ marginTop: 0 }}>Account &amp; Privacy</h2>
            {authMsg && <div role="status" className="banner banner-success">{authMsg}</div>}
            <div style={{ marginBottom: 14 }}>
              <label className="field-label" htmlFor="pref-lang">Preferred Language</label>
              <select
                id="pref-lang"
                className="select"
                style={{ maxWidth: 260 }}
                value={lang}
                onChange={(e) => {
                  setLang(e.target.value);
                  api.updateProfile({ preferred_language: e.target.value }).catch(() => {});
                  setAuthMsg('Language preference saved.');
                }}
              >
                <option value="en">English</option>
                <option value="hi">हिन्दी (Hindi)</option>
                <option value="mr">मराठी (Marathi)</option>
              </select>
            </div>

            <div className="banner banner-info" style={{ marginBottom: 12 }}>
              <div>
                <strong>What we store:</strong> Only your profile answers and saved scheme checklists. Deleting your saved data clears all stored profile answers and bookmarks permanently.
              </div>
            </div>

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-danger btn-sm" onClick={handleDeleteData}>
                <Trash2 size={15} /> Delete Saved Profile Data
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  signOut();
                  navigate('/');
                }}
              >
                <LogOut size={16} /> Sign Out
              </button>
            </div>
          </section>

          {/* CSC Assisted Mode */}
          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <div>
                <h2 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Users size={20} /> CSC / Helper Assisted Mode
                </h2>
                <p style={{ margin: '4px 0 0', color: 'var(--text-muted)' }}>
                  Manage multiple citizens and track their document readiness in one place.
                </p>
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setCscMode(!cscMode)}>
                {cscMode ? 'Hide Helper Panel' : 'Open Helper Panel'}
              </button>
            </div>

            {cscMode && (
              <div style={{ marginTop: 16 }}>
                <form onSubmit={handleAddCscApplicant} style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 14 }}>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <input
                      className="input"
                      style={{ flex: '1 1 200px' }}
                      placeholder="Applicant name..."
                      value={newAppName}
                      onChange={(e) => setNewAppName(e.target.value)}
                    />
                    <select className="select" style={{ flex: '1 1 200px' }} value={newAppScheme} onChange={(e) => setNewAppScheme(e.target.value)}>
                      <option value="widow-pension-nsap">Widow Pension (IGNWPS)</option>
                      <option value="old-age-pension-nsap">Old Age Pension (IGNOAPS)</option>
                      <option value="pm-kisan">PM-KISAN</option>
                      <option value="post-matric-scholarship">Post-Matric Scholarship</option>
                      <option value="eshram-suraksha">e-Shram Worker Cover</option>
                      <option value="maharashtra-ladki-bahin">Ladki Bahin (Maharashtra)</option>
                    </select>
                  </div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.9rem' }}>
                    <input
                      type="checkbox"
                      required
                      checked={consentChecked}
                      onChange={(e) => setConsentChecked(e.target.checked)}
                      style={{ width: 16, height: 16 }}
                    />
                    <span>Applicant gave explicit permission to record and track their preparation checklist.</span>
                  </label>
                  <button type="submit" className="btn btn-primary btn-sm" style={{ alignSelf: 'flex-start' }} disabled={!consentChecked}>
                    <Plus size={16} /> Add Applicant
                  </button>
                </form>

                {applicants.length === 0 ? (
                  <p style={{ color: 'var(--text-muted)' }}>No assisted applicants added yet.</p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {applicants.map((a) => (
                      <div key={a.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: 10, border: '1px solid var(--border)', borderRadius: 8, flexWrap: 'wrap', gap: 8 }}>
                        <div>
                          <strong>{a.applicant_name}</strong>
                          <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Scheme: {a.selected_scheme_id}</div>
                        </div>
                        <select
                          className="select"
                          style={{ width: 'auto', minHeight: 36 }}
                          value={a.status}
                          onChange={(e) => updateCscStatus(a.id, e.target.value)}
                        >
                          <option value="Interested">Interested</option>
                          <option value="Preparing documents">Preparing documents</option>
                          <option value="Applied">Applied</option>
                        </select>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
