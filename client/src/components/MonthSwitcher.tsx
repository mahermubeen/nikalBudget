import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { formatMonthYear } from "@/lib/dateUtils";
import { MonthYearPicker } from "@/components/MonthYearPicker";

interface MonthSwitcherProps {
  year: number;
  month: number;
  onPrevious: () => void;
  onNext: () => void;
  onMonthYearChange?: (year: number, month: number) => void;
}

export function MonthSwitcher({ year, month, onPrevious, onNext, onMonthYearChange }: MonthSwitcherProps) {
  const [showPicker, setShowPicker] = useState(false);

  const handleMonthYearConfirm = (newYear: number, newMonth: number) => {
    if (onMonthYearChange) {
      onMonthYearChange(newYear, newMonth);
    }
  };

  return (
    <>
      <div className="flex items-center justify-center gap-2 py-4">
        <Button
          variant="outline"
          size="icon"
          onClick={onPrevious}
          className="h-10 w-10"
          data-testid="button-month-previous"
        >
          <ChevronLeft className="h-5 w-5" />
        </Button>

        <h2
          className="text-2xl font-semibold min-w-[200px] text-center cursor-pointer hover:text-primary transition-colors"
          data-testid="text-current-month"
          onClick={() => setShowPicker(true)}
          title="Click to select month and year"
        >
          {formatMonthYear(year, month)}
        </h2>

        <Button
          variant="outline"
          size="icon"
          onClick={onNext}
          className="h-10 w-10"
          data-testid="button-month-next"
        >
          <ChevronRight className="h-5 w-5" />
        </Button>
      </div>

      <MonthYearPicker
        open={showPicker}
        onOpenChange={setShowPicker}
        currentYear={year}
        currentMonth={month}
        onConfirm={handleMonthYearConfirm}
      />
    </>
  );
}
