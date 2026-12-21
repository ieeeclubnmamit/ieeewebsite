import React from 'react';

export default function BgScrubWrapper({ children }) {
  return (
    <div className="relative z-10 min-h-screen w-full transition-none">
      {children}
    </div>
  );
}
