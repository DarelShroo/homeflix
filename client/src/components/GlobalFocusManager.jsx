import React, { useEffect, useRef } from 'react';

/**
 * GlobalFocusManager
 * 
 * Responsibilities:
 * 1. Ensure focus is never lost to 'body' for more than a moment.
 * 2. Restore focus if it gets dropped.
 * 3. Handle global keyboard events if needed (though native Tab + Focusable onFocus handles most).
 */
export const GlobalFocusManager = ({ children }) => {
    const lastFocusedRef = useRef(null);

    useEffect(() => {
        // Global focus listener to track history
        const handleFocusIn = (e) => {
            if (e.target && e.target !== document.body) {
                lastFocusedRef.current = e.target;
            }
        };

        // Safety check interval
        // If focus is on body, try to restore to last known or find first focusable
        const checkFocus = () => {
            // Only intervene if focus is literally on the body, meaning lost.
            if (document.activeElement === document.body) {
                // Double check after a small delay to allow for react re-renders / mounting
                setTimeout(() => {
                    if (document.activeElement === document.body) {
                        // Focus lost!
                        if (lastFocusedRef.current && document.body.contains(lastFocusedRef.current)) {
                            lastFocusedRef.current.focus();
                        } else {
                            // Last known is gone or null.
                            // User preference: Prioritize "multimedia or folder" (glass-panel) over "Search" (input).
                            const priorityItem = document.querySelector('.glass-panel');
                            if (priorityItem) {
                                priorityItem.focus();
                            } else {
                                // Fallback to generic
                                const first = document.querySelector('button, input, [tabindex="0"]');
                                if (first) {
                                    first.focus();
                                }
                            }
                        }
                    }
                }, 200);
            }
        };

        const intervalId = setInterval(checkFocus, 2000); // Check every 2 seconds, less aggressive

        // Also check on click to body
        const handleClick = (e) => {
            // Give it a tick to let events bubble and focus settle
            setTimeout(checkFocus, 50);
        };

        window.addEventListener('focusin', handleFocusIn);
        // window.addEventListener('click', handleClick); // Maybe too aggressive? Let's rely on interval + blur?

        // Better: Listen to blur. If blur processes and nothing focuses, we are on body.
        const handleBlur = (e) => {
            setTimeout(checkFocus, 10);
        };
        window.addEventListener('blur', handleBlur, true); // capture phase? no, blur doesn't bubble usually but 'focusout' does.

        return () => {
            window.removeEventListener('focusin', handleFocusIn);
            window.removeEventListener('blur', handleBlur, true);
            clearInterval(intervalId);
        };
    }, []);

    return <>{children}</>;
};
