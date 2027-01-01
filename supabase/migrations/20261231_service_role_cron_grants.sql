-- Migration: Grant service_role read/cleanup permissions for /api/cron-reminders & /api/push/test

GRANT USAGE ON SCHEMA public TO service_role;

GRANT SELECT, DELETE ON public.push_subscriptions TO service_role;
GRANT SELECT ON public.profiles TO service_role;
GRANT SELECT ON public.debts TO service_role;
GRANT SELECT ON public.recurring_bills TO service_role;
GRANT SELECT ON public.shared_subscriptions TO service_role;
GRANT SELECT ON public.agendas TO service_role;
GRANT SELECT ON public.maintenance_schedules TO service_role;
GRANT SELECT ON public.habits TO service_role;
GRANT SELECT ON public.habit_logs TO service_role;
