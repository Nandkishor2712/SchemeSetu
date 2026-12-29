import React, { createContext, useContext, useEffect, useState } from 'react';
import { api, getToken, setToken } from '../api';
import { TRANSLATIONS } from '../i18n';

const AppContext = createContext(null);

export function AppProvider({ children }) {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [lang, setLang] = useState(() => localStorage.getItem('schemesetu_lang') || 'en');
  const [profileAnswers, setProfileAnswers] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('schemesetu_guest_profile') || '{}');
    } catch {
      return {};
    }
  });
  const [skippedFields, setSkippedFields] = useState([]);
  const [hasCompletedCheck, setHasCompletedCheck] = useState(false);
  const [guestSavedIds, setGuestSavedIds] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('schemesetu_guest_saved') || '[]');
    } catch {
      return [];
    }
  });
  const [highContrast, setHighContrast] = useState(false);
  const [largeText, setLargeText] = useState(false);
  const [lowBandwidth, setLowBandwidth] = useState(() => localStorage.getItem('schemesetu_lite') === '1');
  const [familyProfiles, setFamilyProfiles] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('schemesetu_family_profiles') || 'null');
      return Array.isArray(saved) && saved.length > 0 ? saved : [{ id: 'self', label: 'My Profile' }];
    } catch {
      return [{ id: 'self', label: 'My Profile' }];
    }
  });
  const [activeProfileId, setActiveProfileId] = useState('self');
  const [previewAsUser, setPreviewAsUser] = useState(false);

  useEffect(() => {
    localStorage.setItem('schemesetu_lite', lowBandwidth ? '1' : '0');
  }, [lowBandwidth]);

  useEffect(() => {
    localStorage.setItem('schemesetu_family_profiles', JSON.stringify(familyProfiles));
  }, [familyProfiles]);

  const switchFamilyProfile = (profileId) => {
    setFamilyProfiles((prev) =>
      prev.map((p) =>
        p.id === activeProfileId
          ? { ...p, answers: profileAnswers, skipped: skippedFields, savedIds: guestSavedIds }
          : p
      )
    );
    const target = familyProfiles.find((p) => p.id === profileId);
    setActiveProfileId(profileId);
    setProfileAnswers(target?.answers || {});
    setSkippedFields(target?.skipped || []);
    setGuestSavedIds(target?.savedIds || []);
    setHasCompletedCheck(false);
  };

  const addFamilyProfile = (label) => {
    const id = `dep_${Date.now()}`;
    const updated = [
      ...familyProfiles.map((p) =>
        p.id === activeProfileId
          ? { ...p, answers: profileAnswers, skipped: skippedFields, savedIds: guestSavedIds }
          : p
      ),
      { id, label, answers: {}, skipped: [], savedIds: [] },
    ];
    setFamilyProfiles(updated);
    setActiveProfileId(id);
    setProfileAnswers({});
    setSkippedFields([]);
    setGuestSavedIds([]);
    setHasCompletedCheck(false);
  };

  useEffect(() => {
    localStorage.setItem('schemesetu_lang', lang);
  }, [lang]);

  useEffect(() => {
    localStorage.setItem('schemesetu_guest_profile', JSON.stringify(profileAnswers));
  }, [profileAnswers]);

  useEffect(() => {
    localStorage.setItem('schemesetu_guest_saved', JSON.stringify(guestSavedIds));
  }, [guestSavedIds]);

  useEffect(() => {
    const token = getToken();
    if (!token) {
      setAuthLoading(false);
      return;
    }
    api.me()
      .then((res) => {
        setUser(res.user);
        if (res.user?.preferred_language) setLang(res.user.preferred_language);
        if (res.user?.profile_data && Object.keys(res.user.profile_data).length > 0) {
          setProfileAnswers((prev) => ({ ...res.user.profile_data, ...prev }));
        }
      })
      .catch((err) => {
        if (err?.status === 401) {
          setToken('');
          setUser(null);
        }
      })
      .finally(() => setAuthLoading(false));
  }, []);

  const signOut = () => {
    setToken('');
    setUser(null);
  };

  const t = (key) => (TRANSLATIONS[lang] && TRANSLATIONS[lang][key]) || TRANSLATIONS.en[key] || key;

  return (
    <AppContext.Provider
      value={{
        user,
        setUser,
        authLoading,
        signOut,
        lang,
        setLang,
        t,
        profileAnswers,
        setProfileAnswers,
        skippedFields,
        setSkippedFields,
        hasCompletedCheck,
        setHasCompletedCheck,
        guestSavedIds,
        setGuestSavedIds,
        highContrast,
        setHighContrast,
        largeText,
        setLargeText,
        lowBandwidth,
        setLowBandwidth,
        familyProfiles,
        activeProfileId,
        switchFamilyProfile,
        addFamilyProfile,
        previewAsUser,
        setPreviewAsUser,
      }}
    >
      <div className={`app-shell ${highContrast ? 'high-contrast' : ''} ${largeText ? 'large-text' : ''} ${lowBandwidth ? 'low-bandwidth' : ''}`}>
        {children}
      </div>
    </AppContext.Provider>
  );
}

export function useApp() {
  return useContext(AppContext);
}
