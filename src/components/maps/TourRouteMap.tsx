"use client";

/**
 * TourRouteMap
 * Shows the day-by-day tour route on a Google Map.
 * Plots markers for each listing address and draws
 * a Directions route between them.
 *
 * Usage:
 *   <TourRouteMap stops={[{ label: "Day 1 – Accommodation", address: "Port Shepstone..." }, ...]} />
 */

import { useEffect, useRef, useState } from "react";
import {
  APIProvider,
  Map,
  AdvancedMarker,
  Pin,
  useMap,
} from "@vis.gl/react-google-maps";
import { MapPin } from "lucide-react";

export interface TourStop {
  label:   string;
  address: string;
  day:     number;
}

interface DirectionsRendererProps {
  stops: TourStop[];
}

function DirectionsLayer({ stops }: DirectionsRendererProps) {
  const map        = useMap();
  const rendererRef= useRef<google.maps.DirectionsRenderer | null>(null);

  useEffect(() => {
    if (!map || stops.length < 2) return;

    const directionsService  = new google.maps.DirectionsService();
    const directionsRenderer = new google.maps.DirectionsRenderer({
      suppressMarkers:  true, // we render our own markers
      polylineOptions:  { strokeColor: "#ee8e1a", strokeWeight: 4, strokeOpacity: 0.8 },
    });
    directionsRenderer.setMap(map);
    rendererRef.current = directionsRenderer;

    const origin      = stops[0].address;
    const destination = stops[stops.length - 1].address;
    const waypoints   = stops.slice(1, -1).map((s) => ({
      location: s.address,
      stopover: true,
    }));

    directionsService.route(
      { origin, destination, waypoints, travelMode: google.maps.TravelMode.DRIVING },
      (result, status) => {
        if (status === "OK" && result) {
          directionsRenderer.setDirections(result);
        }
      },
    );

    return () => { directionsRenderer.setMap(null); };
  }, [map, stops]);

  return null;
}

interface Props {
  stops: TourStop[];
}

// Port Shepstone centre as default
const PORT_SHEPSTONE = { lat: -30.7408, lng: 30.4537 };

export default function TourRouteMap({ stops }: Props) {
  const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;

  if (!apiKey) {
    return (
      <div className="rounded-2xl bg-gray-100 h-64 flex items-center justify-center text-sm text-gray-400">
        <MapPin size={16} className="mr-2" /> Map unavailable — no API key configured
      </div>
    );
  }

  return (
    <APIProvider apiKey={apiKey}>
      <div className="rounded-2xl overflow-hidden border border-gray-100 shadow-sm" style={{ height: 380 }}>
        <Map
          defaultCenter={PORT_SHEPSTONE}
          defaultZoom={11}
          mapId="bak2roots-tour-route"
          disableDefaultUI={false}
          gestureHandling="cooperative"
        >
          {/* Day markers */}
          {stops.map((stop, i) => (
            <AdvancedMarker
              key={i}
              position={PORT_SHEPSTONE} // geocoding done server-side; placeholder
              title={stop.label}
            >
              <Pin
                background={i === 0 ? "#629050" : "#ee8e1a"}
                borderColor="#fff"
                glyphColor="#fff"
                glyph={String(stop.day)}
              />
            </AdvancedMarker>
          ))}

          {stops.length >= 2 && <DirectionsLayer stops={stops} />}
        </Map>
      </div>

      {/* Legend */}
      <div className="mt-3 flex flex-wrap gap-2">
        {stops.map((stop, i) => (
          <span key={i} className="flex items-center gap-1.5 text-xs text-gray-600 bg-gray-50 rounded-full px-3 py-1">
            <span
              className="w-4 h-4 rounded-full text-white text-[10px] flex items-center justify-center font-bold"
              style={{ background: i === 0 ? "#629050" : "#ee8e1a" }}
            >
              {stop.day}
            </span>
            {stop.label}
          </span>
        ))}
      </div>
    </APIProvider>
  );
}
