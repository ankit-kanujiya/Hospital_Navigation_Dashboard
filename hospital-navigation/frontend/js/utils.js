import { useEffect, useState } from 'react';

export const WING_COLORS = {
    A: '#3977C3',
    B: '#D18424',
    C: '#7656A6'
};

export const wingColor = (wing) => WING_COLORS[wing] || '#64748B';
export const floorLabel = (floor) => floor === 0 ? 'Ground floor' : `Floor ${floor}`;
export const floorTab = (floor) => floor === 0 ? 'G' : String(floor);
export const shortName = (name) => name.length > 18 ? `${name.slice(0, 16)}…` : name;

export function useDebounced(value, delay = 250) {
    const [debounced, setDebounced] = useState(value);

    useEffect(() => {
        const timer = setTimeout(() => setDebounced(value), delay);
        return () => clearTimeout(timer);
    }, [value, delay]);

    return debounced;
}
