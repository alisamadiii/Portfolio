// Pure part of GA provisioning (tested): what a project still needs.

export type GaRow = {
  gaPropertyId: string | null;
  gaMeasurementId: string | null;
  websiteUrl: string | null;
};

/** The site's hostname without www, or null when the URL doesn't parse. */
export const siteHost = (websiteUrl: string) => {
  try {
    return new URL(websiteUrl).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
};

/** A property when there is none; a web stream once there is a property and a usable URL. */
export const gaProvisionSteps = (row: GaRow) => {
  const createProperty = !row.gaPropertyId;
  const hasUrl = !!row.websiteUrl && !!siteHost(row.websiteUrl);
  return { createProperty, createStream: !row.gaMeasurementId && hasUrl };
};
