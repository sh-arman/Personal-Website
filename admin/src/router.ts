import { useEffect, useState } from 'preact/hooks';
import { confirmAction } from './ui.tsx';

let guarded = false;
let current = location.hash;

/** While on, leaving the page asks first. */
export function useLeaveGuard(active: boolean) {
  useEffect(() => {
    guarded = active;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    if (active) addEventListener('beforeunload', warn);
    return () => { guarded = false; removeEventListener('beforeunload', warn); };
  }, [active]);
}

/** Moves without asking, for use right after a save or a delete. */
export function go(path: string) {
  guarded = false;
  location.hash = path;
}

export function useRoute() {
  const read = () => location.hash.replace(/^#\/?|\?.*/g, '').split('/').filter(Boolean);
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const change = async () => {
      if (location.hash === current) return;
      if (guarded) {
        const wanted = location.hash;
        history.replaceState(null, '', current || '#/');
        const leave = await confirmAction({ title: 'Leave without saving?', text: 'Your latest changes are not saved yet.', action: 'Leave', danger: true });
        if (!leave) return;
        guarded = false;
        history.replaceState(null, '', wanted);
      }
      current = location.hash;
      setRoute(read());
      scrollTo(0, 0);
    };
    addEventListener('hashchange', change);
    void change(); // The address may have changed while the page was starting.
    return () => removeEventListener('hashchange', change);
  }, []);
  return route;
}
