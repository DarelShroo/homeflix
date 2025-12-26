import React, { useEffect, useRef } from 'react';
import { useFocusable, FocusContext } from '@noriginmedia/norigin-spatial-navigation';

export const ModalFocusTrap = ({ children, onClose, className, style }) => {
    const { ref, focusKey, focusSelf } = useFocusable({
        saveLastFocusedChild: false,
        trackChildren: true,
        isFocusBoundary: true, // Trap focus inside this boundary
        onEnterPress: () => { } // Default handler
    });

    const lastFocus = useRef(null);

    useEffect(() => {
        // Save currently focused element (native)
        lastFocus.current = document.activeElement;

        // Focus this modal immediately (Spatial)
        focusSelf();

        // Global Escape listener
        const handleKeyDown = (e) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                if (onClose) onClose();
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => {
            window.removeEventListener('keydown', handleKeyDown);
            // Attempt to restore native focus if valid
            if (lastFocus.current && document.body.contains(lastFocus.current)) {
                // setTimeout to allow React to unmount current modal and reveal underlying layer
                setTimeout(() => {
                    try {
                        lastFocus.current.focus();
                    } catch (e) {
                        console.warn("Could not restore focus", e);
                    }
                }, 0);
            }
        };
    }, [focusSelf, onClose]);

    return (
        <FocusContext.Provider value={focusKey}>
            <div ref={ref} className={`${className} outline - none border - none ring - 0`} style={style}>
                {children}
            </div>
        </FocusContext.Provider>
    );
};
