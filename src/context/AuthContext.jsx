import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { supabase } from "../supabaseClient";

const AuthContext = createContext(null);

const SESSION_KEY   = "ivyread_student_session";
const SESSION_HOURS = 3;

function loadStudentSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw);
    if (Date.now() > s.expiresAt) { localStorage.removeItem(SESSION_KEY); return null; }
    return s;
  } catch { return null; }
}

function saveStudentSession(student) {
  const session = { ...student, expiresAt: Date.now() + SESSION_HOURS * 60 * 60 * 1000 };
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  return session;
}

function clearStudentSession() { localStorage.removeItem(SESSION_KEY); }

export function AuthProvider({ children }) {
  const [parentUser, setParentUser]       = useState(null);
  const [parentProfile, setParentProfile] = useState(null);
  const [studentSession, setStudentSession] = useState(() => loadStudentSession());
  const [loading, setLoading] = useState(true);

  const fetchParentProfile = useCallback(async (authUser) => {
    if (!authUser) { setParentProfile(null); return; }
    
    const role = authUser.user_metadata?.role || "parent";
    setParentProfile({ 
      id: authUser.id, 
      email: authUser.email, 
      role, 
      status: "active" 
    });
  }, []);

  // Page-load activity keep-alive: reset expiry on every navigation
  useEffect(() => {
    const s = loadStudentSession();
    if (s) setStudentSession(saveStudentSession(s));
  }, []);

  // Supabase auth (parents only)
  useEffect(() => {
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      const u = session?.user ?? null;
      setParentUser(u);
      await fetchParentProfile(u);
      setLoading(false);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (_e, session) => {
      const u = session?.user ?? null;
      setParentUser(u);
      await fetchParentProfile(u);
    });
    return () => subscription.unsubscribe();
  }, [fetchParentProfile]);

  // Student login: find or create by name + birthday
  const studentLogin = useCallback(async (name, birthday) => {
    const { data: existing } = await supabase
      .from("students")
      .select("id,name,birthday,parent_id")
      .ilike("name", name.trim())
      .eq("birthday", birthday)
      .maybeSingle();

    let student;
    if (existing) {
      student = existing;
    } else {
      const { data: created, error } = await supabase
        .from("students")
        .insert({ name: name.trim(), birthday, parent_id: null })
        .select("id,name,birthday,parent_id")
        .single();
      if (error) throw new Error(error.message);
      student = created;
    }
    const session = saveStudentSession(student);
    setStudentSession(session);
    return student;
  }, []);

  const studentLogout = useCallback(() => {
    clearStudentSession();
    setStudentSession(null);
  }, []);

  const parentSignOut = useCallback(async () => {
    await supabase.auth.signOut();
    setParentUser(null);
    setParentProfile(null);
  }, []);

  const isParent  = !!parentUser && parentProfile?.role === "parent";
  const isStudent = !!studentSession;
  const isGuest   = !isParent && !isStudent;

  return (
    <AuthContext.Provider value={{
      parentUser, parentProfile, isParent, parentSignOut,
      studentSession, isStudent, studentLogin, studentLogout,
      isGuest, loading,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);