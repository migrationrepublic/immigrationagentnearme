"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ChevronRight, ChevronLeft, CheckCircle2, RotateCcw } from "lucide-react";
import { ToolData } from "@/modules/immigration-tools/types";
import { Button } from "@/components/ui/button";

interface MultiStepToolProps {
  tool: ToolData;
  onComplete: (responses: Record<string, string>) => React.ReactNode;
}

export function MultiStepTool({ tool, onComplete }: MultiStepToolProps) {
  const [currentStep, setCurrentStep] = useState(0);
  const [responses, setResponses] = useState<Record<string, string>>({});
  const [isFinished, setIsFinished] = useState(false);

  const steps = tool.steps;
  const progress = ((currentStep + 1) / steps.length) * 100;

  const handleOptionSelect = (stepId: string, value: string | number) => {
    setResponses((prev) => ({ ...prev, [stepId]: String(value) }));
    if (currentStep < steps.length - 1) {
      setCurrentStep(currentStep + 1);
    } else {
      setIsFinished(true);
    }
  };

  const handleNext = () => {
    if (currentStep < steps.length - 1) {
      setCurrentStep(currentStep + 1);
    } else {
      setIsFinished(true);
    }
  };

  const handleBack = () => {
    if (currentStep > 0) {
      setCurrentStep(currentStep - 1);
    }
  };

  const reset = () => {
    setCurrentStep(0);
    setResponses({});
    setIsFinished(false);
  };

  if (isFinished) {
    return (
      <div className="max-w-3xl mx-auto p-6 sm:p-8 bg-white rounded-md border border-gray-200">
        <div className="text-center mb-6">
          <div className="icon-outline-glass w-11 h-11 mx-auto mb-3">
            <CheckCircle2 className="w-5 h-5 text-[#E40229]" />
          </div>
          <h2 className="text-2xl font-extrabold text-[#012269]">
            Your Results Are Ready
          </h2>
          <p className="text-black text-sm mt-1">
            Review your indicative pathway analysis below.
          </p>
        </div>

        {onComplete(responses)}

        <div className="mt-8 pt-6 border-t border-gray-200 flex flex-col sm:flex-row gap-3 justify-between items-center">
          <Button
            variant="outline"
            onClick={reset}
            className="flex items-center gap-2 w-full sm:w-auto justify-center rounded-md border-[#012269] text-[#012269] hover:bg-[#012269] hover:text-white cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" /> Start Over
          </Button>
          <Link
            href="/book-consultation"
            className="bg-[#E40229] hover:bg-[#c20223] text-white font-semibold px-6 py-2.5 rounded-md text-center text-sm w-full sm:w-auto transition-colors"
          >
            Book Consultation
          </Link>
        </div>
      </div>
    );
  }

  const step = steps[currentStep];

  return (
    <div className="max-w-3xl mx-auto px-3 sm:px-6" suppressHydrationWarning>
      {/* Progress Bar */}
      <div className="mb-5">
        <div className="flex justify-between items-end mb-2">
          <span className="text-xs font-bold uppercase tracking-wider text-[#E40229]">
            Step {currentStep + 1} of {steps.length}
          </span>
          <span className="text-xs font-semibold text-[#012269]">
            {Math.round(progress)}% Complete
          </span>
        </div>
        <div className="w-full h-1.5 bg-gray-200 rounded-sm overflow-hidden">
          <div
            className="h-full bg-[#E40229] transition-all duration-300"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>

      {/* Tool Card */}
      <div className="bg-white rounded-md border border-gray-200 overflow-hidden min-h-[340px] flex flex-col">
        <div className="p-5 sm:p-8 flex-1">
          <h2 className="text-xl sm:text-2xl font-extrabold text-[#012269] mb-2">
            {step.question}
          </h2>
          {step.description && (
            <p className="text-sm text-black mb-5 leading-relaxed">
              {step.description}
            </p>
          )}

          <div className="grid gap-3 mt-4">
            {step.options?.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => handleOptionSelect(step.id, option.value)}
                className={`flex items-center justify-between p-4 rounded-md border text-left transition-colors cursor-pointer ${
                  responses[step.id] === String(option.value)
                    ? "border-[#012269] bg-white text-[#012269] font-bold"
                    : "border-gray-200 hover:border-[#012269] text-black font-medium"
                }`}
              >
                <span className="text-sm sm:text-base">{option.label}</span>
                <ChevronRight
                  className={`w-4 h-4 shrink-0 ml-2 ${
                    responses[step.id] === String(option.value)
                      ? "text-[#E40229]"
                      : "text-gray-400"
                  }`}
                />
              </button>
            ))}
          </div>
        </div>

        {/* Footer Navigation */}
        <div className="px-5 sm:px-8 py-4 bg-white border-t border-gray-200 flex justify-between items-center">
          <Button
            variant="ghost"
            onClick={handleBack}
            disabled={currentStep === 0}
            className="text-[#012269] hover:text-[#E40229] disabled:opacity-0 text-xs font-semibold cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4 mr-1.5" /> Back
          </Button>

          {step.type === "input" && (
            <Button
              onClick={handleNext}
              className="bg-[#012269] hover:bg-[#011a52] text-white text-xs font-semibold rounded-md px-5 cursor-pointer"
            >
              Next <ChevronRight className="w-4 h-4 ml-1.5" />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
