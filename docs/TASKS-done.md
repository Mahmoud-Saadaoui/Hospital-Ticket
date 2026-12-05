# Tasks done

Finished tasks from `docs/TASKS.md` go here, moved in the same commit that completes them. Each section keeps its original text with **Status:** `done`.

### L01: Staff cannot be assigned a specialty (specialty mode)
- **Status:** done · **Depends:** none
- **Cause:** `ClinicConfig.specialtyMode` defaults to `single`. `AdminStaffPage.jsx` hides the specialty selector and forces `specialtyIds:[]` in single mode. No page calls `useSetSpecialtyMode` (the API `PATCH /specialties/config/mode` exists). Meanwhile `specialtyService.create` allows a second active specialty while the mode stays `single`, so the state becomes inconsistent.
- **Decision:** derive the mode **automatically**. The clinic is in `multi` mode as soon as more than one specialty is active, and `single` otherwise. There is no manual switch and no inconsistent state. `ClinicConfig.specialtyMode` is kept as a computed cache, updated in the same transaction as specialty create, activate, and deactivate.
- **Files:** `backend/services/specialtyService.js`, `backend/controller/specialtyController.js`, `backend/routes/specialtyRoutes.js` (remove `PATCH /config/mode`), `backend/tests/task11.test.js`, `frontend/src/api/specialtiesApi.js`, `hooks/useSpecialties.js` (remove `useSetSpecialtyMode`), `pages/admin/AdminStaffPage.jsx`, locales.
- **Acceptance:** Creating or activating a second specialty switches to `multi`, and deactivating back to one switches to `single`. The staff form then shows the specialty multi-select (checkbox list, not a native `<select multiple>`). Creating staff in `multi` mode without a specialty returns `SCOPE_REQUIRED`. A test covers the transitions.

### L02: Missing translation keys and an i18n parity test
- **Status:** done · **Depends:** none
- **Cause:** `header.admin` (`AdminLayout.jsx:23`) and `staff.resetPassword` (`AdminStaffPage.jsx:188`) do not exist (nor does `staff.newPassword`, `AdminStaffPage.jsx:70`, found by the new test) in any locale, so the raw key is shown and the sidebar title overflows.
- **Files:** `frontend/src/locales/{fr,en,ar}.json`, new `frontend/src/test/i18nParity.test.js` (moved forward from T46).
- **Acceptance:** Both keys exist in the 3 locales. A test scans `src/**/*.jsx` for `t("…")` literal keys and fails if any is missing in fr, en, or ar, or if the locale key sets differ.
