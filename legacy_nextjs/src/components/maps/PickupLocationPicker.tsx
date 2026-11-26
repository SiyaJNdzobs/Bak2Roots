"use client";

/**
 * PickupLocationPicker
 * Used in the booking checkout to let tourists set their pickup address.
 * Uses Google Places Autocomplete to search within South Africa.
 */

import { useRef, useEffect, useState } from "react";
import { APIProvider, useMapsLibrary } from "@vis.gl/react-google-maps";
import { MapPin } from "lucide-react";

interface AutocompleteInputProps {
  onSelect: (address: string, latLng: string) => void;
  placeholder?: string;
}

function AutocompleteInput({ onSelect, placeholder }: AutocompleteInputProps) {
  const inputRef    = useRef<HTMLInputElement>(null);
  const placesLib   = useMapsLibrary("places");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!placesLib || !inputRef.current) return;

    const autocomplete = new placesLib.Autocomplete(inputRef.current, {
      componentRestrictions: { country: "za" },
      fields: ["formatted_address", "geometry"],
    });

    autocomplete.addListener("place_changed", () => {
      const place = autocomplete.getPlace();
      if (!place.geometry?.location) return;
      const lat   = place.geometry.location.lat();
      const lng   = place.geometry.location.lng();
      onSelect(place.formatted_address ?? "", `${lat},${lng}`);
    });

    setReady(true);
  }, [placesLib, onSelect]);

  return (
    <div className="relative">
      <MapPin size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
      <input
        ref={inputRef}
        type="text"
        className="input pl-9"
        placeholder={placeholder ?? "Search for pickup address…"}
        disabled={!ready}
      />
    </div>
  );
}

interface Props {
  onSelect: (address: string, latLng: string) => void;
  placeholder?: string;
}

export default function PickupLocationPicker({ onSelect, placeholder }: Props) {
  const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;

  if (!apiKey) {
    return (
      <input
        type="text"
        className="input"
        placeholder="Enter pickup address"
        onChange={(e) => onSelect(e.target.value, "")}
      />
    );
  }

  return (
    <APIProvider apiKey={apiKey} libraries={["places"]}>
      <AutocompleteInput onSelect={onSelect} placeholder={placeholder} />
    </APIProvider>
  );
}
