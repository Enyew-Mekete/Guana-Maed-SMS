import React, {useEffect, useState} from 'react';
import {Download, Share, Smartphone} from 'lucide-react';
import {Modal} from './Modal.tsx';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{outcome: 'accepted' | 'dismissed'}>;
}

export const PWAInstallButton: React.FC = () => {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      Boolean((window.navigator as Navigator & {standalone?: boolean}).standalone);
    if (standalone) {
      setIsInstalled(true);
      return;
    }

    const iosDetected =
      /iPad|iPhone|iPod/.test(navigator.userAgent) &&
      !(window as Window & {MSStream?: unknown}).MSStream;
    setIsIOS(iosDetected);

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  if (isInstalled || (!deferredPrompt && !isIOS)) return null;

  const handleInstall = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const {outcome} = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setIsInstalled(true);
      }
      setDeferredPrompt(null);
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleInstall()}
        className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-[var(--brand-primary)] bg-white dark:bg-slate-900 text-black dark:text-white hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
        title="Install desktop or mobile offline app"
      >
        <Download className="w-3.5 h-3.5" style={{color: 'var(--brand-primary)'}} />
        <span>Install App</span>
      </button>

      <Modal
        open={showIOSGuide}
        onClose={() => setShowIOSGuide(false)}
        title="Install Guansa Ma'ed App"
        subtitle="Add to your iOS Home Screen for offline stock operations."
        size="sm"
      >
        <div className="space-y-3 text-xs text-black dark:text-white">
          <div className="flex items-start gap-3 p-3 rounded-lg border border-[var(--brand-primary)]/40 bg-white dark:bg-slate-800/70">
            <Share className="w-4 h-4 shrink-0 mt-0.5" style={{color: 'var(--brand-primary)'}} />
            <p>
              1. Tap the <strong>Share</strong> icon in Safari's toolbar.
            </p>
          </div>
          <div className="flex items-start gap-3 p-3 rounded-lg border border-[var(--brand-primary)]/40 bg-white dark:bg-slate-800/70">
            <Smartphone className="w-4 h-4 shrink-0 mt-0.5" style={{color: 'var(--brand-primary)'}} />
            <p>
              2. Scroll down and select <strong>Add to Home Screen</strong>.
            </p>
          </div>
          <div className="flex justify-end pt-2">
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              style={{backgroundColor: 'var(--brand-btn)'}}
              className="px-4 py-2 text-xs font-semibold rounded-lg text-white"
            >
              Got it
            </button>
          </div>
        </div>
      </Modal>
    </>
  );
};
