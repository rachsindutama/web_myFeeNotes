import { useNavigate, useLocation } from 'react-router-dom';
import { Home, PlusCircle, User } from 'lucide-react';

export default function BottomNav() {
  const navigate = useNavigate();
  const location = useLocation();

  const navItems = [
    { path: '/', icon: <Home size={24} />, label: 'Home' },
    { path: '/add', icon: <PlusCircle size={32} color="var(--primary)" />, label: 'Tambah', center: true },
    { path: '/profile', icon: <User size={24} />, label: 'Profil' },
  ];

  return (
    <div style={{
      position: 'fixed',
      bottom: 0,
      left: '50%',
      transform: 'translateX(-50%)',
      width: '100%',
      maxWidth: '480px',
      height: '80px',
      display: 'flex',
      justifyContent: 'space-around',
      alignItems: 'center',
      paddingBottom: '16px',
      zIndex: 50,
    }} className="glass">
      {navItems.map((item) => {
        const isActive = location.pathname === item.path;
        return (
          <div
            key={item.path}
            onClick={() => navigate(item.path)}
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              cursor: 'pointer',
              color: isActive ? 'var(--primary)' : 'var(--text-muted)',
              transition: 'all 0.3s ease',
              transform: item.center ? 'translateY(-12px)' : 'none',
            }}
          >
            <div style={{
              background: item.center ? '#fff' : 'transparent',
              borderRadius: '50%',
              padding: item.center ? '8px' : '0',
              boxShadow: item.center ? '0 4px 12px rgba(0,0,0,0.1)' : 'none',
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'center',
            }}>
              {item.icon}
            </div>
            {!item.center && (
              <span style={{ fontSize: '12px', marginTop: '4px', fontWeight: isActive ? 600 : 500 }}>
                {item.label}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}
