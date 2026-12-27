// Tabiya in a window of its own, with its own icon in the Dock. It stays the same page.
import { create } from 'zustand';

/** What Chrome hands over when a page can be installed. */
type Offer = Event & { prompt: () => Promise<unknown> };

const installed = () => matchMedia('(display-mode: standalone)').matches;

export const useInstall = create<{ offer: Offer | null; installed: boolean }>(() => ({ offer: null, installed: installed() }));

/** Chrome says it once, soon after the page has opened. */
export function awaitOffer() {
  addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    useInstall.setState({ offer: event as Offer });
  });
  addEventListener('appinstalled', () => useInstall.setState({ offer: null, installed: true }));
}

export async function install() {
  const { offer } = useInstall.getState();
  // It can be used only once.
  useInstall.setState({ offer: null });
  await offer?.prompt();
}
