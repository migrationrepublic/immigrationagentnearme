"use client";

import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import { submitToolLead } from "@/modules/immigration-tools/actions/tools";
import { Loader2 } from "lucide-react";

interface LeadFormProps {
  toolName: string;
  results: Record<string, unknown>;
  onSuccess: () => void;
}

export function LeadForm({ toolName, results, onSuccess }: LeadFormProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const formData = new FormData(e.currentTarget);
    const data = {
      tool_name: toolName,
      user_name: formData.get("name") as string,
      user_email: formData.get("email") as string,
      user_phone: formData.get("phone") as string,
      results,
    };

    const res = await submitToolLead(data);

    if (res.success) {
      onSuccess();
    } else {
      setError("Something went wrong. Please try again.");
    }
    setLoading(false);
  };

  return (
    <div className="bg-white border border-gray-200 rounded-md p-5 sm:p-6 mt-6">
      <p className="text-xs font-bold uppercase tracking-widest text-[#E40229] mb-1">
        Save Your Summary
      </p>
      <h3 className="text-lg font-bold text-[#012269] mb-1">
        Get Your Detailed Report
      </h3>
      <p className="text-black text-xs sm:text-sm mb-4">
        Enter your contact details to save your results and request a follow-up from our migration team.
      </p>

      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div className="grid sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-xs font-bold text-[#012269]">Full Name *</label>
            <input
              name="name"
              placeholder="Full Name *"
              required
              className="w-full px-3.5 py-2.5 rounded-md border border-gray-300 focus:border-[#012269] outline-none text-sm text-black bg-white"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-bold text-[#012269]">Email Address *</label>
            <input
              name="email"
              type="email"
              placeholder="Email Address *"
              required
              className="w-full px-3.5 py-2.5 rounded-md border border-gray-300 focus:border-[#012269] outline-none text-sm text-black bg-white"
            />
          </div>
        </div>
        <div className="space-y-1">
          <label className="text-xs font-bold text-[#012269]">Contact Number *</label>
          <input
            name="phone"
            type="tel"
            placeholder="Contact Number *"
            required
            className="w-full px-3.5 py-2.5 rounded-md border border-gray-300 focus:border-[#012269] outline-none text-sm text-black bg-white"
          />
        </div>

        {error && <p className="text-[#E40229] text-xs font-semibold">{error}</p>}

        <Button
          type="submit"
          disabled={loading}
          className="w-full bg-[#E40229] hover:bg-[#c20223] text-white py-3 text-sm font-semibold rounded-md transition-colors cursor-pointer"
        >
          {loading ? (
            <Loader2 className="w-4 h-4 animate-spin mr-2" />
          ) : (
            "Save My Results & Unlock Analysis"
          )}
        </Button>
      </form>
    </div>
  );
}
