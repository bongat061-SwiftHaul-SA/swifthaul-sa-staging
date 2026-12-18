-- Web push subscriptions contain per-user push endpoints and key material.
-- RLS limits authenticated CRUD to the row owner; table grants must not expose
-- TRUNCATE (which bypasses RLS) or any access to anonymous API clients.
REVOKE ALL PRIVILEGES ON TABLE public.web_push_subscriptions FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.web_push_subscriptions TO authenticated;
GRANT ALL PRIVILEGES ON TABLE public.web_push_subscriptions TO service_role;
