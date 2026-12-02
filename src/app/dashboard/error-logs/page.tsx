import { redirect } from "next/navigation";

/** Error Logs are strictly Admin-only in Strike V2. Redirect client traffic cleanly to /dashboard. */
export default function RetiredClientErrorLogsPage() {
  redirect("/dashboard");
}
