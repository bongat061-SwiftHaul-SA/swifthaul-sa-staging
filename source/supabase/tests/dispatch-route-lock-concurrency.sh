#!/usr/bin/env bash
set -euo pipefail

driver_a="00000000-0000-0000-0000-0000000000a1"
driver_b="00000000-0000-0000-0000-0000000000b2"
log_file="$(mktemp)"

cleanup() {
  if [[ -n "${holder_pid:-}" ]]; then
    wait "$holder_pid" 2>/dev/null || true
  fi
  rm -f "$log_file"
}
trap cleanup EXIT

# Session 1 holds Driver A's transaction-scoped route lock for three seconds.
psql -v ON_ERROR_STOP=1 -c "begin; select public.lock_driver_dispatch_route('$driver_a'); select pg_sleep(3); commit;" >"$log_file" 2>&1 &
holder_pid=$!

# Wait until the holder has reached pg_sleep, which occurs after the lock call.
ready=0
for _ in $(seq 1 50); do
  ready=$(psql -Atq -v ON_ERROR_STOP=1 -c "select count(*) from pg_stat_activity where state='active' and query like '%pg_sleep(3)%';")
  if [[ "$ready" -ge 1 ]]; then break; fi
  sleep 0.1
done
if [[ "$ready" -lt 1 ]]; then
  cat "$log_file"
  echo "route lock holder did not become ready" >&2
  exit 1
fi

# A different Driver must not be blocked by Driver A's lock.
start_ns=$(date +%s%N)
psql -Atq -v ON_ERROR_STOP=1 -c "begin; select public.lock_driver_dispatch_route('$driver_b'); commit;" >/dev/null
end_ns=$(date +%s%N)
independent_ms=$(((end_ns-start_ns)/1000000))
if [[ "$independent_ms" -gt 1200 ]]; then
  echo "independent Driver route lock was unexpectedly blocked: ${independent_ms}ms" >&2
  exit 1
fi

# The same Driver must wait for the first transaction to release its lock.
start_ns=$(date +%s%N)
psql -Atq -v ON_ERROR_STOP=1 -c "begin; select public.lock_driver_dispatch_route('$driver_a'); commit;" >/dev/null
end_ns=$(date +%s%N)
serialized_ms=$(((end_ns-start_ns)/1000000))
if [[ "$serialized_ms" -lt 1500 ]]; then
  echo "same-Driver route lock did not serialize concurrent transactions: ${serialized_ms}ms" >&2
  exit 1
fi

wait "$holder_pid"
holder_pid=""
echo "Route-lock concurrency passed: independent Driver ${independent_ms}ms; same Driver waited ${serialized_ms}ms."
