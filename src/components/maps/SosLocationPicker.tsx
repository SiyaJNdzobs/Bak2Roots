"use client";

/**
 * SosLocationPicker
 * Used on the SOS page — gets the tourist's GPS location
 * and shows it on a map before sending the alert.
 */

import { useState, useCallback } from "react";
import { APIProvider, Map, AdvancedMarker } from "@vis.gl/react-google-maps";
import { Navigation, Loader2, AlertTriangle } from "lucide-react";

interface Props {
  onLocationReady: (latLng: string) => void;
}

const PORT_SHEPSTONE = { lat: -30.7408, lng: 30.4537 };

export default function SosLocationPicker({ onLocationReady }: Props) {
  const [position, setPosition] = useState<{ lat: number; lng: number } | null>(null);
  const [loading,  setLoading]  = useState(false);
  const [error,    setError]    = useState<string | null>(null);

  const getLocation = useCallback(() => {
    if (!navigator.geolocation) {
      setError("Geolocation is not supported on this device.");
      return;
    }

    setLoading(true);
    setError(null);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        const latLng = `${latitude},${longitude}`;
        setPosition({ lat: latitude, lng: longitude });
        onLocationReady(latLng);
        setLoading(false);
      },
      () => {
        setError("Could not get your location. You can still send the SOS without it.");
        setLoading(false);
      },
      { timeout: 10000, enableHighAccuracy: true },
    );
  }, [onLocationReady]);

  const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;

  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={getLocation}
        disabled={loading}
        className="btn-secondary w-full text-sm flex items-center justify-center gap-2"
      >
        {loading ? (
          <><Loader2 size={15} className="animate-spin" /> Getting location…</>
        ) : (
          <><Navigation size={15} /> Share my location (optional)</>
        )}
      </button>

      {error && (
        <p className="text-xs text-orange-600 flex items-center gap-1.5">
          <AlertTriangle size={12} /> {error}
        </p>
      )}

      {position && apiKey && (
        <div className="rounded-xl overflow-hidden border border-gray-100" style={{ height: 200 }}>
          <APIProvider apiKey={apiKey}>
            <Map
              defaultCenter={position}
              defaultZoom={15}
              mapId="bak2roots-sos"
              disableDefaultUI
              gestureHandling="none"
            >
              <AdvancedMarker position={position} title="Your location" />
            </Map>
          </APIProvider>
        </div>
      )}

      {position && (
        <p className="text-xs text-green-600 font-medium">
          ✓ Location captured — will be sent with your SOS alert.
        </p>
      )}
    </div>
  );
}
