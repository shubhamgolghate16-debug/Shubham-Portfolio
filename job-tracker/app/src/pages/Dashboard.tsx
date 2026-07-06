import { useCallback, useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../lib/supabaseClient";
import Board from "../components/Board";
import ConnectGmailButton from "../components/ConnectGmailButton";
import ScanNowButton from "../components/ScanNowButton";

export type ApplicationStatus =
  | "applied"
  | "oa_assessment"
  | "interview"
  | "offer"
  | "rejected"
  | "ghosted";

export interface Application {
  id: string;
  company: string;
  role: string | null;
  status: ApplicationStatus;
  last_email_subject: string | null;
  last_email_at: string | null;
}

function gmailBannerFromQuery(): { kind: "connected" | "error"; message?: string } | null {
  const params = new URLSearchParams(window.location.search);
  const gmail = params.get("gmail");
  if (gmail === "connected" || gmail === "error") {
    return { kind: gmail, message: params.get("message") ?? undefined };
  }
  return null;
}

export default function Dashboard({ session }: { session: Session }) {
  const [applications, setApplications] = useState<Application[]>([]);
  const [loading, setLoading] = useState(true);
  const [banner] = useState(gmailBannerFromQuery());

  const loadApplications = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("applications")
      .select("id, company, role, status, last_email_subject, last_email_at")
      .order("last_email_at", { ascending: false });
    if (!error && data) setApplications(data as Application[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadApplications();
  }, [loadApplications]);

  return (
    <div className="min-h-screen bg-slate-50 px-6 py-8">
      <div className="mx-auto max-w-7xl">
        <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-slate-900">Job Application Tracker</h1>
            <p className="text-sm text-slate-500">Signed in as {session.user.email}</p>
          </div>
          <div className="flex items-center gap-2">
            <ConnectGmailButton />
            <ScanNowButton onDone={loadApplications} />
            <button
              onClick={() => supabase.auth.signOut()}
              className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-600 hover:bg-slate-50"
            >
              Sign out
            </button>
          </div>
        </header>

        {banner && (
          <div
            className={`mb-4 rounded-md p-3 text-sm ${
              banner.kind === "connected"
                ? "bg-emerald-50 text-emerald-700"
                : "bg-red-50 text-red-700"
            }`}
          >
            {banner.kind === "connected"
              ? "Gmail connected. The daily scan will pick up new emails automatically."
              : `Failed to connect Gmail (${banner.message ?? "unknown error"}).`}
          </div>
        )}

        {loading ? (
          <p className="text-sm text-slate-500">Loading applications…</p>
        ) : (
          <Board applications={applications} />
        )}
      </div>
    </div>
  );
}
