import { useState } from 'react';
import toast from 'react-hot-toast';
import { CONFIG } from '../constants';

export default function Register({ setView }) {
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');
        setLoading(true);

        try {
            const res = await fetch(`${CONFIG.API_BASE}/auth/register`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username, password }),
            });

            if (res.ok) {
                toast.success('Registration successful! Please login.');
                setView('login');
            } else {
                const data = await res.json();
                setError(data.message || 'Registration failed');
            }
        } catch (err) {
            setError('Server connection failed');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="h-screen flex items-center justify-center bg-gradient-to-br from-[#0f0c29] via-[#302b63] to-[#24243e]">
            <form
                onSubmit={handleSubmit}
                className="glass-panel p-12 w-full max-w-md mx-4 sm:mx-0"
            >
                <h2 className="text-gradient text-center mb-8 text-3xl font-bold">
                    Register
                </h2>

                {error && (
                    <div className="text-red-500 mb-4 text-center text-sm">
                        {error}
                    </div>
                )}

                <div className="mb-6">
                    <label className="block mb-2 text-gray-400 text-sm">Username</label>
                    <input
                        type="text"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        className="input-field"
                        required
                    />
                </div>

                <div className="mb-8">
                    <label className="block mb-2 text-gray-400 text-sm">Password</label>
                    <input
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="input-field"
                        required
                    />
                </div>

                <button
                    type="submit"
                    className="btn btn-primary w-full py-4 text-lg font-semibold"
                    disabled={loading}
                >
                    {loading ? 'Creating Account...' : 'Sign Up'}
                </button>

                <div className="mt-4 text-center">
                    <span
                        className="text-accent cursor-pointer underline hover:text-accent-dark transition-colors"
                        onClick={() => setView('login')}
                    >
                        Back to Login
                    </span>
                </div>
            </form>
        </div>
    );
}
