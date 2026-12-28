import fs from "fs/promises";
import { dirname, resolve } from "path";
import { fileURLToPath } from "url";
import { config } from "dotenv";

config({
  path: resolve(dirname(fileURLToPath(import.meta.url)), "../.env"),
});

type SourceFile = { id: string; filename: string; content: string };
type Source = {
  id: string;
  title: string;
  description: string | null;
  imageUrl: string | null;
  darkImageUrl: string | null;
  isPrivate: boolean | null;
  from: string | null;
  files: SourceFile[];
};

// Sources live in the api's private Postgres; the api serves them at build
// time behind MOTION_BUILD_SECRET (apps/api/app/api/motion/sources).
const getCodes = async (): Promise<Source[]> => {
  const api = process.env.NEXT_PUBLIC_API_URL;
  const secret = process.env.MOTION_BUILD_SECRET;
  if (!api || !secret) throw new Error("NEXT_PUBLIC_API_URL and MOTION_BUILD_SECRET must be set");
  const res = await fetch(`${api.replace(/\/$/, "")}/api/motion/sources`, {
    headers: { authorization: `Bearer ${secret}` },
  });
  if (!res.ok) throw new Error(`GET /api/motion/sources failed: ${res.status}`);
  const { sources } = (await res.json()) as { sources: Source[] };
  return sources;
};

function slug(title: string) {
  return title.toLowerCase().replace(/\s+/g, "-");
}

function escapeForTsString(s: string) {
  return s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n");
}

getCodes().then(async (codes) => {
  console.log(codes);

  const scriptDir = dirname(fileURLToPath(import.meta.url));
  const animationsDir = resolve(scriptDir, "../animations");

  // Delete animations folder if it exists (avoid ENOENT when folder is missing)
  await fs.rm(animationsDir, { recursive: true, force: true });

  // Create folder and files for each source
  for (const source of codes) {
    if (!source.files || source.files.length === 0) continue;
    const folder = resolve(animationsDir, slug(source.title));
    await fs.mkdir(folder, { recursive: true });
    for (const file of source.files) {
      const filePath = resolve(folder, file.filename);
      await fs.writeFile(filePath, file.content);
    }
    console.log(`Created folder ${folder} for ${source.title}`);
  }

  // Build registry with all sources (single file, no trailing = ${JSON.stringify(source)})

  const entries = codes.map(
    (source) => `  "${slug(source.title)}": {
    id: "${source.id}",
    name: "${escapeForTsString(source.title)}",
    description: "${escapeForTsString(source.description ?? "")}",
    component: dynamic(
      () => import("./${slug(source.title)}/index"),
      { ssr: false, loading: () => <AnimationLoading /> }
    ),
    image: "${source.imageUrl ?? ""}",
    darkImage: "${source.darkImageUrl ?? ""}",
    isPremium: ${source.isPrivate ?? false},
    from: "${source.from ?? ""}",
  }`
  );

  const registryContent = `"use client";

import dynamic from "next/dynamic";

import { AnimationLoading } from "../components/animation-loading";

export const animations: Record<
  string,
  {
    id: string;
    name: string;
    description: string;
    component: React.ComponentType;
    image: string;
    darkImage?: string;
    isPremium?: boolean;
    from?: string;
  }
> = {
${entries.join(",\n")},
};
`;

  const registryFilePath = resolve(animationsDir, "registry.tsx");
  await fs.writeFile(registryFilePath, registryContent);

  // Build metadata.ts with name, description, image only (server-safe)
  const metadataEntries = codes
    .filter((s) => s.files && s.files.length > 0)
    .map(
      (source) =>
        `  "${slug(source.title)}": {
    name: "${escapeForTsString(source.title)}",
    description: "${escapeForTsString(source.description ?? "")}",
    image: "${source.imageUrl ?? ""}",
  }`
    );

  const metadataContent = `export const animationsMetadata: Record<
  string,
  { name: string; description: string; image: string }
> = {
${metadataEntries.join(",\n")},
};
`;

  const metadataFilePath = resolve(animationsDir, "metadata.ts");
  await fs.writeFile(metadataFilePath, metadataContent);
});
