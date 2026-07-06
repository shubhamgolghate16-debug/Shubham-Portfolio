import { useState } from "react";
import { supabase } from "../lib/supabaseClient";

export default function ScanNowButton({ onDone }: { onDone: () => void }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleClick() {
    setLoading(true);
    setError(null);
    const { error } = await supabase.functions.invoke("gmail-sync", { method: "POST" });
    setLoading(false);
    if (error) setError(error.message);
    else onDone();
  }

  return (
    <div className="flex items-center gap-2">
      <button
        onClick={handleClick}
        disabled={loading}
        className="rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-50"
      >
        {loading ? "Scanning…" : "Scan now"}
      </button>
      {error && <span className="text-sm text-red-600">{error}</span>}
    </div>
  );
}
