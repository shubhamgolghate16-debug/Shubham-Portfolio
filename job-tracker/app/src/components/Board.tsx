import type { Application, ApplicationStatus } from "../pages/Dashboard";
import ApplicationCard from "./ApplicationCard";

const COLUMNS: { status: ApplicationStatus; label: string }[] = [
  { status: "applied", label: "Applied" },
  { status: "oa_assessment", label: "Assessment" },
  { status: "interview", label: "Interview" },
  { status: "offer", label: "Offer" },
  { status: "rejected", label: "Rejected" },
  { status: "ghosted", label: "Ghosted" },
];

export default function Board({ applications }: { applications: Application[] }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
      {COLUMNS.map((col) => {
        const items = applications.filter((a) => a.status === col.status);
        return (
          <div key={col.status} className="rounded-xl bg-slate-100 p-3">
            <h2 className="mb-3 text-sm font-semibold text-slate-600">
              {col.label} <span className="text-slate-400">({items.length})</span>
            </h2>
            <div className="space-y-2">
              {items.map((app) => (
                <ApplicationCard key={app.id} application={app} />
              ))}
              {items.length === 0 && <p className="text-xs text-slate-400">Nothing here yet.</p>}
            </div>
          </div>
        );
      })}
    </div>
  );
}
