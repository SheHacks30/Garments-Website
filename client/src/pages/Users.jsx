import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Pencil, Plus, ShieldCheck, UserRound, Users as UsersIcon } from 'lucide-react';
import { get, patch, post } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { date, initials, relative, titleCase } from '../lib/format';
import {
  ErrorState,
  Field,
  LoadingBlock,
  Modal,
  PageHeader,
  Spinner,
  Stat,
  StatusBadge,
} from '../components/ui';

const PERMISSION_GROUPS = [
  { label: 'Overview', items: [['dashboard.view', 'View dashboard']] },
  { label: 'Catalogue & stock', items: [['products.view', 'View products'], ['products.manage', 'Manage products'], ['inventory.view', 'View inventory'], ['inventory.manage', 'Receive & adjust stock'], ['inventory.approve', 'Approve adjustments']] },
  { label: 'Retail & billing', items: [['pos.sell', 'Create POS invoices'], ['sales.view', 'View invoices'], ['sales.return', 'Approve returns']] },
  { label: 'Clients & bespoke', items: [['customers.view', 'View clients'], ['customers.manage', 'Manage clients'], ['measurements.view', 'View measurements'], ['measurements.manage', 'Capture measurements'], ['tailoring.view', 'View commissions'], ['tailoring.manage', 'Book & manage commissions'], ['appointments.manage', 'Manage appointments']] },
  { label: 'Atelier production', items: [['production.view', 'View production'], ['production.update', 'Update job stages'], ['tailors.manage', 'Manage tailors']] },
  { label: 'Cloth & purchasing', items: [['fabrics.view', 'View fabrics'], ['fabrics.manage', 'Manage fabrics & rolls'], ['suppliers.view', 'View suppliers'], ['suppliers.manage', 'Manage suppliers'], ['purchases.view', 'View purchase orders'], ['purchases.manage', 'Raise & receive purchases']] },
  { label: 'Finance', items: [['finance.view', 'View finance'], ['finance.manage', 'Record money'], ['finance.approve', 'Authorise adjustments']] },
  { label: 'Reports & voice', items: [['reports.view', 'View reports'], ['notifications.manage', 'Send messages']] },
  { label: 'House control', items: [['users.manage', 'Manage staff & roles'], ['settings.manage', 'Configure the house'], ['audit.view', 'View audit trail']] },
];

const ROLE_OPTIONS = ['owner', 'manager', 'sales', 'inventory', 'tailor', 'accountant'];

export default function Users() {
  const { user: currentUser } = useAuth();
  const { success, error: toastError } = useToast();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState('staff');
  const [userModal, setUserModal] = useState(null);
  const [passwordUser, setPasswordUser] = useState(null);
  const [roleEdit, setRoleEdit] = useState(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin', 'users'],
    queryFn: async () => (await get('/admin/users')).data,
  });

  const { data: roleData, isLoading: rolesLoading, error: rolesError, refetch: refetchRoles } = useQuery({
    queryKey: ['admin', 'roles'],
    queryFn: async () => (await get('/admin/roles')).data,
  });

  const users = data?.items || [];
  const roles = roleData?.roles || data?.roles || [];
  const active = users.filter((user) => user.active).length;
  const privileged = users.filter((user) => ['owner', 'manager'].includes(user.role)).length;

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['admin'] });
    queryClient.invalidateQueries({ queryKey: ['audit'] });
  };

  return (
    <div className="page">
      <PageHeader
        eyebrow="The House · Control"
        title={<>Staff & <em>permissions.</em></>}
        description="Who works the counter, who cuts, who approves. Permissions are enforced on every API route, not just hidden in the interface."
        actions={<button type="button" className="btn btn--primary" onClick={() => setUserModal({})}><Plus size={14} /> Add staff</button>}
      />

      <div className="stat-grid">
        <Stat label="Staff accounts" value={users.length} foot={`${active} active`} icon={UsersIcon} />
        <Stat label="Roles configured" value={roles.length} foot="Permission sets" icon={ShieldCheck} />
        <Stat label="Owner & manager" value={privileged} foot="Elevated access" icon={UserRound} tone="var(--gold)" />
        <Stat label="Inactive" value={users.length - active} foot="Sign-in disabled" icon={KeyRound} />
      </div>

      <div className="tabs" role="tablist" aria-label="Staff and roles">
        <button type="button" role="tab" aria-selected={tab === 'staff'} className={`tab ${tab === 'staff' ? 'is-active' : ''}`} onClick={() => setTab('staff')}>Staff</button>
        <button type="button" role="tab" aria-selected={tab === 'roles'} className={`tab ${tab === 'roles' ? 'is-active' : ''}`} onClick={() => setTab('roles')}>Roles & permissions</button>
      </div>

      {tab === 'staff' ? (
        <div className="card card--flush">
          {isLoading ? <LoadingBlock lines={8} /> : error ? <ErrorState error={error} onRetry={refetch} /> : (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Staff</th><th>Role</th><th>Contact</th><th>Last sign-in</th><th>Status</th><th /></tr></thead>
                <tbody>
                  {users.map((user) => (
                    <tr key={user._id}>
                      <td>
                        <div className="row" style={{ gap: 10 }}>
                          <span className="avatar" style={{ background: `${user.accent || '#d8be91'}22`, color: user.accent || 'var(--gold)' }}>{user.initials || initials(user.name)}</span>
                          <div><strong>{user.name}{user._id === currentUser?.id ? ' · you' : ''}</strong><div className="tiny faint">{user.email}</div></div>
                        </div>
                      </td>
                      <td><StatusBadge status="active" plain label={user.roleName || titleCase(user.role)} /></td>
                      <td className="small muted">{user.phone || '—'}</td>
                      <td className="small muted">{user.lastLoginAt ? relative(user.lastLoginAt) : 'Never'}<div className="tiny faint">{user.lastLoginAt ? date(user.lastLoginAt) : ''}</div></td>
                      <td><StatusBadge status={user.active ? 'active' : 'inactive'} /></td>
                      <td className="right">
                        <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
                          <button type="button" className="btn btn--quiet btn--sm" onClick={() => setUserModal(user)}><Pencil size={12} /> Edit</button>
                          <button type="button" className="btn btn--quiet btn--sm" onClick={() => setPasswordUser(user)}><KeyRound size={12} /> Password</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <>
          {rolesLoading ? <div className="card"><LoadingBlock lines={8} /></div> : rolesError ? <div className="card"><ErrorState error={rolesError} onRetry={refetchRoles} /></div> : (
            <div className="role-grid">
              {roles.map((role) => (
                <article className="role-card" key={role._id || role.key}>
                  <div className="role-card__head">
                    <div className="row" style={{ gap: 9 }}>
                      <span className="avatar" style={{ background: `${role.accent || '#d8be91'}22`, color: role.accent || 'var(--gold)' }}><ShieldCheck size={16} /></span>
                      <div><h3>{role.name}</h3><span className="tiny faint">{role.permissions?.length || 0} permissions</span></div>
                    </div>
                    {role.protected ? <span className="badge badge--gold">Protected</span> : <button type="button" className="btn btn--quiet btn--sm" onClick={() => setRoleEdit(role)}>Edit</button>}
                  </div>
                  <p>{role.description}</p>
                  <div className="row between" style={{ marginTop: 'auto', paddingTop: 8, borderTop: '1px solid var(--line)' }}>
                    <span className="tiny faint">Max discount</span>
                    <strong style={{ fontFamily: 'var(--serif)', fontSize: 20 }}>{role.maxDiscountPercent}%</strong>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}

      {userModal ? (
        <UserModal
          user={userModal._id ? userModal : null}
          roles={roles}
          onClose={() => setUserModal(null)}
          onSaved={() => { setUserModal(null); invalidate(); success('Staff record saved', 'Access takes effect immediately.'); }}
          onError={toastError}
        />
      ) : null}

      {passwordUser ? (
        <PasswordModal
          user={passwordUser}
          onClose={() => setPasswordUser(null)}
          onSaved={() => { setPasswordUser(null); invalidate(); success('Password reset', 'Existing sessions for this staff member are now invalid.'); }}
          onError={toastError}
        />
      ) : null}

      {roleEdit ? (
        <RoleModal
          role={roleEdit}
          onClose={() => setRoleEdit(null)}
          onSaved={() => { setRoleEdit(null); queryClient.invalidateQueries({ queryKey: ['admin', 'roles'] }); success('Role updated', 'Permission changes are live for every staff member with this role.'); }}
          onError={toastError}
        />
      ) : null}
    </div>
  );
}

function UserModal({ user, roles, onClose, onSaved, onError }) {
  const [form, setForm] = useState({
    name: user?.name || '',
    email: user?.email || '',
    phone: user?.phone || '',
    role: user?.role || 'sales',
    password: '',
    active: user?.active !== false,
  });
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));

  const submit = async (event) => {
    event.preventDefault();
    setFormError('');
    setBusy(true);
    try {
      if (user) {
        await patch(`/admin/users/${user._id}`, { name: form.name.trim(), phone: form.phone, role: form.role, active: form.active });
      } else {
        await post('/admin/users', { name: form.name.trim(), email: form.email.trim(), phone: form.phone, role: form.role, password: form.password });
      }
      onSaved();
    } catch (error) {
      setFormError(error.message);
      onError(error.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={user ? 'Edit staff account' : 'Add a staff account'} description={user ? user.email : 'The password must contain upper, lower and a number, and run to ten characters.'} footer={
      <>
        <button type="button" className="btn btn--quiet" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="submit" form="user-form" className="btn btn--primary" disabled={busy}>{busy ? <Spinner /> : null} {user ? 'Save account' : 'Create account'}</button>
      </>
    }>
      <form id="user-form" className="stack" onSubmit={submit}>
        <div className="form-grid">
          <Field label="Full name" required><input className="input" value={form.name} onChange={(event) => set('name', event.target.value)} required /></Field>
          <Field label="Email" required><input className="input" type="email" value={form.email} onChange={(event) => set('email', event.target.value)} disabled={Boolean(user)} required /></Field>
          <Field label="Phone"><input className="input" value={form.phone} onChange={(event) => set('phone', event.target.value)} /></Field>
          <Field label="Role" required>
            <select className="select" value={form.role} onChange={(event) => set('role', event.target.value)} required>
              {ROLE_OPTIONS.map((role) => <option key={role} value={role}>{roles.find((entry) => entry.key === role)?.name || titleCase(role)}</option>)}
            </select>
          </Field>
          {!user ? <Field label="Initial password" required className="span-2" hint="At least 10 characters with upper, lower and a number."><input className="input" type="password" value={form.password} onChange={(event) => set('password', event.target.value)} required minLength={10} /></Field> : null}
        </div>
        {user ? <label className="check"><input type="checkbox" checked={form.active} onChange={(event) => set('active', event.target.checked)} /> Account is active and may sign in</label> : null}
        {formError ? <div className="notice-banner" style={{ borderColor: 'rgba(207,156,135,0.35)', color: 'var(--clay)' }}>{formError}</div> : null}
      </form>
    </Modal>
  );
}

function PasswordModal({ user, onClose, onSaved, onError }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');

  const submit = async (event) => {
    event.preventDefault();
    if (password !== confirm) { setFormError('The two passwords do not match.'); return; }
    setBusy(true);
    try {
      await patch(`/admin/users/${user._id}/password`, { newPassword: password });
      onSaved();
    } catch (error) {
      setFormError(error.message);
      onError(error.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title="Reset password" description={`${user.name} · ${user.email}`} footer={
      <>
        <button type="button" className="btn btn--quiet" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="submit" form="password-form" className="btn btn--primary" disabled={busy}>{busy ? <Spinner /> : null} Reset password</button>
      </>
    }>
      <form id="password-form" className="stack" onSubmit={submit}>
        <div className="form-grid">
          <Field label="New password" required hint="10+ characters, upper, lower and a number."><input className="input" type="password" value={password} onChange={(event) => setPassword(event.target.value)} required minLength={10} /></Field>
          <Field label="Confirm password" required><input className="input" type="password" value={confirm} onChange={(event) => setConfirm(event.target.value)} required minLength={10} /></Field>
        </div>
        <div className="notice-banner">Resetting signs this staff member out of all existing sessions.</div>
        {formError ? <div className="notice-banner" style={{ borderColor: 'rgba(207,156,135,0.35)', color: 'var(--clay)' }}>{formError}</div> : null}
      </form>
    </Modal>
  );
}

function RoleModal({ role, onClose, onSaved, onError }) {
  const [permissions, setPermissions] = useState(role.permissions || []);
  const [maxDiscount, setMaxDiscount] = useState(role.maxDiscountPercent || 0);
  const [description, setDescription] = useState(role.description || '');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const toggle = (permission) => setPermissions((current) => current.includes(permission) ? current.filter((entry) => entry !== permission) : [...current, permission]);

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      await patch(`/admin/roles/${role.key}`, { permissions, maxDiscountPercent: Number(maxDiscount), description });
      onSaved();
    } catch (error) {
      setFormError(error.message);
      onError(error.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} size="modal--wide" title={`Edit ${role.name}`} description={`${permissions.length} permissions selected`} footer={
      <>
        <button type="button" className="btn btn--quiet" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="submit" form="role-form" className="btn btn--primary" disabled={busy}>{busy ? <Spinner /> : null} Save permissions</button>
      </>
    }>
      <form id="role-form" className="stack" onSubmit={submit}>
        <div className="form-grid">
          <Field label="Role description" className="span-2"><input className="input" value={description} onChange={(event) => setDescription(event.target.value)} /></Field>
          <Field label="Maximum discount %"><input className="input" type="number" min="0" max="100" value={maxDiscount} onChange={(event) => setMaxDiscount(event.target.value)} /></Field>
          <Field label="Permissions count"><div className="input" style={{ display: 'flex', alignItems: 'center' }}>{permissions.length} of {PERMISSION_GROUPS.reduce((sum, group) => sum + group.items.length, 0)}</div></Field>
        </div>
        <div className="grid-2">
          {PERMISSION_GROUPS.map((group) => (
            <div className="permission-group" key={group.label}>
              <h4>{group.label}</h4>
              <div className="permission-check">
                {group.items.map(([key, label]) => (
                  <label className="check" key={key}>
                    <input type="checkbox" checked={permissions.includes(key)} onChange={() => toggle(key)} />
                    {label}
                  </label>
                ))}
              </div>
            </div>
          ))}
        </div>
        {formError ? <div className="notice-banner" style={{ borderColor: 'rgba(207,156,135,0.35)', color: 'var(--clay)' }}>{formError}</div> : null}
      </form>
    </Modal>
  );
}
