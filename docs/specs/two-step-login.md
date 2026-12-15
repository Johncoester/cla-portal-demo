# Two-step login with Google Authenticator (MFA-1)

Asked by John Coester, Dec 14 2026. He was worried about hacking, and Claude found the portal had no second step at sign-in. John
chose Google Authenticator ("Let's use Google").

## How it should work

### Staff (anyone who is not a buyer, seller or agent)

- **Turning it on:** Profile Setting > Two-step login > **Turn on two-step login**.
  1. Install Google Authenticator (links for iPhone and Android are on the screen).
  2. Tap **+**, then **Scan a QR code**, and scan the code on the screen. Or type the key shown, if scanning doesn't work.
  3. Enter the 6-digit code the app shows.
- **Signing in afterwards:** every sign-in asks for the current code after the password. Codes change every 30 seconds; the one from the
  last 30 seconds still works.
- **Once an admin requires it:** a staff member who has not set it up is taken to the set-up screen at their next sign-in. They can do
  nothing else until it is done. The database also refuses them until they enter the code, so skipping the screen doesn't help.
- **Turning it off:** staff can turn it off themselves only while it is not required.
- **Lost or replaced phone:** an admin resets it, and the person sets it up again at their next sign-in.

### Buyers, sellers and agents

- Buyers, sellers and agents are never made to use it.
- Buyers and sellers can turn it on for themselves under Profile Setting. The agent profile page doesn't offer it yet.

### Admins (Admin > Two-Step Login)

- A list of every active staff member: whether they have set it up, since when, and their last reset.
- **Reset (lost phone)** asks for a reason and removes that person's authenticator.
- **Require two-step login for all CLA staff** starts off.
- Whatever the switch says, anyone who turned two-step login on for themselves (staff or client) is refused by the database until they enter the code. A stolen password alone reads nothing.
- Password reset: someone with two-step on who opens the reset email link enters their code first, then chooses the new password (Supabase refuses a new password before the code).
  - It can only be turned on from a sign-in that passed the code check, so an admin cannot lock themselves out.
  - The page shows how many staff still need to set it up.
- Every switch change and every reset is kept in a record that cannot be changed or deleted (`private.mfa_audit`).

## Database (supabase/migrations/20261214170000_staff_two_step_login.sql)

- `private.mfa_policy`: one row holding the switch, `staff_required`.
- `private.mfa_audit`: the permanent record of switch changes and resets.
- `private.effective_uid()` keeps its exact body and adds one check: when the switch is on, a staff sign-in that has not passed the code
  check (the sign-in token's `aal` is not `aal2`) returns nobody.
  - Every row rule and every function that checks who is calling goes through this one function, so all of them refuse such a person.
  - A person can still read their own profile, and Supabase Auth's own set-up and code screens still work.
- New functions:
  - `public.mfa_status()`: used by the sign-in screen. It uses the login itself, not `effective_uid()`.
  - `public.mfa_staff_list()`, `public.mfa_reset(profile, reason)`, `public.mfa_set_staff_required(on)`: admins only.
- The rollback puts `effective_uid()` back exactly and removes the switch, the record and the functions. Authenticators people set up stay
  in Supabase Auth.

## Browser

- `js/data/two-step.js`: the gate rule, wording, links, and authenticator-code math. The demo data and tests use the code math; the live
  site never checks codes in the browser.
- `js/data/supabase-two-step.js`: Supabase Auth's authenticator-app login (enroll, challenge and verify, unenroll) plus the `mfa_*`
  functions. "Is it required for me?" is cached for 10 minutes per browser tab.
- `js/data/mock-part-two-step.js`: the demo data version. There is no QR picture there; the key is typed into the app.
- `js/pages/two-step.js`: the sign-in code and set-up screen, the Profile card, and Admin > Two-Step Login.
- `js/app.js`: before any page is drawn, the gate decides whether the person must enter a code or set it up first.

## Not in this version

- **Backup codes.** A lost phone goes through an admin reset.
- **Text-message or email codes.** Authenticator app only.
- **"Remember this computer for 30 days".** Not included.
- **A two-step option on the agent profile page.**
