import type { Application } from "../pages/Dashboard";

export default function ApplicationCard({ application }: { application: Application }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
      <p className="text-sm font-medium text-slate-900">{application.company}</p>
      {application.role && <p className="text-xs text-slate-500">{application.role}</p>}
      {application.last_email_subject && (
        <p className="mt-2 truncate text-xs text-slate-400" title={application.last_email_subject}>
          {application.last_email_subject}
        </p>
      )}
      {application.last_email_at && (
        <p className="mt-1 text-xs text-slate-400">
          {new Date(application.last_email_at).toLocaleDateString()}
        </p>
      )}
    </div>
  );
}
