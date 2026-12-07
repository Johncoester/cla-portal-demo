/* Helpers for the seed file's Commission information task (MD-26-99001 / E2E-ROLE-FILE). No network. */

/* fillAssignedTasks used to stamp Brokerage with E2E + the last 6 of runId(). */
export const E2E_BROKERAGE_RE = /^E2E[0-9a-z]{6}$/i;
export function isE2EBrokerageToken(v) {
  return E2E_BROKERAGE_RE.test(String(v == null ? '' : v).trim());
}

/* True when the open assigned form is Commission information (template commissions, or a Brokerage field).
 * fillAssignedTasks must not stamp or save that form: it is a shared seed-file task, and an E2E token in Brokerage is a leftover. */
export function isCommissionAssignedForm({ viewText = '', hasBrokerageField = false } = {}) {
  return /template commissions\b/.test(viewText || '') || !!hasBrokerageField;
}

/* fillAssignedTasks skips Commission information (and lender_info). A save is required only when another form was there to fill.
 * If the only Fill in left is Commission information, the walkthrough should pass, not fail. */
export function assignedTasksSaveOk({ saved = false, sawOtherForm = false } = {}) {
  return !!saved || !sawOtherForm;
}

