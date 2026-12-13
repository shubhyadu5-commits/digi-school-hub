// @ts-nocheck
import React, { useState, useEffect, useRef } from "react";
import { supabase } from "../lib/supabase";

interface CollegeGroupsHubProps {
  institute: any;
  onBackToPortal: () => void;
}

export default function CollegeGroupsHub({ institute, onBackToPortal }: CollegeGroupsHubProps) {
  const collegeId = String(institute.id);
  const collegeName = institute.name;
  const storageKey = `college_groups_user_${collegeId}`;

  // Sync with active Dashboard session first, then fallback to saved group session
  const getInitialUser = () => {
    try {
      const activeRaw = localStorage.getItem("campus_active_session");
      if (activeRaw) {
        const sess = JSON.parse(activeRaw);
        if (String(sess.institute_id) === collegeId && sess.role) {
          let syncedUser = null;
          if (sess.role === "teacher" && sess.member_code) {
            syncedUser = {
              id: `fac_${String(sess.member_code).trim()}`,
              name: sess.member_name || "Teacher",
              rollNo: null,
              role: "faculty",
            };
          } else if (sess.role === "student" && sess.member_code) {
            syncedUser = {
              id: `stu_${collegeId}_${String(sess.member_code).trim()}`,
              name: sess.member_name || "Student",
              rollNo: String(sess.member_code).trim(),
              role: "student",
            };
          } else if (sess.role === "admin") {
            syncedUser = {
              id: `adm_${collegeId}`,
              name: sess.member_name || "Administrator",
              rollNo: null,
              role: "admin",
            };
          }

          if (syncedUser) {
            localStorage.setItem(storageKey, JSON.stringify(syncedUser));
            return syncedUser;
          }
        }
      }

      const saved = localStorage.getItem(storageKey);
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  };

  // Auth / Role State
  const [user, setUser] = useState(getInitialUser);

  const [role, setRole] = useState("student");
  const [studentName, setStudentName] = useState("");
  const [rollNumber, setRollNumber] = useState("");
  const [staffId, setStaffId] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [loadingAuth, setLoadingAuth] = useState(false);

  // Groups & Chat State
  const [groups, setGroups] = useState([]);
  const [joinedGroupIds, setJoinedGroupIds] = useState(new Set());
  const [activeGroup, setActiveGroup] = useState(null);
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState("");
  const [uploading, setUploading] = useState(false);

  // Group Info / Profile Drawer State
  const [showGroupInfo, setShowGroupInfo] = useState(false);
  const [members, setMembers] = useState([]);
  const [showReportBox, setShowReportBox] = useState(false);
  const [reportReason, setReportReason] = useState("");
  const [reportSuccess, setReportSuccess] = useState("");

  // Clickable User Profile Modal & Block State
  const [selectedProfile, setSelectedProfile] = useState(null);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [userReportMode, setUserReportMode] = useState(false);
  const [userReportReason, setUserReportReason] = useState("");
  const [userReportMsg, setUserReportMsg] = useState("");
  const [blockedUsers, setBlockedUsers] = useState<string[]>([]);

  const messagesEndRef = useRef(null);

  // Smart Phone Back Button Handling (Profile Modal -> Group Info -> Chat Room -> Group List)
  const historyDepthRef = useRef(0);

  const pushSubView = () => {
    window.history.pushState({ groupsSubView: true }, "");
    historyDepthRef.current += 1;
  };

  const popSubView = (fallbackFn: () => void) => {
    if (historyDepthRef.current > 0) {
      window.history.back();
    } else {
      fallbackFn();
    }
  };

  useEffect(() => {
    const handlePopState = () => {
      if (selectedProfile) {
        setSelectedProfile(null);
        historyDepthRef.current = Math.max(0, historyDepthRef.current - 1);
      } else if (showGroupInfo) {
        setShowGroupInfo(false);
        historyDepthRef.current = Math.max(0, historyDepthRef.current - 1);
      } else if (activeGroup) {
        setActiveGroup(null);
        historyDepthRef.current = Math.max(0, historyDepthRef.current - 1);
      }
    };

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [selectedProfile, showGroupInfo, activeGroup]);

  const openChatGroup = (grp) => {
    pushSubView();
    setActiveGroup(grp);
  };

  // Load blocked users list for current user
  useEffect(() => {
    if (!user) return;
    try {
      const saved = localStorage.getItem(`blocked_users_${collegeId}_${user.id}`);
      setBlockedUsers(saved ? JSON.parse(saved) : []);
    } catch {
      setBlockedUsers([]);
    }
  }, [user, collegeId]);

  const toggleBlockUser = (targetUserId: string) => {
    if (!user) return;
    setBlockedUsers((prev) => {
      const updated = prev.includes(targetUserId)
        ? prev.filter((id) => id !== targetUserId)
        : [...prev, targetUserId];
      localStorage.setItem(`blocked_users_${collegeId}_${user.id}`, JSON.stringify(updated));
      return updated;
    });
  };

  // Open User Profile on Name Click
  const openUserProfile = async (targetId: string, targetName: string, targetRole: string, knownRollNo?: string) => {
    pushSubView();
    setSelectedProfile({
      id: targetId,
      name: targetName,
      role: targetRole,
      rollNo: knownRollNo || "",
      className: "",
    });
    setUserReportMode(false);
    setUserReportReason("");
    setUserReportMsg("");
    setLoadingProfile(true);

    try {
      if (targetRole === "student") {
        const extractedRoll = knownRollNo || targetId.split("_").slice(2).join("_");
        let className = "Not Assigned";
        let finalRoll = extractedRoll || "N/A";

        const { data: stuData } = await supabase
          .from("campus_students")
          .select("class_name, roll_number, unique_id")
          .eq("institute_id", institute.id)
          .or(`unique_id.ilike.${extractedRoll},roll_number.eq.${extractedRoll},name.ilike.${targetName}`)
          .limit(1)
          .maybeSingle();

        if (stuData) {
          className = stuData.class_name || "Not Assigned";
          finalRoll = stuData.roll_number || stuData.unique_id || finalRoll;
        }

        setSelectedProfile({
          id: targetId,
          name: targetName,
          role: "student",
          rollNo: finalRoll,
          className,
        });
      } else if (targetRole === "faculty") {
        const teacherCode = targetId.replace("fac_", "");
        let assignedClass = "Faculty Member";

        const { data: tData } = await supabase
          .from("campus_teachers")
          .select("assigned_class")
          .eq("institute_id", institute.id)
          .ilike("unique_id", teacherCode)
          .maybeSingle();

        if (tData?.assigned_class) {
          assignedClass = tData.assigned_class;
        }

        setSelectedProfile({
          id: targetId,
          name: targetName,
          role: "faculty",
          rollNo: teacherCode,
          className: assignedClass,
        });
      } else {
        setSelectedProfile({
          id: targetId,
          name: targetName,
          role: "admin",
          rollNo: "",
          className: "Campus Administrator",
        });
      }
    } catch {
      // Keep basic info if lookup fails
    }
    setLoadingProfile(false);
  };

  // Report specific user to Admin
  const handleReportUserSubmit = async () => {
    if (!userReportReason.trim() || !selectedProfile || !activeGroup) return;
    await supabase.from("group_reports").insert({
      group_id: activeGroup.id,
      reported_by_id: user.id,
      reported_by_name: user.name,
      reported_by_role: user.role,
      reason: `[User Report: ${selectedProfile.name} (${selectedProfile.role})] ${userReportReason.trim()}`,
    });
    setUserReportReason("");
    setUserReportMode(false);
    setUserReportMsg("Report has been sent to the admin.");
  };

  const appendMessageUnique = (msg) => {
    if (!msg) return;
    setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
  };

  const saveUserSession = (userObj) => {
    localStorage.setItem(storageKey, JSON.stringify(userObj));
    setUser(userObj);
  };

  const handleLogout = () => {
    localStorage.removeItem(storageKey);
    localStorage.removeItem("campus_active_session");
    setActiveGroup(null);
    setShowGroupInfo(false);
    setSelectedProfile(null);
    setUser(null);
  };

  // 1. Role-based Login Handler
  const handleLogin = async (e) => {
    e.preventDefault();
    setAuthError("");
    setLoadingAuth(true);

    try {
      if (role === "student") {
        if (!studentName.trim() || !rollNumber.trim()) {
          setAuthError("Please enter both your Name and Roll Number.");
          setLoadingAuth(false);
          return;
        }
        saveUserSession({
          id: `stu_${collegeId}_${rollNumber.trim()}`,
          name: studentName.trim(),
          rollNo: rollNumber.trim(),
          role: "student",
        });
      } else if (role === "faculty") {
        if (!staffId.trim() || !password.trim()) {
          setAuthError("Please enter both Teacher ID and Password.");
          setLoadingAuth(false);
          return;
        }
        const { data, error } = await supabase
          .from("campus_teachers")
          .select("*")
          .eq("institute_id", institute.id)
          .ilike("unique_id", staffId.trim())
          .eq("password", password.trim())
          .maybeSingle();

        if (error || !data) {
          setAuthError("Invalid Teacher ID or Password.");
          setLoadingAuth(false);
          return;
        }
        saveUserSession({
          id: `fac_${data.unique_id}`,
          name: data.name,
          rollNo: null,
          role: "faculty",
        });
      } else if (role === "admin") {
        if (!staffId.trim()) {
          setAuthError("Please enter your Admin ID.");
          setLoadingAuth(false);
          return;
        }
        if (institute.admin_username && institute.admin_password) {
          if (
            (staffId.trim() !== institute.admin_username && staffId.trim() !== institute.admin_code) ||
            password !== institute.admin_password
          ) {
            setAuthError("Invalid Admin ID or Password.");
            setLoadingAuth(false);
            return;
          }
        } else if (staffId.trim() !== institute.admin_code) {
          setAuthError("Invalid Admin ID.");
          setLoadingAuth(false);
          return;
        }
        saveUserSession({
          id: `adm_${institute.id}`,
          name: institute.admin_username || "Administrator",
          rollNo: null,
          role: "admin",
        });
      }
    } catch {
      setAuthError("Login failed. Please try again.");
    }
    setLoadingAuth(false);
  };

  // 2. Fetch College Groups + User's Joined Groups
  useEffect(() => {
    if (!user) return;
    const fetchGroups = async () => {
      const { data: allGroups } = await supabase
        .from("college_groups")
        .select("*")
        .eq("college_id", collegeId)
        .order("created_at", { ascending: false });

      const { data: myMemberships } = await supabase
        .from("group_members")
        .select("group_id")
        .eq("user_id", user.id);

      setGroups(allGroups || []);
      setJoinedGroupIds(new Set((myMemberships || []).map((m) => m.group_id)));
    };
    fetchGroups();
  }, [user, collegeId]);

  // 3. Join Group + Send Automatic System Message
  const handleJoinGroup = async (group) => {
    const { error } = await supabase.from("group_members").upsert(
      {
        group_id: group.id,
        user_id: user.id,
        user_name: user.name,
        user_roll_no: user.role === "student" ? user.rollNo : null,
        user_role: user.role,
      },
      { onConflict: "group_id,user_id" }
    );

    if (error) {
      alert("Join Error: " + error.message);
      return;
    }

    const joinText =
      user.role === "student"
        ? `${user.name} (Roll No: ${user.rollNo}) joined the group`
        : `${user.name} (${user.role === "faculty" ? "Teacher" : "Admin"}) joined the group`;

    await supabase.from("group_messages").insert({
      group_id: group.id,
      sender_id: user.id,
      sender_name: user.name,
      sender_role: user.role,
      message_text: joinText,
      is_system_message: true,
    });

    setJoinedGroupIds((prev) => new Set([...prev, group.id]));
    openChatGroup(group);
  };

  // 4. Load Messages & Realtime Subscription
  useEffect(() => {
    if (!activeGroup) return;

    const loadMessages = async () => {
      const { data, error } = await supabase
        .from("group_messages")
        .select("*")
        .eq("group_id", activeGroup.id)
        .order("created_at", { ascending: true });
      if (!error) setMessages(data || []);
    };
    loadMessages();

    const channel = supabase
      .channel(`group-${activeGroup.id}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "group_messages",
          filter: `group_id=eq.${activeGroup.id}`,
        },
        (payload) => {
          appendMessageUnique(payload.new);
        }
      )
      .on(
        "postgres_changes",
        {
          event: "DELETE",
          schema: "public",
          table: "group_messages",
          filter: `group_id=eq.${activeGroup.id}`,
        },
        (payload) => {
          setMessages((prev) => prev.filter((m) => m.id !== payload.old.id));
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [activeGroup]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // 5. Send Text Message
  const handleSendMessage = async (e) => {
    e.preventDefault();
    if (!newMessage.trim()) return;
    const text = newMessage.trim();
    setNewMessage("");

    const { data, error } = await supabase
      .from("group_messages")
      .insert({
        group_id: activeGroup.id,
        sender_id: user.id,
        sender_name: user.name,
        sender_role: user.role,
        message_text: text,
        is_system_message: false,
      })
      .select()
      .single();

    if (error) {
      alert("Message send error: " + error.message);
      setNewMessage(text);
    } else if (data) {
      appendMessageUnique(data);
    }
  };

  // 5b. Delete Own Message
  const handleDeleteMessage = async (msgId) => {
    if (!window.confirm("Are you sure you want to delete this message?")) return;
    const { error } = await supabase
      .from("group_messages")
      .delete()
      .eq("id", msgId)
      .eq("sender_id", user.id);

    if (error) {
      alert("Delete error: " + error.message);
    } else {
      setMessages((prev) => prev.filter((m) => m.id !== msgId));
    }
  };

  // 6. Upload PDF or Image
  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);

    const filePath = `${collegeId}/${activeGroup.id}/${Date.now()}_${file.name}`;
    const { error: uploadErr } = await supabase.storage
      .from("group-media")
      .upload(filePath, file);

    if (uploadErr) {
      alert("File upload error: " + uploadErr.message);
      setUploading(false);
      e.target.value = "";
      return;
    }

    const { data: urlData } = supabase.storage
      .from("group-media")
      .getPublicUrl(filePath);

    const fileType = file.type.startsWith("image/") ? "image" : "pdf";

    const { data, error } = await supabase
      .from("group_messages")
      .insert({
        group_id: activeGroup.id,
        sender_id: user.id,
        sender_name: user.name,
        sender_role: user.role,
        file_url: urlData.publicUrl,
        file_type: fileType,
        file_name: file.name,
        is_system_message: false,
      })
      .select()
      .single();

    if (error) {
      alert("File message error: " + error.message);
    } else if (data) {
      appendMessageUnique(data);
    }

    setUploading(false);
    e.target.value = "";
  };

  // 7. Open Group Info / Profile Drawer
  const openGroupProfile = async () => {
    pushSubView();
    setShowGroupInfo(true);
    setShowReportBox(false);
    setReportSuccess("");
    const { data } = await supabase
      .from("group_members")
      .select("*")
      .eq("group_id", activeGroup.id)
      .order("joined_at", { ascending: true });
    setMembers(data || []);
  };

  // 8. Leave Group
  const handleLeaveGroup = async () => {
    await supabase
      .from("group_members")
      .delete()
      .eq("group_id", activeGroup.id)
      .eq("user_id", user.id);

    const leaveText =
      user.role === "student"
        ? `${user.name} (Roll No: ${user.rollNo}) left the group`
        : `${user.name} left the group`;

    await supabase.from("group_messages").insert({
      group_id: activeGroup.id,
      sender_id: user.id,
      sender_name: user.name,
      sender_role: user.role,
      message_text: leaveText,
      is_system_message: true,
    });

    setJoinedGroupIds((prev) => {
      const next = new Set(prev);
      next.delete(activeGroup.id);
      return next;
    });
    setShowGroupInfo(false);
    setActiveGroup(null);
  };

  // 9. Report Group
  const handleReportSubmit = async () => {
    if (!reportReason.trim()) return;
    await supabase.from("group_reports").insert({
      group_id: activeGroup.id,
      reported_by_id: user.id,
      reported_by_name: user.name,
      reported_by_role: user.role,
      reason: reportReason.trim(),
    });
    setReportReason("");
    setReportSuccess("Report has been sent to the admin.");
    setShowReportBox(false);
  };

  // ==================== USER PROFILE MODAL ====================
  const renderUserProfileModal = () => {
    if (!selectedProfile) return null;
    const isBlocked = blockedUsers.includes(selectedProfile.id);
    const isSelf = user && selectedProfile.id === user.id;

    return (
      <div
        onClick={() => popSubView(() => setSelectedProfile(null))}
        className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="bg-white rounded-3xl w-full max-w-xs p-6 shadow-2xl border border-slate-200"
        >
          <div className="text-center">
            <div className="w-16 h-16 mx-auto rounded-full bg-indigo-100 text-indigo-700 text-2xl font-black flex items-center justify-center mb-3">
              {selectedProfile.name.charAt(0).toUpperCase()}
            </div>
            <h3 className="text-lg font-bold text-slate-900">{selectedProfile.name}</h3>
            <span
              className={`inline-block mt-1 text-xs px-3 py-0.5 rounded-full font-bold ${
                selectedProfile.role === "faculty"
                  ? "bg-emerald-100 text-emerald-800"
                  : selectedProfile.role === "admin"
                  ? "bg-amber-100 text-amber-800"
                  : "bg-indigo-100 text-indigo-800"
              }`}
            >
              {selectedProfile.role === "faculty"
                ? "👩‍🏫 Teacher"
                : selectedProfile.role === "admin"
                ? "💼 Admin"
                : "🎒 Student"}
            </span>
          </div>

          <div className="mt-5 bg-slate-50 rounded-2xl p-3.5 border border-slate-200 space-y-2 text-xs">
            {loadingProfile ? (
              <p className="text-center text-slate-400">Loading details...</p>
            ) : selectedProfile.role === "student" ? (
              <>
                <div className="flex justify-between">
                  <span className="text-slate-500 font-semibold">Roll Number:</span>
                  <span className="font-mono font-bold text-slate-900">{selectedProfile.rollNo || "N/A"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 font-semibold">Class:</span>
                  <span className="font-bold text-slate-900">{selectedProfile.className || "Not Assigned"}</span>
                </div>
              </>
            ) : selectedProfile.role === "faculty" ? (
              <>
                <div className="flex justify-between">
                  <span className="text-slate-500 font-semibold">Role:</span>
                  <span className="font-bold text-emerald-700">Teacher</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 font-semibold">Assigned Class:</span>
                  <span className="font-bold text-slate-900">{selectedProfile.className}</span>
                </div>
              </>
            ) : (
              <div className="flex justify-between">
                <span className="text-slate-500 font-semibold">Role:</span>
                <span className="font-bold text-amber-700">Campus Admin</span>
              </div>
            )}
          </div>

          {userReportMsg && (
            <p className="mt-3 text-xs text-emerald-700 bg-emerald-50 p-2 rounded-xl text-center font-medium">
              {userReportMsg}
            </p>
          )}

          {userReportMode && (
            <div className="mt-3 space-y-2">
              <textarea
                rows={2}
                value={userReportReason}
                onChange={(e) => setUserReportReason(e.target.value)}
                placeholder="Enter reason for reporting..."
                className="w-full p-2.5 text-xs border border-slate-300 rounded-xl focus:outline-none focus:border-red-500"
              />
              <button
                onClick={handleReportUserSubmit}
                className="w-full py-2 bg-red-600 text-white text-xs font-bold rounded-xl"
              >
                Submit Report
              </button>
            </div>
          )}

          <div className="mt-4 space-y-2">
            {!isSelf && (
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => setUserReportMode(!userReportMode)}
                  className="py-2.5 text-xs font-bold text-amber-700 bg-amber-50 hover:bg-amber-100 rounded-xl transition"
                >
                  🚩 Report
                </button>
                <button
                  onClick={() => toggleBlockUser(selectedProfile.id)}
                  className={`py-2.5 text-xs font-bold rounded-xl transition ${
                    isBlocked
                      ? "bg-slate-800 text-white hover:bg-slate-700"
                      : "bg-red-50 text-red-600 hover:bg-red-100"
                  }`}
                >
                  {isBlocked ? "🔓 Unblock" : "🚫 Block"}
                </button>
              </div>
            )}
            <button
              onClick={() => popSubView(() => setSelectedProfile(null))}
              className="w-full py-2.5 text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl transition"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    );
  };

  // ==================== SCREEN 1: ROLE LOGIN ====================
  if (!user) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white rounded-2xl shadow-lg border border-slate-200 p-6">
          <button
            onClick={onBackToPortal}
            className="group inline-flex items-center gap-2 bg-slate-100 hover:bg-slate-200 text-slate-700 pl-1.5 pr-3.5 py-1.5 rounded-full text-xs font-bold mb-4 transition cursor-pointer"
          >
            <span className="w-6 h-6 rounded-full bg-white text-slate-800 flex items-center justify-center shadow-xs group-hover:-translate-x-0.5 transition-transform">
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M15 19l-7-7 7-7" />
              </svg>
            </span>
            <span>Back to {collegeName}</span>
          </button>

          <h2 className="text-xl font-bold text-slate-900">Enter College Groups</h2>
          <p className="text-sm text-slate-500 mb-5">
            Select your role and enter your details (one-time setup)
          </p>

          <div className="grid grid-cols-3 gap-2 mb-5">
            {[
              { id: "student", label: "Student" },
              { id: "faculty", label: "Teacher" },
              { id: "admin", label: "Admin" },
            ].map((item) => (
              <label
                key={item.id}
                className={`flex items-center justify-center gap-2 p-2.5 rounded-xl border cursor-pointer text-sm font-medium transition ${
                  role === item.id
                    ? "bg-indigo-50 border-indigo-600 text-indigo-700"
                    : "bg-white border-slate-200 text-slate-600"
                }`}
              >
                <input
                  type="checkbox"
                  checked={role === item.id}
                  onChange={() => {
                    setRole(item.id);
                    setAuthError("");
                  }}
                  className="accent-indigo-600"
                />
                {item.label}
              </label>
            ))}
          </div>

          <form onSubmit={handleLogin} autoComplete="on" className="space-y-4">
            {role === "student" ? (
              <>
                <div>
                  <label htmlFor="student-name" className="block text-xs font-semibold text-slate-600 mb-1">
                    Student Full Name
                  </label>
                  <input
                    id="student-name"
                    name="name"
                    type="text"
                    autoComplete="name"
                    value={studentName}
                    onChange={(e) => setStudentName(e.target.value)}
                    placeholder="e.g. Rahul Verma"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-indigo-600"
                  />
                </div>
                <div>
                  <label htmlFor="student-roll" className="block text-xs font-semibold text-slate-600 mb-1">
                    Roll Number
                  </label>
                  <input
                    id="student-roll"
                    name="username"
                    type="text"
                    autoComplete="username"
                    value={rollNumber}
                    onChange={(e) => setRollNumber(e.target.value)}
                    placeholder="e.g. 240110010045"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-indigo-600"
                  />
                </div>
              </>
            ) : (
              <>
                <div>
                  <label htmlFor="staff-id" className="block text-xs font-semibold text-slate-600 mb-1">
                    {role === "faculty" ? "Teacher ID" : "Admin ID"}
                  </label>
                  <input
                    id="staff-id"
                    name="username"
                    type="text"
                    autoComplete="username"
                    value={staffId}
                    onChange={(e) => setStaffId(e.target.value)}
                    placeholder={role === "faculty" ? "Enter Teacher ID" : "Enter Admin ID"}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-indigo-600"
                  />
                </div>
                <div>
                  <label htmlFor="staff-password" className="block text-xs font-semibold text-slate-600 mb-1">
                    Password
                  </label>
                  <input
                    id="staff-password"
                    name="password"
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter Password"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-indigo-600"
                  />
                </div>
              </>
            )}

            {authError && (
              <p className="text-xs text-red-600 bg-red-50 p-2.5 rounded-lg">{authError}</p>
            )}

            <button
              type="submit"
              disabled={loadingAuth}
              className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-xl text-sm transition"
            >
              {loadingAuth ? "Checking..." : "Enter Groups →"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // ==================== SCREEN 2: LINE-WISE GROUP LIST ====================
  if (!activeGroup) {
    return (
      <div className="min-h-screen bg-slate-50 max-w-md mx-auto border-x border-slate-200 flex flex-col">
        <header className="bg-slate-900 text-white px-4 py-4 flex items-center justify-between sticky top-0 z-10">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={onBackToPortal}
              className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition shrink-0 cursor-pointer"
              title="Back to Campus"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M15 19l-7-7 7-7" />
              </svg>
            </button>
            <div className="min-w-0">
              <h1 className="font-bold text-base truncate">{collegeName} Groups</h1>
              <p className="text-xs text-slate-300 truncate">
                {user.name}{" "}
                {user.rollNo
                  ? `• ${user.rollNo}`
                  : `• ${user.role === "faculty" ? "Teacher" : "Admin"}`}
              </p>
            </div>
          </div>
          <button
            onClick={handleLogout}
            className="text-xs bg-slate-800 px-3 py-1.5 rounded-lg hover:bg-slate-700 shrink-0"
          >
            Switch Account
          </button>
        </header>

        <div className="divide-y divide-slate-200 bg-white flex-1">
          {groups.length === 0 ? (
            <p className="text-center text-sm text-slate-400 py-12">
              No groups have been created yet.
            </p>
          ) : (
            groups.map((grp) => {
              const isJoined = joinedGroupIds.has(grp.id);
              return (
                <div
                  key={grp.id}
                  onClick={() => isJoined && openChatGroup(grp)}
                  className={`flex items-center justify-between px-4 py-3.5 ${
                    isJoined ? "cursor-pointer hover:bg-slate-50" : ""
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-full bg-indigo-100 text-indigo-700 font-bold flex items-center justify-center shrink-0">
                      {grp.name.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-semibold text-sm text-slate-900 truncate">
                        {grp.name}
                      </h3>
                      <p className="text-xs text-slate-500 truncate">
                        {grp.description || "College discussion & notes"}
                      </p>
                    </div>
                  </div>

                  {isJoined ? (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        openChatGroup(grp);
                      }}
                      className="px-3.5 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 rounded-full shrink-0"
                    >
                      Open
                    </button>
                  ) : (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleJoinGroup(grp);
                      }}
                      className="px-4 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-full shrink-0"
                    >
                      Join
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  }

  // ==================== SCREEN 3: GROUP INFO / PROFILE VIEW ====================
  if (showGroupInfo) {
    return (
      <div className="min-h-screen bg-slate-50 max-w-md mx-auto border-x border-slate-200 flex flex-col">
        <header className="bg-slate-900 text-white px-4 py-3.5 flex items-center gap-3 sticky top-0">
          <button
            onClick={() => popSubView(() => setShowGroupInfo(false))}
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition shrink-0 cursor-pointer"
            title="Back to Chat"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M15 19l-7-7 7-7" />
            </svg>
          </button>
          <h2 className="font-semibold text-base">Group Info</h2>
        </header>

        <div className="bg-white p-6 text-center border-b border-slate-200">
          <div className="w-20 h-20 mx-auto rounded-full bg-indigo-100 text-indigo-700 text-3xl font-bold flex items-center justify-center mb-3">
            {activeGroup.name.charAt(0).toUpperCase()}
          </div>
          <h3 className="text-lg font-bold text-slate-900">{activeGroup.name}</h3>
          <p className="text-xs text-slate-500 mt-1">
            {activeGroup.description || "Official Campus Group"}
          </p>
          <p className="text-xs font-medium text-indigo-600 mt-2">
            {members.length} Members
          </p>
        </div>

        <div className="bg-white mt-2 border-y border-slate-200 flex-1">
          <div className="px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase bg-slate-50">
            Group Members (Tap to view profile)
          </div>
          <div className="divide-y divide-slate-100">
            {members.map((m) => (
              <div
                key={m.id}
                onClick={() => openUserProfile(m.user_id, m.user_name, m.user_role, m.user_roll_no)}
                className="px-4 py-3 flex items-center justify-between cursor-pointer hover:bg-slate-50 transition"
              >
                <div>
                  <p className="text-sm font-medium text-slate-900">
                    {m.user_name}
                    {blockedUsers.includes(m.user_id) && (
                      <span className="ml-2 text-[10px] bg-red-100 text-red-600 px-1.5 py-0.5 rounded">Blocked</span>
                    )}
                  </p>
                  {m.user_role === "student" && m.user_roll_no && (
                    <p className="text-xs text-slate-500">Roll No: {m.user_roll_no}</p>
                  )}
                </div>
                <span
                  className={`text-[11px] px-2.5 py-0.5 rounded-full font-medium ${
                    m.user_role === "admin"
                      ? "bg-amber-100 text-amber-800"
                      : m.user_role === "faculty"
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {m.user_role === "faculty" ? "Teacher" : m.user_role === "admin" ? "Admin" : "Student"}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white mt-2 p-4 border-t border-slate-200 space-y-2.5">
          {reportSuccess && (
            <p className="text-xs text-emerald-700 bg-emerald-50 p-2.5 rounded-lg">
              {reportSuccess}
            </p>
          )}

          {showReportBox && (
            <div className="space-y-2 pb-2">
              <textarea
                rows={2}
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                placeholder="Enter reason for reporting..."
                className="w-full p-2.5 text-xs border border-slate-300 rounded-xl focus:outline-none focus:border-red-500"
              />
              <button
                onClick={handleReportSubmit}
                className="w-full py-2 bg-red-600 text-white text-xs font-semibold rounded-xl"
              >
                Submit Report to Admin
              </button>
            </div>
          )}

          <button
            onClick={handleLeaveGroup}
            className="w-full py-2.5 text-sm font-semibold text-red-600 bg-red-50 hover:bg-red-100 rounded-xl"
          >
            Leave Group
          </button>

          <button
            onClick={() => setShowReportBox(!showReportBox)}
            className="w-full py-2.5 text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl"
          >
            Report Group
          </button>
        </div>

        {renderUserProfileModal()}
      </div>
    );
  }

  // ==================== SCREEN 4: CHAT ROOM ====================
  return (
    <div className="h-screen bg-slate-100 max-w-md mx-auto border-x border-slate-200 flex flex-col">
      <header className="bg-slate-900 text-white px-3 py-3 flex items-center gap-3 sticky top-0 z-10">
        <button
          onClick={() => popSubView(() => setActiveGroup(null))}
          className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition shrink-0 cursor-pointer"
          title="Back to Groups"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M15 19l-7-7 7-7" />
          </svg>
        </button>
        <div
          onClick={openGroupProfile}
          className="flex items-center gap-2.5 flex-1 cursor-pointer min-w-0"
        >
          <div className="w-9 h-9 rounded-full bg-indigo-500 text-white font-bold flex items-center justify-center shrink-0">
            {activeGroup.name.charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <h2 className="font-semibold text-sm truncate">{activeGroup.name}</h2>
            <p className="text-[11px] text-slate-300">Tap here for group info & members</p>
          </div>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
        {messages
          .filter((msg) => msg.is_system_message || !blockedUsers.includes(msg.sender_id))
          .map((msg) => {
            if (msg.is_system_message) {
              return (
                <div key={msg.id} className="flex justify-center my-2">
                  <span className="bg-slate-200 text-slate-600 text-[11px] px-3 py-1 rounded-full">
                    {msg.message_text}
                  </span>
                </div>
              );
            }

            const isMe = msg.sender_id === user.id;
            return (
              <div key={msg.id} className={`flex ${isMe ? "justify-end" : "justify-start"}`}>
                <div
                  className={`max-w-[80%] rounded-2xl px-3.5 py-2 shadow-sm text-sm ${
                    isMe
                      ? "bg-indigo-600 text-white rounded-br-sm"
                      : "bg-white text-slate-800 border border-slate-200 rounded-bl-sm"
                  }`}
                >
                  {!isMe && (
                    <button
                      type="button"
                      onClick={() => openUserProfile(msg.sender_id, msg.sender_name, msg.sender_role)}
                      className="text-left text-[11px] font-bold text-indigo-600 hover:underline mb-0.5 block"
                    >
                      {msg.sender_name}{" "}
                      <span className="font-normal text-slate-400">
                        ({msg.sender_role === "faculty" ? "Teacher" : msg.sender_role === "admin" ? "Admin" : "Student"})
                      </span>
                    </button>
                  )}

                  {msg.file_type === "image" && msg.file_url && (
                    <img
                      src={msg.file_url}
                      alt={msg.file_name}
                      className="rounded-lg max-h-52 object-cover mb-1.5"
                    />
                  )}

                  {msg.file_type === "pdf" && msg.file_url && (
                    <a
                      href={msg.file_url}
                      target="_blank"
                      rel="noreferrer"
                      className={`block p-2 rounded-lg text-xs font-medium underline mb-1 ${
                        isMe ? "bg-indigo-700 text-white" : "bg-slate-100 text-indigo-700"
                      }`}
                    >
                      📄 {msg.file_name || "Download PDF"}
                    </a>
                  )}

                  {msg.message_text && <p className="break-words">{msg.message_text}</p>}

                  {isMe && (
                    <div className="mt-1 flex justify-end">
                      <button
                        type="button"
                        onClick={() => handleDeleteMessage(msg.id)}
                        className="text-[10px] text-indigo-200 hover:text-white underline"
                      >
                        🗑️ Delete
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        <div ref={messagesEndRef} />
      </div>

      <form
        onSubmit={handleSendMessage}
        className="bg-white border-t border-slate-200 p-2.5 flex items-center gap-2"
      >
        <label className="cursor-pointer px-2.5 py-2 bg-slate-100 hover:bg-slate-200 rounded-xl text-xs font-semibold text-slate-600">
          {uploading ? "..." : "+ File"}
          <input
            type="file"
            accept="image/*,.pdf"
            onChange={handleFileUpload}
            className="hidden"
          />
        </label>

        <input
          type="text"
          value={newMessage}
          onChange={(e) => setNewMessage(e.target.value)}
          placeholder="Type a message..."
          className="flex-1 px-3.5 py-2 bg-slate-100 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />

        <button
          type="submit"
          className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-xl"
        >
          Send
        </button>
      </form>

      {renderUserProfileModal()}
    </div>
  );
}
