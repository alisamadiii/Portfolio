/** The AI chat settings pages under /inbox/setup/<section>. Plain module: the server page needs the array as a value. */
export const SETUP_SECTIONS = ["knowledge", "skills", "design", "install"] as const;
export type SetupSectionId = (typeof SETUP_SECTIONS)[number];
