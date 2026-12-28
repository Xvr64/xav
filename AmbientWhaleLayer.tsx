import React, { useEffect, useRef } from 'react';
import { oceanLinked } from './asciiOcean';
import { arrival } from './journeyEntry';

export const AmbientWhaleLayer = React.memo(() => {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let disposed = false;
    let loading = false;
    let destroy: (() => void) | undefined;

    const mount = () => {
      if (disposed || loading || !host.current) return;
      loading = true;
      Promise.all([import('./ambientWhaleRuntime'), oceanLinked])
        .then(([{ mountAmbientWhales }]) => {
          if (!disposed && host.current) destroy = mountAmbientWhales(host.current);
        })
        .catch(() => undefined);
    };

    const onArrival = () => {
      if (!arrival.open) {
        arrival.listeners.delete(onArrival);
        mount();
      }
    };

    if (!arrival.open) {
      mount();
    } else {
      arrival.listeners.add(onArrival);
    }

    return () => {
      disposed = true;
      arrival.listeners.delete(onArrival);
      destroy?.();
    };
  }, []);
  return <div ref={host} data-ambient-whales aria-hidden="true" className="absolute inset-0 pointer-events-none" />;
});
