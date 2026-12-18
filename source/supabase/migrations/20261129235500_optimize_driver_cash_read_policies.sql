-- Optimize driver-owned cash read policies by evaluating auth.uid() once per statement.
DROP POLICY IF EXISTS driver_cash_ledger_read_own ON public.driver_cash_clearing_ledger;
CREATE POLICY driver_cash_ledger_read_own ON public.driver_cash_clearing_ledger
FOR SELECT TO authenticated
USING (driver_user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS driver_cash_deposits_read_own ON public.driver_cash_deposits;
CREATE POLICY driver_cash_deposits_read_own ON public.driver_cash_deposits
FOR SELECT TO authenticated
USING (driver_user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS driver_cash_receipts_read_own ON public.driver_cash_receipts;
CREATE POLICY driver_cash_receipts_read_own ON public.driver_cash_receipts
FOR SELECT TO authenticated
USING (driver_user_id = (SELECT auth.uid()));
