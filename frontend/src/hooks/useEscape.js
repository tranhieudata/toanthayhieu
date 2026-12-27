import { useEffect, useRef } from 'react';

export default function useEscape(active, onEscape) {
  const handler = useRef(onEscape);
  handler.current = onEscape;
  useEffect(() => {
    if (!active) return undefined;
    const onKeyDown = event => { if (event.key === 'Escape' && !event.defaultPrevented) handler.current(); };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [active]);
}
