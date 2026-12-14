"use client";

import React from "react";
import { Clock, AlertCircle } from "lucide-react";

interface TimeSlotsProps {
  slots: string[];
  selectedTime: string | null;
  onSelectTime: (time: string) => void;
  isLoading: boolean;
}

export default function TimeSlots({
  slots,
  selectedTime,
  onSelectTime,
  isLoading,
}: TimeSlotsProps) {
  if (isLoading) {
    return (
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {[...Array(6)].map((_, i) => (
          <div
            key={i}
            className="h-12 bg-white rounded-md border border-gray-200 animate-pulse"
          />
        ))}
      </div>
    );
  }

  if (slots.length === 0) {
    return (
      <div className="text-center py-8 px-4 bg-white rounded-md border border-gray-200">
        <AlertCircle className="w-6 h-6 text-[#E40229] mx-auto mb-2" />
        <p className="text-[#012269] font-bold text-sm">No Availability</p>
        <p className="text-black text-xs mt-1">
          All slots are booked for this date. Please select another day.
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
      {slots.map((time) => {
        const [hourStr, minuteStr] = time.split(":");
        let hour = parseInt(hourStr, 10);
        const ampm = hour >= 12 ? "PM" : "AM";
        hour = hour % 12;
        hour = hour ? hour : 12;
        const formattedTime = `${hour}:${minuteStr} ${ampm}`;

        const isSelected = selectedTime === time;

        return (
          <button
            key={time}
            type="button"
            onClick={() => onSelectTime(time)}
            className={`py-3 px-4 text-sm flex items-center justify-center gap-2 cursor-pointer ${
              isSelected
                ? "btn-navy-glass"
                : "btn-outline-glass"
            }`}
          >
            <Clock
              className={`w-3.5 h-3.5 ${
                isSelected ? "text-[#E40229]" : "text-[#E40229]"
              }`}
            />
            {formattedTime}
          </button>
        );
      })}
    </div>
  );
}
