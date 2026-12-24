# Mailcoach list cleaner

A small private web page (Netlify) that connects to your Mailcoach, lets you pick **any** list, checks every address (format, duplicates, typos, role and disposable addresses, and mailbox existence through Reacher) 

It never sends email, unsubscribes or deletes anyone. The only thing it writes to Mailcoach is tags.

## What you need
1. **Mailcoach API token** (Mailcoach → your profile/settings → API tokens) and the API URL, e.g. `https://yourname.mailcoach.app/api` (self-hosted: `https://your-domain/api`).
2. **A Reacher server** (see below). Optional: without it the page still does the local checks.
3. A Netlify account.

## Without Reacher
If `REACHER_URL` isn't set, the page notices, switches the mailbox check off and uses only the local checks, so addresses are marked ready right away. You can also tick "Skip the mailbox check" when Reacher is set up.

## Reacher: it can't run on Netlify
Netlify blocks outbound port 25, which mailbox checks need. Run Reacher on a small server where port 25 is open:

    docker run -d -p 8080:8080 --restart unless-stopped reacherhq/backend:latest

Put it behind HTTPS (Caddy or nginx) and protect it, for example with a secret header. Many big hosts (AWS, Google Cloud, DigitalOcean) block port 25 by default. Ask them to open it or choose a host that allows it. Your Reacher address looks like `https://reacher.yourdomain.com/v0/check_email`.

## Deploy
Push this folder to a GitHub repo, then in Netlify choose **Add new site → Import from Git**. (Or use the Netlify CLI: `netlify deploy --prod`.) No build command is needed.

In **Site configuration → Environment variables** add:

| Name | Value |
|---|---|
| `APP_PASSWORD` | a long password only you know (the page asks for it) |
| `MAILCOACH_API_URL` | e.g. `https://yourname.mailcoach.app/api` |
| `MAILCOACH_TOKEN` | your Mailcoach API token |
| `REACHER_URL` | e.g. `https://reacher.yourdomain.com/v0/check_email` |
| `REACHER_HEADERS_JSON` | optional, e.g. `{"x-reacher-secret":"..."}` if you protect Reacher with a header |

Redeploy after saving the variables. The token and password never reach the browser.

## Use it
1. Open the site, sign in, choose a list, **Load subscribers**. Only people currently subscribed are loaded.
2. **Check with Reacher.** It takes about 1 to 3 seconds per address per parallel lane. It can be paused and continued, and progress survives a page refresh in the same tab.
3. Choose what counts as ready:
   - *unknown*: included by default. Gmail, Microsoft and others hide whether a mailbox exists.
   - *risky*, *role addresses*: left out by default, for you to review.
4. Download the review list if you want to look at the doubtful ones.
5. **Add tags in Mailcoach.** Each contact gets tags that show the result:
   - `hygiene-ok`, `hygiene-risky`, `hygiene-unknown` or `hygiene-invalid` (the mailbox result, or `hygiene-ok` if only the local checks were run),
   - `hygiene-review` for contacts that need a decision (typo, role address, risky, unknown) and `hygiene-exclude` for contacts that should not be mailed (invalid, duplicate, disposable),
   - `verified-YYYY-MM`, the month of the mailbox check.
6. How and when you send is up to you. In Mailcoach, use a segment on these tags, for example everyone without `hygiene-exclude` and `hygiene-review`.

## Starting from a CSV file
Choose **A CSV file from my computer** in step 1, pick the Mailcoach list to add to, and select the file. The page then shows every column with a few sample values and how many different values it holds. For each column you choose:
- **Email**, **First name**, **Last name**: used for the import. The page guesses these from the headers, and you can change them.
- **Tag from values**: each value in that column becomes a tag on the person. Tags start with the column name by default (a "City" column gives `City:Athens`), which you can switch off. A cell with several values separated by `;` or `|` gives several tags.
- **Ignore**: not imported. All other columns start as Ignore, so nothing like phone numbers becomes a tag by accident.

Pressing **Confirm columns** shows a preview of the first 10 rows with the column names and roles on top, and the tags each row will get. Nothing is checked or added until you press **Looks right, continue**. The page then:
1. skips anyone already in that list in any status, **including people who unsubscribed**, and anyone on Mailcoach's suppression list,
2. runs the same checks (format, duplicates, typos, disposable, role, Reacher),
3. after you confirm in a last dialog, adds only the good addresses to the list, each with the result tags (`hygiene-ok`, `verified-YYYY-MM`) plus the tags from your columns.

Nobody is ever re-subscribed: the page checks first, and the add call also asks Mailcoach to refuse existing subscribers. Review and excluded addresses are not added (download them as CSV). People added by this page are always added as Subscribed, with no confirmation email, even if the list uses double opt-in. Only add people who agreed to receive your emails. If a run is interrupted, run it again: addresses already added are skipped.

## Deciding on the doubtful addresses
Everything that needs a decision is listed in **Needs your decision**, all of it, not just the first rows. You can filter by reason (for example "role address"), search by part of an email, and then:
- tick rows one by one (or click a row), tick **Select all** for everything shown, or press **Clear**; then pick **Include**, **Exclude**, **Undo my choice** or **Use suggested fix** from the “For the selected” list and press **Apply**,
- press **Use suggested fix** to correct a typo such as `gmial.com` (only for CSV uploads; the corrected address is then included, and is still checked against the list and the suppression list),
- press **Undo my choice** to go back.
Addresses with a hard problem (invalid format, duplicate, already in the list, suppressed, mailbox not found) can't be included. Undecided addresses are left out.

## Running it again later
- Each checked contact gets `verified-YYYY-MM` plus one result tag: `hygiene-ok`, `hygiene-risky`, `hygiene-unknown` or `hygiene-invalid`.
- Next time, contacts checked within the window you choose (default 3 months) are skipped and their earlier result is reused, so only new or old contacts are checked.
- A new result replaces the old `hygiene-*` tag. Other tags are never removed.
- In Mailcoach you can target campaigns with a segment that excludes `hygiene-invalid`.

## Blocking not-found addresses
The **Block not-found addresses…** button adds only addresses whose mailbox Reacher says does not exist to Mailcoach's suppression list. Typo candidates, risky, unknown and badly formatted ones are never included. It asks you to confirm first. Manual suppressions can be removed in Mailcoach under Suppressions.

## Safety notes
- Possible typos (e.g. `gmial.com`) are never changed automatically. They go to review with the suggested fix.
- Pick a fresh tag name for each run. The page warns you if the same name is already on contacts.
- This holds personal data only in your browser tab while you work. Nothing is stored on Netlify. Don't leave the site public with a weak password. Consider also turning on Netlify's own site protection.
- When you're done, delete the Mailcoach token or the whole site.
- Make sure the Mailcoach campaign mailer uses a Postmark **Broadcast** stream, not the transactional one.

## Tests
`node tests/test.mjs` (Node 20) checks the cleanup rules and the server functions against fake Mailcoach and Reacher servers. `python3 tests/e2e.py` (needs Playwright and Chrome) drives the real page through the whole flow.


## Dead domains
When two addresses at the same domain both come back with “domain cannot receive mail”, the page stops checking the rest of that domain and marks them “mailbox not found”, with the reason shown in **Needs your decision**. This saves time and spares the mail servers. Two confirmations are required so that one DNS hiccup can’t condemn a whole domain.

## Speed settings (step 2)
- **Parallel checks:** how many addresses are checked at the same time (1 to 30). 8 is the default. If many results turn into “unknown”, go back to 5, because mail servers may slow down a sender that asks too much at once.
- **Give up on a slow check after:** 10, 15 or 25 seconds (15 is the default). A slow mail server is then marked “unknown” and the page moves on. Reacher itself cannot be told a timeout per check; its own limit (`RCH__SMTP_TIMEOUT`) is a setting on the server.
- **Yahoo:** there is no setting for it. Yahoo does not reveal whether a mailbox exists, so its addresses always come back “unknown” (tested with the default, SMTP and API methods on a real Reacher server: all the same). They are included when “Include unknown” is ticked.
- **Catch-all domains:** every address is checked, and nobody is dropped because of another address on the same domain. Reacher reports when a server accepts every address; such addresses cannot be confirmed, so they are treated like “unknown” (included when “Include unknown” is ticked). The page lists the catch-all domains it found under the statistics.
- **Always on, no setting:** the Gravatar lookup is switched off (not needed), the checks are spread across different domains instead of going through the file in order.
- While it runs, the page shows the speed (checks per minute) and a rough time left. Under the statistics it lists your most common domains, which tells you how much the domain shortcuts can save.

How long it takes is roughly: number of addresses × average seconds per check ÷ parallel checks. For example, 2,000 addresses at 5 seconds each with 8 in parallel is about 21 minutes. Read the real speed from the page after the first minute.

## Domain rules (step 3)
Under the Result options there are two boxes, one domain per line: **Always include these domains** and **Always exclude these domains**. Use them when you know a company or provider. Rules win over what the page learned, but never over your own choice for a single address (that always wins), and a mailbox that was found not to exist is never included. Excluded addresses show the reason “excluded by your domain rule” in **Needs your decision**.

The wording next to each option on the page (Include “unknown”, Include “risky”, company addresses, confirmation email, and “Don’t check mailboxes”) explains what the option does and what we recommend, so people can decide without reading this file.

## Checks that get no answer
If a check times out or the Reacher server cannot be reached, the address is **not** counted as checked. It shows under “no answer, will be retried”, it counts as “not checked yet” in the result, and no “verified” tag is written for it in Mailcoach. Press **Check with Reacher** again and only those addresses are tried once more. The reason shown for such an address says what happened, for example “timed out” or “could not reach Reacher (ETIMEDOUT)”.

## Skipping domains in the mailbox check
In step 2, the box **Don’t mailbox-check these domains** takes one domain per line. Their addresses are not sent to Reacher and are marked “unknown” (included when “Include unknown” is ticked). They get the tag `hygiene-unknown` but no “verified” tag, because they were not verified. Use it for providers that never give a real answer, such as Yahoo and Hotmail, or for a provider that is slowing your Reacher server down, such as Gmail when it starts to throttle the server.

## Safety stop
If 6 checks in a row get no answer, the page stops by itself and says that Reacher seems stuck. Nothing is lost. On the server run `docker restart reacher`, then press **Check with Reacher** again and only the addresses without an answer are retried. Reacher can also be started with its own time limit for slow mail servers, so that it does not keep working on checks the page has already given up on: add `-e RCH__SMTP_TIMEOUT=10` to the `docker run` command that starts it.

## Confirm unconfirmed people

Some Mailcoach lists keep new people as "Unconfirmed", and campaigns only go to "Subscribed" people. The "Confirm unconfirmed people" box (shown after sign-in, for the list chosen in step 1) counts them and confirms them. Try "Confirm just 1 first (test)", check that person in Mailcoach, then confirm the rest. Anyone who has unsubscribed is never touched: the server re-checks each person's status just before confirming.

## Unsubscribe people on the suppression list

Mailcoach adds addresses that hard bounce to its suppression list and never sends to them, but they still show as "Subscribed". The "Unsubscribe people on the suppression list" box finds the Subscribed people in the chosen list who are on the suppression list, shows a count and examples, and (after you confirm) marks them "Unsubscribed". Nobody is deleted and the suppression list is not changed.
