import { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import { TEXTOS_UI, MENSAJES, CONFIG } from '../constants';
import { useFocusable, FocusContext } from '@noriginmedia/norigin-spatial-navigation';
import { FocusableButton, FocusableInput } from '../components/Focusable';


const RememberCheckbox = ({ checked, onChange, label }) => {
    const { ref, focused } = useFocusable({
        onEnterPress: () => onChange(!checked)
    });

    return (
        <div
            ref={ref}
            onClick={() => onChange(!checked)}
            className={`mb-8 flex items-center cursor-pointer transition-all duration-200 p-1 rounded 
                ${focused ? 'opacity-100 scale-105 border border-accent' : 'opacity-80 border border-transparent'}`}
        >
            <div className={`w-5 h-5 border-2 rounded mr-2 flex items-center justify-center transition-all
                ${checked ? 'bg-accent border-accent' : 'bg-transparent border-gray-400'}`}
            >
                {checked && <span className="text-white text-sm leading-none">✓</span>}
            </div>
            <span className={`text-gray-400 text-sm ${focused ? 'font-bold' : 'font-normal'}`}>{label}</span>
        </div>
    );
};

export default function Login({ setToken, setView }) {
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [rememberMe, setRememberMe] = useState(false);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);

    const { ref: focusRef, focusKey, focusSelf } = useFocusable();

    useEffect(() => {
        focusSelf();
    }, [focusSelf]);

    const handleSubmit = async (e) => {
        if (e && e.preventDefault) e.preventDefault();
        setError('');
        setLoading(true);

        try {
            const res = await fetch(`${CONFIG.API_BASE}/auth/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username, password }),
            });

            if (res.ok) {
                const data = await res.json();
                localStorage.setItem('token', data.accessToken);
                localStorage.setItem('refreshToken', data.refreshToken);
                setToken(data.accessToken);
                toast.success(MENSAJES.AUTH.EXITO_LOGIN);
            } else {
                setError(MENSAJES.AUTH.ERROR_LOGIN);
            }
        } catch (err) {
            setError(MENSAJES.AUTH.ERROR_CONEXION);
        } finally {
            setLoading(false);
        }
    };

    return (
        <FocusContext.Provider value={focusKey}>
            <div
                ref={focusRef}
                className="h-screen flex items-center justify-center bg-gradient-to-br from-[#0f0c29] via-[#302b63] to-[#24243e]"
            >
                <form
                    onSubmit={handleSubmit}
                    className="glass-panel p-12 w-full max-w-md mx-4 sm:mx-0"
                >
                    <h2 className="text-gradient text-center mb-8 text-3xl font-bold">
                        {TEXTOS_UI.LOGIN_TITULO}
                    </h2>

                    {error && (
                        <div className="text-red-500 mb-4 text-center text-sm">
                            {error}
                        </div>
                    )}

                    <div className="mb-6">
                        <label className="block mb-2 text-gray-400 text-sm">
                            {TEXTOS_UI.USUARIO}
                        </label>
                        <FocusableInput
                            type="text"
                            value={username}
                            onChange={(e) => setUsername(e.target.value)}
                            className="input-field"
                        />
                    </div>

                    <div className="mb-6">
                        <label className="block mb-2 text-gray-400 text-sm">
                            {TEXTOS_UI.CONTRASENA}
                        </label>
                        <FocusableInput
                            type="password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            className="input-field"
                        />
                    </div>

                    <RememberCheckbox
                        checked={rememberMe}
                        onChange={setRememberMe}
                        label={TEXTOS_UI.RECORDARME}
                    />

                    <FocusableButton
                        focusKey="login-submit-btn"
                        type="submit"
                        className="btn btn-primary w-full py-4 text-lg font-semibold"
                        onClick={handleSubmit}
                        disabled={loading}
                    >
                        {loading ? TEXTOS_UI.INICIAR_SESION + '...' : TEXTOS_UI.INICIAR_SESION}
                    </FocusableButton>

                    <div className="mt-4 text-center text-sm text-gray-500">
                        {/* Register link disabled per user request */}
                    </div>
                </form>
            </div>
        </FocusContext.Provider>
    );
}
