import { useState, useEffect } from 'react'
import Login from './pages/Login'
// import Register from './pages/Register'
import Dashboard from './pages/Dashboard'
import { UploadProvider } from './context/UploadContext';
import { DownloadProvider } from './context/DownloadContext';
import { ModernToaster } from './components/ModernToaster';
import { GlobalFocusManager } from './components/GlobalFocusManager';
import UploadWidget from './components/UploadWidget';
import toast from 'react-hot-toast';
import { MENSAJES } from './constants';
import './index.css'
import { init } from '@noriginmedia/norigin-spatial-navigation';

init({
  debug: false,
  visualDebug: false
});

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
    toast.success(MENSAJES.AUTH.CERRAR_SESION);
  };


  return (
    <UploadProvider token={token}>
      <DownloadProvider token={token}>
        <GlobalFocusManager>
          <div className="app-container">
            <ModernToaster />
            {!token ? (
              // view === 'register' ? (
              //   <Register setView={setView} />
              // ) : (
              <Login setToken={setToken} setView={setView} />
              // )
            ) : (
              <>
                <Dashboard token={token} logout={handleLogout} />
                <UploadWidget />
              </>
            )}
          </div>
        </GlobalFocusManager>
      </DownloadProvider>
    </UploadProvider>
  )
}

export default App
