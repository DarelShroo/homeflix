import React, { useState } from 'react';
import { useFocusable } from '@noriginmedia/norigin-spatial-navigation';

export const FocusableButton = ({ children, onClick, type, className, style, disabled, ...props }) => {
    const { ref, focused, focusSelf } = useFocusable({
        saveLastFocusedChild: false,
        onEnterPress: () => {
            // Handled by native onKeyDown to prevent delays/conflicts
            return false; // Stop propagation
        },
        ...props
    });

    React.useEffect(() => {
        if (focused && ref.current) {
            ref.current.focus();
        }
    }, [focused]);

    return (
        <button
            ref={ref}
            type={type}
            onClick={(e) => {
                focusSelf();
                if (onClick) onClick(e);
            }}
            onKeyDown={(e) => {
                if (e.key === 'Enter' || e.keyCode === 13) {
                    e.preventDefault();
                    e.stopPropagation();
                    if (onClick) onClick(e);
                    else if (ref.current) ref.current.click();
                }
            }}
            onFocus={focusSelf}
            className={`${className} ${focused ? 'focus-visible' : ''} `}
            disabled={disabled}
            style={{
                ...style,
                transform: focused ? 'scale(1.05)' : 'scale(1)',
                boxShadow: focused ? '0 0 15px rgba(0, 212, 255, 0.6)' : 'none',
                border: focused ? '2px solid #00d4ff' : (style?.border || 'none'),
                transition: 'all 0.2s',
                zIndex: focused ? 10 : 1,
                position: 'relative' // Needed for zIndex
            }}
            {...props}
        >
            {children}
        </button>
    );
};

export const FocusableInput = ({ type, value, onChange, placeholder, style, ...props }) => {
    const { ref, focused, focusSelf } = useFocusable({
        saveLastFocusedChild: false,
        onEnterPress: () => {
            if (ref.current) {
                ref.current.focus();
            }
            return false;
        },
        ...props
    });

    React.useEffect(() => {
        if (ref.current) {
            if (focused) ref.current.focus();
            else ref.current.blur();
        }
    }, [focused, ref]);

    return (
        <input
            ref={ref}
            type={type}
            value={value}
            onClick={() => focusSelf()}
            onFocus={focusSelf}
            onChange={onChange}
            placeholder={placeholder}
            className={focused ? 'focus-visible' : ''}
            style={{
                ...style,
                border: focused ? '2px solid #00d4ff' : (style?.border || '1px solid transparent'),
                transform: focused ? 'scale(1.02)' : 'scale(1)',
                transition: 'all 0.2s',
                outline: 'none',
                zIndex: focused ? 10 : 1,
                position: 'relative'
            }}
            {...props}
        />
    );
};

export const FocusableRange = ({ value, min, max, step, onChange, className, style, ...props }) => {
    // Optimistic value tracking to prevent race conditions causing focus jumps
    const optimisticVal = React.useRef(parseFloat(value || 0));

    // Sync optimistic value when external prop changes (but allow some drift during rapid input?)
    // Actually, we should correct it.
    React.useEffect(() => {
        optimisticVal.current = parseFloat(value || 0);
    }, [value]);

    const { ref, focused, focusSelf } = useFocusable({
        saveLastFocusedChild: false,
        onEnterPress: () => {
            if (onMouseUp) {
                // Simulate event with current optimistic value
                onMouseUp({ target: { value: optimisticVal.current } });
            }
            return false;
        },
        onArrowPress: (direction, kwargs) => {
            // Only handle arrows if focused
            if (!focused) return true;

            const preventDefault = kwargs?.preventDefault || (() => { });
            preventDefault();

            // Use optimistic value for calculation
            const val = optimisticVal.current;
            const s = parseFloat(step || 1);
            const mMin = parseFloat(min || 0);
            const mMax = parseFloat(max || 100);

            let handled = false;
            let newVal = val;

            // Only handle Horizontal Navigation for sliders (Left/Right)
            if (direction === 'right') {
                if (val < mMax) {
                    newVal = Math.min(val + s, mMax);
                    handled = true;
                }
            } else if (direction === 'left') {
                if (val > mMin) {
                    newVal = Math.max(val - s, mMin);
                    handled = true;
                }
            }
            // Up and Down are ignored here, returning true to let the navigation system move focus

            if (handled) {
                // Update optimistic value IMMEDIATELY
                optimisticVal.current = newVal;
                // Determine if we should call onChange (intermediate) or onMouseUp (commit)
                // Standard slider behavior updates value on move.
                if (onChange) onChange({ target: { value: newVal } });

                // If the user wants "Enter" to commit, they will press it.
                // However, some implementations might want live seeking (onArrow).
                // But for Tizen Video Player, handleSeekChange calls startControlsTimer, handleSeekEnd calls seekTo.
                // So arrows -> update UI, Enter -> seekTo.
                return false; // Stop prop
            }
            return true; // Continue prop if not handled
        },
        ...props
    });

    React.useEffect(() => {
        if (focused && ref.current) {
            ref.current.focus();
        }
    }, [focused]);

    return (
        <input
            ref={ref}
            type="range"
            value={value}
            min={min}
            max={max}
            step={step}
            onChange={(e) => {
                // Also update optimistic val on manual change (mouse/touch)
                optimisticVal.current = parseFloat(e.target.value);
                if (onChange) onChange(e);
            }}
            onFocus={focusSelf}
            className={`${className} ${focused ? 'focus-visible' : ''} `}
            style={{
                ...style,
                outline: 'none',
                boxShadow: focused ? '0 0 10px #00d4ff' : 'none',
                border: focused ? '1px solid #00d4ff' : '1px solid transparent',
                zIndex: focused ? 10 : 1,
                position: 'relative'
            }}
            {...props}
        />
    );
};

export const FocusableSelect = ({ options, value, onChange, className, style, ...props }) => {
    const [isOpen, setIsOpen] = useState(false);

    // When closed, Left/Right navigation should pass through if not handled (but here we want it to stay on the select or move to siblings)
    // Actually, a simple way is: Left/Right changes value without opening, Enter opens?
    // Let's go with: Enter cycles through options or opens a mini-menu. 
    // Simplest for TV: Enter to toggle open/close. Up/Down to change selection when open.

    const { ref, focused, focusKey, focusSelf } = useFocusable({
        saveLastFocusedChild: false,
        onEnterPress: () => {
            setIsOpen(!isOpen);
            return false;
        },
        onArrowPress: (direction, kwargs) => {
            if (!isOpen) return true; // Let focus move if closed

            const preventDefault = kwargs?.preventDefault || (() => { });
            preventDefault();

            const currentIndex = options.findIndex(o => o.value === value);
            let newIndex = currentIndex;

            if (direction === 'up') {
                newIndex = Math.max(0, currentIndex - 1);
            } else if (direction === 'down') {
                newIndex = Math.min(options.length - 1, currentIndex + 1);
            } else if (direction === 'left' || direction === 'right') {
                // Close on side navigation? Or ignore?
                // Let's close and let focus move
                setIsOpen(false);
                return true;
            }

            if (newIndex !== currentIndex) {
                onChange({ target: { value: options[newIndex].value } });
            }
            return false;
        },
        ...props
    });

    React.useEffect(() => {
        if (focused && ref.current) {
            ref.current.focus();
        }
        if (!focused) setIsOpen(false);
    }, [focused]);

    // Auto-close if focus lost
    // React.useEffect(() => { // Merged above
    //    if (!focused) setIsOpen(false);
    // }, [focused]);

    return (
        <div
            ref={ref}
            tabIndex={0}
            onFocus={focusSelf}
            className={`${className} ${focused ? 'focus-visible' : ''} `}
            style={{
                ...style,
                position: 'relative',
                border: focused ? '2px solid #00d4ff' : '1px solid #555',
                background: 'rgba(0,0,0,0.8)',
                color: 'white',
                padding: '5px 10px',
                borderRadius: '4px',
                cursor: 'pointer',
                minWidth: '80px',
                textAlign: 'center',
                zIndex: isOpen ? 100 : (focused ? 10 : 1)
            }}
        >
            <div onClick={() => setIsOpen(!isOpen)}>
                {options.find(o => o.value === value)?.label || value} {isOpen ? '▲' : '▼'}
            </div>

            {isOpen && (
                <div style={{
                    position: 'absolute',
                    bottom: '100%',
                    left: 0,
                    width: '100%',
                    background: 'rgba(0,0,0,0.95)',
                    border: '1px solid #00d4ff',
                    borderRadius: '4px',
                    marginBottom: '5px'
                }}>
                    {options.map((option) => (
                        <div
                            key={option.value}
                            onClick={() => {
                                onChange({ target: { value: option.value } });
                                setIsOpen(false);
                            }}
                            style={{
                                padding: '5px',
                                background: option.value === value ? '#00d4ff' : 'transparent',
                                color: option.value === value ? 'black' : 'white'
                            }}
                        >
                            {option.label}
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
};

export const FocusableCheckbox = ({ checked, onChange, className, style, ...props }) => {
    const { ref, focused, focusSelf } = useFocusable({
        saveLastFocusedChild: false,
        onEnterPress: () => {
            onChange({ target: { checked: !checked } });
            return false;
        },
        ...props
    });

    React.useEffect(() => {
        if (focused && ref.current) {
            ref.current.focus();
        }
    }, [focused]);

    return (
        <div
            ref={ref}
            tabIndex={0}
            onFocus={focusSelf}
            className={`${className} flex items - center justify - center transition - all duration - 200 ${focused ? 'focus-visible scale-125 z-20 ring-2 ring-accent rounded-full' : 'scale-100 z-10'} `}
            style={{
                ...style,
                cursor: 'pointer',
            }}
            onClick={(e) => {
                focusSelf();
                e.stopPropagation();
                onChange({ target: { checked: !checked } });
            }}
            {...props}
        >
            <input
                type="checkbox"
                checked={checked}
                onChange={() => { }} // Handled by div click/enter
                tabIndex={-1} // Prevent double focus, let the div handle it
                className="w-5 h-5 cursor-pointer accent-accent pointer-events-none"
            />
        </div>
    );
};
