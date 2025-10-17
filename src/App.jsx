import React, { useState, useEffect } from 'react';
import DraggableBall from './components/DraggableBall';
import SidePanel from './components/SidePanel';

function App() {
  const [isPanelOpen, setPanelOpen] = useState(false);
  const [contractInfo, setContractInfo] = useState({ address: null, network: null, type: null });
  const [panelWidth, setPanelWidth] = useState(450);
  const [isSidePanelResizing, setIsSidePanelResizing] = useState(false);
  const [selectedText, setSelectedText] = useState('');

  useEffect(() => {
    const handleSelection = (event) => {
      const text = event.detail.text;
      if (text) {
        setSelectedText(text);
        setPanelOpen(true);
      }
    };

    document.addEventListener('txspeak-ask-selection', handleSelection);
    return () => {
      document.removeEventListener('txspeak-ask-selection', handleSelection);
    };
  }, []);

  useEffect(() => {
    const getNetworkFromHostname = (hostname) => {
      const hostnameParts = hostname.split('.');
      if (['testnet', 'devnet'].includes(hostnameParts[0])) {
        return hostnameParts[0];
      }
      return 'mainnet';
    };

    const extractInfo = () => {
      const url = window.location.href;
      let address = null;
      let network = 'mainnet';
      let type = null;

      try {
        if (url.includes('suivision.xyz')) {
          network = getNetworkFromHostname(window.location.hostname);

          const packageMatch = url.match(/suivision\.xyz\/(?:package|object)\/([a-zA-Z0-9]+)/);
          if (packageMatch) {
            address = packageMatch[1];
            type = 'package';
          }

          const txMatch = url.match(/suivision\.xyz\/txblock\/([a-zA-Z0-9]+)/);
          if (txMatch) {
            address = txMatch[1];
            type = 'tx';
          }

          const accountMatch = url.match(/suivision\.xyz\/account\/([a-zA-Z0-9]+)/);
          if (accountMatch) {
            address = accountMatch[1];
            type = 'account';
          }
        } 
        else if (url.includes('suiscan.xyz')) {
          const parts = url.split('/');
          const networkIndex = parts.findIndex(part => ['mainnet', 'testnet', 'devnet'].includes(part));
          if (networkIndex > -1) {
            network = parts[networkIndex];
          }

          const objectIndex = parts.indexOf('object');
          if (objectIndex > -1 && parts.length > objectIndex + 1) {
            address = parts[objectIndex + 1].split('?')[0];
            type = 'package';
          }

          const txIndex = parts.indexOf('tx');
          if (txIndex > -1 && parts.length > txIndex + 1) {
            address = parts[txIndex + 1].split('?')[0];
            type = 'tx';
          }

          const accountIndex = parts.indexOf('account');
          if (accountIndex > -1 && parts.length > accountIndex + 1) {
            address = parts[accountIndex + 1].split('?')[0];
            type = 'account';
          }
        }
      } catch (e) {
        console.error("Error extracting contract info from URL:", e);
      }
      
      // Only update state if the contract info has actually changed
      setContractInfo(currentInfo => {
        const newInfo = { address, network, type };
        if (newInfo.address !== currentInfo.address || newInfo.network !== currentInfo.network || newInfo.type !== currentInfo.type) {
          return newInfo;
        }
        return currentInfo;
      });
    };

    extractInfo();
    
    const observer = new MutationObserver(extractInfo);
    observer.observe(document.body, { childList: true, subtree: true });

    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const htmlEl = document.documentElement;
    const originalPadding = htmlEl.style.paddingRight;
    const originalTransition = htmlEl.style.transition;

    if (isPanelOpen) {
      htmlEl.style.transition = isSidePanelResizing ? 'none' : 'padding-right 0.25s ease-in-out';
      htmlEl.style.paddingRight = `${panelWidth}px`;
    } else {
      htmlEl.style.transition = 'padding-right 0.25s ease-in-out';
      htmlEl.style.paddingRight = '0px';
    }

    return () => {
      htmlEl.style.paddingRight = originalPadding;
      htmlEl.style.transition = originalTransition;
    };
  }, [isPanelOpen, panelWidth, isSidePanelResizing]);

  const togglePanel = () => {
    setPanelOpen(!isPanelOpen);
  };

  return (
    <>
      {!isPanelOpen && <DraggableBall onClick={togglePanel} />}
      <SidePanel 
        isOpen={isPanelOpen} 
        onClose={togglePanel} 
        contractAddress={contractInfo.address}
        network={contractInfo.network}
        contractType={contractInfo.type}
        panelWidth={panelWidth}
        onWidthChange={setPanelWidth}
        setIsSidePanelResizing={setIsSidePanelResizing}
        selectedText={selectedText}
      />
    </>
  );
}

export default App;
