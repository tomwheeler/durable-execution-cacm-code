"use strict";

const POLL_MS = 250;

const banksEl = document.getElementById("banks");
const overlay = document.getElementById("tx-overlay");
const txTitle = document.getElementById("tx-title");
const txBody = document.getElementById("tx-body");

// Map of "bank\0account" -> the <span> holding that account's balance, so we
// can update balances every tick without rebuilding the whole DOM.
const balanceCells = new Map();

let lastState = null;
let structureSig = null; // re-render structure only when banks/accounts/status change
let txSig = null; // re-render the open transaction list only when it changes
let selected = null; // { city, id } of the account whose transactions are open
let toastTimer = null;

const TYPE_LABEL = { open: "Open", deposit: "Deposit", withdraw: "Withdraw" };

// ---- small DOM helper --------------------------------------------------

function el(tag, attrs = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") node.className = v;
    else if (k === "text") node.textContent = v;
    else if (k === "dataset") Object.assign(node.dataset, v);
    else if (k.startsWith("on") && typeof v === "function") node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  }
  for (const kid of kids) {
    if (kid == null) continue;
    node.append(kid.nodeType ? kid : document.createTextNode(kid));
  }
  return node;
}

// ---- API calls ---------------------------------------------------------

async function api(method, url, body) {
  const opts = { method, headers: {} };
  if (body !== undefined) {
    opts.headers["Content-Type"] = "application/json";
    opts.body = JSON.stringify(body);
  }
  const res = await fetch(url, opts);
  let data = {};
  try { data = await res.json(); } catch (e) { /* no body */ }
  if (!res.ok) throw new Error(data.error || res.statusText);
  return data;
}

function toast(message, isError = false) {
  const t = document.getElementById("toast");
  t.textContent = message;
  t.className = "toast " + (isError ? "error" : "ok");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add("hidden"), 3200);
}

// ---- operator actions --------------------------------------------------

async function toggleApi(city, enabled) {
  try { await api("POST", `/admin/banks/${city}/api`, { enabled }); refresh(); }
  catch (e) { toast(e.message, true); }
}

async function addAccount(city, idInput, balInput) {
  const initialBalance = Number(balInput.value || "0");
  if (!Number.isSafeInteger(initialBalance) || initialBalance < 0) {
    toast("Initial balance must be a nonnegative integer number of dollars", true);
    return;
  }

  try {
    await api("POST", `/admin/banks/${city}/accounts`, {
      account_id: idInput.value.trim(),
      initial_balance: initialBalance,
    });
    idInput.value = "";
    balInput.value = "";
    refresh();
  } catch (e) {
    toast(e.message, true);
  }
}

async function adjust(city, id, direction, amountInput) {
  const amount = Number(amountInput.value);
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    toast("Amount must be a positive integer number of dollars", true);
    return;
  }

  try {
    const r = await api(
      "POST",
      `/admin/banks/${city}/accounts/${encodeURIComponent(id)}/adjust`,
      { direction, amount },
    );
    amountInput.value = "";
    toast(`Confirmation #: ${r.confirmation}`);
    refresh();
  } catch (e) {
    toast(e.message, true);
  }
}

async function deleteAccount(city, id) {
  if (!confirm(`Delete account ${id} at ${city}?`)) return;
  try {
    await api("DELETE", `/admin/banks/${city}/accounts/${encodeURIComponent(id)}`);
    if (selected && selected.city === city && selected.id === id) closeTx();
    refresh();
  } catch (e) { toast(e.message, true); }
}

// ---- structure rendering ----------------------------------------------

function structureSignature(state) {
  const obj = {};
  for (const city of Object.keys(state.banks).sort()) {
    const bank = state.banks[city];
    obj[city] = { api: bank.api_enabled, accounts: Object.keys(bank.accounts).sort() };
  }
  return JSON.stringify(obj);
}

function renderStructure(state) {
  banksEl.innerHTML = "";
  balanceCells.clear();

  const cities = Object.keys(state.banks).sort();
  if (!cities.length) {
    banksEl.append(el("p", { class: "empty", text: "No banks yet. Create one above to get started." }));
    return;
  }

  for (const city of cities) {
    const bank = state.banks[city];
    const section = el("section", { class: "bank" });

    const head = el("div", { class: "bank-head" },
      el("h2", { text: city }),
      el("span", {
        class: "pill " + (bank.api_enabled ? "on" : "off"),
        text: bank.api_enabled ? "API ON" : "API OFF",
      }),
      el("button", {
        class: "btn small " + (bank.api_enabled ? "warn" : "good"),
        text: bank.api_enabled ? "Stop API" : "Start API",
        onclick: () => toggleApi(city, !bank.api_enabled),
      }),
    );
    section.append(head);

    const idInput = el("input", { class: "inp", placeholder: "account ID" });
    const balInput = el("input", { class: "inp", type: "number", min: "0", placeholder: "initial $" });
    const form = el("form", {
      class: "add-account",
      onsubmit: (e) => { e.preventDefault(); addAccount(city, idInput, balInput); },
    }, idInput, balInput, el("button", { class: "btn primary", text: "Add Account" }));
    section.append(form);

    const tbody = el("tbody");
    const ids = Object.keys(bank.accounts).sort();
    if (!ids.length) {
      tbody.append(el("tr", {}, el("td", { class: "muted", colspan: "3", text: "No accounts yet" })));
    }
    for (const id of ids) {
      const balCell = el("span", { text: String(bank.accounts[id].balance) });
      balanceCells.set(city + "\0" + id, balCell);

      const amt = el("input", { class: "inp adj", type: "number", min: "1", placeholder: "$" });
      const row = el("tr", {},
        el("td", {}, el("a", { class: "acct-link", text: id, onclick: () => openTx(city, id) })),
        el("td", { class: "bal" }, "$", balCell),
        el("td", { class: "actions" },
          amt,
          el("button", { class: "btn good small", text: "Credit", onclick: () => adjust(city, id, "deposit", amt) }),
          el("button", { class: "btn warn small", text: "Debit", onclick: () => adjust(city, id, "withdraw", amt) }),
          el("button", { class: "btn danger small", text: "Delete", onclick: () => deleteAccount(city, id) }),
        ),
      );
      tbody.append(row);
    }

    section.append(el("table", { class: "accounts" },
      el("thead", {}, el("tr", {},
        el("th", { text: "Account" }), el("th", { text: "Balance" }), el("th", { text: "Actions" }))),
      tbody,
    ));
    banksEl.append(section);
  }
}

function updateBalances(state) {
  for (const city of Object.keys(state.banks)) {
    const accounts = state.banks[city].accounts;
    for (const id of Object.keys(accounts)) {
      const cell = balanceCells.get(city + "\0" + id);
      if (cell) cell.textContent = String(accounts[id].balance);
    }
  }
}

// ---- transactions modal ------------------------------------------------

function openTx(city, id) {
  selected = { city, id };
  txSig = null;
  overlay.classList.remove("hidden");
  renderTx();
}

function closeTx() {
  selected = null;
  overlay.classList.add("hidden");
}

function renderTx() {
  if (!selected || !lastState) return;
  const bank = lastState.banks[selected.city];
  const list = (bank && bank.transactions && bank.transactions[selected.id]) || [];
  const txs = list.slice().reverse(); // newest first

  const sig = JSON.stringify(txs);
  if (sig === txSig) return;
  txSig = sig;

  txTitle.textContent = `Transactions — ${selected.city} / ${selected.id}`;
  txBody.innerHTML = "";
  if (!txs.length) {
    txBody.append(el("tr", {}, el("td", { class: "muted", colspan: "5", text: "No transactions" })));
    return;
  }
  for (const t of txs) {
    const type = t.type;
    txBody.append(el("tr", {},
      el("td", { text: (t.timestamp || "").replace("T", " ") }),
      el("td", {}, el("span", { class: "tag " + type, text: TYPE_LABEL[type] || type })),
      el("td", { text: "$" + t.amount }),
      el("td", { text: "$" + t.balance_after }),
      el("td", { class: "mono", text: t.confirmation || "—" }),
    ));
  }
}

// ---- polling loop ------------------------------------------------------

async function refresh() {
  let state;
  try { state = await api("GET", "/state"); }
  catch (e) { return; } // transient; next tick retries
  lastState = state;

  const sig = structureSignature(state);
  if (sig !== structureSig) {
    structureSig = sig;
    renderStructure(state);
  }
  updateBalances(state);
  if (selected) renderTx();
}

// ---- wiring ------------------------------------------------------------

document.getElementById("create-bank-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const input = document.getElementById("new-bank");
  const city = input.value.trim();
  try { await api("POST", "/admin/banks", { city }); input.value = ""; refresh(); }
  catch (err) { toast(err.message, true); }
});

document.getElementById("reset-btn").addEventListener("click", async () => {
  if (!confirm("Reset all banks, accounts, and transaction history to the default values? This cannot be undone.")) return;
  try { await api("POST", "/api/reset"); closeTx(); structureSig = null; refresh(); }
  catch (e) { toast(e.message, true); }
});

document.getElementById("tx-close").addEventListener("click", closeTx);
overlay.addEventListener("click", (e) => { if (e.target === overlay) closeTx(); });

refresh();
setInterval(refresh, POLL_MS);
