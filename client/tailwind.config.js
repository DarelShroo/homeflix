/** @type {import('tailwindcss').Config} */
export default {
    content: [
        "./index.html",
        "./src/**/*.{js,ts,jsx,tsx}",
    ],
    theme: {
        extend: {
            colors: {
                // Homeflix brand colors
                'accent': '#00d4ff',
                'accent-dark': '#00b8e6',
                'bg-primary': '#050505',
                'bg-surface': '#121212',
                'bg-surface-hover': '#1e1e1e',
                'text-primary': '#ffffff',
                'text-secondary': '#a0a0a0',
            },
            screens: {
                // TV-specific breakpoint
                'tv': '1920px',
                '4k': '3840px',
            },
            backdropBlur: {
                'glass': '12px',
            },
            boxShadow: {
                'glass': '0 8px 32px 0 rgba(0, 0, 0, 0.37)',
                'accent-glow': '0 0 15px rgba(0, 212, 255, 0.4)',
                'accent-glow-lg': '0 0 30px rgba(0, 212, 255, 0.6)',
            },
            scale: {
                '102': '1.02',
            },
            transitionDuration: {
                '250': '250ms',
            },
        },
    },
    plugins: [],
    // Important for ensuring Tailwind overrides work correctly
    important: false,
}
