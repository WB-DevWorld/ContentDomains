-- Separate staff roles for money, campaigns and the shop (M-146, 22 December 2026), so staff can
-- do that work without being admins. What each may do: apps/api/src/auth/staff-duties.ts.
-- Nobody is given a role here; an operator records each one after the owner decides.
-- Rollback: delete rows with the three new roles, then put the previous check back.
ALTER TABLE staff_roles DROP CONSTRAINT IF EXISTS staff_roles_role_check;
ALTER TABLE staff_roles ADD CONSTRAINT staff_roles_role_check CHECK (role IN ('admin', 'moderator', 'account_manager', 'finance', 'campaigns', 'shop'));
