// What both apps do with the rows of the requests table.

const money = (amount) =>
  (amount ?? 0).toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: Number.isInteger(amount ?? 0) ? 0 : 2,
  });

// A date alone is that day everywhere; one with a time is the day it was here.
function dayText(value) {
  if (!value) return "";

  return new Date(value)
    .toLocaleDateString(undefined, {
      dateStyle: "medium",
      timeZone: value.length === 10 ? "UTC" : undefined,
    })
    .replaceAll(" ", "\u00a0"); // Kept on one line.
}

const statusOf = (item) =>
  ["Approved", "Declined"].includes(item.status) ? item.status : "Pending";

function make(tag, className, text) {
  const element = document.createElement(tag);

  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

async function readAll(table) {
  const rows = [];

  // A read returns at most 1,000.
  for (let page = 1; ; page += 1) {
    const found = await table.rows({
      sort: "sbd_created_at",
      limit: 1000,
      page,
    });

    rows.push(...found);
    if (found.length < 1000) return rows;
  }
}

function upsert(items, row) {
  const at = items.findIndex((each) => each.sbd_row_id === row.sbd_row_id);

  if (at < 0) items.push(row);
  // The event for an older change can arrive after a newer answer.
  else if (row.sbd_updated_at >= items[at].sbd_updated_at) items[at] = row;
}
