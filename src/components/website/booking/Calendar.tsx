"use client";

import React, { useState } from "react";
import {
  format,
  addMonths,
  subMonths,
  startOfMonth,
  endOfMonth,
  startOfWeek,
  endOfWeek,
  isSameMonth,
  isSameDay,
  addDays,
  isBefore,
  startOfDay,
} from "date-fns";
import { ChevronLeft, ChevronRight } from "lucide-react";

interface CalendarProps {
  selectedDate: Date | null;
  onSelectDate: (date: Date) => void;
}

export default function Calendar({ selectedDate, onSelectDate }: CalendarProps) {
  const today = startOfDay(new Date());
  const tomorrow = addDays(today, 1);
  const [currentMonth, setCurrentMonth] = useState(tomorrow);

  const renderHeader = () => (
    <div className="flex justify-between items-center mb-4">
      <h3 className="text-base sm:text-lg font-bold text-[#012269]">
        {format(currentMonth, "MMMM yyyy")}
      </h3>
      <div className="flex gap-2">
        <button
          onClick={() => setCurrentMonth(subMonths(currentMonth, 1))}
          className="p-2 rounded-md border border-gray-200 hover:border-[#012269] text-[#012269] transition-colors cursor-pointer"
          type="button"
          aria-label="Previous month"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <button
          onClick={() => setCurrentMonth(addMonths(currentMonth, 1))}
          className="p-2 rounded-md border border-gray-200 hover:border-[#012269] text-[#012269] transition-colors cursor-pointer"
          type="button"
          aria-label="Next month"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );

  const renderDays = () => {
    const days = [];
    const startDate = startOfWeek(currentMonth);

    for (let i = 0; i < 7; i++) {
      days.push(
        <div
          className="text-center text-xs font-bold uppercase tracking-wider text-[#E40229] py-2"
          key={i}
        >
          {format(addDays(startDate, i), "EEE")}
        </div>
      );
    }

    return <div className="grid grid-cols-7 mb-1 border-b border-gray-200">{days}</div>;
  };

  const renderCells = () => {
    const monthStart = startOfMonth(currentMonth);
    const monthEnd = endOfMonth(monthStart);
    const startDate = startOfWeek(monthStart);
    const endDate = endOfWeek(monthEnd);

    const rows = [];
    let days = [];
    let day = startDate;

    while (day <= endDate) {
      for (let i = 0; i < 7; i++) {
        const formattedDate = format(day, "d");
        const cloneDay = day;
        const isSunday = day.getDay() === 0;
        const isDisabledDate = isBefore(day, today) || isSunday;
        const isCurrentMonth = isSameMonth(day, monthStart);
        const isSelected = selectedDate && isSameDay(day, selectedDate);

        days.push(
          <button
            key={day.toString()}
            type="button"
            disabled={isDisabledDate || !isCurrentMonth}
            onClick={() => onSelectDate(cloneDay)}
            className={`relative w-full h-10 flex items-center justify-center text-sm ${
              !isCurrentMonth ? "opacity-0 cursor-not-allowed" : ""
            } ${isDisabledDate && isCurrentMonth ? "cursor-not-allowed" : ""} ${
              !isDisabledDate && isCurrentMonth ? "cursor-pointer" : ""
            }`}
          >
            <span
              className={`flex items-center justify-center w-8 h-8 rounded-md font-semibold transition-colors ${
                isSelected ? "bg-[#E40229] text-white" : ""
              } ${isDisabledDate && isCurrentMonth ? "text-gray-300" : ""} ${
                !isDisabledDate && isCurrentMonth && !isSelected
                  ? "text-[#012269] hover:border hover:border-[#012269]"
                  : ""
              }`}
            >
              {formattedDate}
            </span>
          </button>
        );
        day = addDays(day, 1);
      }
      rows.push(
        <div className="grid grid-cols-7 gap-0.5 mt-0.5" key={day.toString()}>
          {days}
        </div>
      );
      days = [];
    }
    return <div>{rows}</div>;
  };

  return (
    <div className="w-full">
      {renderHeader()}
      {renderDays()}
      {renderCells()}
    </div>
  );
}
