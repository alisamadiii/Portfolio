import "../styles/app.css";

import { useEffect, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { Loader2 } from "lucide-react";

import { Card } from "../components/ds/card";
import { EmptyState } from "../components/ds/misc";
import { getAudit, watchAudit, type AuditRecord } from "../lib/storage";
import { AiReport } from "./ai";
import { BasicAudit } from "./basic";
import { CategoriesPage } from "./categories";
import { HistoryPage } from "./history";
import { LocalScanReport } from "./local-scan";
import { PostReport } from "./post";
import { RankReport } from "./rank";
import { ReviewReport } from "./review";
import { SettingsPage } from "./settings";
import { WebsiteAudit } from "./website";
import { useRoute } from "./router";
import { Shell } from "./shell";

type ReportProps = { rec: AuditRecord };
const REPORTS: Record<string, (p: ReportProps) => ReactNode> = {
  basic: BasicAudit,
  "local-scan": LocalScanReport,
  website: WebsiteAudit,
  rank: RankReport,
  ai: AiReport,
  review: ReviewReport,
  post: PostReport,
};

function Report({ id, kind }: { id: string; kind: string }) {
  const [rec, setRec] = useState<AuditRecord | null | undefined>(undefined);
  useEffect(() => {
    getAudit(id).then(setRec);
    return watchAudit(id, setRec);
  }, [id]);
  useEffect(() => {
    if (rec?.place) document.title = `${rec.place.name} · ${kind}`;
  }, [rec, kind]);
  if (rec === undefined)
    return (
      <div className="flex justify-center py-24 text-dim">
        <Loader2 className="size-5 animate-spin" />
      </div>
    );
  const View = REPORTS[kind];
  if (!rec || !View)
    return (
      <Card>
        <EmptyState icon={<Loader2 className="size-5" />} title="Audit not found" text="It may have been deleted from History." />
      </Card>
    );
  return <View rec={rec} />;
}

function App() {
  const { path, query } = useRoute();
  const [first, second] = path;
  let page: ReactNode;
  if (first === "categories") page = <CategoriesPage initial={query.get("q") ?? ""} />;
  else if (first === "settings") page = <SettingsPage />;
  else if (first && second) page = <Report key={second} kind={first} id={second} />;
  else page = <HistoryPage />;
  return <Shell>{page}</Shell>;
}

createRoot(document.getElementById("root")!).render(<App />);
