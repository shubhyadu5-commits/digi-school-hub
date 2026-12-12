// @ts-nocheck
import React, { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "../lib/supabase";

export default function ShareTarget() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const title = searchParams.get("title") || "";
  const text = searchParams.get("text") || "";
  const url = searchParams.get("url") || "";
  const combinedMessage = [title, text, url].filter(Boolean).join("\n").trim();

  const [messageText, setMessageText] = useState(combinedMessage);
  const [groups, setGroups] = useState([]);
  const [userSession, setUserSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sendingTo, setSendingTo] = useState<string | null>(null);
  const [sentGroupIds, setSentGroupIds] = useState<string[]>([]);

  useEffect(() => {
    const loadUserAndGroups = async () => {
      // Find saved group user session from localStorage
      let foundUser = null;
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith("college_groups_user_")) {
          try {
            foundUser = JSON.parse(localStorage.getItem(key) || "null");
            if (foundUser) break;
          } catch {}
        }
      }

      if (!foundUser) {
        setLoading(false);
        return;
      }

      setUserSession(foundUser);

      // Fetch all groups this user has joined
      const { data: memberships } = await supabase
        .from("group_members")
        .select("group_id")
        .eq("user_id", foundUser.id);

      const groupIds = (memberships || []).map((m) => m.group_id);
      if (groupIds.length > 0) {
        const { data: groupList } = await supabase
          .from("college_groups")
          .select("*")
          .in("id", groupIds)
          .order("created_at", { ascending: false });
        setGroups(groupList || []);
      }

      setLoading(false);
    };

    loadUserAndGroups();
  }, []);

  const handleSendToGroup = async (group) => {
    if (!messageText.trim() || !userSession) return;
    setSendingTo(group.id);

    const { error } = await supabase.from("group_messages").insert({
      group_id: group.id,
      sender_id: userSession.id,
      sender_name: userSession.name,
      sender_role: userSession.role,
      message_text: messageText.trim(),
      is_system_message: false,
    });

    setSendingTo(null);
    if (error) {
      alert("Share error: " + error.message);
    } else {
      setSentGroupIds((prev) => [...prev, group.id]);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm font-bold text-indigo-900">
        Loading your Digi Saraswati groups...
      </div>
    );
  }

  if (!userSession) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="bg-white max-w-sm w-full p-6 rounded-2xl shadow-lg text-center border border-slate-200">
          <h2 className="text-lg font-bold text-slate-900">Login Required</h2>
          <p className="text-xs text-slate-500 mt-2 mb-5">
            Pehle apne college ke <strong>College Groups</strong> mein ek baar login kar lein, phir seedha share kar sakenge.
          </p>
          <button
            onClick={() => navigate("/onboarding")}
            className="w-full py-2.5 bg-indigo-600 text-white text-sm font-bold rounded-xl"
          >
            Go to Digi Saraswati
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 max-w-md mx-auto border-x border-slate-200 flex flex-col">
      <header className="bg-slate-900 text-white px-4 py-4 flex items-center justify-between sticky top-0 z-10">
        <div>
          <h1 className="font-bold text-base">Share to Digi Saraswati</h1>
          <p className="text-xs text-slate-300">Select group to send</p>
        </div>
        <button
          onClick={() => navigate("/onboarding")}
          className="text-xs bg-slate-800 px-3 py-1.5 rounded-lg"
        >
          Done
        </button>
      </header>

      {/* Shared Content Preview (Editable) */}
      <div className="p-4 bg-white border-b border-slate-200">
        <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1.5">
          Shared Message / Link
        </label>
        <textarea
          rows={3}
          value={messageText}
          onChange={(e) => setMessageText(e.target.value)}
          placeholder="Message likhein..."
          className="w-full p-3 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:border-indigo-600"
        />
      </div>

      {/* All Joined Groups List */}
      <div className="flex-1 bg-white divide-y divide-slate-200">
        {groups.length === 0 ? (
          <p className="text-center text-sm text-slate-400 py-12 px-4">
            Aapne abhi koi group join nahi kiya hai.
          </p>
        ) : (
          groups.map((grp) => {
            const isSent = sentGroupIds.includes(grp.id);
            const isSending = sendingTo === grp.id;

            return (
              <div
                key={grp.id}
                onClick={() => !isSent && !isSending && handleSendToGroup(grp)}
                className="flex items-center justify-between px-4 py-3.5 hover:bg-slate-50 cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-full bg-indigo-100 text-indigo-700 font-bold flex items-center justify-center shrink-0">
                    {grp.name.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-semibold text-sm text-slate-900 truncate">{grp.name}</h3>
                    <p className="text-xs text-slate-500 truncate">
                      {grp.description || "Campus Group"}
                    </p>
                  </div>
                </div>

                <button
                  disabled={isSent || isSending}
                  className={`px-4 py-1.5 text-xs font-bold rounded-full shrink-0 transition ${
                    isSent
                      ? "bg-emerald-100 text-emerald-700"
                      : "bg-indigo-600 hover:bg-indigo-700 text-white"
                  }`}
                >
                  {isSent ? "✓ Sent" : isSending ? "..." : "Send →"}
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
