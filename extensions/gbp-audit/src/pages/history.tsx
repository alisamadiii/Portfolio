import { useEffect, useState } from "react";
import { ClipboardList, Trash2 } from "lucide-react";

import { Card } from "../components/ds/card";
import { DataTable } from "../components/ds/data-table";
import { EmptyState } from "../components/ds/misc";
import { Badge } from "../components/ds/badge";
import { deleteAudit, listAudits, type AuditKind, type AuditRecord } from "../lib/storage";
import { PageHeader } from "./shell";

export const KIND_LABEL: Record<AuditKind, string> = {
  basic: "Basic",
  review: "Review",
  post: "Post",
  website: "Website",
  ai: "AI",
  "local-scan": "Local scan",
  rank: "Rank",
};

function title(r: AuditRecord) {
  if (r.place) return r.place.name;
  const q = (r.data as { query?: string })?.query;
  return q ? `“${q}”` : "—";
}

export function HistoryPage() {
  const [rows, setRows] = useState<AuditRecord[] | null>(null);
  const load = () => listAudits().then(setRows);
  useEffect(() => {
    load();
  }, []);
  return (
    <>
      <PageHeader title="History" text="Every audit you run is saved in this browser." />
      <Card className="overflow-hidden">
        <DataTable
          rows={rows ?? []}
          rowKey={(r) => r.id}
          rowHref={(r) => `#/${r.kind}/${r.id}`}
          columns={[
            { key: "name", header: "Business or search", cell: (r) => <span className="font-medium text-ink">{title(r)}</span> },
            { key: "kind", header: "Audit", width: "140px", cell: (r) => <Badge>{KIND_LABEL[r.kind]}</Badge> },
            { key: "at", header: "Date", width: "200px", cell: (r) => new Date(r.createdAt).toLocaleString("en-US") },
            {
              key: "del",
              header: "",
              width: "48px",
              align: "end",
              cell: (r) => (
                <button
                  type="button"
                  aria-label="Delete"
                  onClick={async (e) => {
                    e.preventDefault();
                    await deleteAudit(r.id);
                    load();
                  }}
                  className="inline-flex size-8 items-center justify-center rounded-control text-faint hover:bg-hover hover:text-danger"
                >
                  <Trash2 className="size-4" />
                </button>
              ),
            },
          ]}
          empty={
            rows && (
              <EmptyState
                icon={<ClipboardList className="size-5" />}
                title="No audits yet"
                text="Search Google Maps for a business and use the buttons under each listing."
              />
            )
          }
        />
      </Card>
    </>
  );
}
