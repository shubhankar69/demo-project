import { NavLink, Outlet, useNavigate } from 'react-router-dom';

import { useSession } from '../auth/session';

import { Toast } from './Toast';

/**
 * The frame around every signed-in screen: the header, the navigation, the
 * account menu and the sign-out button.
 */
export function AppShell() {
  const { user, signOut } = useSession();
  const navigate = useNavigate();

  const handleSignOut = async () => {
    await signOut();
    navigate('/login', { replace: true });
  };

  return (
    <div className="shell">
      <header className="shell__header">
        <span className="shell__brand">Primerica demo</span>

        <nav className="shell__nav" aria-label="Main">
          <NavLink to="/dashboard" className="shell__link">
            Dashboard
          </NavLink>
          <NavLink to="/payments/new" className="shell__link">
            New payment
          </NavLink>
          <NavLink to="/payments" className="shell__link">
            History
          </NavLink>
        </nav>

        <div className="shell__account">
          <span className="shell__user">
            {user ? `${user.name} (${user.role})` : ''}
          </span>
          <button type="button" className="button button--secondary" onClick={handleSignOut}>
            Sign out
          </button>
        </div>
      </header>

      <main className="shell__main">
        <Outlet />
      </main>

      <Toast message={null} onDismiss={() => undefined} />
    </div>
  );
}
