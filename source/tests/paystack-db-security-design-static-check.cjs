const fs = require("node:fs");
const path = require("node:path");

const file = path.join(__dirname, "..", "..", "docs", "release", "PAYSTACK_WEBHOOK_DB_ATOMICITY_DESIGN.md");
const design = fs.readFileSync(file, "utf8");

function check(condition, message) {
  if (!condition) throw new Error(message);
}

const required = [
  "Durable webhook receipt ledger",
  "unique constraint on",
  "Atomic event application",
  "same database transaction",
  "processed",
  "failed_retryable",
  "Refund transition policy",
  "Conflicting terminal event",
  "Partial refunds",
  "Transfer event monotonicity",
  "Verifier ACL",
  "REVOKE EXECUTE",
  "Regression test matrix",
  "Two concurrent deliveries",
  "Database error",
  "Migration-lineage gate",
  "200 entries",
  "121 SQL files",
  "documentation-only proposal",
  "does not modify Supabase"
];

for (const phrase of required) {
  check(design.toLowerCase().includes(phrase.toLowerCase()), "Database security design missing: " + phrase);
}

check(!/^\s*CREATE\s+(TABLE|FUNCTION|TRIGGER)\b/im.test(design),
  "Design document must not accidentally contain executable DDL");
check(!/supabase db push|supabase migration up|deploy --prod/i.test(design),
  "Design document must not contain deployment instructions");

console.log("Paystack database security design contract checks passed (offline only).");
