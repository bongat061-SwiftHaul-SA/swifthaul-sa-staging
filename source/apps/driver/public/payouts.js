(()=> {
  const app = document.body.dataset.app;
  if (!["driver", "company"].includes(app)) return;
  const $ = id => document.getElementById(id);
  const status = $("payout-status"), list = $("payout-history"), refresh = $("payout-refresh"), form = $("payout-request-form");
  let active = false, busy = false;
  const money = cents => "R" + (Number(cents || 0) / 100).toFixed(2);
  const el = (tag, text) => { const node = document.createElement(tag); node.textContent = text; return node; };
  async function call(method, body) {
    const client = window.swiftHaulSupabase;
    if (!client) throw new Error("Secure account connection is unavailable. Reload the page.");
    const { data, error } = await client.functions.invoke("driver-payouts", { method, ...(body ? { body } : {}) });
    if (error || data?.error) throw new Error(data?.detail || data?.error || error?.message || "Payout request failed.");
    return data;
  }
  async function load() {
    if (!active || busy || document.body.dataset.guestPreview === "true") return;
    status.textContent = "Loading secure payout details…";
    if (refresh) refresh.disabled = true;
    try {
      const data = await call("GET");
      list.replaceChildren();
      if (app === "driver") {
        const balance = $("payout-balance");
        if (balance?.querySelector("strong")) balance.querySelector("strong").textContent = money(data.available_cents);
        if (form) form.hidden = Number(data.available_cents || 0) < 1000;
        if (!data.ledger?.length) list.append(el("p", "No verified earnings have been credited to your account yet. Your available balance is R0.00."));
        for (const item of data.ledger || []) {
          const row = el("article", money(item.amount_cents) + " · " + String(item.event_type).replaceAll("_", " ") + " · " + (item.description || "Ledger entry"));
          row.className = "order";
          list.append(row);
        }
        for (const payout of data.requests || []) {
          const row = el("article", money(payout.amount_cents) + " · " + payout.status + " · " + payout.bank_name + " · " + payout.account_type);
          row.className = "order";
          if (payout.paystack_transfer) {
            const transfer = payout.paystack_transfer;
            row.append(el("p", "Paystack transfer: " + transfer.status + (transfer.reference ? " · " + transfer.reference : "")));
            if (transfer.failure_message) row.append(el("p", "Transfer note: " + transfer.failure_message));
          }
          list.append(row);
        }
      }
      status.textContent = "";
    } catch (error) {
      status.textContent = error.message || "Unable to load payouts.";
    } finally {
      if (refresh) refresh.disabled = false;
    }
  }
  if (form) {
    form.addEventListener("submit", async event => {
      event.preventDefault();
      if (busy) return;
      const fields = new FormData(form);
      const amount = Math.round(Number(fields.get("amount")) * 100);
      if (!Number.isSafeInteger(amount) || amount < 1000) {
        status.textContent = "The minimum payout request is R10.00.";
        return;
      }
      busy = true;
      status.textContent = "Submitting payout request…";
      try {
        await call("POST", {
          action: "request",
          amount_cents: amount,
          bank_name: String(fields.get("bank_name") || "").trim(),
          account_holder: String(fields.get("account_holder") || "").trim(),
          account_number: String(fields.get("account_number") || "").trim(),
          account_type: fields.get("account_type"),
          branch_code: String(fields.get("branch_code") || "").trim()
        });
        form.reset();
        status.textContent = "Payout request submitted. It is awaiting Company Admin review.";
      } catch (error) {
        status.textContent = error.message || "Unable to submit payout request.";
      } finally {
        busy = false;
        await load();
      }
    });
  }
  refresh?.addEventListener("click", load);
  document.addEventListener("account-ready", () => { active = true; load(); });
  const clear = () => { active = false; list?.replaceChildren(); if (status) status.textContent = ""; };
  document.addEventListener("account-cleared", clear);
  document.addEventListener("guest-preview", () => { clear(); if (status) status.textContent = "Sign in to view payout information."; });
})();