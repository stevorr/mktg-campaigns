# mktg-campaigns

Two Stackboard apps that share one table. Plain HTML, CSS and JavaScript, with
no build step.

| Folder                    | App                                                           | Entry file             |
| ------------------------- | ------------------------------------------------------------- | ---------------------- |
| [`intake/`](intake)       | Requests a campaign, and shows past requests and their status | `intake/index.html`    |
| [`approvals/`](approvals) | Approves or declines each request                             | `approvals/index.html` |

The intake app makes the table, `campaign-requests`, with
`stackboard.create()`. The approvals app opens the same table by its ID, with
`stackboard.table()`, and new requests show up in it live. [`shared/`](shared)
holds the look, the light and dark switch, the calendar and the code both apps use.

## Setting it up

1. Push this repository and add two apps from it, one for each entry file. Have
   both follow the latest commit.
2. Open the intake app. It makes the table.
3. Open the table on the Tables page and copy its ID from the address. In the
   approvals app's settings, under Variables, add `CAMPAIGN_TABLE` with the ID as
   its value. Make it Public, and turn off "Allow app users to override".
4. Open the approvals app. It says it doesn't have access yet.
5. On the table's page, under Share, Apps, give the approvals app Can
   edit.
6. Share the approvals app only with the users who approve requests.

## Keeping decisions to the approvals app

Everyone who can use the intake app can edit the table through it, so leaving
the buttons out of the form doesn't protect a decision. On the table's page,
edit the permissions of `status`, `note` and `decided`: choose Specific users,
groups or apps, and add the approvals app.

The intake app never sets those fields. A request with no `status` is pending.

## Who is asking

The intake app shows the signed-in user and fills in their name, from
`stackboard.user`. On an external link there is no user, so it shows none.

## Who sees which requests

On its own, the intake app lists every request to everyone who can open it. To
show users only their own, go to the table's page and turn on Row-level
security for the intake app, under Share, Apps, with Own rows (Pro plan
and up). Leave it off for the approvals app, which needs them all.
