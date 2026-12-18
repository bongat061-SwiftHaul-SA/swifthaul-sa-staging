(()=> {
  const app = document.body.dataset.app;
  if (!["driver", "company"].includes(app)) return;
  const $ = id => document.getElementById(id);
  const status = $("payout-status"), list = $("payout-history"), refresh = $("payout-refresh"), form = $("payout-request-form");
  let active = false, busy = false;
  const money = cents => "R" + (Number(cents || 0) / 100).toFixed(2);
  const el = (tag, text) => { const node = document.createElement(tag); node.textContent = text; return node; };
  const button = (label, fn) => { const node = el("button", label); node.type = "button"; node.addEventListener("click", () => fn(node)); return node; };
  async function call(method, body) {
    const client = window.swiftHaulSupabase;
    if (!client) throw new Error("Secure account connection is unavailable. Reload the page.");
    const { data, error } = await client.functions.invoke("driver-payouts", { method, ...(body ? { body } : {}) });
    if (error || data?.error) throw new Error(data?.detail || data?.error || error?.message || "Payout request failed.");
    return data;
  }
  async function verifyPaystackTransfer(request, actionButton) {
    if (busy) return;
    busy = true;
    if (actionButton) actionButton.disabled = true;
    status.textContent = "Checking the transfer directly with Paystack…";
    try {
      const client = window.swiftHaulSupabase;
      const { data, error } = await client.functions.invoke("paystack-driver-payout", { method: "POST", body: { request_id: request.id, action: "verify" } });
      if (error || data?.error) throw new Error(data?.detail || data?.error || error?.message || "Paystack status could not be checked.");
      status.textContent = data.reconciled
        ? "Paystack confirmed " + data.status + " · " + data.reference + ". The payout record has been reconciled."
        : "Paystack status: " + String(data.provider_status || data.status || "still processing") + " · " + String(data.detail || "No payout state was changed. Check again later.");
    } catch (error) {
      status.textContent = error.message || "Paystack status could not be checked. Do not initiate another transfer.";
    } finally {
      busy = false;
      await load();
    }
  }
  async function paystackTransfer(request, actionButton) {
    if (busy) return;
    busy = true;
    if (actionButton) actionButton.disabled = true;
    status.textContent = "Submitting a Paystack test-mode transfer request…";
    try {
      const client = window.swiftHaulSupabase;
      const { data, error } = await client.functions.invoke("paystack-driver-payout", { method: "POST", body: { request_id: request.id } });
      if (error || data?.error) throw new Error(data?.detail || data?.error || error?.message || "Paystack transfer could not be submitted.");
      status.textContent = "Paystack test transfer " + String(data.status || "submitted") + " · " + String(data.reference || "reference pending") + ". Refresh for the verified result.";
    } catch (error) {
      status.textContent = error.message || "Paystack test transfer could not be submitted.";
    } finally {
      busy = false;
      await load();
    }
  }
  function renderDriver(data) {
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
  function renderCompany(data) {
    if (!data.requests?.length) {
      list.append(el("p", "There are no driver payout requests yet."));
      return;
    }
    for (const payout of data.requests) {
      const card = el("article", "");
      card.className = "order";
      card.append(el("h3", money(payout.amount_cents) + " · " + payout.status));
      card.append(el("p", "Driver: " + payout.driver_user_id));
      card.append(el("p", payout.bank_name + " · " + payout.account_holder + " · " + payout.account_type));
      card.append(el("p", "Account: " + (payout.account_number_masked || "••••") + (payout.branch_code ? " · Branch " + payout.branch_code : "")));
      card.append(el("p", "Requested " + new Date(payout.created_at).toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg" })));
      const transfer = payout.paystack_transfer;
      if (transfer) {
        card.append(el("p", "Paystack transfer: " + transfer.status + (transfer.reference ? " · " + transfer.reference : "")));
        if (transfer.failure_message) card.append(el("p", "Paystack response: " + transfer.failure_message));
      }
      if (payout.status === "pending") {
        card.append(button("Approve request", () => review(payout.id, "approve")));
        card.append(button("Reject and release funds", () => review(payout.id, "reject")));
      } else if (payout.status === "approved") {
        if (transfer && ["initiating", "pending"].includes(transfer.status)) {
          card.append(el("p", "Transfer is processing or awaiting confirmation. Do not start a second payment."));
          card.append(button("Check Paystack status", actionButton => verifyPaystackTransfer(payout, actionButton)));
        } else if (transfer?.status === "success") {
          card.append(el("p", "Paystack reports success. Waiting for the signed webhook to confirm and close this payout request."));
        } else {
          const retry = transfer && ["failed", "reversed"].includes(transfer.status);
          card.append(button(retry ? "Retry Paystack test transfer" : "Initiate Paystack test transfer", actionButton => paystackTransfer(payout, actionButton)));
          const reference = document.createElement("input");
          reference.placeholder = "Actual manual EFT reference";
          reference.maxLength = 120;
          reference.setAttribute("aria-label", "Actual manual EFT reference");
          card.append(reference, button("Mark paid manually", () => {
            if (!reference.value.trim()) {
              status.textContent = "Enter the actual bank reference only after the EFT has cleared.";
              reference.focus();
              return;
            }
            review(payout.id, "paid", reference.value.trim());
          }));
        }
      } else if (payout.status === "paid") {
        card.append(el("p", "Payment completed" + (payout.admin_reference ? " · Reference " + payout.admin_reference : "") + (payout.paid_at ? " · " + new Date(payout.paid_at).toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg" }) : "")));
      } else if (payout.status === "rejected") {
        card.append(el("p", "Request rejected. The reserved earnings have been returned to the driver's available balance."));
      }
      list.append(card);
    }
  }
  async function load() {
    if (!active || busy || document.body.dataset.guestPreview === "true") return;
    status.textContent = "Loading secure payout details…";
    if (refresh) refresh.disabled = true;
    try {
      const data = await call("GET");
      list.replaceChildren();
      if (app === "driver") renderDriver(data);
      else renderCompany(data);
      status.textContent = "";
    } catch (error) {
      status.textContent = error.message || "Unable to load payouts.";
    } finally {
      if (refresh) refresh.disabled = false;
    }
  }
  async function review(id, action, reference) {
    if (busy) return;
    busy = true;
    status.textContent = "Saving payout review…";
    try {
      await call("POST", { request_id: id, action, reference });
      status.textContent = "Payout request updated.";
    } catch (error) {
      status.textContent = error.message || "Unable to update payout.";
    } finally {
      busy = false;
      await load();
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