import React, { useState, useEffect } from 'react';
import { Download, X } from 'lucide-react';

const InstallPrompt = () => {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    const handler = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
      setIsVisible(true);
    };

    window.addEventListener('beforeinstallprompt', handler);
    
    return () => {
      window.removeEventListener('beforeinstallprompt', handler);
    };
  }, []);

  const handleInstallClick = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    setDeferredPrompt(null);
    setIsVisible(false);
  };

  const handleClose = () => {
    setIsVisible(false);
  };

  if (!isVisible) return null;

  return (
    <div className="install-prompt-overlay animate-slide-up">
      <div className="install-prompt-card glass-card">
        <div className="install-prompt-content">
          <div className="install-icon-wrapper">
            <Download size={24} color="var(--primary)" />
          </div>
          <div className="install-text">
            <h4 className="font-semibold">Install Aplikasi</h4>
            <p className="text-muted text-sm">Tambahkan ke layar utama</p>
          </div>
        </div>
        <div className="install-actions">
          <button className="btn-icon" onClick={handleClose}>
            <X size={20} color="var(--text-muted)" />
          </button>
          <button className="btn btn-primary btn-sm" onClick={handleInstallClick}>
            Install
          </button>
        </div>
      </div>
    </div>
  );
};

export default InstallPrompt;
