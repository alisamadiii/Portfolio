"use client";

import { use } from "react";
import { notFound } from "next/navigation";

import { DocumentTitle } from "@/components/document-title";
import { UpdateDetail } from "@/components/client-updates/update-detail";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function UpdatePage({ params }: { params: Promise<{ updateId: string }> }) {
  const { updateId } = use(params);
  if (!UUID.test(updateId)) notFound();

  return (
    <>
      <DocumentTitle title="Update" />
      <UpdateDetail id={updateId} />
    </>
  );
}
