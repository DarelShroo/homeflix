import { useState, useEffect } from 'react'
import Login from './pages/Login'
import Register from './pages/Register'
import Dashboard from './pages/Dashboard'
import './index.css'

function App() {
  const [token, setToken] = useState(localStorage.getItem('token'));
  const [view, setView] = useState('login'); // 'login' or 'register'

  useEffect(() => {
    // Basic init check. In a real app, verify token validity or auto-refresh here.
    if (token) {
      // Setup auto-refresh could go here
    }
  }, [token]);

  const handleLogout = async () => {
    const refreshToken = localStorage.getItem('refreshToken');
    if (refreshToken) {
      try {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken })
        });
      } catch (e) { console.error(e); }
    }
    localStorage.removeItem('token');
    localStorage.removeItem('refreshToken');
    setToken(null);
  };

  return (
    <div className="app-container">
      {!token ? (
        view === 'register' ? (
          <Register setView={setView} />
        ) : (
          <Login setToken={setToken} setView={setView} />
        )
      ) : (
        <Dashboard token={token} logout={handleLogout} />
      )}
    </div>
  )
}

export default App
