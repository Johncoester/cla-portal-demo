/* One list. Delete a row when that fix is live on the targets named here.
 * A test still calls onTest('FF-016'). With the row gone, that call does not
 * expect a failure, so the post-fix assertion has to pass.
 *
 * FF-015, FF-016, and FF-017 shipped in PR 129. FF-NEW-2 shipped in PR 124.
 * MF-024 is Fill In, which is the same fix as FF-015, so it is not an invite ticket.
 */
export const KNOWN_FAILURES = [
  // Dec 8 2026, found by the Matt-queue specs (specs/mf-matt-*.spec.js). Each row is a real app problem on TEST, not a test problem.
  // Delete the row when the app is fixed. The spec then has to pass. While the row is here the run shows "expected-fail", and
  // a spec that starts passing shows "unexpected-pass", so nobody forgets to delete the row.
  // MF-126 (MF-132 was fixed the same way and its row is gone): it looks at user.role === 'Buyer Agent' / 'Listing Agent'. A real agent signs in as 'Outside user' (the
  // E2E agents too), so the Type and Closing to filters still show and there is no after-sign-in redirect and no open-tasks banner.
  { id: 'MF-126', targets: ['test'] },
  // MF-123: the Transaction Coordinator ring on the file overview still reads "0/10 steps done" (tc-overview.js hard-codes 10 and 9).
  { id: 'MF-123-ring', targets: ['test'] },
  // MF-130: the profile saves and masks the wire default, but the Commission task never asks for it (the page does not even read it).
  { id: 'MF-130', targets: ['test'] },
];

export function knownFailureActive(id, target) {
  const row = KNOWN_FAILURES.find((item) => item.id === id);
  return !!(row && row.targets.includes(target));
}
