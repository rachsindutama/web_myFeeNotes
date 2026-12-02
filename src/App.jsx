import { useEffect, useState } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from './firebase/config';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import AddTransaction from './pages/AddTransaction';
import Profile from './pages/Profile';
import Admin from './pages/Admin';
import BottomNav from './components/BottomNav';
import InstallPrompt from './components/InstallPrompt';
import { ArrowUp } from 'lucide-react';
import { isAdminUser } from './utils/admin';
import { syncUserPresence } from './utils/activityLogger';

function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const location = useLocation();

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setLoading(false);
      if (currentUser && currentUser.emailVerified) {
        syncUserPresence(currentUser);
      }
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    const handleScroll = () => {
      if (window.scrollY > 300) {
        setShowScrollTop(true);
      } else {
        setShowScrollTop(false);
      }
    };

    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const scrollToTop = () => {
    window.scrollTo({
      top: 0,
      behavior: 'smooth'
    });
  };

  if (loading) {
    return (
      <div className="page-container flex items-center justify-center">
        <div style={{ color: 'var(--primary)', fontWeight: 600 }}>Loading...</div>
      </div>
    );
  }

  const isAuthenticated = !!user && user.emailVerified;

  return (
    <>
      <Routes>
        <Route
          path="/login"
          element={!isAuthenticated ? <Login /> : <Navigate to="/" />}
        />
        <Route
          path="/"
          element={isAuthenticated ? <Dashboard user={user} /> : <Navigate to="/login" />}
        />
        <Route
          path="/add"
          element={isAuthenticated ? <AddTransaction user={user} /> : <Navigate to="/login" />}
        />
        <Route
          path="/profile"
          element={isAuthenticated ? <Profile user={user} /> : <Navigate to="/login" />}
        />
        <Route
          path="/admin"
          element={
            isAuthenticated ? (
              isAdminUser(user) ? <Admin user={user} /> : <Navigate to="/" replace />
            ) : (
              <Navigate to="/login" />
            )
          }
        />
      </Routes>

      {isAuthenticated && location.pathname !== '/login' && <BottomNav />}

      {isAuthenticated && location.pathname !== '/login' && (
        <button
          className={`scroll-to-top ${showScrollTop ? 'show' : ''}`}
          onClick={scrollToTop}
          aria-label="Kembali ke atas"
        >
          <ArrowUp size={22} />
        </button>
      )}

      {/* Footer Copyright */}
      <footer style={{
        textAlign: 'center',
        padding: '16px 20px',
        fontSize: '12px',
        fontWeight: 400,
        letterSpacing: '0.02em',
        color: '#9ca3af',
        opacity: 0.75,
        paddingBottom: isAuthenticated && location.pathname !== '/login' ? '92px' : '24px',
        width: '100%',
        marginTop: 'auto',
        userSelect: 'none'
      }}>
        &copy; {new Date().getFullYear()} Copyright by myFeeNotes
      </footer>
      <InstallPrompt />
    </>
  );
}

export default App;
