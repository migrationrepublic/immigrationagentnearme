import { handler, readJson } from "@/modules/cms/services/api";
import { getGeneralSettings, getSettingsHistory, saveGeneralSettings } from "@/modules/cms/services/settings";

/** GET /api/v1/settings/seo → { settings, history } (settings.seo_global) */
export const GET = handler("settings.seo_global", async () => ({
  settings: await getGeneralSettings(),
  history: await getSettingsHistory("general"),
}));

/**
 * PUT /api/v1/settings/seo { settings, confirm } (settings.seo_global)
 * 409 { needsConfirmation, impact } when template-driven titles would change.
 */
export const PUT = handler("settings.seo_global", async ({ req, user, meta }) => {
  const body = await readJson<{ settings?: unknown; confirm?: unknown }>(req);
  const { settings, impact } = await saveGeneralSettings(body.settings, {
    confirm: body.confirm === true,
    actor: user,
    meta,
  });
  return {
    settings,
    impact,
    message: "Settings saved. Posts with a manual SEO title or description are unchanged.",
  };
});
